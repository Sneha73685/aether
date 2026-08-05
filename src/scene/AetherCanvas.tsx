import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { EffectComposer, Bloom } from '@react-three/postprocessing'
import { ACESFilmicToneMapping } from 'three'
import type { ReactNode } from 'react'
import { CAMERA_CONFIG, RENDERER_CONFIG } from '../core/config/scene.config'
import { Lights } from './Lights'

interface AetherCanvasProps {
  children: ReactNode
}

// Deliberately low: the particle/hand-landmark colors (teal, magenta,
// yellow) are bright but not white, and without additive-blended
// particles overlapping heavily, their luminance rarely reaches
// postprocessing's own default threshold (1.0, tuned for near-white
// highlights). A low threshold with soft smoothing means individual
// particles glow, not just dense clusters — approximate, chosen without
// a live rendering session to tune against, same caveat as every other
// undecorated visual constant in this project.
const BLOOM_LUMINANCE_THRESHOLD = 0.2
const BLOOM_LUMINANCE_SMOOTHING = 0.9
const BLOOM_INTENSITY = 1.5
const BLOOM_RADIUS = 0.8

/**
 * Root R3F canvas. Owns camera/renderer setup so every future scene
 * (particles, GPU compute, postprocessing passes) mounts into a single,
 * consistently configured surface instead of each feature reinventing it.
 *
 * ACESFilmic tone mapping plus a bloom pass are the rendering-quality
 * pass: they make the additive-blended particle material (see
 * ParticleRenderer) actually glow instead of just being a brighter flat
 * color, and give bright highlights a filmic rolloff instead of clipping
 * to flat white. Both are configured here, once, rather than per-scene —
 * the same "one seam" reasoning that already applies to camera/renderer
 * setup below.
 *
 * OrbitControls is temporary manual verification for Phase 1 — it will
 * eventually be replaced/supplemented by hand-gesture camera interaction.
 */
export function AetherCanvas({ children }: AetherCanvasProps) {
  return (
    <Canvas
      dpr={[1, RENDERER_CONFIG.maxDpr]}
      gl={{ antialias: RENDERER_CONFIG.antialias, toneMapping: ACESFilmicToneMapping }}
      camera={{
        fov: CAMERA_CONFIG.fov,
        near: CAMERA_CONFIG.near,
        far: CAMERA_CONFIG.far,
        position: [...CAMERA_CONFIG.position],
      }}
    >
      <color attach="background" args={[RENDERER_CONFIG.backgroundColor]} />
      <Lights />
      {children}
      <OrbitControls enableDamping />
      <EffectComposer>
        <Bloom
          luminanceThreshold={BLOOM_LUMINANCE_THRESHOLD}
          luminanceSmoothing={BLOOM_LUMINANCE_SMOOTHING}
          intensity={BLOOM_INTENSITY}
          radius={BLOOM_RADIUS}
          mipmapBlur
        />
      </EffectComposer>
    </Canvas>
  )
}
