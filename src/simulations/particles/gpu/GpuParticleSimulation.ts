import { Vector3, type DataTexture, type IUniform, type Texture, type WebGLRenderer } from 'three'
import {
  GPUComputationRenderer,
  type Variable,
} from 'three/examples/jsm/misc/GPUComputationRenderer.js'
import type { Simulation, SimulationContext } from '../../../engine/Simulation'
import type { Force } from '../../../engine/forces/Force'
import type { ParticleBuffers } from '../ParticleBuffers'
import {
  DEFAULT_PARTICLE_SIMULATION_CONFIG,
  type ParticleSimulationConfig,
} from '../ParticleSimulation'
import { GravityForce } from '../forces/GravityForce'
import { DragForce } from '../forces/DragForce'
import { computeTextureSize } from './computeTextureSize'
import { buildForceUniforms, type ForceUniformValues } from './buildForceUniforms'
import { VELOCITY_FRAGMENT_SHADER, POSITION_FRAGMENT_SHADER } from './particleComputeShaders'

export interface GpuParticleSimulationOptions {
  /** The live R3F WebGLRenderer — GPU compute is `renderer.render()` calls
   * under the hood (see `GPUComputationRenderer`), so this can only be
   * constructed from inside the Canvas tree, where one actually exists.
   * See `ParticleSimulationView`, the one caller with access to it via
   * `useThree()`. */
  renderer: WebGLRenderer
  config?: Partial<ParticleSimulationConfig>
  /** Same shape and same default as `ParticleSimulationOptions.forces` —
   * looked up by `.id` (see `buildForceUniforms`), never `.apply()`'d,
   * since GPU-resident data can't be touched by a CPU method. */
  forces?: Force<ParticleBuffers>[]
}

/** Read-only data contract the GPU renderer depends on — texture handles,
 * not a `ParticleBuffers`-shaped `Float32Array` object. This is the one
 * deliberate deviation from the CPU backend's data contract: a real
 * per-frame GPU->CPU readback just to satisfy the old shape would defeat
 * the entire point of computing on the GPU. See `GpuParticleRenderer`,
 * the seam that consumes this instead of `ParticleRenderer`. */
export interface GpuParticleBuffers {
  readonly count: number
  readonly positionTexture: Texture
  readonly velocityTexture: Texture
  /** Side length of the square compute textures (see `computeTextureSize`)
   * — `count` real particles live in the first `count` texels; the rest
   * is harmless padding, never drawn. */
  readonly textureSize: number
}

/**
 * GPU-backed particle `Simulation`, implementing the exact same interface
 * `ParticleSimulation` (CPU) does. Uses `THREE.GPUComputationRenderer`
 * (three.js's own official GPGPU ping-pong utility) to run all 8 particle
 * forces plus semi-implicit-Euler integration as a fragment-shader compute
 * pass instead of a CPU loop — see `particleComputeShaders.ts` for the
 * GLSL port of that physics, and `buildForceUniforms.ts` for how each
 * step's forces array becomes shader uniforms.
 *
 * Never calls `force.apply()` — that mutates CPU-resident `Float32Array`s,
 * which GPU-resident data isn't. Instead, each step reads every known
 * force's current public state (via `buildForceUniforms`) and pushes it
 * into the compute shaders' uniforms before calling `compute()`.
 */
export class GpuParticleSimulation implements Simulation {
  readonly id: string
  private readonly renderer: WebGLRenderer
  private config: ParticleSimulationConfig
  private readonly forces: Force<ParticleBuffers>[]
  private readonly textureSize: number

  private initialized = false
  private gpuCompute!: GPUComputationRenderer
  private positionVariable!: Variable
  private velocityVariable!: Variable

  constructor(options: GpuParticleSimulationOptions) {
    this.renderer = options.renderer
    this.config = { ...DEFAULT_PARTICLE_SIMULATION_CONFIG, ...options.config }
    this.id = this.config.id
    this.forces = options.forces ?? [new GravityForce(), new DragForce()]
    this.textureSize = computeTextureSize(this.config.count)
  }

  get gpuBuffers(): GpuParticleBuffers {
    return {
      count: this.config.count,
      positionTexture: this.gpuCompute.getCurrentRenderTarget(this.positionVariable).texture,
      velocityTexture: this.gpuCompute.getCurrentRenderTarget(this.velocityVariable).texture,
      textureSize: this.textureSize,
    }
  }

