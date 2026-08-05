import { describe, expect, it } from 'vitest'
import { GalaxySimulation } from './GalaxySimulation'
import type { Force } from '../../engine/forces/Force'
import type { GalaxyBuffers } from './GalaxyBuffers'

const context = { elapsedSeconds: 0, fixedDeltaSeconds: 1 / 60, frame: 0 }

function createRecordingForce(id: string): Force<GalaxyBuffers> & { calls: number } {
  return {
    id,
    enabled: true,
    calls: 0,
    apply() {
      this.calls += 1
    },
  }
}

describe('GalaxySimulation', () => {
  it('allocates buffers matching the configured count on init', () => {
    const sim = new GalaxySimulation({ config: { count: 50 } })
    sim.init()
    expect(sim.buffers.count).toBe(50)
    expect(sim.buffers.positions).toHaveLength(150)
  })

  it('generates a spiral distribution within maxRadius on init', () => {
    const sim = new GalaxySimulation({
      config: { count: 100, shape: { ...defaultShape(), maxRadius: 3 } },
    })
    sim.init()
    for (let i = 0; i < sim.buffers.count; i++) {
      const x = sim.buffers.positions[i * 3]
      const y = sim.buffers.positions[i * 3 + 1]
      expect(Math.hypot(x, y)).toBeLessThan(3)
    }
  })

  it('defaults to just the always-on GalacticRotationForce when no forces are given', () => {
    const sim = new GalaxySimulation({ config: { count: 5 } })
    sim.init()
    expect(sim.getForce('galactic-rotation')).toBeDefined()
  })

  it('calls apply on every enabled force each step', () => {
    const a = createRecordingForce('a')
    const b = createRecordingForce('b')
    const sim = new GalaxySimulation({ config: { count: 5 }, forces: [a, b] })
    sim.init()

    sim.step(1 / 60, context)

    expect(a.calls).toBe(1)
    expect(b.calls).toBe(1)
  })

  it('skips disabled forces', () => {
    const disabled = createRecordingForce('disabled')
    disabled.enabled = false
    const sim = new GalaxySimulation({ config: { count: 5 }, forces: [disabled] })
    sim.init()

    sim.step(1 / 60, context)

    expect(disabled.calls).toBe(0)
  })

  it('respawns a star that drifts beyond escapeRadius, recycling it back into the disk', () => {
    // shape.maxRadius is set below escapeRadius deliberately: writeSpiralStar
    // samples a fresh radius from shape.maxRadius, not from escapeRadius, so
    // asserting against escapeRadius directly would be flaky whenever the two
    // don't agree (a respawned star can legitimately land anywhere up to
    // shape.maxRadius) — this was a real, if rare, flake before this fix,
    // caught by re-running the suite, not a bug in GalaxySimulation itself.
    const escapeRadius = 2
    const sim = new GalaxySimulation({
      config: { count: 1, escapeRadius, shape: { ...defaultShape(), maxRadius: 1 } },
      forces: [], // no forces at all -> integration alone won't move it back
    })
    sim.init()
    sim.buffers.positions[0] = 100 // already far outside escapeRadius
    sim.buffers.positions[1] = 0

    sim.step(1 / 60, context)

    const x = sim.buffers.positions[0]
    const y = sim.buffers.positions[1]
    expect(Math.hypot(x, y)).toBeLessThan(escapeRadius)
  })

  it('leaves a star within escapeRadius untouched by the respawn check', () => {
    const sim = new GalaxySimulation({ config: { count: 1, escapeRadius: 10 }, forces: [] })
    sim.init()
    sim.buffers.positions[0] = 1
    sim.buffers.positions[1] = 0
    sim.buffers.velocities.fill(0)

    sim.step(1 / 60, context)

    // No forces, no velocity: position should be unchanged (not respawned).
    expect(sim.buffers.positions[0]).toBe(1)
    expect(sim.buffers.positions[1]).toBe(0)
  })

  it('reallocates buffers when updateConfig changes star count', () => {
    const sim = new GalaxySimulation({ config: { count: 10 } })
    sim.init()
    sim.updateConfig({ count: 25 })
    expect(sim.buffers.count).toBe(25)
    expect(sim.buffers.positions).toHaveLength(75)
  })

  it('does not reallocate buffers when updateConfig only changes escapeRadius', () => {
    const sim = new GalaxySimulation({ config: { count: 10 } })
    sim.init()
    const originalBuffers = sim.buffers
    sim.updateConfig({ escapeRadius: 999 })
    expect(sim.buffers).toBe(originalBuffers)
  })

  it('adds and removes forces at runtime', () => {
    const sim = new GalaxySimulation({ config: { count: 5 }, forces: [] })
    const force = createRecordingForce('extra')
    sim.addForce(force)
    expect(sim.getForce('extra')).toBe(force)

    sim.removeForce('extra')
    expect(sim.getForce('extra')).toBeUndefined()
  })

  it('reset re-generates the spiral distribution', () => {
    const sim = new GalaxySimulation({ config: { count: 5 } })
    sim.init()
    sim.buffers.positions[0] = 999
    sim.reset()
    expect(sim.buffers.positions[0]).not.toBe(999)
  })

  it('reports backend: cpu via getDebugSummary, alongside particleCount', () => {
    const sim = new GalaxySimulation({ config: { count: 42 } })
    expect(sim.getDebugSummary()).toEqual({ particleCount: 42, backend: 'cpu' })
  })
})

function defaultShape() {
  return {
    armCount: 2,
    windingFactor: 0.6,
    scaleLength: 1.2,
    maxRadius: 4,
    coreRadius: 0.6,
    diskThickness: 0.06,
    armScatter: 0.35,
    rotationSpeed: 1.6,
  }
}
