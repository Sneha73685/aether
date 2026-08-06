import type { Simulation, SimulationConfig, SimulationContext } from '../../engine/Simulation'
import type { Force } from '../../engine/forces/Force'
import { integrateSemiImplicitEuler } from '../../engine/forces/integrate'
import { createBoidsBuffers, scatterBoidsInSphere, type BoidsBuffers } from './BoidsBuffers'
import { FlockingForce } from './forces/FlockingForce'
import { BoundsForce } from './forces/BoundsForce'

export interface BoidsBounds {
  radius: number
}

export interface BoidsSpeedLimits {
  /** A boid's velocity is clamped to never fall below this — a flock that
   * can stall to a standstill doesn't read as alive. */
  min: number
  /** ...nor exceed this — keeps compounding forces (Leader, Scatter,
   * dense local flocking) from accelerating a boid without bound. */
  max: number
}

export interface BoidsSimulationConfig extends SimulationConfig {
  count: number
  bounds: BoidsBounds
  /** Speed every boid is scattered with initially — see
   * `scatterBoidsInSphere` for why this needs to be nonzero. */
  initialSpeed: number
  speedLimits: BoidsSpeedLimits
}

export const DEFAULT_BOIDS_SIMULATION_CONFIG: BoidsSimulationConfig = {
  id: 'boids',
  count: 600,
  bounds: { radius: 4 },
  initialSpeed: 1.2,
  speedLimits: { min: 0.5, max: 2.2 },
}

export interface BoidsSimulationOptions {
  config?: Partial<BoidsSimulationConfig>
  /** Defaults to the always-on `FlockingForce` + `BoundsForce` pair.
   * Gesture-driven forces (Predator, Leader, Scatter) are added the same
   * way particles' and galaxy's interaction forces are: each `Interaction`
   * constructs its own force and `App.tsx` passes the full list in here. */
  forces?: Force<BoidsBuffers>[]
}

type ReconfigurablePatch = Partial<
  Pick<BoidsSimulationConfig, 'count' | 'bounds' | 'initialSpeed' | 'speedLimits'>
>

/** Below this speed, a boid's velocity direction is too close to undefined
 * to safely rescale — left untouched for one step rather than risking a
 * divide-by-near-zero; the next step's forces almost always give it a
 * fresh, well-defined direction before this could ever visibly stall a
 * boid in place (the same "documented, not fully eliminated" honesty
 * `GalaxySimulation`'s near-core tunneling case applies). */
const MIN_SPEED_FOR_RESCALE = 1e-6

/**
 * CPU boids `Simulation` — the engine's third module, after particles and
 * galaxy. Same shape as `GalaxySimulation`: a direct `Simulation`
 * implementation, no backend factory, no GPU backend this milestone (see
 * `docs/boids/README.md` for why — the spatial-hash neighbor lookup
 * `FlockingForce` needs is straightforward on CPU but would need real new
 * GPGPU work, a grid bucket-sort in a compute shader, to port).
 */
export class BoidsSimulation implements Simulation {
  readonly id: string
  private config: BoidsSimulationConfig
  private forces: Force<BoidsBuffers>[]
  private boidBuffers: BoidsBuffers

  constructor(options: BoidsSimulationOptions = {}) {
    this.config = { ...DEFAULT_BOIDS_SIMULATION_CONFIG, ...options.config }
    this.id = this.config.id
    this.forces = options.forces ?? [new FlockingForce(), new BoundsForce()]
    this.boidBuffers = createBoidsBuffers(this.config.count)
  }

  /** Read-only data contract the renderer depends on — deliberately just
   * this, not the simulation instance itself, the same seam
   * `GalaxySimulation.buffers`/`ParticleSimulation.buffers` establish. */
  get buffers(): BoidsBuffers {
    return this.boidBuffers
  }

  init(): void {
    scatterBoidsInSphere(this.boidBuffers, this.config.bounds.radius, this.config.initialSpeed)
  }

  step(dt: number, _context: SimulationContext): void {
    for (const force of this.forces) {
      if (force.enabled) {
        force.apply(this.boidBuffers, dt)
      }
    }
    integrateSemiImplicitEuler(this.boidBuffers, dt)
    this.clampSpeeds()
  }

  reset(): void {
    scatterBoidsInSphere(this.boidBuffers, this.config.bounds.radius, this.config.initialSpeed)
  }

  dispose(): void {
    // No resources to release for CPU typed arrays.
  }

  getDebugSummary(): Readonly<Record<string, string | number>> {
    return { particleCount: this.boidBuffers.count, backend: 'cpu' }
  }

  updateConfig(patch: ReconfigurablePatch): void {
    const countChanged = patch.count !== undefined && patch.count !== this.config.count
    this.config = { ...this.config, ...patch }
    if (countChanged) {
      this.boidBuffers = createBoidsBuffers(this.config.count)
      scatterBoidsInSphere(this.boidBuffers, this.config.bounds.radius, this.config.initialSpeed)
    }
  }

  addForce(force: Force<BoidsBuffers>): void {
    this.forces.push(force)
  }

  removeForce(id: string): void {
    this.forces = this.forces.filter((force) => force.id !== id)
  }

  getForce(id: string): Force<BoidsBuffers> | undefined {
    return this.forces.find((force) => force.id === id)
  }

  /** Clamps every boid's speed to `config.speedLimits` — deliberately not
   * a `Force`: this is a direct kinematic constraint on velocity
   * magnitude, not an acceleration contribution, so it lives here as a
   * post-integration step, the same "boundary condition owned by the
   * module, not a generic Force concept" precedent
   * `ParticleSimulation.respawnParticlesBelowFloor`/
   * `GalaxySimulation.respawnEscapedStars` already set. Keeps the flock
   * always visibly moving and prevents runaway acceleration from
   * compounding forces (Leader + dense local flocking + a Scatter pulse,
   * all at once) from ever producing an unbounded speed. */
  private clampSpeeds(): void {
    const { velocities, count } = this.boidBuffers
    const { min, max } = this.config.speedLimits

    for (let i = 0; i < count; i++) {
      const offset = i * 3
      const vx = velocities[offset]
      const vy = velocities[offset + 1]
      const vz = velocities[offset + 2]
      const speed = Math.hypot(vx, vy, vz)
      if (speed < MIN_SPEED_FOR_RESCALE) continue

      let scale: number
      if (speed < min) {
        scale = min / speed
      } else if (speed > max) {
        scale = max / speed
      } else {
        continue
      }

      velocities[offset] = vx * scale
      velocities[offset + 1] = vy * scale
      velocities[offset + 2] = vz * scale
    }
  }
}
