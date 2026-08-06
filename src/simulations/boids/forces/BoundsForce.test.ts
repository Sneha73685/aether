import { describe, expect, it } from 'vitest'
import { createBoidsBuffers } from '../BoidsBuffers'
import { BoundsForce } from './BoundsForce'

describe('BoundsForce', () => {
  it('does nothing to a boid well inside the soft-start zone', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([0.5, 0, 0]) // well within boundaryRadius * 0.75
    const force = new BoundsForce({ boundaryRadius: 4 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('pulls a boid beyond the boundary back toward the origin', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([5, 0, 0])
    const force = new BoundsForce({ boundaryRadius: 4 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeLessThan(0)
  })

  it('softens toward the soft-start edge instead of an all-or-nothing snap', () => {
    const justInside = createBoidsBuffers(1)
    const justOutside = createBoidsBuffers(1)
    justInside.positions.set([2.9, 0, 0]) // just inside 0.75 * 4 = 3
    justOutside.positions.set([3.1, 0, 0]) // just outside
    const forceInside = new BoundsForce({ boundaryRadius: 4 })
    const forceOutside = new BoundsForce({ boundaryRadius: 4 })

    forceInside.apply(justInside, 1 / 60)
    forceOutside.apply(justOutside, 1 / 60)

    expect(justInside.accelerations[0]).toBe(0)
    expect(Math.abs(justOutside.accelerations[0])).toBeGreaterThan(0)
    expect(Math.abs(justOutside.accelerations[0])).toBeLessThan(0.1)
  })

  it('does not keep growing without bound far past the boundary', () => {
    const atBoundary = createBoidsBuffers(1)
    const farBeyond = createBoidsBuffers(1)
    atBoundary.positions.set([4, 0, 0])
    farBeyond.positions.set([40, 0, 0])
    const forceAt = new BoundsForce({ boundaryRadius: 4, strength: 2 })
    const forceFar = new BoundsForce({ boundaryRadius: 4, strength: 2 })

    forceAt.apply(atBoundary, 1 / 60)
    forceFar.apply(farBeyond, 1 / 60)

    // Both are at/beyond full envelope (1.0) -> same capped magnitude.
    expect(Math.abs(farBeyond.accelerations[0])).toBeCloseTo(
      Math.abs(atBoundary.accelerations[0]),
      5,
    )
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([5, 0, 0])
    buffers.accelerations[0] = 100
    const force = new BoundsForce({ boundaryRadius: 4 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).not.toBe(100)
  })
})
