import { useEffect, type RefObject } from 'react'
import { useHumanInputProvider } from '../input/react/useHumanInputProvider'
import type { Vector3Tuple } from '../core/math/Vector3'

interface HandAttractorBindingProps {
  targetRef: RefObject<Vector3Tuple | null>
  /** Below this confidence, treat the hand as not present. MediaPipe
   * sometimes reports a low-confidence, noisy detection right as a hand
   * enters or leaves frame — without this the attractor target would
   * jitter to that half-detected position instead of just turning off. */
  minConfidence?: number
}

/**
 * The one piece of code in Aether that knows about both "a tracked hand"
 * and "a target the particle simulation attracts toward." Everything on
 * either side of it — HumanInputProvider/HandFrame and
 * ParticleSimulation/AttractorForce — stays ignorant of the other.
 *
 * Phase 3 treats "a hand is visible" as the entire gesture: whatever is
 * tracked attracts, unconditionally. Actual gesture classification
 * (open vs. closed, pinch, grab) is Phase 4 work — it plugs in here, by
 * changing what this binding writes to targetRef under what conditions,
 * without touching HumanInputProvider, HandFrame, or AttractorForce.
 */
export function HandAttractorBinding({
  targetRef,
  minConfidence = 0.6,
}: HandAttractorBindingProps) {
  const provider = useHumanInputProvider()

  useEffect(() => {
    return provider.onFrame((frame) => {
      targetRef.current =
        frame.isVisible && frame.confidence >= minConfidence ? frame.position : null
    })
  }, [provider, targetRef, minConfidence])

  return null
}
