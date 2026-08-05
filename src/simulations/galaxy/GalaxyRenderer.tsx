import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { AdditiveBlending, Color, ShaderMaterial, type BufferAttribute } from 'three'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import type { GalaxyBuffers } from './GalaxyBuffers'
import {
  GALAXY_FRAGMENT_SHADER,
  DEFAULT_BASE_SIZE,
  DEFAULT_CORE_SIZE_BOOST,
  DEFAULT_MAX_RADIUS,
  DEFAULT_CORE_COLOR,
  DEFAULT_RIM_COLOR,
  type GalaxyGlowProps,
} from './galaxyGlowShading'

interface GalaxyRendererProps extends GalaxyGlowProps {
  buffers: GalaxyBuffers
}

// Same perspective size-attenuation shape as ParticleRenderer's vertex
// shader. Differs only in what drives size/color: radius in the XY disk
// plane (`length(position.xy)`), not velocity — see galaxyGlowShading.ts.
const VERTEX_SHADER = /* glsl */ `
  uniform float uPixelRatio;
  uniform float uViewportScale;
  uniform float uBaseSize;
  uniform float uCoreSizeBoost;
  uniform float uMaxRadius;

  varying float vRadius;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float radius = length(position.xy);
    vRadius = radius;

    float radialFraction = clamp(radius / uMaxRadius, 0.0, 1.0);
    float size = uBaseSize + uCoreSizeBoost * (1.0 - radialFraction);
    gl_PointSize = size * uPixelRatio * (uViewportScale / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`

/**
 * CPU-backend renderer for the galaxy module — a sibling of
 * `ParticleRenderer`, not a modification of it. Same zero-copy read of
 * the simulation's position buffer (a `BufferAttribute` wrapping
 * `buffers.positions` directly; `GalaxySimulation` mutates that same
 * memory in place each step, so syncing is just flagging `needsUpdate`
 * on the engine's `stepped` event). Depends only on `GalaxyBuffers`,
 * never on `GalaxySimulation` itself — the same seam that would let a
 * future GPU-backed galaxy simulation swap in without this component
 * changing, if/when that's built (see `docs/galaxy/README.md`).
 *
 * Doesn't bind a `velocity` attribute at all — unlike particles, color
 * and size here are driven purely by radius, computed from `position`
 * alone in the vertex shader.
 */
export function GalaxyRenderer({
  buffers,
  baseSize = DEFAULT_BASE_SIZE,
  coreSizeBoost = DEFAULT_CORE_SIZE_BOOST,
  maxRadius = DEFAULT_MAX_RADIUS,
  coreColor = DEFAULT_CORE_COLOR,
  rimColor = DEFAULT_RIM_COLOR,
}: GalaxyRendererProps) {
  const engine = useSimulationEngine()
  const positionAttributeRef = useRef<BufferAttribute>(null)
  const pixelRatio = useThree((state) => state.gl.getPixelRatio())
  const viewportHeight = useThree((state) => state.size.height)

  const material = useMemo(
    () =>
      new ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: GALAXY_FRAGMENT_SHADER,
        uniforms: {
          uPixelRatio: { value: pixelRatio },
          uViewportScale: { value: viewportHeight * 0.5 },
          uBaseSize: { value: baseSize },
          uCoreSizeBoost: { value: coreSizeBoost },
          uMaxRadius: { value: maxRadius },
          uCoreColor: { value: new Color(coreColor) },
          uRimColor: { value: new Color(rimColor) },
        },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
      }),
    [pixelRatio, viewportHeight, baseSize, coreSizeBoost, maxRadius, coreColor, rimColor],
  )

  useEffect(() => {
    return engine.on('stepped', () => {
      const positionAttribute = positionAttributeRef.current
      if (!positionAttribute) return
      positionAttribute.needsUpdate = true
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
      </bufferGeometry>
      <primitive object={material} attach="material" />
    </points>
  )
}
