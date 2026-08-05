import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { AdditiveBlending, Color, ShaderMaterial, type BufferAttribute } from 'three'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import type { ParticleBuffers } from './ParticleBuffers'
import {
  PARTICLE_FRAGMENT_SHADER,
  DEFAULT_BASE_SIZE,
  DEFAULT_SIZE_VELOCITY_SCALE,
  DEFAULT_SPEED_COLOR_SCALE,
  DEFAULT_COOL_COLOR,
  DEFAULT_HOT_COLOR,
  type ParticleGlowProps,
} from './particleGlowShading'

interface ParticleRendererProps extends ParticleGlowProps {
  buffers: ParticleBuffers
}

// Regular THREE.ShaderMaterial (not Raw), so `position`, `modelViewMatrix`,
// and `projectionMatrix` are already provided by three.js — only the
// custom `velocity` attribute and our own uniforms need declaring.
const VERTEX_SHADER = /* glsl */ `
  attribute vec3 velocity;

  uniform float uPixelRatio;
  uniform float uViewportScale;
  uniform float uBaseSize;
  uniform float uSizeVelocityScale;

  varying float vSpeed;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float speed = length(velocity);
    vSpeed = speed;

    float size = uBaseSize + speed * uSizeVelocityScale;
    // Perspective size attenuation, the same shape three.js's own
    // PointsMaterial uses internally for sizeAttenuation: bigger when
    // closer to the camera, scaled so size stays in intuitive
    // scene-space units rather than raw framebuffer pixels.
    gl_PointSize = size * uPixelRatio * (uViewportScale / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`

/**
 * Renders particle positions with zero per-frame copying: the position
 * *and* velocity BufferAttributes wrap `buffers.positions`/`.velocities`
 * directly, and ParticleSimulation mutates those same arrays in place
 * each step. Syncing is just flagging `needsUpdate` — no data ever moves
 * between simulation and renderer because they already share the same
 * memory. Velocity was already being computed and shared this way since
 * Phase 2; this just wires it into the renderer for the first time, to
 * drive per-particle size and color.
 *
 * A custom ShaderMaterial replaces the flat `pointsMaterial` used through
 * Phase 5: a soft circular glow (instead of a hard-edged dot) blended
 * from a cool color at rest to a hot color at speed, with additive
 * blending so overlapping fast particles brighten each other — this is
 * what gives bloom (see AetherCanvas) something worth blooming.
 *
 * Depends only on the `ParticleBuffers` data contract, not on
 * ParticleSimulation itself — this is the seam a future GPU backend
 * swaps behind without the renderer changing.
 */
export function ParticleRenderer({
  buffers,
  baseSize = DEFAULT_BASE_SIZE,
  sizeVelocityScale = DEFAULT_SIZE_VELOCITY_SCALE,
  speedColorScale = DEFAULT_SPEED_COLOR_SCALE,
  coolColor = DEFAULT_COOL_COLOR,
  hotColor = DEFAULT_HOT_COLOR,
}: ParticleRendererProps) {
  const engine = useSimulationEngine()
  const positionAttributeRef = useRef<BufferAttribute>(null)
  const velocityAttributeRef = useRef<BufferAttribute>(null)
  const pixelRatio = useThree((state) => state.gl.getPixelRatio())
  const viewportHeight = useThree((state) => state.size.height)

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: PARTICLE_FRAGMENT_SHADER,
        uniforms: {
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
      }),
    [pixelRatio, viewportHeight, baseSize, sizeVelocityScale, speedColorScale, coolColor, hotColor],
  )

  useEffect(() => {
    return engine.on('stepped', () => {
      const positionAttribute = positionAttributeRef.current
      const velocityAttribute = velocityAttributeRef.current
      if (!positionAttribute || !velocityAttribute) return
      positionAttribute.needsUpdate = true
      velocityAttribute.needsUpdate = true
    })
  }, [engine, buffers])

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute
          ref={positionAttributeRef}
          attach="attributes-position"
          args={[buffers.positions, 3]}
          count={buffers.count}
        />
        <bufferAttribute
          ref={velocityAttributeRef}
          attach="attributes-velocity"
          args={[buffers.velocities, 3]}
          count={buffers.count}
        />
      </bufferGeometry>
      <primitive object={material} attach="material" />
    </points>
  )
}
