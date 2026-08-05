import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { InteractionInputBinding } from './InteractionInputBinding'
import { HumanInputContext } from '../../input/react/HumanInputContext'
import { InteractionManagerContext } from './InteractionManagerContext'
import { InteractionManager } from '../InteractionManager'
import type { HumanInputProvider } from '../../input/HumanInputProvider'
import { EMPTY_HAND_FRAME, type HandFrame } from '../../input/hand/HandFrame'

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
    onStatusChange: () => () => undefined,
    emit: (frame) => {
      listeners.forEach((listener) => {
        listener(frame)
      })
    },
  }
}

describe('InteractionInputBinding', () => {
  it('forwards incoming frames to the interaction manager', () => {
    const provider = createFakeProvider()
    const manager = new InteractionManager<HandFrame>()
    const onInputFrameSpy = vi.spyOn(manager, 'onInputFrame')

    render(
      <HumanInputContext.Provider value={provider}>
        <InteractionManagerContext.Provider value={manager}>
          <InteractionInputBinding />
        </InteractionManagerContext.Provider>
      </HumanInputContext.Provider>,
    )

    const frame: HandFrame = { ...EMPTY_HAND_FRAME, isVisible: true, position: [1, 2, 3] }
    provider.emit(frame)

    expect(onInputFrameSpy).toHaveBeenCalledWith(frame)
  })

  it('stops forwarding frames after unmount', () => {
    const provider = createFakeProvider()
    const manager = new InteractionManager<HandFrame>()
    const onInputFrameSpy = vi.spyOn(manager, 'onInputFrame')

    const { unmount } = render(
      <HumanInputContext.Provider value={provider}>
        <InteractionManagerContext.Provider value={manager}>
          <InteractionInputBinding />
        </InteractionManagerContext.Provider>
      </HumanInputContext.Provider>,
    )
    unmount()

    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true })

    expect(onInputFrameSpy).not.toHaveBeenCalled()
  })
})
