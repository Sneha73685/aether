/**
 * The set of gestures Aether can recognize. `'none'` is a real, expected
 * value — most frames of a tracked hand don't match any specific
 * gesture, and that's not an error condition.
 *
 * Deliberately a flat string union rather than a class hierarchy or a
 * per-domain generic: gesture *recognition* is concrete and hand-specific
 * today (see `gestures/hand/`). If a second recognized-input domain ever
 * needs its own gesture vocabulary, it gets its own type here — the same
 * "don't generalize before a second real case exists" call already made
 * for `HumanInputContext` and `InteractionManagerContext`.
 */
export type Gesture = 'open-hand' | 'closed-fist' | 'pinch' | 'point' | 'swipe' | 'none'
