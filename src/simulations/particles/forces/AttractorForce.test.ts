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

  it('a critically damped configuration approaches the target without overshooting', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([-10, 0, 0])
    const target: Vector3Tuple = [0, 0, 0]
    // radius wide relative to the travel distance so the locality envelope
    // (tested separately below) stays close to 1 throughout, isolating pure
    // damping behavior from the falloff-with-distance behavior.
    const force = new AttractorForce({ targetRef: ref(target), damping: 1, radius: 50 })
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
    const force = new AttractorForce({
      targetRef: ref([0, 0, 0]),
      strength: 8,
      damping: 0.05,
      radius: 50,
    })
    const dt = 1 / 60

    let maxPosition = -Infinity
    for (let i = 0; i < 300; i++) {
      force.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
      maxPosition = Math.max(maxPosition, buffers.positions[0])
    }

    expect(maxPosition).toBeGreaterThan(1)
  })

  it('the default (gently underdamped) configuration visibly overshoots before settling back, reading as organic rather than a rigid snap', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([-2, 0, 0])
    // radius wide relative to the travel distance, same isolation reasoning
    // as the critically damped test above.
    const force = new AttractorForce({ targetRef: ref([0, 0, 0]), radius: 50 })
    const dt = 1 / 60

    let maxPosition = -Infinity
    for (let i = 0; i < 300; i++) {
      force.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
      maxPosition = Math.max(maxPosition, buffers.positions[0])
    }

    // Crosses visibly past the target before settling back near it — the
    // default damping (~0.6) is deliberately not critical.
    expect(maxPosition).toBeGreaterThan(0.05)
    expect(buffers.positions[0]).toBeCloseTo(0, 1)
  })

  it('pulls a particle near the target much more strongly than one several radii away', () => {
    const near = createParticleBuffers(1)
    const far = createParticleBuffers(1)
    near.positions.set([1, 0, 0])
    far.positions.set([12, 0, 0])
    const forceNear = new AttractorForce({ targetRef: ref([0, 0, 0]), radius: 3 })
    const forceFar = new AttractorForce({ targetRef: ref([0, 0, 0]), radius: 3 })

    forceNear.apply(near, 1 / 60)
    forceFar.apply(far, 1 / 60)

    const nearMagnitude = Math.abs(near.accelerations[0])
    const farMagnitude = Math.abs(far.accelerations[0])

    // Locality is the point of the radius/Gaussian envelope: a particle a
    // few radii out should feel only a faint trace of what a nearby one
    // feels, not the same (or, as an unbounded spring would produce,
    // *larger*) pull.
    expect(farMagnitude).toBeGreaterThan(0) // never a hard cutoff to exactly zero
    expect(nearMagnitude).toBeGreaterThan(farMagnitude * 10)
  })

  it('influence fades smoothly with distance — never a hard boundary where it switches off', () => {
    const distances = [0.5, 1, 2, 4, 8, 16]
    const magnitudes = distances.map((distance) => {
      const buffers = createParticleBuffers(1)
      buffers.positions.set([distance, 0, 0])
      const force = new AttractorForce({ targetRef: ref([0, 0, 0]), radius: 3 })
      force.apply(buffers, 1 / 60)
      return Math.abs(buffers.accelerations[0])
    })

    // Far beyond the radius, the pull is a tiny fraction of what it is a
    // couple of radii out, but — unlike GrabForce's hard cutoff — never
    // exactly zero.
    const farMagnitude = magnitudes[magnitudes.length - 1]
    expect(farMagnitude).toBeGreaterThan(0)
    expect(farMagnitude).toBeLessThan(magnitudes[1] * 0.05)
  })
})
