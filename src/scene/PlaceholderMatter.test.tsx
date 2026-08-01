import { describe, expect, it } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import type { Mesh } from 'three'
import { PlaceholderMatter } from './PlaceholderMatter'

describe('PlaceholderMatter', () => {
  it('renders a mesh and rotates it on each frame', async () => {
    const renderer = await ReactThreeTestRenderer.create(<PlaceholderMatter />)
    const mesh = renderer.scene.children[0].instance as Mesh
    const initialRotation = mesh.rotation.x

    await renderer.advanceFrames(5, 1 / 60)

    expect(mesh.rotation.x).toBeGreaterThan(initialRotation)
  })
})