  init(): void {
    // Idempotency guard: SimulationEngine.register() always calls init()
    // exactly once in the normal flow, but createParticleSimulation's GPU
    // attempt deliberately calls init() *itself* first, eagerly, to
    // validate that GPU compute actually works before committing to this
    // backend (a capability probe alone can't catch every real-world
    // failure mode) — then hands the already-initialized instance to
    // ParticleSimulationView, which registers it normally. Without this
    // guard, that would construct a second GPUComputationRenderer (and
    // leak the first one's GPU-side render targets) on the engine's own
    // init() call.
    if (this.initialized) return
    this.initialized = true

    this.gpuCompute = new GPUComputationRenderer(this.textureSize, this.textureSize, this.renderer)

    const positionTexture = this.createScatterTexture()
    const velocityTexture = this.gpuCompute.createTexture()

    this.positionVariable = this.gpuCompute.addVariable(
      'texturePosition',
      POSITION_FRAGMENT_SHADER,
      positionTexture,
    )
    this.velocityVariable = this.gpuCompute.addVariable(
      'textureVelocity',
      VELOCITY_FRAGMENT_SHADER,
      velocityTexture,
    )
    // Both shaders sample both textures (see particleComputeShaders.ts's
    // module comment for why the position shader also needs velocity's
    // dependency, not just its own).
    this.gpuCompute.setVariableDependencies(this.positionVariable, [
      this.positionVariable,
      this.velocityVariable,
    ])
    this.gpuCompute.setVariableDependencies(this.velocityVariable, [
      this.positionVariable,
      this.velocityVariable,
    ])

    initForceUniforms(this.positionVariable.material.uniforms)
    initForceUniforms(this.velocityVariable.material.uniforms)

    const error = this.gpuCompute.init()
    if (error) {
      throw new Error(`GpuParticleSimulation: GPUComputationRenderer.init() failed: ${error}`)
    }
  }

  step(dt: number, context: SimulationContext): void {
    const values = buildForceUniforms(this.forces, dt)
    const respawnSeed = context.elapsedSeconds

    applyForceUniforms(
      this.positionVariable.material.uniforms,
      values,
      dt,
      this.config,
      respawnSeed,
    )
    applyForceUniforms(
      this.velocityVariable.material.uniforms,
      values,
      dt,
      this.config,
      respawnSeed,
    )

    this.gpuCompute.compute()
  }

  reset(): void {
    const positionTexture = this.createScatterTexture()
    const velocityTexture = this.gpuCompute.createTexture()
    this.gpuCompute.renderTexture(positionTexture, this.positionVariable.renderTargets[0])
    this.gpuCompute.renderTexture(positionTexture, this.positionVariable.renderTargets[1])
    this.gpuCompute.renderTexture(velocityTexture, this.velocityVariable.renderTargets[0])
    this.gpuCompute.renderTexture(velocityTexture, this.velocityVariable.renderTargets[1])
  }

  dispose(): void {
    this.gpuCompute.dispose()
  }

  getDebugSummary(): Readonly<Record<string, string | number>> {
    return { particleCount: this.config.count, backend: 'gpu' }
  }

  /** GPU-side equivalent of `ParticleBuffers.ts`'s `scatterInBox`: same
   * formula, different data layout (RGBA float texture instead of a flat
   * `Float32Array`), so it's a small parallel function rather than a
   * reuse of `scatterInBox` itself. */
  private createScatterTexture(): DataTexture {
    const texture = this.gpuCompute.createTexture()
    const data = texture.image.data as Float32Array
    const { halfExtent } = this.config.bounds

    for (let i = 0; i < this.config.count; i++) {
      const offset = i * 4
      data[offset] = (Math.random() * 2 - 1) * halfExtent
      data[offset + 1] = Math.random() * halfExtent * 2
      data[offset + 2] = (Math.random() * 2 - 1) * halfExtent
      data[offset + 3] = 1
    }
    // Texels beyond `count` (padding to fill the square texture, see
    // computeTextureSize) stay zero — never drawn, so it doesn't matter.
    texture.needsUpdate = true
    return texture
  }
}

/** One `{ value }` wrapper per force uniform declared in
 * `particleComputeShaders.ts`'s `FORCES_GLSL`, plus the integration/bounds
 * uniforms — created once per compute material in `init()`, then mutated
 * in place every step by `applyForceUniforms` (never replaced), so this
 * never allocates per frame. Vector3-valued uniforms start at the origin;
 * `applyForceUniforms` always overwrites every field every step, so the
 * initial value here is never actually read as-is. */
