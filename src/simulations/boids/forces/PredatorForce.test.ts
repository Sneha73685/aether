import { describe, expect, it } from 'vitest'
import { createBoidsBuffers } from '../BoidsBuffers'
import { PredatorForce } from './PredatorForce'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'

function ref(value: Vector3Tuple | null): ReadableRef<Vector3Tuple | null> {
  return { current: value }
}

describe('PredatorForce', () => {
  it('exposes the live target via a public getter', () => {
    const targetRef: { current: Vector3Tuple | null } = { current: null }
    const force = new PredatorForce({ targetRef })
    expect(force.target).toBeNull()
    targetRef.current = [1, 2, 3]
    expect(force.target).toEqual([1, 2, 3])
  })

  it('does nothing when the target ref is null', () => {
    const buffers = createBoidsBuffers(1)
    const force = new PredatorForce({ targetRef: ref(null) })
    force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('pushes a boid within radius away from the target', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([1, 0, 0])
    const force = new PredatorForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(0) // pushed toward +x, away from target
  })

  it('ignores a boid outside the radius entirely', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([10, 0, 0])
    const force = new PredatorForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('softens toward the edge of the radius instead of a hard cutoff', () => {
    const nearCenter = createBoidsBuffers(1)
    const nearEdge = createBoidsBuffers(1)
    nearCenter.positions.set([0.2, 0, 0])
    nearEdge.positions.set([1.9, 0, 0])
    const forceNearCenter = new PredatorForce({ targetRef: ref([0, 0, 0]), radius: 2 })
    const forceNearEdge = new PredatorForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    forceNearCenter.apply(nearCenter, 1 / 60)
    forceNearEdge.apply(nearEdge, 1 / 60)

    expect(Math.abs(nearEdge.accelerations[0])).toBeLessThan(Math.abs(nearCenter.accelerations[0]))
  })

  it('stays finite for a boid exactly at the target position', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([0, 0, 0])
    const force = new PredatorForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    force.apply(buffers, 1 / 60)

    for (let axis = 0; axis < 3; axis++) {
      expect(Number.isFinite(buffers.accelerations[axis])).toBe(true)
    }
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([1, 0, 0])
    buffers.accelerations[0] = 100
    const force = new PredatorForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).not.toBe(100)
  })
})
