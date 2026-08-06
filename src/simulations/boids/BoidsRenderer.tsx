import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { AdditiveBlending, Color, ShaderMaterial, type BufferAttribute } from 'three'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import type { BoidsBuffers } from './BoidsBuffers'
import {
  BOIDS_FRAGMENT_SHADER,
  DEFAULT_BASE_SIZE,
  DEFAULT_DENSITY_SIZE_BOOST,
  DEFAULT_LONE_COLOR,
  DEFAULT_FLOCKED_COLOR,
  type BoidsGlowProps,
} from './boidsGlowShading'

interface BoidsRendererProps extends BoidsGlowProps {
  buffers: BoidsBuffers
}

// Same perspective size-attenuation shape as ParticleRenderer's/
// GalaxyRenderer's vertex shaders. Differs only in what drives size/color:
// a bound `neighborDensity` attribute, not velocity or radius — see
// boidsGlowShading.ts.
const VERTEX_SHADER = /* glsl */ `
  attribute float neighborDensity;

  uniform float uPixelRatio;
  uniform float uViewportScale;
  uniform float uBaseSize;
  uniform float uDensitySizeBoost;

  varying float vNeighborDensity;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNeighborDensity = neighborDensity;

    float size = uBaseSize + uDensitySizeBoost * neighborDensity;
    gl_PointSize = size * uPixelRatio * (uViewportScale / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`

/**
 * CPU-backend renderer for the boids module — a sibling of
 * `ParticleRenderer`/`GalaxyRenderer`, not a modification of either. Same
 * zero-copy read of the simulation's position buffer (a `BufferAttribute`
 * wrapping `buffers.positions` directly; `BoidsSimulation` mutates that
 * same memory in place each step, so syncing is just flagging
 * `needsUpdate` on the engine's `stepped` event) plus one boids-specific
 * second attribute, `neighborDensity`, driving size/color the way
 * particles bind `velocity` and galaxy computes radius from `position`
 * alone. Depends only on `BoidsBuffers`, never on `BoidsSimulation`
 * itself — the same seam that would let a future GPU-backed boids
 * simulation swap in without this component changing, if one is ever
 * built (see `docs/boids/README.md`).
 */
export function BoidsRenderer({
  buffers,
  baseSize = DEFAULT_BASE_SIZE,
  densitySizeBoost = DEFAULT_DENSITY_SIZE_BOOST,
  loneColor = DEFAULT_LONE_COLOR,
  flockedColor = DEFAULT_FLOCKED_COLOR,
}: BoidsRendererProps) {
  const engine = useSimulationEngine()
  const positionAttributeRef = useRef<BufferAttribute>(null)
  const neighborDensityAttributeRef = useRef<BufferAttribute>(null)
  const pixelRatio = useThree((state) => state.gl.getPixelRatio())
  const viewportHeight = useThree((state) => state.size.height)

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: BOIDS_FRAGMENT_SHADER,
        uniforms: {
          uPixelRatio: { value: pixelRatio },
          uViewportScale: { value: viewportHeight * 0.5 },
          uBaseSize: { value: baseSize },
          uDensitySizeBoost: { value: densitySizeBoost },
          uLoneColor: { value: new Color(loneColor) },
          uFlockedColor: { value: new Color(flockedColor) },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [pixelRatio, viewportHeight, baseSize, densitySizeBoost, loneColor, flockedColor],
  )

  useEffect(() => {
    return engine.on('stepped', () => {
      const positionAttribute = positionAttributeRef.current
      const neighborDensityAttribute = neighborDensityAttributeRef.current
      if (!positionAttribute || !neighborDensityAttribute) return
      positionAttribute.needsUpdate = true
      neighborDensityAttribute.needsUpdate = true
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
          ref={neighborDensityAttributeRef}
          attach="attributes-neighborDensity"
          args={[buffers.neighborDensity, 1]}
          count={buffers.count}
        />
      </bufferGeometry>
      <primitive object={material} attach="material" />
    </points>
  )
}
