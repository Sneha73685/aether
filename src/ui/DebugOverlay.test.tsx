import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { DebugOverlay } from './DebugOverlay'
import { SimulationEngineContext } from '../engine/react/SimulationEngineContext'
import { SimulationEngine } from '../engine/SimulationEngine'
import { HumanInputContext } from '../input/react/HumanInputContext'
import { EMPTY_HAND_FRAME, type HandFrame } from '../input/hand/HandFrame'
import type { HumanInputProvider } from '../input/HumanInputProvider'
import { InteractionManagerContext } from '../interactions/react/InteractionManagerContext'
import { InteractionManager } from '../interactions/InteractionManager'
import type { Interaction } from '../interactions/Interaction'
import type { RefObject } from 'react'
import type { Gesture } from '../gestures/Gesture'

function createFakeProvider(): HumanInputProvider<HandFrame> & {
  emit: (frame: HandFrame) => void
} {
  const listeners = new Set<(frame: HandFrame) => void>()
  return {
    id: 'fake',
    status: { phase: 'running' },
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    onFrame: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    onStatusChange: vi.fn().mockReturnValue(() => undefined),
    emit: (frame) => {
      listeners.forEach((listener) => {
        listener(frame)
      })
    },
  }
}

function createFakeInteraction(id: string): Interaction<HandFrame> {
  return {
    id,
    init: () => undefined,
    activate: () => undefined,
    deactivate: () => undefined,
    onInputFrame: () => undefined,
    dispose: () => undefined,
  }
}

function renderOverlay(
  engine: SimulationEngine,
  provider: HumanInputProvider<HandFrame>,
  interactionManager: InteractionManager<HandFrame> = new InteractionManager<HandFrame>(),
  latestGestureRef?: RefObject<Gesture>,
) {
  return render(
    <SimulationEngineContext.Provider value={engine}>
      <HumanInputContext.Provider value={provider}>
        <InteractionManagerContext.Provider value={interactionManager}>
          <DebugOverlay latestGestureRef={latestGestureRef} />
        </InteractionManagerContext.Provider>
      </HumanInputContext.Provider>
    </SimulationEngineContext.Provider>,
  )
}

describe('DebugOverlay', () => {
  it('shows particle count summed from registered simulations debug summaries', async () => {
    const engine = new SimulationEngine()
    engine.register({
      id: 'particles',
      init: () => undefined,
      step: () => undefined,
      reset: () => undefined,
      dispose: () => undefined,
      getDebugSummary: () => ({ particleCount: 500 }),
    })
    const provider = createFakeProvider()

    renderOverlay(engine, provider)

    await waitFor(() => {
      expect(screen.getByText(/particles: 500/)).toBeInTheDocument()
    })
  })

  it('shows "n/a" for backend when no registered simulation reports one', async () => {
    const engine = new SimulationEngine()
    const provider = createFakeProvider()

    renderOverlay(engine, provider)

    await waitFor(() => {
      expect(screen.getByText(/step: .*\(n\/a\)/)).toBeInTheDocument()
    })
  })

  it('shows the backend a registered simulation reports via getDebugSummary', async () => {
    const engine = new SimulationEngine()
    engine.register({
      id: 'particles',
      init: () => undefined,
      step: () => undefined,
      reset: () => undefined,
      dispose: () => undefined,
      getDebugSummary: () => ({ particleCount: 100_000, backend: 'gpu' }),
    })
    const provider = createFakeProvider()

    renderOverlay(engine, provider)

    await waitFor(() => {
      expect(screen.getByText(/step: .*\(gpu\)/)).toBeInTheDocument()
    })
  })

  it('shows step time summed from lastStepMs across registered simulations', async () => {
    const engine = new SimulationEngine({ clock: { fixedDeltaSeconds: 1 / 60 } })
    engine.register({
      id: 'particles',
      init: () => undefined,
      step: () => {
        // Busy-wait a measurable amount so lastStepMs is reliably > 0 —
        // this test cares that a real number reaches the overlay, not a
        // precise value (real timing is inherently non-deterministic).
        const until = performance.now() + 2
        while (performance.now() < until) {
          /* spin */
        }
      },
      reset: () => undefined,
      dispose: () => undefined,
      getDebugSummary: () => ({ particleCount: 10 }),
    })
    const provider = createFakeProvider()

    renderOverlay(engine, provider)
    engine.step(1 / 60)

    await waitFor(() => {
      expect(screen.getByText(/step: [1-9]\d*\.\d{2}ms/)).toBeInTheDocument()
    })
  })

  it('shows the hand tracking status and not-visible when no hand is tracked', async () => {
    const engine = new SimulationEngine()
    const provider = createFakeProvider()

    renderOverlay(engine, provider)

    await waitFor(() => {
      expect(screen.getByText(/hand: running \(not visible\)/)).toBeInTheDocument()
    })
  })

  it('shows hand confidence once a visible frame arrives', async () => {
    const engine = new SimulationEngine()
    const provider = createFakeProvider()

    renderOverlay(engine, provider)
    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true, confidence: 0.85 })

    await waitFor(() => {
      expect(screen.getByText(/hand: running \(visible, 85%\)/)).toBeInTheDocument()
    })
  })

  it('shows "none" when no interaction is active', async () => {
    const engine = new SimulationEngine()
    const provider = createFakeProvider()

    renderOverlay(engine, provider)

    await waitFor(() => {
      expect(screen.getByText(/interaction: none/)).toBeInTheDocument()
    })
  })

  it('shows the active interaction id once one is activated', async () => {
    const engine = new SimulationEngine()
    const provider = createFakeProvider()
    const interactionManager = new InteractionManager<HandFrame>()
    interactionManager.register(createFakeInteraction('vortex'))
    interactionManager.activate('vortex')

    renderOverlay(engine, provider, interactionManager)

    await waitFor(() => {
      expect(screen.getByText(/interaction: vortex/)).toBeInTheDocument()
    })
  })

  it('shows "none" when no gesture ref is supplied', async () => {
    const engine = new SimulationEngine()
    const provider = createFakeProvider()

    renderOverlay(engine, provider)

    await waitFor(() => {
      expect(screen.getByText(/gesture: none/)).toBeInTheDocument()
    })
  })

  it('shows the current value of the supplied gesture ref', async () => {
    const engine = new SimulationEngine()
    const provider = createFakeProvider()
    const gestureRef: RefObject<Gesture> = { current: 'pinch' }

    renderOverlay(engine, provider, undefined, gestureRef)

    await waitFor(() => {
      expect(screen.getByText(/gesture: pinch/)).toBeInTheDocument()
    })
  })

  it('toggles visibility when the "d" key is pressed', async () => {
    const engine = new SimulationEngine()
    const provider = createFakeProvider()

    renderOverlay(engine, provider)
    await waitFor(() => {
      expect(screen.getByText(/particles:/)).toBeInTheDocument()
    })

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }))
    await waitFor(() => {
      expect(screen.queryByText(/particles:/)).not.toBeInTheDocument()
    })

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd' }))
    await waitFor(() => {
      expect(screen.getByText(/particles:/)).toBeInTheDocument()
    })
  })

  it('hints at exactly as many interaction keys as the module registers', async () => {
    const manager = new InteractionManager<HandFrame>()
    for (const id of ['predator', 'leader', 'scatter']) {
      manager.register(createFakeInteraction(id))
    }
    manager.activate('leader')

    renderOverlay(new SimulationEngine(), createFakeProvider(), manager)

    await waitFor(() => {
      expect(screen.getByText('interaction: leader [1-3]')).toBeInTheDocument()
    })
  })
})
