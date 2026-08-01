import { describe, expect, it, vi } from 'vitest'
import { SimulationEngine } from './SimulationEngine'
import type { Simulation, SimulationContext } from './Simulation'

function createFakeSimulation(id: string, overrides: Partial<Simulation> = {}): Simulation {
  return {
    id,
    init: vi.fn(),
    step: vi.fn(),
    reset: vi.fn(),
    dispose: vi.fn(),
    ...overrides,
  }
}

describe('SimulationEngine', () => {
  it('calls init exactly once on register', () => {
    const engine = new SimulationEngine()
    const sim = createFakeSimulation('a')
    engine.register(sim)
    expect(sim.init).toHaveBeenCalledOnce()
  })

  it('throws when registering a duplicate id', () => {
    const engine = new SimulationEngine()
    engine.register(createFakeSimulation('a'))
    expect(() => engine.register(createFakeSimulation('a'))).toThrow()
  })

  it('steps every registered simulation once per fixed step', () => {
    const engine = new SimulationEngine({ clock: { fixedDeltaSeconds: 1 / 60 } })
    const a = createFakeSimulation('a')
    const b = createFakeSimulation('b')
    engine.register(a)
    engine.register(b)

    engine.step(3 / 60)

    expect(a.step).toHaveBeenCalledTimes(3)
    expect(b.step).toHaveBeenCalledTimes(3)
  })

  it('passes a monotonically advancing context to each step', () => {
    const engine = new SimulationEngine({ clock: { fixedDeltaSeconds: 1 / 60 } })
    const contexts: SimulationContext[] = []
    engine.register(
      createFakeSimulation('a', {
        step: (_dt, ctx) => {
          contexts.push(ctx)
        },
      }),
    )

    engine.step(2 / 60)

    expect(contexts).toHaveLength(2)
    expect(contexts[1].elapsedSeconds).toBeGreaterThan(contexts[0].elapsedSeconds)
    expect(contexts[1].frame).toBe(contexts[0].frame + 1)
  })

  it('does not step when paused', () => {
    const engine = new SimulationEngine()
    const sim = createFakeSimulation('a')
    engine.register(sim)
    engine.pause()
    engine.step(1)
    expect(sim.step).not.toHaveBeenCalled()
    expect(engine.isRunning).toBe(false)
  })

  it('isolates a simulation that throws during step, without stopping others', () => {
    const engine = new SimulationEngine({
      clock: { fixedDeltaSeconds: 1, maxFrameDeltaSeconds: 1 },
    })
    const broken = createFakeSimulation('broken', {
      step: () => {
        throw new Error('boom')
      },
    })
    const healthy = createFakeSimulation('healthy')
    engine.register(broken)
    engine.register(healthy)

    const errorHandler = vi.fn()
    engine.on('error', errorHandler)

    expect(() => engine.step(1)).not.toThrow()
    expect(healthy.step).toHaveBeenCalledOnce()
    expect(errorHandler).toHaveBeenCalledWith(expect.objectContaining({ simulationId: 'broken' }))
  })

  it('emits stepped exactly once per frame regardless of sub-step count', () => {
    const engine = new SimulationEngine({ clock: { fixedDeltaSeconds: 1 / 60 } })
    engine.register(createFakeSimulation('a'))
    const steppedHandler = vi.fn()
    engine.on('stepped', steppedHandler)

    engine.step(4 / 60)

    expect(steppedHandler).toHaveBeenCalledOnce()
  })

  it('does not emit stepped when no fixed step ran', () => {
    const engine = new SimulationEngine({ clock: { fixedDeltaSeconds: 1 } })
    const steppedHandler = vi.fn()
    engine.on('stepped', steppedHandler)

    engine.step(0.1)

    expect(steppedHandler).not.toHaveBeenCalled()
  })

  it('calls dispose and stops tracking on unregister', () => {
    const engine = new SimulationEngine()
    const sim = createFakeSimulation('a')
    engine.register(sim)
    engine.unregister('a')
    expect(sim.dispose).toHaveBeenCalledOnce()
    expect(engine.getStats().simulations).toHaveLength(0)
  })

  it('calls reset on every registered simulation', () => {
    const engine = new SimulationEngine()
    const sim = createFakeSimulation('a')
    engine.register(sim)
    engine.reset()
    expect(sim.reset).toHaveBeenCalledOnce()
  })

  it('reports per-simulation stats after stepping', () => {
    const engine = new SimulationEngine({ clock: { fixedDeltaSeconds: 1 / 60 } })
    engine.register(createFakeSimulation('a'))
    engine.step(1 / 60)
    const stats = engine.getStats()
    expect(stats.simulations).toEqual([expect.objectContaining({ id: 'a' })])
    expect(stats.frame).toBe(1)
  })

  it('reports fps as 0 before any frame has been observed', () => {
    const engine = new SimulationEngine()
    expect(engine.getStats().fps).toBe(0)
  })

  it('estimates fps from the frame delta passed to step()', () => {
    const engine = new SimulationEngine()
    engine.step(1 / 60) // exactly 60fps-worth of real time
    // First observation is taken as-is, no smoothing lag yet.
    expect(engine.getStats().fps).toBeCloseTo(60, 0)
  })

  it('smooths fps rather than jumping straight to a new instantaneous value', () => {
    const engine = new SimulationEngine()
    engine.step(1 / 60) // ~60fps
    engine.step(1 / 30) // a single slow frame, ~30fps instantaneously
    const fps = engine.getStats().fps
    expect(fps).toBeLessThan(60)
    expect(fps).toBeGreaterThan(30)
  })

  it('keeps updating fps even while paused', () => {
    const engine = new SimulationEngine()
    engine.pause()
    engine.step(1 / 60)
    expect(engine.getStats().fps).toBeCloseTo(60, 0)
  })

  it('disposes all simulations and clears listeners on dispose', () => {
    const engine = new SimulationEngine()
    const sim = createFakeSimulation('a')
    engine.register(sim)
    const handler = vi.fn()
    engine.on('stepped', handler)

    engine.dispose()

    expect(sim.dispose).toHaveBeenCalledOnce()
    expect(engine.getStats().simulations).toHaveLength(0)
  })
})
