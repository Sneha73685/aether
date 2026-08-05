import { describe, expect, it } from 'vitest'
import { createGalaxyBuffers } from '../GalaxyBuffers'
import { DensityWaveForce } from './DensityWaveForce'

describe('DensityWaveForce', () => {
  it('does nothing before being triggered', () => {
    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([1, 0, 0])
    const force = new DensityWaveForce()

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
    expect(force.isActive).toBe(false)
  })

  it('barely affects a star far ahead of the wave front right after triggering', () => {
    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([3, 0, 0]) // far from origin
    const force = new DensityWaveForce({ waveSpeed: 3, waveWidth: 0.4 })
    force.trigger([0, 0, 0])

    force.apply(buffers, 1 / 60) // front has barely moved from radius 0

    // The Gaussian gate should suppress most of the push this far ahead
    // of a front that's only just started expanding.
    expect(Math.abs(buffers.accelerations[0])).toBeLessThan(0.5)
  })

  it('pushes a star strongly once the wave front reaches it', () => {
    const buffers = createGalaxyBuffers(1)
    const force = new DensityWaveForce({ waveSpeed: 3, waveWidth: 0.4, durationSeconds: 2 })
    force.trigger([0, 0, 0])
    buffers.positions.set([1, 0, 0]) // front reaches radius 1 at t = 1/3s

    const dt = 1 / 3
    force.apply(buffers, dt) // one big step landing the front right at the star

    expect(buffers.accelerations[0]).toBeGreaterThan(0) // pushed outward, away from origin
  })

  it('also bumps stars near the front upward out of the disk plane', () => {
    const buffers = createGalaxyBuffers(1)
    const force = new DensityWaveForce({ waveSpeed: 3, waveWidth: 0.4, durationSeconds: 2 })
    force.trigger([0, 0, 0])
    buffers.positions.set([1, 0, 0])

    force.apply(buffers, 1 / 3)

    expect(buffers.accelerations[2]).toBeGreaterThan(0)
  })

  it('decays and eventually goes inactive after durationSeconds', () => {
    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([0, 0, 0])
    const force = new DensityWaveForce({ durationSeconds: 0.5 })
    force.trigger([0, 0, 0])

    force.apply(buffers, 0.6) // past the duration in one step

    expect(force.isActive).toBe(false)
  })

  it('re-triggering mid-decay restarts the wave at a new origin', () => {
    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([1, 0, 0])
    const force = new DensityWaveForce({ durationSeconds: 2, waveSpeed: 3, waveWidth: 0.4 })

    force.trigger([0, 0, 0])
    force.apply(buffers, 0.3)

    force.trigger([1, 0, 0]) // re-origin right at the star -> immediate strong push
    buffers.accelerations.fill(0)
    force.apply(buffers, 1 / 60)

    expect(force.isActive).toBe(true)
    expect(Math.abs(buffers.accelerations[0]) + Math.abs(buffers.accelerations[2])).toBeGreaterThan(
      0,
    )
  })

  it('stays finite for a star exactly at the wave origin', () => {
    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([0, 0, 0])
    const force = new DensityWaveForce()
    force.trigger([0, 0, 0])

    force.apply(buffers, 1 / 60)

    expect(Number.isFinite(buffers.accelerations[0])).toBe(true)
    expect(Number.isFinite(buffers.accelerations[2])).toBe(true)
  })
})
