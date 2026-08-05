# Human input system

The human input subsystem tracks a human body part in real time and exposes it through a
provider-agnostic interface. Aether has one concrete implementation today — hand tracking via
MediaPipe — but the interface itself has no idea MediaPipe, or even hands, exist.

For the full narrative (coordinate conversion details, smoothing rationale, error-handling edge
cases, testing strategy), see
[Human input system (Phase 3)](../../ARCHITECTURE.md#human-input-system-phase-3) in
`ARCHITECTURE.md`. For _why_ this shape was chosen over alternatives, see
[ADR-0002: Human Input System](../decisions/0002-human-input-system.md).

## The interface

```ts
interface HumanInputProvider<TFrame> {
  readonly id: string
  readonly status: HumanInputStatus
  start(): Promise<void>
  stop(): Promise<void>
  onFrame(listener: (frame: TFrame) => void): () => void
  onStatusChange(listener: (status: HumanInputStatus) => void): () => void
}
```

Generic over `TFrame` and silent about what "tracking data" looks like — the same move the
engine's `Simulation` interface makes. `HandFrame` (position, landmarks, velocity, confidence,
visibility) is a hand-_domain_ type defined in `input/hand/`, one level below the provider
interface, not baked into it. A future `PoseTrackingProvider` or `FaceTrackingProvider` implements
the same contract with its own frame type; nothing about `HumanInputProvider` or its React
bindings would need to change.

## What lives where

```
input/
  HumanInputProvider.ts      — the generic interface above
  hand/
    HandFrame.ts              — hand.position/landmarks/velocity/confidence/isVisible
    coordinateConversion.ts   — MediaPipe normalized space -> Aether world space
    palmCenter.ts             — palm-center approximation from landmark indices
    HandLandmarksRenderer.tsx — R3F visualization; depends on HandFrame, not MediaPipe
    mediapipe/
      MediaPipeHandsProvider.ts — the first concrete HumanInputProvider<HandFrame>
  smoothing/
    ExponentialMovingAverageVector3.ts — shared jitter filter for any tracked 3D point
  react/
    HumanInputSystem.tsx      — provider-agnostic lifecycle wrapper (start/stop/context)
```

## Key design points

- **Frame delivery is a subscription, not React state.** Hand tracking produces frames as fast as
  the camera and model allow — pushing that through `useState` would force a re-render on every
  consumer on every frame. Consumers subscribe to `onFrame` directly and mutate Three.js
  objects/refs imperatively instead.
- **Smoothing is a shared primitive**, not a MediaPipe-specific hack — every future tracking
  source will have the identical raw-jitter problem, since they're all per-frame ML model output.
- **The detection loop is independent of the render loop.** `MediaPipeHandsProvider` schedules its
  own detection cadence (preferring `requestVideoFrameCallback` over `requestAnimationFrame`, so
  it fires once per actual camera frame, not once per display refresh) — it never competes with or
  waits on R3F's render loop.
- **Failures degrade, they don't crash.** No camera, permission denied, or a mid-session tracking
  error all resolve to a `status.phase: 'error'` (or `'no active interaction'` one layer up) rather
  than an unhandled exception. `MediaPipeHandsProvider` also retries once with a CPU delegate if
  GPU-accelerated model init fails, since that's a real, non-hypothetical failure mode on some
  hardware.

## Adding a new input source

1. Define a domain frame type (e.g. `PoseFrame`) alongside a coordinate-conversion module, the
   same way `input/hand/` does.
2. Implement `HumanInputProvider<PoseFrame>`.
3. Nothing in `interactions/`, `gestures/`, or `simulations/` needs to change to consume it —
   they're only ever wired to a _concrete_ provider instance in `App.tsx`, never to
   `MediaPipeHandsProvider` by name.
