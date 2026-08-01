import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { DebugOverlay } from './DebugOverlay'
import { SimulationEngineContext } from '../engine/react/SimulationEngineContext'
import { SimulationEngine } from '../engine/SimulationEngine'
import { HumanInputContext } from '../input/react/HumanInputContext'
import { EMPTY_HAND_FRAME, type HandFrame } from '../input/hand/HandFrame'
import type { HumanInputProvider } from '../input/HumanInputProvider'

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

function renderOverlay(engine: SimulationEngine, provider: HumanInputProvider<HandFrame>) {
  return render(
    <SimulationEngineContext.Provider value={engine}>
      <HumanInputContext.Provider value={provider}>
        <DebugOverlay />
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
})
