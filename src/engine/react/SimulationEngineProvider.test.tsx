import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { StrictMode, useContext } from 'react'
import { SimulationEngineProvider } from './SimulationEngineProvider'
import { SimulationEngineContext } from './SimulationEngineContext'
import type { SimulationEngine } from '../SimulationEngine'
import type { Simulation, SimulationContext as EngineSimulationContext } from '../Simulation'

function createFakeSimulation(id: string): Simulation & { stepCalls: number } {
  return {
    id,
    stepCalls: 0,
    init: vi.fn(),
    step(_dt: number, _context: EngineSimulationContext) {
      this.stepCalls += 1
    },
    reset: vi.fn(),
    dispose: vi.fn(),
  }
}

function ContextReader({ onRead }: { onRead: (engine: SimulationEngine | null) => void }) {
  const engine = useContext(SimulationEngineContext)
  onRead(engine)
  return null
}

describe('SimulationEngineProvider', () => {
  it('provides a running SimulationEngine instance to consumers via context', () => {
    const captured: { engine: SimulationEngine | null } = { engine: null }

    render(
      <SimulationEngineProvider>
        <ContextReader
          onRead={(engine) => {
            captured.engine = engine
          }}
        />
      </SimulationEngineProvider>,
    )

    expect(captured.engine).not.toBeNull()
    expect(captured.engine?.isRunning).toBe(true)
  })

  it('provides the same engine instance to multiple consumers', () => {
    const captured: { first: SimulationEngine | null; second: SimulationEngine | null } = {
      first: null,
      second: null,
    }

    render(
      <SimulationEngineProvider>
        <ContextReader
          onRead={(engine) => {
            captured.first = engine
          }}
        />
        <ContextReader
          onRead={(engine) => {
            captured.second = engine
          }}
        />
      </SimulationEngineProvider>,
    )

    expect(captured.first).toBe(captured.second)
    expect(captured.first).not.toBeNull()
  })

  it('disposes the engine on real unmount', () => {
    const captured: { engine: SimulationEngine | null } = { engine: null }
    const { unmount } = render(
      <SimulationEngineProvider>
        <ContextReader
          onRead={(engine) => {
            captured.engine = engine
          }}
        />
      </SimulationEngineProvider>,
    )

    unmount()

    expect(captured.engine?.isRunning).toBe(false)
  })

  // Regression test for a real runtime bug: React StrictMode intentionally
  // mounts -> cleans up -> remounts every component once in development
  // (see main.tsx, which wraps <App> in <StrictMode>), to catch effects
  // that don't survive being run twice. An earlier version of this
  // provider constructed its SimulationEngine via useState's lazy
  // initializer (which never re-runs on StrictMode's simulated remount)
  // but disposed it in this effect's cleanup (which *does* run on the
  // simulated unmount) — leaving the app permanently holding a disposed,
  // paused engine that silently never stepped again, with no console
  // error anywhere. This test renders under real <StrictMode> (not just
  // the default single-invoke render() above) and confirms the engine
  // consumers actually receive still works: still running, and a
  // registered simulation's step() is still genuinely invoked.
  it('survives React StrictMode double-invoking mount/cleanup/remount in development', () => {
    const captured: { engine: SimulationEngine | null } = { engine: null }

    render(
      <StrictMode>
        <SimulationEngineProvider>
          <ContextReader
            onRead={(engine) => {
              captured.engine = engine
            }}
          />
        </SimulationEngineProvider>
      </StrictMode>,
    )

    expect(captured.engine?.isRunning).toBe(true)

    const sim = createFakeSimulation('trace-regression')
    captured.engine?.register(sim)
    captured.engine?.step(1 / 60)

    expect(sim.stepCalls).toBeGreaterThan(0)
  })
})
