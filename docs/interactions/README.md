# Interactions and gesture recognition

The interaction layer is the only code in the codebase allowed to know about both tracked input
and simulation output. It's split into two pieces: gesture _recognition_ (turning raw hand frames
into a named gesture) and the interaction _system_ (turning a mode — chosen by gesture or
keyboard — into a force applied to the simulation).

For the full narrative, see
[Interaction system (v0.4)](../../ARCHITECTURE.md#interaction-system-v04) and
[Gesture recognition (Phase 5)](../../ARCHITECTURE.md#gesture-recognition-phase-5) in
`ARCHITECTURE.md`. For _why_ these are two separate subsystems rather than one, see
[ADR-0003: Interaction System](../decisions/0003-interaction-system.md) and
[ADR-0005: Gesture Recognition Subsystem](../decisions/0005-gesture-recognition-subsystem.md).

## The interaction system

```ts
interface Interaction<TFrame> {
  readonly id: string
  init(): void
  activate(): void
  deactivate(): void
  onInputFrame(frame: TFrame): void
  dispose(): void
}
```

Six interactions exist today, each owning one `Force` and a private target ref:

| Interaction | Gesture     | Key | Effect                                               |
| ----------- | ----------- | --- | ---------------------------------------------------- |
| Attract     | Open hand   | `1` | Particles drift toward the tracked palm              |
| Repel       | Closed fist | `2` | Particles are pushed away from the palm              |
| Vortex      | —           | `3` | Particles orbit and spiral around the palm           |
| Grab        | Pinch       | `4` | Nearby particles snap to and stick with the palm     |
| Shockwave   | Swipe       | `5` | A radial pulse fires from the palm and fades         |
| Focus       | Point       | `6` | A narrow directional beam pushes along the fingertip |

`InteractionManager` enforces that exactly one is active at a time — `activate(id)` deactivates
whatever's current before activating the next. It also isolates faults: if an interaction's
`onInputFrame` throws, the manager deactivates just that interaction instead of letting the
exception propagate up through the input provider's listener loop (which would otherwise take
down every other listener sharing that provider).

## Gesture recognition

`gestures/` classifies a `HandFrame` into one of five named gestures. Four are stateless pose
checks (open hand, closed fist, pinch, point — pure functions of one frame's landmark geometry);
swipe is the one stateful, motion-based exception, since it's a pattern over time rather than a
single frame's pose. `HandGestureRecognizer.recognize()` combines all five with a fixed priority
order (swipe first, since a transient motion should override whatever static pose the hand is
mid-transition into; then pinch, the most tightly-constrained pose; then the remaining three,
mutually exclusive by construction).

Recognized gestures map to interactions through a thin binding
(`GestureInteractionBinding`) that calls the exact same `InteractionManager.activate(id)` the
keyboard switcher calls — gesture recognition never bypasses the interaction system, it's just
another caller of it.

## What lives where

```
interactions/
  Interaction.ts                 — the generic interface above
  InteractionManager.ts          — registry, mutually-exclusive activation, fault isolation
  react/
    InteractionManagerProvider.tsx
    InteractionInputBinding.tsx    — forwards HumanInputProvider frames to the manager
    InteractionKeyboardSwitcher.tsx — keyboard (1-6) -> manager.activate(id)
    GestureInteractionBinding.tsx   — recognized gesture -> manager.activate(id)
  particles/                      — the six interactions above, each owning a particle Force
gestures/
  Gesture.ts                      — the recognized-gesture string union
  hand/
    detectOpenHand.ts, detectClosedFist.ts, detectPinch.ts, detectPoint.ts
    SwipeDetector.ts               — the one stateful, motion-based gesture
    HandGestureRecognizer.ts       — combines all five into one recognize(frame) call
```

## Why this shape

- **A generic `Interaction<TFrame>` interface**, not a hardcoded attract/repel/vortex switch —
  the third time this codebase makes the "lifecycle interface, silent about data shape" move
  (after `Simulation` and `HumanInputProvider`). Adding a seventh interaction means adding a class
  that implements five methods, not touching `InteractionManager`.
- **Gestures don't depend on interactions, and interactions don't depend on gestures** — the only
  code that knows about both is the one binding component. `HandGestureRecognizer` has no idea
  what an `Interaction` is; it only ever produces a `Gesture` value.
- **Shockwave is the one interaction driven by an event, not a continuous target** — a swipe is
  momentary, so its force is triggered once and decays on its own clock, independent of whether
  anything is still "targeting" it. This is why the GPU backend needed one small addition
  (`ShockwaveForce.describeForGpu`) beyond what the other five interactions required — see
  [`docs/gpu/`](../gpu/README.md).
