import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { HandAttractorBinding } from './HandAttractorBinding'
import { HumanInputContext } from '../input/react/HumanInputContext'
import type { HumanInputProvider } from '../input/HumanInputProvider'
import { EMPTY_HAND_FRAME, type HandFrame } from '../input/hand/HandFrame'
import type { Vector3Tuple } from '../core/math/Vector3'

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

describe('HandAttractorBinding', () => {
  it('writes the hand position to the ref when visible and confident', () => {
    const provider = createFakeProvider()
    const targetRef = { current: null as Vector3Tuple | null }

    render(
      <HumanInputContext.Provider value={provider}>
        <HandAttractorBinding targetRef={targetRef} />
      </HumanInputContext.Provider>,
    )

    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true, confidence: 0.9, position: [1, 2, 3] })

    expect(targetRef.current).toEqual([1, 2, 3])
  })

  it('clears the ref when the hand is not visible', () => {
    const provider = createFakeProvider()
    const targetRef = { current: [1, 2, 3] as Vector3Tuple | null }

    render(
      <HumanInputContext.Provider value={provider}>
        <HandAttractorBinding targetRef={targetRef} />
      </HumanInputContext.Provider>,
    )

    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: false })

    expect(targetRef.current).toBeNull()
  })

  it('clears the ref when confidence is below the threshold', () => {
    const provider = createFakeProvider()
    const targetRef = { current: [1, 2, 3] as Vector3Tuple | null }

    render(
      <HumanInputContext.Provider value={provider}>
        <HandAttractorBinding targetRef={targetRef} minConfidence={0.6} />
      </HumanInputContext.Provider>,
    )

    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true, confidence: 0.3, position: [9, 9, 9] })

    expect(targetRef.current).toBeNull()
  })

  it('unsubscribes from the provider on unmount', () => {
    const provider = createFakeProvider()
    const targetRef = { current: null as Vector3Tuple | null }

    const { unmount } = render(
      <HumanInputContext.Provider value={provider}>
        <HandAttractorBinding targetRef={targetRef} />
      </HumanInputContext.Provider>,
    )
    unmount()

    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true, confidence: 1, position: [5, 5, 5] })

    expect(targetRef.current).toBeNull()
  })
})
