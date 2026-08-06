import { describe, expect, it } from 'vitest'
import { createParticleBuffers } from '../ParticleBuffers'
import { GrabForce } from './GrabForce'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'

function ref(value: Vector3Tuple | null): ReadableRef<Vector3Tuple | null> {
  return { current: value }
}

describe('GrabForce', () => {
  it('exposes the live target via a public getter, for a GPU backend to read', () => {
    const targetRef: { current: Vector3Tuple | null } = { current: null }
    const force = new GrabForce({ targetRef })
    expect(force.target).toBeNull()

    targetRef.current = [1, 2, 3]
    expect(force.target).toEqual([1, 2, 3])
  })

  it('does nothing when the target ref is null', () => {
    const buffers = createParticleBuffers(1)
    const force = new GrabForce({ targetRef: ref(null) })
    force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('pulls a particle within radius toward the target', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([1, 0, 0])
    const force = new GrabForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeLessThan(0) // pulled toward -x, toward target
  })

  it('ignores a particle outside the radius entirely', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([5, 0, 0])
    const force = new GrabForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([1, 0, 0])
    buffers.accelerations[0] = 100
    const force = new GrabForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).not.toBe(100)
  })

  it('opposes velocity via its damping term for a particle already at the target', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([0, 0, 0])
    buffers.velocities.set([10, 0, 0])
    const force = new GrabForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeLessThan(0)
  })

  it('softens toward the edge of the radius instead of pulling at full strength right up to a hard cutoff', () => {
    const nearCenter = createParticleBuffers(1)
    const nearEdge = createParticleBuffers(1)
    nearCenter.positions.set([0.1, 0, 0]) // well within the inner (full-strength) zone
    nearEdge.positions.set([1.9, 0, 0]) // just inside the radius=2 boundary
    const forceNearCenter = new GrabForce({ targetRef: ref([0, 0, 0]), radius: 2 })
    const forceNearEdge = new GrabForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    forceNearCenter.apply(nearCenter, 1 / 60)
    forceNearEdge.apply(nearEdge, 1 / 60)

    // A raw, ungated spring would pull the edge particle *harder* (larger
    // offset). The soft envelope should instead make it pull noticeably
    // weaker, since it's fading out toward the boundary.
    expect(Math.abs(nearEdge.accelerations[0])).toBeLessThan(Math.abs(nearCenter.accelerations[0]))
  })

  it('pulls at essentially zero right at the radius boundary, matching the hard cutoff just outside it', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([1.999, 0, 0]) // just inside radius=2
    const force = new GrabForce({ targetRef: ref([0, 0, 0]), radius: 2 })

    force.apply(buffers, 1 / 60)

    expect(Math.abs(buffers.accelerations[0])).toBeLessThan(0.05)
  })
})
