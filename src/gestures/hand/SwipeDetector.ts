import type { HandFrame } from '../../input/hand/HandFrame'

export interface SwipeDetectorConfig {
  /** World units/sec the palm's speed must reach to count toward a swipe. */
  speedThreshold?: number
  /** Consecutive qualifying frames required before triggering — a single
   * fast frame is more likely sensor noise than a deliberate swipe. */
  minConsecutiveFrames?: number
  /** Milliseconds to wait after triggering before it can trigger again.
   * Without this, one continuous fast movement would fire repeatedly,
   * once per frame, for as long as the hand kept moving fast. */
  cooldownMs?: number
}

const DEFAULT_SPEED_THRESHOLD = 3
const DEFAULT_MIN_CONSECUTIVE_FRAMES = 2
const DEFAULT_COOLDOWN_MS = 700

/**
 * The one stateful, motion-based gesture in this codebase — the other
 * four (open hand, fist, pinch, point) are pure per-frame poses. A swipe
 * is a *pattern over time* (a sustained speed spike), not a single
 * frame's landmark geometry, so it needs to track a short history
 * instead of being a plain classifier function like the others.
 *
 * Edge-triggered: `update()` returns true only on the frame a swipe is
 * newly recognized, not for every frame the hand continues moving fast —
 * callers that need "did a swipe just happen" (not "is the hand
 * currently swiping") get exactly that.
 */
export class SwipeDetector {
  private readonly speedThreshold: number
  private readonly minConsecutiveFrames: number
  private readonly cooldownMs: number
  private consecutiveFastFrames = 0
  private lastTriggeredAtMs = -Infinity

  constructor(config: SwipeDetectorConfig = {}) {
    this.speedThreshold = config.speedThreshold ?? DEFAULT_SPEED_THRESHOLD
    this.minConsecutiveFrames = config.minConsecutiveFrames ?? DEFAULT_MIN_CONSECUTIVE_FRAMES
    this.cooldownMs = config.cooldownMs ?? DEFAULT_COOLDOWN_MS
  }

  /** Feeds one frame. Uses `frame.timestampMs` (not wall-clock time) for
   * cooldown timing, so this stays deterministically testable with
   * synthetic frames and doesn't depend on real timers. */
  update(frame: HandFrame): boolean {
    const speed = Math.hypot(frame.velocity[0], frame.velocity[1], frame.velocity[2])
    this.consecutiveFastFrames = speed >= this.speedThreshold ? this.consecutiveFastFrames + 1 : 0

    if (this.consecutiveFastFrames < this.minConsecutiveFrames) return false
    if (frame.timestampMs - this.lastTriggeredAtMs < this.cooldownMs) return false

    this.lastTriggeredAtMs = frame.timestampMs
    // Require building speed again before the next trigger, rather than
    // re-firing on every frame once the cooldown alone elapses.
    this.consecutiveFastFrames = 0
    return true
  }

  reset(): void {
    this.consecutiveFastFrames = 0
    this.lastTriggeredAtMs = -Infinity
  }
}
