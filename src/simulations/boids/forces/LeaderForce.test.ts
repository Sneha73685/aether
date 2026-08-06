import { describe, expect, it } from 'vitest'
import { createBoidsBuffers } from '../BoidsBuffers'
import { integrateSemiImplicitEuler } from '../../../engine/forces/integrate'
import { LeaderForce } from './LeaderForce'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'

function ref(value: Vector3Tuple | null): ReadableRef<Vector3Tuple | null> {
  return { current: value }
}

describe('LeaderForce', () => {
  it('exposes the live target via a public getter', () => {
    const targetRef: { current: Vector3Tuple | null } = { current: null }
    const force = new LeaderForce({ targetRef })
    expect(force.target).toBeNull()
    targetRef.current = [1, 2, 3]
    expect(force.target).toEqual([1, 2, 3])
  })

  it('does nothing when the target ref is null', () => {
    const buffers = createBoidsBuffers(1)
    const force = new LeaderForce({ targetRef: ref(null) })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('accelerates a stationary boid toward the leader', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([0, 0, 0])
    const force = new LeaderForce({ targetRef: ref([10, 0, 0]), strength: 2, damping: 1 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(0)
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createBoidsBuffers(1)
    buffers.accelerations[0] = 100
    const force = new LeaderForce({ targetRef: ref([10, 0, 0]), strength: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(100)
  })

  it('is meaningfully gentler than particles-style Attract at unit distance, so flocking still dominates', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([-1, 0, 0])
    const force = new LeaderForce({ targetRef: ref([0, 0, 0]) }) // default strength
    force.apply(buffers, 1 / 60)

    // AttractorForce's default strength is 6; LeaderForce should pull
    // noticeably less hard so a flock's own local rules aren't overridden.
    expect(buffers.accelerations[0]).toBeLessThan(6)
  })

  it('settles near the leader over time without diverging', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([-3, 0, 0])
    const force = new LeaderForce({ targetRef: ref([0, 0, 0]) })
    const dt = 1 / 60

    for (let i = 0; i < 600; i++) {
      force.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
    }

    expect(buffers.positions[0]).toBeCloseTo(0, 0)
    expect(Number.isFinite(buffers.positions[0])).toBe(true)
  })

  it('pulls a boid near the leader much more strongly than one several radii away', () => {
    const near = createBoidsBuffers(1)
    const far = createBoidsBuffers(1)
    near.positions.set([1, 0, 0])
    far.positions.set([10, 0, 0])
    const forceNear = new LeaderForce({ targetRef: ref([0, 0, 0]), radius: 2.5 })
    const forceFar = new LeaderForce({ targetRef: ref([0, 0, 0]), radius: 2.5 })

    forceNear.apply(near, 1 / 60)
    forceFar.apply(far, 1 / 60)

    const nearMagnitude = Math.abs(near.accelerations[0])
    const farMagnitude = Math.abs(far.accelerations[0])
    expect(farMagnitude).toBeGreaterThan(0)
    expect(nearMagnitude).toBeGreaterThan(farMagnitude * 10)
  })
})
