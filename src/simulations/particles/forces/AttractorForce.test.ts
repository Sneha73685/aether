import { describe, expect, it } from 'vitest'
import { createParticleBuffers } from '../ParticleBuffers'
import { integrateSemiImplicitEuler } from '../../../engine/forces/integrate'
import { AttractorForce } from './AttractorForce'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'

function ref(value: Vector3Tuple | null): ReadableRef<Vector3Tuple | null> {
  return { current: value }
}

describe('AttractorForce', () => {
  it('exposes the live target via a public getter, for a GPU backend to read', () => {
    const targetRef: { current: Vector3Tuple | null } = { current: null }
    const force = new AttractorForce({ targetRef })
    expect(force.target).toBeNull()

    targetRef.current = [1, 2, 3]
    expect(force.target).toEqual([1, 2, 3])
  })

  it('does nothing when the target ref is null', () => {
    const buffers = createParticleBuffers(1)
    const force = new AttractorForce({ targetRef: ref(null) })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('accelerates a stationary particle toward the target', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([0, 0, 0])
    const force = new AttractorForce({ targetRef: ref([10, 0, 0]), strength: 4, damping: 1 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(0)
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createParticleBuffers(1)
    buffers.accelerations[0] = 100
    const force = new AttractorForce({ targetRef: ref([10, 0, 0]), strength: 4 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(100)
  })

  it('opposes velocity via the damping term, even exactly at the target', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([5, 0, 0])
    buffers.velocities.set([10, 0, 0]) // moving fast, exactly at the target
    const force = new AttractorForce({ targetRef: ref([5, 0, 0]), strength: 4, damping: 1 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeLessThan(0)
  })

  it('critically damped (default) approaches the target without overshooting', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([-10, 0, 0])
    const target: Vector3Tuple = [0, 0, 0]
    const force = new AttractorForce({ targetRef: ref(target) })
    const dt = 1 / 60

    let maxPosition = -Infinity
    for (let i = 0; i < 300; i++) {
      force.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
      maxPosition = Math.max(maxPosition, buffers.positions[0])
    }

    // Should approach 0 from below and never cross meaningfully past it.
    expect(maxPosition).toBeLessThanOrEqual(0.05)
    expect(buffers.positions[0]).toBeCloseTo(0, 1)
  })

  it('an underdamped configuration visibly overshoots, for contrast', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([-10, 0, 0])
    const force = new AttractorForce({ targetRef: ref([0, 0, 0]), strength: 8, damping: 0.05 })
    const dt = 1 / 60

    let maxPosition = -Infinity
    for (let i = 0; i < 300; i++) {
      force.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
      maxPosition = Math.max(maxPosition, buffers.positions[0])
    }

    expect(maxPosition).toBeGreaterThan(1)
  })
})
