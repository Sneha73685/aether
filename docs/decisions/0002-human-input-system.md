# ADR-0002: Human input system

**Status:** Accepted

## Context

Aether needed real-time hand tracking to drive particle interaction, with an explicit requirement
that the specific tracking source (MediaPipe Hands) not leak into the simulation or interaction
layers — a future pose-, face-, or eye-tracking source, or an XR device, should be able to slot
in as a drop-in replacement without touching downstream code. Tracking also produces frames as
fast as the camera and model allow, roughly display refresh rate, which is fast enough that naive
state management (pushing every frame through React state) would force a re-render on every
consumer, every frame.

## Decision

`HumanInputProvider<TFrame>` is a generic lifecycle interface: `start`/`stop`/`status`/`onFrame`/
`onStatusChange`, silent about what "tracking data" looks like. `HandFrame` — the concrete
`position`/`landmarks`/`velocity`/`confidence`/`isVisible` shape — is defined one level down, in
`input/hand/`, not baked into the provider interface. `MediaPipeHandsProvider` is the first (and
so far only) concrete implementation.

Frame delivery is a subscription (`onFrame`), not a React context value — consumers subscribe
directly inside a `useEffect` and mutate Three.js objects/refs imperatively, the same pattern the
simulation engine uses for its own high-frequency `stepped` event. Smoothing
(`ExponentialMovingAverageVector3`) lives in `input/smoothing/` as a shared primitive, not
embedded inside `MediaPipeHandsProvider` — every future tracking source will have the identical
raw-jitter problem, since they're all per-frame ML model output.

## Alternatives considered

- **A MediaPipe-specific hook or context consumed directly by downstream components.** Rejected —
  couples every consumer to MediaPipe's specific API shape and breaks the requirement that
  swapping input sources not require downstream changes.
- **Pushing frames through React state/context.** Rejected — would force a re-render on every
  consumer on every tracked frame; frames are delivered via plain subscription instead.
- **Smoothing only the derived palm-center position, not each individual landmark.** Rejected — an
  earlier version did this and left the visualized hand skeleton visibly jittery even though the
  attraction target itself was smooth. Now all 21 landmarks are smoothed individually, and palm
  center is derived from the already-smoothed landmarks.
- **A GPU-only MediaPipe delegate with no fallback.** Rejected — GPU-accelerated model
  initialization fails on a non-trivial slice of real-world browser/GPU combinations, not a
  hypothetical edge case. The provider retries once with a CPU delegate before giving up.

## Consequences

Swapping `MediaPipeHandsProvider` for a future provider is a one-line change in `App.tsx`;
`HandLandmarksRenderer`, the entire interaction layer, and `gestures/` all stay untouched, since
none of them import anything MediaPipe-specific. The cost: because `HumanInputProvider` says
nothing about data shape, there's no shared cross-provider frame contract — a second provider with
a genuinely different frame type would need its own consumers, not a generic one. Acceptable with
one real provider; worth revisiting if and when a second one is built.
