import { describe, expect, it } from 'vitest'
import { createParticleBuffers } from '../ParticleBuffers'
import { FocusedForce } from './FocusedForce'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'

function ref(value: Vector3Tuple | null): ReadableRef<Vector3Tuple | null> {
  return { current: value }
}

describe('FocusedForce', () => {
  it('exposes the live origin and direction via public getters, for a GPU backend to read', () => {
    const originRef: { current: Vector3Tuple | null } = { current: null }
    const directionRef: { current: Vector3Tuple | null } = { current: null }
    const force = new FocusedForce({ originRef, directionRef })
    expect(force.origin).toBeNull()
    expect(force.direction).toBeNull()

    originRef.current = [1, 2, 3]
    directionRef.current = [1, 0, 0]
    expect(force.origin).toEqual([1, 2, 3])
    expect(force.direction).toEqual([1, 0, 0])
  })

  it('does nothing when origin or direction is null', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([1, 0, 0])
    const force = new FocusedForce({ originRef: ref(null), directionRef: ref([1, 0, 0]) })
    force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('pushes a particle on-axis, ahead of the origin, along the aim direction', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0]) // ahead of the origin along +X
    const force = new FocusedForce({
      originRef: ref([0, 0, 0]),
      directionRef: ref([1, 0, 0]),
    })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(0)
    expect(buffers.accelerations[1]).toBeCloseTo(0)
    expect(buffers.accelerations[2]).toBeCloseTo(0)
  })

  it('ignores a particle behind the origin (negative projection)', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([-2, 0, 0]) // behind the origin relative to +X aim
    const force = new FocusedForce({
      originRef: ref([0, 0, 0]),
      directionRef: ref([1, 0, 0]),
    })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('ignores a particle beyond maxRange even directly on-axis', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([100, 0, 0])
    const force = new FocusedForce({
      originRef: ref([0, 0, 0]),
      directionRef: ref([1, 0, 0]),
      maxRange: 6,
    })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('pushes harder on particles closer to the beam axis than ones farther off it', () => {
    const onAxis = createParticleBuffers(1)
    const offAxis = createParticleBuffers(1)
    onAxis.positions.set([2, 0, 0])
    offAxis.positions.set([2, 3, 0]) // same distance along the beam, well off to the side
    const force = new FocusedForce({
      originRef: ref([0, 0, 0]),
      directionRef: ref([1, 0, 0]),
      coneWidth: 0.5,
    })

    force.apply(onAxis, 1 / 60)
    force.apply(offAxis, 1 / 60)

    expect(Math.abs(onAxis.accelerations[0])).toBeGreaterThan(Math.abs(offAxis.accelerations[0]))
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    buffers.accelerations[0] = 100
    const force = new FocusedForce({ originRef: ref([0, 0, 0]), directionRef: ref([1, 0, 0]) })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(100)
  })
})
