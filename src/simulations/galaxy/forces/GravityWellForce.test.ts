import { describe, expect, it } from 'vitest'
import { createGalaxyBuffers } from '../GalaxyBuffers'
import { GravityWellForce } from './GravityWellForce'
import type { Vector3Tuple } from '../../../core/math/Vector3'

describe('GravityWellForce', () => {
  it('exposes the live target via a public getter', () => {
    const targetRef: { current: Vector3Tuple | null } = { current: null }
    const force = new GravityWellForce({ targetRef })
    expect(force.target).toBeNull()

    targetRef.current = [1, 2, 3]
    expect(force.target).toEqual([1, 2, 3])
  })

  it('does nothing when the target ref is null', () => {
    const buffers = createGalaxyBuffers(1)
    const force = new GravityWellForce({ targetRef: { current: null } })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('pulls a star within radius toward the target', () => {
    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([1, 0, 0])
    const force = new GravityWellForce({ targetRef: { current: [0, 0, 0] }, radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeLessThan(0)
  })

  it('ignores a star outside the radius entirely', () => {
    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([5, 0, 0])
    const force = new GravityWellForce({ targetRef: { current: [0, 0, 0] }, radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })
})
