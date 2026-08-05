import { useEffect, useMemo } from 'react'
import { useThree } from '@react-three/fiber'
import { AdditiveBlending, ShaderMaterial, Color } from 'three'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import type { GpuParticleBuffers } from './gpu/GpuParticleSimulation'
import {
  PARTICLE_FRAGMENT_SHADER,
  DEFAULT_BASE_SIZE,
  DEFAULT_SIZE_VELOCITY_SCALE,
  DEFAULT_SPEED_COLOR_SCALE,
  DEFAULT_COOL_COLOR,
  DEFAULT_HOT_COLOR,
  type ParticleGlowProps,
} from './particleGlowShading'

interface GpuParticleRendererProps extends ParticleGlowProps {
  count: number
  /** Side length of the square compute textures (see `computeTextureSize`)
   * — needed to build the `reference` UV attribute below. Static for the
   * lifetime of one simulation instance (count doesn't change at runtime;
   * see `GpuParticleSimulation`), so this is a plain prop, not something
   * read live every step. */
  textureSize: number
  /** Unlike the CPU renderer's `buffers` prop (a stable object whose
   * *contents* mutate in place, safe to read once), `GpuParticleSimulation`
   * ping-pongs between two render targets — `.gpuBuffers.positionTexture`/
   * `.velocityTexture` are *different texture objects* every step. A
   * getter, called fresh on every `stepped` event, is what lets this
   * renderer always sample the current pair instead of going stale after
   * the first step. */
  getGpuBuffers: () => GpuParticleBuffers
}

// Same perspective size-attenuation shape as ParticleRenderer's vertex
// shader — the only difference is *where* position/velocity come from:
// a texture sample here (via the `reference` UV attribute), a mutated
// BufferAttribute there. Local variable names avoid `position`, which
// three.js's ShaderMaterial already declares as the default vertex
// attribute — reusing that name for something else would be a GLSL
// redeclaration error.
const VERTEX_SHADER = /* glsl */ `
  attribute vec2 reference;

  uniform sampler2D uPositionTexture;
  uniform sampler2D uVelocityTexture;
  uniform float uPixelRatio;
  uniform float uViewportScale;
  uniform float uBaseSize;
  uniform float uSizeVelocityScale;

  varying float vSpeed;

  void main() {
    vec3 particlePosition = texture2D(uPositionTexture, reference).xyz;
    vec3 particleVelocity = texture2D(uVelocityTexture, reference).xyz;

    vec4 mvPosition = modelViewMatrix * vec4(particlePosition, 1.0);
    float speed = length(particleVelocity);
    vSpeed = speed;

    float size = uBaseSize + speed * uSizeVelocityScale;
    gl_PointSize = size * uPixelRatio * (uViewportScale / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`

/**
 * GPU-backend sibling of `ParticleRenderer`, not a modification of it —
 * same tunable glow/color props, same fragment shader (see
 * `particleGlowShading.ts`), different vertex shader: this one samples
 * `GpuParticleSimulation`'s position/velocity *textures* instead of
 * reading mutated `Float32Array` attributes, since GPU-resident particle
 * state has no CPU-side array to bind zero-copy the way `ParticleRenderer`
 * does. `ParticleSimulationView` picks between the two based on which
 * backend `createParticleSimulation` actually produced.
 */
export function GpuParticleRenderer({
  count,
  textureSize,
  getGpuBuffers,
  baseSize = DEFAULT_BASE_SIZE,
  sizeVelocityScale = DEFAULT_SIZE_VELOCITY_SCALE,
  speedColorScale = DEFAULT_SPEED_COLOR_SCALE,
  coolColor = DEFAULT_COOL_COLOR,
  hotColor = DEFAULT_HOT_COLOR,
}: GpuParticleRendererProps) {
  const engine = useSimulationEngine()
  const pixelRatio = useThree((state) => state.gl.getPixelRatio())
  const viewportHeight = useThree((state) => state.size.height)

  // Dummy — three.js's Points/BufferGeometry expects a `position`
  // attribute to determine vertex count; the vertex shader above
  // completely overrides gl_Position from the sampled texture instead,
  // so the actual values here are never read.
  const positions = useMemo(() => new Float32Array(count * 3), [count])

  // Per-particle UV into the compute textures, built once from the
  // particle's flat index — the same mapping GpuParticleSimulation's
  // scatter texture and compute shaders implicitly use (row-major,
  // texel-center sampling to avoid landing exactly on a texel edge).
  const reference = useMemo(() => {
    const array = new Float32Array(count * 2)
    for (let i = 0; i < count; i++) {
      const x = i % textureSize
      const y = Math.floor(i / textureSize)
      array[i * 2] = (x + 0.5) / textureSize
      array[i * 2 + 1] = (y + 0.5) / textureSize
    }
    return array
  }, [count, textureSize])

  const material = useMemo(() => {
    const initial = getGpuBuffers()
    return new ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        uPositionTexture: { value: initial.positionTexture },
        uVelocityTexture: { value: initial.velocityTexture },
        uPixelRatio: { value: pixelRatio },
        uViewportScale: { value: viewportHeight * 0.5 },
        uBaseSize: { value: baseSize },
        uSizeVelocityScale: { value: sizeVelocityScale },
        uSpeedColorScale: { value: speedColorScale },
        uCoolColor: { value: new Color(coolColor) },
        uHotColor: { value: new Color(hotColor) },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    })
    // getGpuBuffers is stable for the simulation's lifetime (see
    // ParticleSimulationView), so it's deliberately excluded here — only
    // used to seed the *initial* textures; per-step updates happen via
    // the `stepped` subscription below, which always calls it fresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pixelRatio,
    viewportHeight,
    baseSize,
    sizeVelocityScale,
    speedColorScale,
    coolColor,
    hotColor,
  ])

  useEffect(() => {
    return engine.on('stepped', () => {
      const { positionTexture, velocityTexture } = getGpuBuffers()
      material.uniforms.uPositionTexture.value = positionTexture
      material.uniforms.uVelocityTexture.value = velocityTexture
    })
  }, [engine, getGpuBuffers, material])

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} count={count} />
        <bufferAttribute attach="attributes-reference" args={[reference, 2]} count={count} />
      </bufferGeometry>
      <primitive object={material} attach="material" />
    </points>
  )
}
