import type { HandFrame } from '../../input/hand/HandFrame'
import type { Gesture } from '../Gesture'
import { SwipeDetector, type SwipeDetectorConfig } from './SwipeDetector'
import { detectOpenHand } from './detectOpenHand'
import { detectClosedFist } from './detectClosedFist'
import { detectPinch } from './detectPinch'
import { detectPoint } from './detectPoint'

export interface HandGestureRecognizerConfig {
  /** Below this, landmark data is treated as too unreliable to classify —
   * matches the confidence gate already used throughout `interactions/`. */
  minConfidence?: number
  pinchDistanceThreshold?: number
  swipe?: SwipeDetectorConfig
}

const DEFAULT_MIN_CONFIDENCE = 0.6

/**
 * Combines the stateless pose classifiers and the stateful swipe
 * detector into one per-frame classification. Owns exactly one
 * `SwipeDetector` instance — `recognize()` must be called at most once
 * per incoming frame, since that detector's internal state (consecutive
 * fast frames, cooldown) would be corrupted by being fed the same frame
 * twice from two different callers. (`ShockwaveInteraction` deliberately
 * keeps its own *separate* `SwipeDetector` instance for its own re-trigger
 * logic — see interactions/particles/ShockwaveInteraction.ts — precisely
 * to avoid sharing mutable state across unrelated consumers.)
 *
 * Checked in priority order:
 *  1. Swipe — a transient motion event, so it should override whatever
 *     static pose the hand happens to be settling into that same frame.
 *  2. Pinch — the most tightly-constrained pose (a single small
 *     distance check) and should win over broader poses it could
 *     otherwise be confused with.
 *  3. Point, 4. Closed fist, 5. Open hand — mutually exclusive by
 *     construction (each requires a specific combination of extended/
 *     curled fingers no other one also matches), so order among these
 *     three doesn't change the result, only reads top-to-bottom as
 *     "most specific to least."
 */
export class HandGestureRecognizer {
  private readonly minConfidence: number
  private readonly pinchDistanceThreshold: number | undefined
  private readonly swipeDetector: SwipeDetector

  constructor(config: HandGestureRecognizerConfig = {}) {
    this.minConfidence = config.minConfidence ?? DEFAULT_MIN_CONFIDENCE
    this.pinchDistanceThreshold = config.pinchDistanceThreshold
    this.swipeDetector = new SwipeDetector(config.swipe)
  }

  recognize(frame: HandFrame): Gesture {
    if (!frame.isVisible || frame.confidence < this.minConfidence) {
      // Hand lost or too unreliable to trust: forget any in-progress
      // swipe buildup so it doesn't resume misleadingly once tracking
      // recovers.
      this.swipeDetector.reset()
      return 'none'
    }

    if (this.swipeDetector.update(frame)) return 'swipe'

    const positions = frame.landmarks.map((landmark) => landmark.position)
    if (detectPinch(positions, this.pinchDistanceThreshold)) return 'pinch'
    if (detectPoint(positions)) return 'point'
    if (detectClosedFist(positions)) return 'closed-fist'
    if (detectOpenHand(positions)) return 'open-hand'
    return 'none'
  }
}
