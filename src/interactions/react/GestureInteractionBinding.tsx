import { useEffect, type RefObject } from 'react'
import { useHumanInputProvider } from '../../input/react/useHumanInputProvider'
import { useInteractionManager } from './useInteractionManager'
import type { HandGestureRecognizer } from '../../gestures/hand/HandGestureRecognizer'
import type { Gesture } from '../../gestures/Gesture'

interface GestureInteractionBindingProps {
  recognizer: HandGestureRecognizer
  /** Maps a recognized gesture to a registered interaction id. Gestures
   * absent from this map (including 'none', the common case) leave
   * whatever's currently active untouched — same "only switch on a real
   * signal" behavior as InteractionKeyboardSwitcher ignoring unmapped
   * keys. Kept as a prop, not hardcoded here, so the specific
   * gesture-to-interaction mapping stays an App-level composition
   * decision. */
  gestureMap: Partial<Record<Gesture, string>>
  /** Updated with the most recently recognized gesture on every frame,
   * so DebugOverlay can poll and display it (see App.tsx) — this
   * component's own responsibility stops at recognizing and switching;
   * it doesn't format or own how that's displayed. */
  latestGestureRef?: RefObject<Gesture>
}

/**
 * The gesture equivalent of `InteractionKeyboardSwitcher`: recognizes a
 * gesture from each incoming hand frame and calls `manager.activate(id)`
 * for whatever's mapped, exactly the same call a keyboard press makes.
 * Both can be mounted at once — a keyboard press and a recognized
 * gesture are just two different callers of the same `activate()`, and
 * `InteractionManager` doesn't care which one invoked it.
 *
 * Calls `recognizer.recognize(frame)` exactly once per incoming frame —
 * `HandGestureRecognizer` is stateful (it owns a `SwipeDetector`), so
 * this must be the only place that calls it for a given recognizer
 * instance, or two callers would each advance/corrupt the same rolling
 * state.
 */
export function GestureInteractionBinding({
  recognizer,
  gestureMap,
  latestGestureRef,
}: GestureInteractionBindingProps) {
  const provider = useHumanInputProvider()
  const manager = useInteractionManager()

  useEffect(() => {
    return provider.onFrame((frame) => {
      const gesture = recognizer.recognize(frame)
      if (latestGestureRef) {
        latestGestureRef.current = gesture
      }
      const interactionId = gestureMap[gesture]
      if (interactionId) {
        manager.activate(interactionId)
      }
    })
  }, [provider, manager, recognizer, gestureMap, latestGestureRef])

  return null
}
