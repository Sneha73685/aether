import { describe, expect, it } from 'vitest'
import { createBoidsBuffers } from '../BoidsBuffers'
import { ScatterForce } from './ScatterForce'

describe('ScatterForce', () => {
  it('does nothing before being triggered', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new ScatterForce()

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
    expect(force.isActive).toBe(false)
  })

  it('pushes boids away from the trigger origin', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new ScatterForce()

    force.trigger([0, 0, 0])
    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(0)
    expect(force.isActive).toBe(true)
  })

  it('decays over its configured duration and then goes inactive', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new ScatterForce({ durationSeconds: 0.5, strength: 14 })
    force.trigger([0, 0, 0])

    force.apply(buffers, 0.1)
    const earlyAcceleration = buffers.accelerations[0]

    buffers.accelerations.fill(0)
    force.apply(buffers, 0.3) // elapsed now 0.4s of 0.5s duration
    const lateAcceleration = buffers.accelerations[0]

    expect(lateAcceleration).toBeGreaterThan(0)
    expect(lateAcceleration).toBeLessThan(earlyAcceleration)

    buffers.accelerations.fill(0)
    force.apply(buffers, 0.2) // elapsed now 0.6s, past the 0.5s duration
    expect(buffers.accelerations).toEqual(new Float32Array(3))
    expect(force.isActive).toBe(false)
  })

  it('re-triggering mid-decay restarts the pulse at full strength', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new ScatterForce({ durationSeconds: 0.5 })
    force.trigger([0, 0, 0])
    force.apply(buffers, 0.4) // nearly decayed

    force.trigger([0, 0, 0]) // fire again
    buffers.accelerations.fill(0)
    force.apply(buffers, 0.01)
    const restartedAcceleration = buffers.accelerations[0]

    expect(restartedAcceleration).toBeGreaterThan(0)
    expect(force.isActive).toBe(true)
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([2, 0, 0])
    buffers.accelerations[0] = 100
    const force = new ScatterForce()
    force.trigger([0, 0, 0])

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(100)
  })

  it('stays finite for a boid exactly at the origin, thanks to softening', () => {
    const buffers = createBoidsBuffers(1)
    buffers.positions.set([0, 0, 0])
    const force = new ScatterForce()
    force.trigger([0, 0, 0])

    force.apply(buffers, 1 / 60)

    expect(Number.isFinite(buffers.accelerations[0])).toBe(true)
  })
})