function initForceUniforms(uniforms: Record<string, IUniform>): void {
  uniforms.uDt = { value: 0 }
  uniforms.uFloorY = { value: 0 }
  uniforms.uHalfExtent = { value: 0 }
  uniforms.uRespawnSeed = { value: 0 }

  uniforms.uGravityEnabled = { value: false }
  uniforms.uGravityAccel = { value: new Vector3() }

  uniforms.uDragEnabled = { value: false }
  uniforms.uDragCoefficient = { value: 0 }

  uniforms.uAttractorEnabled = { value: false }
  uniforms.uAttractorHasTarget = { value: false }
  uniforms.uAttractorTarget = { value: new Vector3() }
  uniforms.uAttractorStrength = { value: 0 }
  uniforms.uAttractorDamping = { value: 0 }
  uniforms.uAttractorRadius = { value: 1 }

  uniforms.uRepelEnabled = { value: false }
  uniforms.uRepelHasTarget = { value: false }
  uniforms.uRepelTarget = { value: new Vector3() }
  uniforms.uRepelStrength = { value: 0 }
  uniforms.uRepelSoftening = { value: 0 }

  uniforms.uVortexEnabled = { value: false }
  uniforms.uVortexHasTarget = { value: false }
  uniforms.uVortexTarget = { value: new Vector3() }
  uniforms.uVortexAxis = { value: new Vector3(0, 1, 0) }
  uniforms.uVortexTangentialStrength = { value: 0 }
  uniforms.uVortexInwardStrength = { value: 0 }
  uniforms.uVortexSoftening = { value: 0 }

  uniforms.uGrabEnabled = { value: false }
  uniforms.uGrabHasTarget = { value: false }
  uniforms.uGrabTarget = { value: new Vector3() }
  uniforms.uGrabRadius = { value: 0 }
  uniforms.uGrabStrength = { value: 0 }
  uniforms.uGrabDamping = { value: 0 }

  uniforms.uShockwaveEnabled = { value: false }
  uniforms.uShockwaveActive = { value: false }
  uniforms.uShockwaveOrigin = { value: new Vector3() }
  uniforms.uShockwaveRemainingFraction = { value: 0 }
  uniforms.uShockwaveStrength = { value: 0 }
  uniforms.uShockwaveSoftening = { value: 0 }

  uniforms.uFocusEnabled = { value: false }
  uniforms.uFocusHasBeam = { value: false }
  uniforms.uFocusOrigin = { value: new Vector3() }
  uniforms.uFocusDirection = { value: new Vector3() }
  uniforms.uFocusStrength = { value: 0 }
  uniforms.uFocusConeWidth = { value: 0 }
  uniforms.uFocusMaxRange = { value: 0 }
}

/** Mutates every uniform `initForceUniforms` created, from this step's
 * `ForceUniformValues` — called once per compute material (position and
 * velocity each have their own, separate `ShaderMaterial`, so their
 * `uniforms` objects are never shared even though the values are
 * identical). */
function applyForceUniforms(
  uniforms: Record<string, IUniform>,
  values: ForceUniformValues,
  dt: number,
  config: ParticleSimulationConfig,
  respawnSeed: number,
): void {
  uniforms.uDt.value = dt
  uniforms.uFloorY.value = config.bounds.floorY
  uniforms.uHalfExtent.value = config.bounds.halfExtent
  uniforms.uRespawnSeed.value = respawnSeed

  uniforms.uGravityEnabled.value = values.gravity.enabled
  ;(uniforms.uGravityAccel.value as Vector3).fromArray(values.gravity.accel)

  uniforms.uDragEnabled.value = values.drag.enabled
  uniforms.uDragCoefficient.value = values.drag.coefficient

  uniforms.uAttractorEnabled.value = values.attractor.enabled
  uniforms.uAttractorHasTarget.value = values.attractor.hasTarget
  ;(uniforms.uAttractorTarget.value as Vector3).fromArray(values.attractor.target)
  uniforms.uAttractorStrength.value = values.attractor.strength
  uniforms.uAttractorDamping.value = values.attractor.damping
  uniforms.uAttractorRadius.value = values.attractor.radius

  uniforms.uRepelEnabled.value = values.repel.enabled
  uniforms.uRepelHasTarget.value = values.repel.hasTarget
  ;(uniforms.uRepelTarget.value as Vector3).fromArray(values.repel.target)
  uniforms.uRepelStrength.value = values.repel.strength
  uniforms.uRepelSoftening.value = values.repel.softening

  uniforms.uVortexEnabled.value = values.vortex.enabled
  uniforms.uVortexHasTarget.value = values.vortex.hasTarget
  ;(uniforms.uVortexTarget.value as Vector3).fromArray(values.vortex.target)
  ;(uniforms.uVortexAxis.value as Vector3).fromArray(values.vortex.axis)
  uniforms.uVortexTangentialStrength.value = values.vortex.tangentialStrength
  uniforms.uVortexInwardStrength.value = values.vortex.inwardStrength
  uniforms.uVortexSoftening.value = values.vortex.softening

  uniforms.uGrabEnabled.value = values.grab.enabled
  uniforms.uGrabHasTarget.value = values.grab.hasTarget
  ;(uniforms.uGrabTarget.value as Vector3).fromArray(values.grab.target)
  uniforms.uGrabRadius.value = values.grab.radius
  uniforms.uGrabStrength.value = values.grab.strength
  uniforms.uGrabDamping.value = values.grab.damping

  uniforms.uShockwaveEnabled.value = values.shockwave.enabled
  uniforms.uShockwaveActive.value = values.shockwave.active
  ;(uniforms.uShockwaveOrigin.value as Vector3).fromArray(values.shockwave.origin)
  uniforms.uShockwaveRemainingFraction.value = values.shockwave.remainingFraction
  uniforms.uShockwaveStrength.value = values.shockwave.strength
  uniforms.uShockwaveSoftening.value = values.shockwave.softening

  uniforms.uFocusEnabled.value = values.focus.enabled
  uniforms.uFocusHasBeam.value = values.focus.hasBeam
  ;(uniforms.uFocusOrigin.value as Vector3).fromArray(values.focus.origin)
  ;(uniforms.uFocusDirection.value as Vector3).fromArray(values.focus.direction)
  uniforms.uFocusStrength.value = values.focus.strength
  uniforms.uFocusConeWidth.value = values.focus.coneWidth
  uniforms.uFocusMaxRange.value = values.focus.maxRange
}
