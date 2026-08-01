import { Canvas } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { ReactNode } from 'react'
import { CAMERA_CONFIG, RENDERER_CONFIG } from '../core/config/scene.config'
import { Lights } from './Lights'

interface AetherCanvasProps {
  children: ReactNode
}

/**
 * Root R3F canvas. Owns camera/renderer setup so every future scene
 * (particles, GPU compute, postprocessing passes) mounts into a single,
 * consistently configured surface instead of each feature reinventing it.
 *
 * OrbitControls is temporary manual verification for Phase 1 — it will be
 * replaced by hand-gesture camera/scene interaction in Phase 4.
 */
export function AetherCanvas({ children }: AetherCanvasProps) {
  return (
    <Canvas
      dpr={[1, RENDERER_CONFIG.maxDpr]}
      gl={{ antialias: RENDERER_CONFIG.antialias }}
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
    </Canvas>
  )
}
