# ADR-0005: Gesture recognition subsystem

**Status:** Accepted

## Context

Through the introduction of the interaction system, "a gesture" meant nothing more than "a hand
is tracked, above a confidence threshold" — there was no classification of _what_ the hand was
doing. Real classification (open hand vs. closed fist vs. pinch vs. point vs. swipe) was required
without making `HumanInputProvider` aware that gestures exist, and without gesture recognition
bypassing the existing interaction system to drive forces directly.

## Decision

`gestures/` is a third, separate subsystem, not folded into `input/` or `interactions/`. It
depends on `input/hand/HandFrame` (it classifies frames) but nothing in `input/` imports anything
from `gestures/` — the dependency arrow points one way. `gestures/` does not depend on
`interactions/` at all; it only ever produces a `Gesture` value. The only code that knows about
both gestures and interactions is `GestureInteractionBinding`, which mirrors
`InteractionKeyboardSwitcher` exactly: recognize something, call
`InteractionManager.activate(id)`.

Four gestures (open hand, closed fist, pinch, point) are pure functions of a single frame's
landmark geometry. Swipe is fundamentally different — a pattern over time, not one frame's pose —
so it has its own stateful `SwipeDetector` rather than being forced into the same
`(landmarks) => boolean` shape as the other four.

## Alternatives considered

- **Folding gesture classification into `HumanInputProvider`/`HandFrame` directly** (e.g. a
  `HandFrame.gesture` field). Rejected — would make every future input provider (pose, face)
  responsible for hand-specific gesture semantics, coupling a general tracking interface to one
  classification scheme that doesn't apply to all of them.
- **Folding gesture classification into the interaction layer.** Rejected — interactions would
  then need to know about raw landmark geometry, mixing "what pose is this" with "what should
  this pose do," two concerns that genuinely change at different rates and for different reasons.
- **One stateful recognizer class handling all five gestures uniformly.** Rejected for swipe
  specifically — smuggling motion-over-time state into a shape designed for single-frame pose
  checks would have meant hiding state some other way (a module-level variable, most likely),
  worse than just giving swipe its own detector.

## Consequences

A hand-specific concept (gesture) stays fully isolated to the one subsystem that should know
about it — `HumanInputProvider` and `Interaction` are both completely unaware gestures exist as a
concept. `gestures/hand/HandGestureRecognizer.recognize()` must be called at most once per
incoming frame for a given recognizer instance, since `SwipeDetector`'s internal state would be
corrupted by being advanced twice for the same frame — a real constraint, not just a suggestion.

Cost: the geometric pose classifiers are simple distance comparisons between landmarks,
explicitly documented as less reliable at extreme hand rotations than a learned classifier would
be. Accepted as sufficient for now; worth revisiting only if that proves unreliable in actual use,
not preemptively.
