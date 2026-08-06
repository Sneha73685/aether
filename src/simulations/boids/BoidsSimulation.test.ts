import { describe, expect, it } from 'vitest'
import { BoidsSimulation } from './BoidsSimulation'
import type { Force } from '../../engine/forces/Force'
import type { BoidsBuffers } from './BoidsBuffers'

const context = { elapsedSeconds: 0, fixedDeltaSeconds: 1 / 60, frame: 0 }

function createRecordingForce(id: string): Force<BoidsBuffers> & { calls: number } {
  return {
    id,
    enabled: true,
    calls: 0,
    apply() {
      this.calls += 1
    },
  }
}

describe('BoidsSimulation', () => {
  it('allocates buffers matching the configured count on init', () => {
    const sim = new BoidsSimulation({ config: { count: 50 } })
    sim.init()
    expect(sim.buffers.count).toBe(50)
    expect(sim.buffers.positions).toHaveLength(150)
  })

  it('scatters every boid within bounds.radius on init', () => {
    const sim = new BoidsSimulation({ config: { count: 100, bounds: { radius: 3 } } })
    sim.init()
    for (let i = 0; i < sim.buffers.count; i++) {
      const offset = i * 3
      const x = sim.buffers.positions[offset]
      const y = sim.buffers.positions[offset + 1]
      const z = sim.buffers.positions[offset + 2]
      expect(Math.hypot(x, y, z)).toBeLessThanOrEqual(3)
    }
  })

  it('defaults to FlockingForce + BoundsForce when no forces are given', () => {
    const sim = new BoidsSimulation({ config: { count: 5 } })
    sim.init()
    expect(sim.getForce('flocking')).toBeDefined()
    expect(sim.getForce('bounds')).toBeDefined()
  })

  it('calls apply on every enabled force each step', () => {
    const a = createRecordingForce('a')
    const b = createRecordingForce('b')
    const sim = new BoidsSimulation({ config: { count: 5 }, forces: [a, b] })
    sim.init()

    sim.step(1 / 60, context)

    expect(a.calls).toBe(1)
    expect(b.calls).toBe(1)
  })

  it('skips disabled forces', () => {
    const disabled = createRecordingForce('disabled')
    disabled.enabled = false
    const sim = new BoidsSimulation({ config: { count: 5 }, forces: [disabled] })
    sim.init()

    sim.step(1 / 60, context)

    expect(disabled.calls).toBe(0)
  })

  it('clamps a stalled boid back up to the minimum speed after stepping', () => {
    const sim = new BoidsSimulation({
      config: { count: 1, speedLimits: { min: 0.5, max: 2.2 } },
      forces: [], // no forces at all -> velocity would otherwise stay exactly as set
    })
    sim.init()
    sim.buffers.velocities.set([0.01, 0, 0]) // far below min speed

    sim.step(1 / 60, context)

    const speed = Math.hypot(
      sim.buffers.velocities[0],
      sim.buffers.velocities[1],
      sim.buffers.velocities[2],
    )
    expect(speed).toBeCloseTo(0.5, 5)
  })

  it('clamps a too-fast boid back down to the maximum speed after stepping', () => {
    const sim = new BoidsSimulation({
      config: { count: 1, speedLimits: { min: 0.5, max: 2.2 } },
      forces: [],
    })
    sim.init()
    sim.buffers.velocities.set([100, 0, 0])

    sim.step(1 / 60, context)

    const speed = Math.hypot(
      sim.buffers.velocities[0],
      sim.buffers.velocities[1],
      sim.buffers.velocities[2],
    )
    expect(speed).toBeCloseTo(2.2, 5)
  })

  it('leaves a boid within the speed limits unchanged by the clamp', () => {
    const sim = new BoidsSimulation({
      config: { count: 1, speedLimits: { min: 0.5, max: 2.2 } },
      forces: [],
    })
    sim.init()
    sim.buffers.velocities.set([1, 0, 0])

    sim.step(1 / 60, context)

    expect(sim.buffers.velocities[0]).toBeCloseTo(1, 5)
  })

  it('reallocates buffers when updateConfig changes boid count', () => {
    const sim = new BoidsSimulation({ config: { count: 10 } })
    sim.init()
    sim.updateConfig({ count: 25 })
    expect(sim.buffers.count).toBe(25)
    expect(sim.buffers.positions).toHaveLength(75)
  })

  it('does not reallocate buffers when updateConfig only changes speedLimits', () => {
    const sim = new BoidsSimulation({ config: { count: 10 } })
    sim.init()
    const originalBuffers = sim.buffers
    sim.updateConfig({ speedLimits: { min: 0.1, max: 5 } })
    expect(sim.buffers).toBe(originalBuffers)
  })

  it('adds and removes forces at runtime', () => {
    const sim = new BoidsSimulation({ config: { count: 5 }, forces: [] })
    const force = createRecordingForce('extra')
    sim.addForce(force)
    expect(sim.getForce('extra')).toBe(force)

    sim.removeForce('extra')
    expect(sim.getForce('extra')).toBeUndefined()
  })

  it('reset re-scatters the flock', () => {
    const sim = new BoidsSimulation({ config: { count: 5 } })
    sim.init()
    sim.buffers.positions[0] = 999
    sim.reset()
    expect(sim.buffers.positions[0]).not.toBe(999)
  })

  it('reports backend: cpu via getDebugSummary, alongside particleCount', () => {
    const sim = new BoidsSimulation({ config: { count: 42 } })
    expect(sim.getDebugSummary()).toEqual({ particleCount: 42, backend: 'cpu' })
  })

  it('stays numerically stable over many steps with the default forces', () => {
    const sim = new BoidsSimulation({ config: { count: 30 } })
    sim.init()

    for (let i = 0; i < 200; i++) {
      sim.step(1 / 60, context)
    }

    for (let i = 0; i < sim.buffers.count * 3; i++) {
      expect(Number.isFinite(sim.buffers.positions[i])).toBe(true)
      expect(Number.isFinite(sim.buffers.velocities[i])).toBe(true)
    }
  })
})
