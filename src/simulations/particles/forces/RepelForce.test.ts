import { describe, expect, it } from 'vitest'
import { createParticleBuffers } from '../ParticleBuffers'
import { RepelForce } from './RepelForce'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'

function ref(value: Vector3Tuple | null): ReadableRef<Vector3Tuple | null> {
  return { current: value }
}

describe('RepelForce', () => {
  it('exposes the live target via a public getter, for a GPU backend to read', () => {
    const targetRef: { current: Vector3Tuple | null } = { current: null }
    const force = new RepelForce({ targetRef })
    expect(force.target).toBeNull()

    targetRef.current = [1, 2, 3]
    expect(force.target).toEqual([1, 2, 3])
  })

  it('does nothing when the target ref is null', () => {
    const buffers = createParticleBuffers(1)
    const force = new RepelForce({ targetRef: ref(null) })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('pushes a particle directly away from the target', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new RepelForce({ targetRef: ref([0, 0, 0]) })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(0) // pushed toward +x, away from target
    expect(buffers.accelerations[1]).toBeCloseTo(0)
    expect(buffers.accelerations[2]).toBeCloseTo(0)
  })

  it('pushes harder on particles closer to the target (inverse-square, not spring-like)', () => {
    const near = createParticleBuffers(1)
    const far = createParticleBuffers(1)
    near.positions.set([1, 0, 0])
    far.positions.set([5, 0, 0])
    const force = new RepelForce({ targetRef: ref([0, 0, 0]) })

    force.apply(near, 1 / 60)
    force.apply(far, 1 / 60)

    expect(Math.abs(near.accelerations[0])).toBeGreaterThan(Math.abs(far.accelerations[0]))
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    buffers.accelerations[0] = 100
    const force = new RepelForce({ targetRef: ref([0, 0, 0]) })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(100)
  })

  it('stays finite for a particle exactly at the target, thanks to softening', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([0, 0, 0])
    const force = new RepelForce({ targetRef: ref([0, 0, 0]) })

    force.apply(buffers, 1 / 60)

    expect(Number.isFinite(buffers.accelerations[0])).toBe(true)
    expect(Number.isFinite(buffers.accelerations[1])).toBe(true)
    expect(Number.isFinite(buffers.accelerations[2])).toBe(true)
  })
})
