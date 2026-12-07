import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { InteractionPanel } from './InteractionPanel'
import { HumanInputContext } from '../input/react/HumanInputContext'
import type { HandFrame } from '../input/hand/HandFrame'
import type { HumanInputProvider, HumanInputStatus } from '../input/HumanInputProvider'
import { InteractionManagerContext } from '../interactions/react/InteractionManagerContext'
import { InteractionManager } from '../interactions/InteractionManager'
import type { Interaction } from '../interactions/Interaction'

function createFakeProvider(initial: HumanInputStatus = { phase: 'starting' }) {
  const listeners = new Set<(status: HumanInputStatus) => void>()
  const provider: HumanInputProvider<HandFrame> & { setStatus: (s: HumanInputStatus) => void } = {
    id: 'fake',
    status: initial,
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    onFrame: () => () => undefined,
    onStatusChange: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    setStatus: (status) => {
      listeners.forEach((listener) => {
        listener(status)
      })
    },
  }
  return provider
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

const KEYMAP = { '1': 'gravity-well', '2': 'compression', '3': 'density-wave' }

function setup(status?: HumanInputStatus) {
  const manager = new InteractionManager<HandFrame>()
  Object.values(KEYMAP).forEach((id) => {
    manager.register(createFakeInteraction(id))
  })
  manager.activate('gravity-well')
  const provider = createFakeProvider(status)
  render(
    <HumanInputContext.Provider value={provider}>
      <InteractionManagerContext.Provider value={manager}>
        <InteractionPanel keymap={KEYMAP} />
      </InteractionManagerContext.Provider>
    </HumanInputContext.Provider>,
  )
  return { manager, provider }
}

describe('InteractionPanel', () => {
  it('renders one labelled button per keymap entry, marking the active one', () => {
    setup()

    expect(screen.getByRole('button', { name: '1 Gravity Well' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: '2 Compression' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.getByRole('button', { name: '3 Density Wave' })).toBeInTheDocument()
  })

  it('activates an interaction when its button is pressed', () => {
    const { manager } = setup()

    fireEvent.click(screen.getByRole('button', { name: '3 Density Wave' }))

    expect(manager.getState().activeId).toBe('density-wave')
    expect(screen.getByRole('button', { name: '3 Density Wave' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('reflects camera status changes, including a denied camera', () => {
    const { provider } = setup()
    expect(screen.getByRole('status')).toHaveTextContent('Starting camera')

    act(() => {
      provider.setStatus({ phase: 'error', error: new Error('denied') })
    })

    expect(screen.getByRole('status')).toHaveTextContent('Camera unavailable')
  })
})
