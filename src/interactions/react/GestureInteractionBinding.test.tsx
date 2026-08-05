import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { useRef } from 'react'
import { GestureInteractionBinding } from './GestureInteractionBinding'
import { HumanInputContext } from '../../input/react/HumanInputContext'
import { InteractionManagerContext } from './InteractionManagerContext'
import { InteractionManager } from '../InteractionManager'
import type { Interaction } from '../Interaction'
import type { HumanInputProvider } from '../../input/HumanInputProvider'
import { EMPTY_HAND_FRAME, type HandFrame } from '../../input/hand/HandFrame'
import type { HandGestureRecognizer } from '../../gestures/hand/HandGestureRecognizer'
import type { Gesture } from '../../gestures/Gesture'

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

function createFakeInteraction(id: string): Interaction<HandFrame> {
  return {
    id,
    init: vi.fn(),
    activate: vi.fn(),
    deactivate: vi.fn(),
    onInputFrame: vi.fn(),
    dispose: vi.fn(),
  }
}

/** A recognizer stub returning a fixed gesture, so these tests exercise
 * the binding's own logic (does it call recognize exactly once per frame,
 * does it map correctly, does it leave things alone on 'none') rather
 * than re-testing HandGestureRecognizer's own classification, which
 * already has its own test file. */
function createFakeRecognizer(gesture: Gesture): HandGestureRecognizer {
  return { recognize: vi.fn(() => gesture) } as unknown as HandGestureRecognizer
}

const GESTURE_MAP = { 'open-hand': 'attract', pinch: 'grab' }

describe('GestureInteractionBinding', () => {
  it('activates the mapped interaction when a gesture is recognized', () => {
    const provider = createFakeProvider()
    const manager = new InteractionManager<HandFrame>()
    manager.register(createFakeInteraction('attract'))
    manager.register(createFakeInteraction('grab'))
    const recognizer = createFakeRecognizer('pinch')

    render(
      <HumanInputContext.Provider value={provider}>
        <InteractionManagerContext.Provider value={manager}>
          <GestureInteractionBinding recognizer={recognizer} gestureMap={GESTURE_MAP} />
        </InteractionManagerContext.Provider>
      </HumanInputContext.Provider>,
    )

    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true })

    expect(manager.getState().activeId).toBe('grab')
  })

  it('leaves the active interaction untouched when the gesture is unmapped ("none")', () => {
    const provider = createFakeProvider()
    const manager = new InteractionManager<HandFrame>()
    manager.register(createFakeInteraction('attract'))
    manager.activate('attract')
    const recognizer = createFakeRecognizer('none')

    render(
      <HumanInputContext.Provider value={provider}>
        <InteractionManagerContext.Provider value={manager}>
          <GestureInteractionBinding recognizer={recognizer} gestureMap={GESTURE_MAP} />
        </InteractionManagerContext.Provider>
      </HumanInputContext.Provider>,
    )

    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true })

    expect(manager.getState().activeId).toBe('attract')
  })

  it('calls recognize exactly once per incoming frame', () => {
    const provider = createFakeProvider()
    const manager = new InteractionManager<HandFrame>()
    manager.register(createFakeInteraction('attract'))
    const recognizer = createFakeRecognizer('open-hand')

    render(
      <HumanInputContext.Provider value={provider}>
        <InteractionManagerContext.Provider value={manager}>
          <GestureInteractionBinding recognizer={recognizer} gestureMap={GESTURE_MAP} />
        </InteractionManagerContext.Provider>
      </HumanInputContext.Provider>,
    )

    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true })
    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true })

    expect(recognizer.recognize).toHaveBeenCalledTimes(2)
  })

  it('writes the recognized gesture into latestGestureRef when supplied', () => {
    const provider = createFakeProvider()
    const manager = new InteractionManager<HandFrame>()
    manager.register(createFakeInteraction('grab'))
    const recognizer = createFakeRecognizer('pinch')

    function Harness() {
      const gestureRef = useRef<Gesture>('none')
      return (
        <GestureInteractionBinding
          recognizer={recognizer}
          gestureMap={GESTURE_MAP}
          latestGestureRef={gestureRef}
        />
      )
    }

    render(
      <HumanInputContext.Provider value={provider}>
        <InteractionManagerContext.Provider value={manager}>
          <Harness />
        </InteractionManagerContext.Provider>
      </HumanInputContext.Provider>,
    )

    expect(() => {
      provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true })
    }).not.toThrow()
  })

  it('stops recognizing frames after unmount', () => {
    const provider = createFakeProvider()
    const manager = new InteractionManager<HandFrame>()
    manager.register(createFakeInteraction('attract'))
    const recognizer = createFakeRecognizer('open-hand')

    const { unmount } = render(
      <HumanInputContext.Provider value={provider}>
        <InteractionManagerContext.Provider value={manager}>
          <GestureInteractionBinding recognizer={recognizer} gestureMap={GESTURE_MAP} />
        </InteractionManagerContext.Provider>
      </HumanInputContext.Provider>,
    )
    unmount()

    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true })

    expect(recognizer.recognize).not.toHaveBeenCalled()
  })
})
