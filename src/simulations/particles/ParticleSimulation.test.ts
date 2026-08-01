import { describe, expect, it } from 'vitest'
import { ParticleSimulation } from './ParticleSimulation'
import type { Force } from '../../engine/forces/Force'
import type { ParticleBuffers } from './ParticleBuffers'

const context = { elapsedSeconds: 0, fixedDeltaSeconds: 1 / 60, frame: 0 }

function createRecordingForce(id: string): Force<ParticleBuffers> & { calls: number } {
  return {
    id,
    enabled: true,
    calls: 0,
    apply() {
      this.calls += 1
    },
  }
}

describe('ParticleSimulation', () => {
  it('allocates buffers matching the configured count on init', () => {
    const sim = new ParticleSimulation({ config: { count: 50 } })
    sim.init()
    expect(sim.buffers.count).toBe(50)
    expect(sim.buffers.positions).toHaveLength(150)
  })

  it('scatters particles within the configured bounds on init', () => {
    const halfExtent = 2
    const sim = new ParticleSimulation({
      config: { count: 100, bounds: { halfExtent, floorY: -3 } },
    })
    sim.init()
    for (let i = 0; i < sim.buffers.count; i++) {
      expect(Math.abs(sim.buffers.positions[i * 3])).toBeLessThanOrEqual(halfExtent)
      expect(Math.abs(sim.buffers.positions[i * 3 + 2])).toBeLessThanOrEqual(halfExtent)
    }
  })

  it('calls apply on every enabled force each step', () => {
    const a = createRecordingForce('a')
    const b = createRecordingForce('b')
    const sim = new ParticleSimulation({ config: { count: 5 }, forces: [a, b] })
    sim.init()

    sim.step(1 / 60, context)

    expect(a.calls).toBe(1)
    expect(b.calls).toBe(1)
  })

  it('skips disabled forces', () => {
    const disabled = createRecordingForce('disabled')
    disabled.enabled = false
    const sim = new ParticleSimulation({ config: { count: 5 }, forces: [disabled] })
    sim.init()

    sim.step(1 / 60, context)

    expect(disabled.calls).toBe(0)
  })

  it('moves particles under a constant downward force over time', () => {
    const gravity = createRecordingForce('gravity')
    gravity.apply = (buffers) => {
      for (let i = 0; i < buffers.count; i++) {
        buffers.accelerations[i * 3 + 1] -= 10
      }
    }
    const sim = new ParticleSimulation({
      config: { count: 1, bounds: { halfExtent: 4, floorY: -1000 } }, // floor far away, no respawn
      forces: [gravity],
    })
    sim.init()
    sim.buffers.positions[1] = 0 // pin the single particle's starting height

    const startY = sim.buffers.positions[1]
    for (let i = 0; i < 30; i++) {
      sim.step(1 / 60, context)
    }

    expect(sim.buffers.positions[1]).toBeLessThan(startY)
  })

  it('respawns particles that fall below the floor', () => {
    const sim = new ParticleSimulation({
      config: { count: 1, bounds: { halfExtent: 4, floorY: -1 } },
      forces: [],
    })
    sim.init()
    sim.buffers.positions[1] = -2 // already below the floor
    sim.buffers.velocities[1] = -5

    sim.step(1 / 60, context)

    expect(sim.buffers.positions[1]).toBeGreaterThan(-1)
    expect(sim.buffers.velocities[1]).toBe(0)
  })

  it('reallocates buffers when updateConfig changes particle count', () => {
    const sim = new ParticleSimulation({ config: { count: 10 } })
    sim.init()
    sim.updateConfig({ count: 25 })
    expect(sim.buffers.count).toBe(25)
    expect(sim.buffers.positions).toHaveLength(75)
  })

  it('does not reallocate buffers when updateConfig only changes bounds', () => {
    const sim = new ParticleSimulation({ config: { count: 10 } })
    sim.init()
    const originalBuffers = sim.buffers
    sim.updateConfig({ bounds: { halfExtent: 1, floorY: -1 } })
    expect(sim.buffers).toBe(originalBuffers)
  })

  it('adds and removes forces at runtime', () => {
    const sim = new ParticleSimulation({ config: { count: 5 }, forces: [] })
    const force = createRecordingForce('extra')
    sim.addForce(force)
    expect(sim.getForce('extra')).toBe(force)

    sim.removeForce('extra')
    expect(sim.getForce('extra')).toBeUndefined()
  })

  it('reset re-scatters particles', () => {
    const sim = new ParticleSimulation({
      config: { count: 5, bounds: { halfExtent: 2, floorY: -3 } },
    })
    sim.init()
    sim.buffers.positions[0] = 999
    sim.reset()
    expect(sim.buffers.positions[0]).not.toBe(999)
  })
})
