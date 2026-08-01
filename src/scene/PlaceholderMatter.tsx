import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import type { Mesh } from 'three'

/**
 * Stand-in for the particle system landing in Phase 2. Its only purpose is
 * to prove the render loop (camera, lighting, per-frame updates) works
 * end-to-end before any simulation code exists.
 */
export function PlaceholderMatter() {
  const meshRef = useRef<Mesh>(null)

  useFrame((_state, delta) => {
    const mesh = meshRef.current
    if (!mesh) return
    mesh.rotation.x += delta * 0.2
    mesh.rotation.y += delta * 0.3
  })

  return (
    <mesh ref={meshRef}>
      <icosahedronGeometry args={[1.5, 1]} />
      <meshStandardMaterial color="#5eead4" wireframe />
    </mesh>
  )
}
