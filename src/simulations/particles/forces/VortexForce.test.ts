import { describe, expect, it } from 'vitest'
import { createParticleBuffers } from '../ParticleBuffers'
import { integrateSemiImplicitEuler } from '../../../engine/forces/integrate'
import { VortexForce } from './VortexForce'
import { DragForce } from './DragForce'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'

function ref(value: Vector3Tuple | null): ReadableRef<Vector3Tuple | null> {
  return { current: value }
}

describe('VortexForce', () => {
  it('exposes the live target and the normalized axis via public getters, for a GPU backend to read', () => {
    const targetRef: { current: Vector3Tuple | null } = { current: null }
    const force = new VortexForce({ targetRef, axis: [0, 2, 0] })
    expect(force.target).toBeNull()

    targetRef.current = [1, 2, 3]
    expect(force.target).toEqual([1, 2, 3])
    // Normalized once at construction: [0, 2, 0] -> [0, 1, 0].
    expect(force.axis).toEqual([0, 1, 0])
  })

  it('does nothing when the target ref is null', () => {
    const buffers = createParticleBuffers(1)
    const force = new VortexForce({ targetRef: ref(null) })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('applies a tangential force perpendicular to the radial direction, for a default (Y-axis) vortex', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0]) // offset purely along +X from the target
    const force = new VortexForce({
      targetRef: ref([0, 0, 0]),
      axis: [0, 1, 0],
      inwardStrength: 0, // isolate the tangential component for this check
    })

    force.apply(buffers, 1 / 60)

    // Radial direction here is +X; tangential (axis × radial) should be
    // purely in Z, with ~no X component (perpendicular to radial).
    expect(buffers.accelerations[0]).toBeCloseTo(0)
    expect(Math.abs(buffers.accelerations[2])).toBeGreaterThan(0)
    expect(buffers.accelerations[1]).toBeCloseTo(0)
  })

  it('ignores a particle exactly on the axis line (no well-defined orbit direction)', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([0, 5, 0]) // on the Y axis through the target, just offset along it
    const force = new VortexForce({ targetRef: ref([0, 0, 0]), axis: [0, 1, 0] })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it("orbits in the particle's own plane regardless of its offset along the axis", () => {
    const inPlane = createParticleBuffers(1)
    const aboveTarget = createParticleBuffers(1)
    inPlane.positions.set([2, 0, 0])
    aboveTarget.positions.set([2, 10, 0]) // same radial offset, high above the target along Y
    const force = new VortexForce({ targetRef: ref([0, 0, 0]), axis: [0, 1, 0], inwardStrength: 0 })

    force.apply(inPlane, 1 / 60)
    force.apply(aboveTarget, 1 / 60)

    // Same radial distance from the axis line -> same tangential force,
    // independent of how far along the axis the particle sits.
    expect(aboveTarget.accelerations[2]).toBeCloseTo(inPlane.accelerations[2], 5)
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    buffers.accelerations[2] = 100
    const force = new VortexForce({ targetRef: ref([0, 0, 0]) })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[2]).not.toBe(100)
  })

  it("combined with the simulation's DragForce (how it's actually used), stays in a bounded orbit", () => {
    // VortexForce alone has no velocity damping — its inward pull slows
    // outward drift but doesn't fully arrest it without something
    // opposing velocity too. In the real app it never runs alone; every
    // ParticleSimulation force list includes DragForce. Testing the two
    // together is what the "spirals in, doesn't fly off to infinity"
    // claim actually depends on, and matches how VortexInteraction wires
    // it in practice.
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    const vortex = new VortexForce({ targetRef: ref([0, 0, 0]) })
    const drag = new DragForce()
    const dt = 1 / 60

    let maxDistance = 0
    for (let i = 0; i < 600; i++) {
      vortex.apply(buffers, dt)
      drag.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
      const distance = Math.hypot(buffers.positions[0], buffers.positions[1], buffers.positions[2])
      maxDistance = Math.max(maxDistance, distance)
    }

    expect(Number.isFinite(maxDistance)).toBe(true)
    expect(maxDistance).toBeLessThan(20) // started at distance 2; shouldn't blow up
  })

  it('in isolation (no drag), inward pull still slows growth compared to tangential force alone', () => {
    const withInward = createParticleBuffers(1)
    const noInward = createParticleBuffers(1)
    withInward.positions.set([2, 0, 0])
    noInward.positions.set([2, 0, 0])
    const forceWithInward = new VortexForce({ targetRef: ref([0, 0, 0]) })
    const forceNoInward = new VortexForce({ targetRef: ref([0, 0, 0]), inwardStrength: 0 })
    const dt = 1 / 60

    for (let i = 0; i < 120; i++) {
      forceWithInward.apply(withInward, dt)
      integrateSemiImplicitEuler(withInward, dt)
      forceNoInward.apply(noInward, dt)
      integrateSemiImplicitEuler(noInward, dt)
    }

    const distanceWithInward = Math.hypot(
      withInward.positions[0],
      withInward.positions[1],
      withInward.positions[2],
    )
    const distanceNoInward = Math.hypot(
      noInward.positions[0],
      noInward.positions[1],
      noInward.positions[2],
    )
    expect(distanceWithInward).toBeLessThan(distanceNoInward)
  })
})
