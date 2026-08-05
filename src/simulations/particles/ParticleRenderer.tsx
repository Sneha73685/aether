import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { AdditiveBlending, Color, ShaderMaterial, type BufferAttribute } from 'three'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import type { ParticleBuffers } from './ParticleBuffers'

interface ParticleRendererProps {
  buffers: ParticleBuffers
  /** World-space point size at zero velocity. Small because it's scaled
   * by viewport height in the shader, matching how three.js's own
   * PointsMaterial derives on-screen size from `sizeAttenuation` — see
   * the vertex shader below. Approximate for the current camera/scene
   * scale (fov 50, camera at z=8, scene half-extent ~4); there's no live
   * rendering session in this environment to tune it against visually. */
  baseSize?: number
  /** How much a particle's speed (world units/sec) adds to its size. */
  sizeVelocityScale?: number
  /** How much a particle's speed maps to the cool→hot color blend below.
   * Small because typical particle speeds are single digits; this scales
   * that into a roughly 0..1 blend factor. */
  speedColorScale?: number
  /** Color at rest / low speed. */
  coolColor?: string
  /** Color at high speed — a fast-moving particle (mid-shockwave,
   * orbiting in Vortex, snapping into Grab) reads as "hotter." */
  hotColor?: string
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

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCoolColor;
  uniform vec3 uHotColor;
  uniform float uSpeedColorScale;

  varying float vSpeed;

  void main() {
    vec2 fromCenter = gl_PointCoord - vec2(0.5);
    float dist = length(fromCenter);
    if (dist > 0.5) discard;

    // Soft radial falloff instead of a hard-edged square/circle — this is
    // the whole "glow" of the glow.
    float alpha = smoothstep(0.5, 0.0, dist);
    float heat = clamp(vSpeed * uSpeedColorScale, 0.0, 1.0);
    vec3 color = mix(uCoolColor, uHotColor, heat);

    gl_FragColor = vec4(color, alpha);
  }
`

const DEFAULT_BASE_SIZE = 0.16
const DEFAULT_SIZE_VELOCITY_SCALE = 0.02
const DEFAULT_SPEED_COLOR_SCALE = 0.15
const DEFAULT_COOL_COLOR = '#5eead4'
const DEFAULT_HOT_COLOR = '#f0abfc'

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
        fragmentShader: FRAGMENT_SHADER,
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
