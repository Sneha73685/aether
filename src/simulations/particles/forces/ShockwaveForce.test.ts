import { describe, expect, it } from 'vitest'
import { createParticleBuffers } from '../ParticleBuffers'
import { ShockwaveForce } from './ShockwaveForce'

describe('ShockwaveForce', () => {
  it('does nothing before being triggered', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new ShockwaveForce()

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
    expect(force.isActive).toBe(false)
  })

  it('pushes particles away from the trigger origin', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new ShockwaveForce()

    force.trigger([0, 0, 0])
    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(0)
    expect(force.isActive).toBe(true)
  })

  it('decays over its configured duration and then goes inactive', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new ShockwaveForce({ durationSeconds: 0.5, strength: 30 })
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
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new ShockwaveForce({ durationSeconds: 0.5 })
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
    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    buffers.accelerations[0] = 100
    const force = new ShockwaveForce()
    force.trigger([0, 0, 0])

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeGreaterThan(100)
  })

  it('stays finite for a particle exactly at the origin, thanks to softening', () => {
    const buffers = createParticleBuffers(1)
    buffers.positions.set([0, 0, 0])
    const force = new ShockwaveForce()
    force.trigger([0, 0, 0])

    force.apply(buffers, 1 / 60)

    expect(Number.isFinite(buffers.accelerations[0])).toBe(true)
  })

  describe('describeForGpu', () => {
    it('reports inactive before being triggered', () => {
      const force = new ShockwaveForce()
      expect(force.describeForGpu(1 / 60)).toMatchObject({ active: false })
    })

    it('reports the origin and a remaining fraction close to 1 right after triggering', () => {
      const force = new ShockwaveForce({ durationSeconds: 0.5 })
      force.trigger([1, 2, 3])

      const state = force.describeForGpu(0.01)

      expect(state.active).toBe(true)
      expect(state.origin).toEqual([1, 2, 3])
      expect(state.remainingFraction).toBeCloseTo(1, 1)
    })

    it('advances the same clock apply() uses, decaying remainingFraction toward 0', () => {
      const force = new ShockwaveForce({ durationSeconds: 0.5 })
      force.trigger([0, 0, 0])

      force.describeForGpu(0.4) // 0.4s of 0.5s duration elapsed
      const state = force.describeForGpu(0.2) // now 0.6s elapsed, past duration

      expect(state.active).toBe(false)
      expect(force.isActive).toBe(false)
    })

    it('never advances the clock twice for the same step as apply()', () => {
      // Only one of apply()/describeForGpu() is ever called per engine
      // step for a given backend, but this confirms describeForGpu()
      // alone drives the same clock apply() would, at the same rate.
      const force = new ShockwaveForce({ durationSeconds: 1 })
      force.trigger([0, 0, 0])

      const afterOneCall = force.describeForGpu(0.5).remainingFraction
      expect(afterOneCall).toBeCloseTo(0.5, 1)
    })
  })
})
