# Architecture

This document explains how Aether is structured today and why, plus where the structure is
headed as later phases land. It is meant to be read once at the start of a phase and updated
at the end of it.

**Scope note (Phase 2):** Aether is a browser-native real-time graphics and simulation engine,
not a particle simulator with an engine bolted on. Particles are the first of several planned
simulation modules (fluid, smoke, galaxy, aurora, electric/magnetic fields, boids, black
holes). Every abstraction in `engine/` is designed to stay agnostic of what a "particle" is —
see [Simulation core](#simulation-core-phase-2) below.

**Scope note (Phase 3):** Same principle, applied to input. Aether has a human input
subsystem, not "MediaPipe support." MediaPipe Hands is the first implementation of a
`HumanInputProvider` — face tracking, pose tracking, eye tracking, and future XR devices are
meant to implement the same interface. See
[Human input system](#human-input-system-phase-3) below.

**Scope note (Phase 3 polish pass):** A hardening pass over Phase 3 before opening the repo up
further — no new interaction features, but real fixes to bundle size, detection scheduling,
device compatibility, and visual consistency, plus a debug overlay. This is also where the
context-bridging seam flagged at the end of Phase 2 as "documented but not built" actually got
built, since a debug overlay is exactly the case that needed it. See the relevant subsections
under [Human input system](#human-input-system-phase-3) and the updated
[render pipeline](#render-pipeline-current) below.

## Guiding principles

1. **Small, single-responsibility modules.** No file should require scrolling past a screen or
   two to understand. A component that renders, computes physics, and reads input is three
   components wearing a trenchcoat.
2. **Config is data, not code.** Tunable numbers (camera FOV, particle counts, force
   constants) live in config objects, not scattered through JSX, so a later phase can expose
   them to a debug UI without hunting for magic numbers.
3. **Don't build for a phase that hasn't started.** Folders exist when they have real content.
   The planned structure below is documented so the _intent_ is clear, but empty placeholder
   directories aren't committed — an empty folder in Git is a lie (Git can't even track it).
4. **The render surface is a single seam.** Every feature mounts into one `<AetherCanvas>`;
   nothing else is allowed to construct a second WebGL context. This matters once GPU compute
   (Phase 5) needs full control over the renderer's frame loop.
5. **Core abstractions must not leak module-specific assumptions.** The engine's `Simulation`
   interface, event system, and lifecycle know nothing about positions, velocities, or
   particles — a grid-based smoke solver must fit the same contract a particle system does.
6. **Subsystems don't know about each other's sources.** The simulation engine doesn't know
   input exists; the input system doesn't know simulations exist. Where the two need to
   connect (a hand attracting particles), a small, separate interaction-layer file is the only
   code allowed to know about both — see [Human input system](#human-input-system-phase-3).

## Current structure (Phase 3)

```
src/
  app/
    App.tsx                       — composition root: providers, context bridge, scene, overlay
  scene/
    AetherCanvas.tsx               — owns the R3F <Canvas>, camera, and renderer config
    Lights.tsx                     — lighting rig, isolated so it can grow independently
  engine/                          — framework-agnostic simulation engine core (Phase 2)
    Clock.ts, EventEmitter.ts, Simulation.ts, SimulationEngine.ts, forces/, react/
  simulations/
    particles/                     — first simulation module (see below)
  input/                           — framework-agnostic human input subsystem (see below)
  interactions/
    HandAttractorBinding.tsx       — the only file that knows about both hands and forces
  ui/
    DebugOverlay.tsx                — FPS/sim-time/particle-count/hand-status HUD (polish pass)
  core/
    config/
      scene.config.ts              — camera + renderer constants
    math/
      Vector3.ts                   — Vector3Tuple, shared across input/interactions/forces
  styles/
    global.css                     — minimal reset for a full-viewport canvas app
  test/
    setup.ts                       — jest-dom matchers for Vitest
  main.tsx                         — React root
```

`engine/` is unchanged from Phase 2 — see that section below for its internals.

### `simulations/particles/` in detail

```
particles/
  ParticleBuffers.ts        — SoA typed-array state (positions/velocities/accelerations)
  ParticleSimulation.ts     — implements Simulation; owns buffers, forces, integration
  ParticleRenderer.tsx      — R3F component; zero-copy read of ParticleBuffers
  ParticleSimulationView.tsx — glue: registers the simulation with the engine, renders it
  forces/
    GravityForce.ts
    DragForce.ts
    AttractorForce.ts        — Phase 3: self-contained critically-damped spring toward a target
```

This module is the template every future simulation module (fluid, smoke, boids, ...)
follows: a typed state shape, a class implementing `Simulation`, a renderer depending only on
that state shape (never on the simulation class), and a small view component wiring lifecycle
to the engine.

### `input/` in detail

```
input/
  HumanInputProvider.ts            — generic lifecycle interface (works for hand/face/pose/eye/XR)
  smoothing/
    ExponentialMovingAverageVector3.ts — shared jitter filter for any tracked 3D point
  hand/                             — the hand-tracking domain
    HandFrame.ts                    — the stable hand.position/landmarks/velocity/confidence/isVisible shape
    coordinateConversion.ts         — MediaPipe normalized space -> Aether world space (documented)
    palmCenter.ts                   — palm-center approximation from landmark indices
    HandLandmarksRenderer.tsx       — R3F visualization; depends on HandFrame, not MediaPipe
    mediapipe/
      MediaPipeHandsProvider.ts     — first concrete HumanInputProvider<HandFrame>
      handConnections.ts            — MediaPipe's fixed 21-point hand topology
  react/
    HumanInputContext.ts
    useHumanInputProvider.ts
    HumanInputSystem.tsx            — provider-agnostic lifecycle wrapper (start/stop/context)
```

## Simulation core (Phase 2)

### Who drives the frame loop

R3F's `<Canvas>` already owns the only `requestAnimationFrame` loop in the app. The engine
does not start a second one. `SimulationEngine.step(delta)` is a plain method, called from
exactly one place — `EngineStepper`, a component whose entire job is
`useFrame((_, delta) => engine.step(delta))`. The engine itself has zero React or Three.js
imports, which is what makes it unit-testable in complete isolation (see `SimulationEngine.test.ts`)
and reusable if Aether is ever embedded outside R3F.

### Fixed timestep, not variable

`Clock` accumulates real frame time and steps simulations in fixed increments (default
1/60s) rather than passing R3F's raw variable delta straight through. Physics-like modules
(gravity, drag, and especially fluid/boids later) are numerically unstable under a variable
timestep — the classic "Fix Your Timestep" problem. Two safety valves prevent the standard
failure mode of this pattern (the "spiral of death," where a stalled tab tries to catch up
with thousands of steps at once): `maxFrameDeltaSeconds` clamps how much real time a single
frame can contribute, and `maxSubStepsPerFrame` caps how many fixed steps run per frame,
dropping owed time rather than carrying it into an ever-growing backlog.

`Clock` deliberately splits "how many steps are due" (`beginFrame`) from "advance by one step"
(`advance`), called once per actual substep from `SimulationEngine`'s loop. An earlier version
computed all of a frame's elapsed-time/frame-count advancement in one batch inside a single
`tick()` call — which meant every substep within a multi-step frame observed the _same_,
already-final `SimulationContext`, breaking anything that needed to detect per-step progress.
The test that caught this (`passes a monotonically advancing context to each step`) is a good
example of why the core has direct unit test coverage instead of only being exercised
indirectly through the particle module.

### How renderers learn a step happened

R3F has a sharp, non-obvious edge: giving _any_ `useFrame` callback a non-default render
priority silently switches the entire Canvas to manual-render mode — nothing appears on
screen unless something then calls `gl.render()` itself. That makes "priority" an unsafe tool
for ordering "simulate, then render" across two separate `useFrame` hooks.

Instead, `SimulationEngine` emits a `stepped` event (via `EventEmitter`) synchronously right
after a frame's fixed steps finish. Renderers subscribe to that event instead of running their
own `useFrame`. Ordering is guaranteed by plain function-call sequencing inside `step()`, with
no dependency on R3F internals at all.

`EventEmitter` is intentionally minimal and is only ever used for low-frequency signals
(lifecycle events, the once-per-frame `stepped` notification, `error`) — never for bulk
per-particle data. Firing an event once per rendered frame is cheap because the payload is a
small plain object; listeners pull whatever bulk state they need from a shared reference
instead of it being copied through the event. Pushing thousands of particle positions through
a pub/sub system on every frame would be the wrong tool for the job.

### The `Simulation` interface stays data-shape-agnostic

`Simulation` defines lifecycle (`init`, `step`, `reset`, `dispose`) and nothing about how a
module stores or exposes state. A generic `getState()`/buffer shape was considered and
rejected: forcing one shape here would bake particle-style assumptions (flat position/velocity
arrays) into the core, which breaks the moment a module doesn't look like that — a grid-based
smoke or fluid solver has no "positions" at all. Each module defines and exposes its own typed
output (`ParticleSimulation.buffers`, for instance); renderers depend on that module-specific
contract, not on the engine's `Simulation` interface.

`SimulationEngine.step()` wraps each simulation's `step()` call in try/catch and emits an
`error` event on failure instead of letting the exception propagate. Once more than one
simulation module runs in the same frame loop (Phase 7 realistically has several running
concurrently), one broken module should not be able to take down every other module sharing
the loop.

### Where `Force` lives, and why it isn't in the core

`Force<TState>` and the semi-implicit-Euler `integrateSemiImplicitEuler` live in
`engine/forces/`, one level below the absolute core (`Clock`, `SimulationEngine`,
`Simulation`), not inside it. A force-based, point-mass integration model fits particles and
will fit Phase 7's boids (steering forces on kinematic points) — but it doesn't fit every
future module (a grid-based smoke solver has no per-element "force" concept). Keeping it as an
opt-in shared layer means modules that don't need it aren't forced to depend on it, while
particles and boids can share the same integrator instead of each reimplementing it.

Semi-implicit (symplectic) Euler was chosen over plain explicit Euler because it's
numerically stable for damped/oscillating systems (drag, springs) at effectively no extra
cost — velocity is integrated from acceleration first, then position from the _new_ velocity.

### Configuration: convention over a shared `ConfigManager`

Each simulation module owns a typed config object and an `updateConfig(patch)` method,
rather than the engine providing a generic config-management base class. With only one module
built so far, a shared `ConfigManager` would be guessing at requirements a second and third
module haven't revealed yet — this mirrors the project's own contributing guideline of waiting
for a third real use case before extracting an abstraction. `ParticleSimulation.updateConfig`
does document the one real subtlety worth knowing: most config fields (e.g. `bounds`) are just
read live by whatever uses them, but `count` is special-cased to trigger a full buffer
reallocation, since particle count directly determines typed-array size.

Individual forces (`GravityForce`, `DragForce`) don't even get an `updateConfig` — they're
small value-holders with public mutable fields (`strength`, `coefficient`, `enabled`) plus a
pure `apply()`, simple enough that a config-update ceremony would be pure overhead.

### Debug hooks

`SimulationEngine.getStats()` returns per-simulation last-step timing plus engine-level state
(running, elapsed time, frame count) — a pull-based API with no UI consuming it yet at the time
this was written. Phase 8's performance monitor was the intended eventual consumer; the Phase 3
polish pass pulled a lightweight version of that forward (see
[DebugOverlay](#debugoverlay-and-bridging-context-into-the-canvas-tree-polish-pass) below), so
this API now has a real reader.

**Extended in the Phase 3 polish pass** with two additions, both read-only and additive (no
existing field changed shape):

- `EngineStats.fps` — a smoothed render-frame-rate estimate, computed from the `frameDeltaSeconds`
  already passed into `step()` every call (an exponential average, so a single slow frame — a GC
  pause, a dropped frame — doesn't make the displayed number visibly jump). Updated even while
  the engine is paused, since "still rendering at 60fps, just paused" is more useful to see on a
  debug readout than the number going silent.
- `Simulation.getDebugSummary?()` — an **optional** method any module can implement to expose a
  small key/value readout (`ParticleSimulation` returns `{ particleCount }`). The engine only
  forwards whatever it returns verbatim via `getStats().simulations[].debugSummary` — it doesn't
  interpret or require it. This was the deliberately minimal alternative to adding a
  particle-specific field to the generic `EngineStats`/`SimulationStepStats` shape, which would
  have repeated the exact mistake the `Simulation` interface itself was designed to avoid
  (baking one module's concept into a core type every module shares).

### Testing strategy

Because the engine core has no React or Three.js dependency, `Clock`, `EventEmitter`,
`SimulationEngine`, and `ParticleSimulation`/forces are covered by plain Vitest unit tests —
no renderer needed. `@react-three/test-renderer` (introduced in Phase 1) is reserved for
anything that actually touches the R3F scene graph: `ParticleRenderer` and
`ParticleSimulationView` are tested by mounting them against a real `SimulationEngine` and
asserting on the resulting Three.js objects (e.g. a `BufferAttribute`'s `.version` counter
bumping after `engine.step()` — note `needsUpdate` on `THREE.BufferAttribute` is a write-only
setter with no getter, so `.version` is what test assertions actually observe).

### Zero-copy simulation → render data flow

`ParticleSimulation` mutates its `Float32Array` position buffer in place every step.
`ParticleRenderer` wraps that _same array_ directly in a `THREE.BufferAttribute`
(`args={[buffers.positions, 3]}`) and, on the `stepped` event, only flips `attribute.needsUpdate
= true`. No data is ever copied between simulation and renderer — they already share the same
memory within the same JS thread. This is the cheap path today at a few hundred particles and
the pattern worth preserving as counts grow toward Phase 5's targets. It's also the seam a
future GPU backend has to honor: `ParticleRenderer` depends only on the `ParticleBuffers` data
contract, never on `ParticleSimulation`'s internals, so a GPU-backed simulation producing the
same shape of output is a drop-in replacement with no renderer changes.

### Tooling decisions worth flagging (new in Phase 2)

- **`EventEmitter<TEvents extends object>`, not `Record<string, unknown>`.** TypeScript's
  generic-constraint checking requires an explicit index signature to satisfy
  `Record<string, unknown>` — a plain `interface EngineEvents { stepped: {...} }` fails that
  check even though it's structurally fine as an event map. `object` is a weaker but
  sufficient constraint that named interfaces satisfy without needing an index signature.
- **`@typescript-eslint/no-unused-vars` now has `argsIgnorePattern: '^_'`.** Interface methods
  like `Force.apply(state, dt)` sometimes don't need every parameter (`GravityForce` ignores
  `dt`) — the underscore-prefix convention needed explicit ESLint config to not conflict with
  `strictTypeChecked`'s defaults.
- **`@typescript-eslint/unbound-method` is off in `*.test.ts(x)` files.** The
  `expect(sim.step).toHaveBeenCalledTimes(n)` spy-assertion idiom extracts an unbound method
  reference by design; the rule's "you might lose `this` binding" concern doesn't apply to
  Vitest assertions. This is the standard, widely-used exception for TS + Vitest projects.
- **`no-confusing-void-expression` has `ignoreArrowShorthand: true`.** Without it,
  `expect(() => fn()).toThrow()` — a completely standard Vitest idiom — is flagged. The option
  keeps the rule useful for genuinely ambiguous cases (void in a ternary, etc.) while allowing
  arrow-shorthand side-effect calls.

## Human input system (Phase 3)

### `HumanInputProvider` stays as silent about data shape as `Simulation` does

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

This is the exact same move as Phase 2's `Simulation` interface: lifecycle plus a subscription,
nothing about what "tracking data" looks like. `HandFrame` (the `hand.position` /
`hand.landmarks` / `hand.velocity` / `hand.confidence` / `hand.isVisible` shape the brief asked
for) is a hand-_domain_ type defined one level down, in `input/hand/`, not baked into the
provider interface. A future `PoseTrackingProvider` or `FaceTrackingProvider` implements the
same `HumanInputProvider` contract with its own frame type (`PoseFrame`, `FaceFrame`) — nothing
about `HumanInputProvider`, `HumanInputSystem`, or the React bindings needs to change.

### Frame delivery is a subscription, not React state — same reason as Phase 2

`HumanInputContext` provides the `HumanInputProvider` _instance_, never per-frame data. Hand
tracking can produce frames as fast as the camera and model allow (roughly display refresh
rate); pushing that through `useState`/context value changes would force a React re-render on
every consumer on every frame. `HandLandmarksRenderer` and `HandAttractorBinding` both
subscribe to `provider.onFrame()` directly inside a `useEffect` and mutate Three.js
objects/refs imperatively — the same pattern `ParticleRenderer` uses for the engine's `stepped`
event. This consistency isn't incidental: both problems (bulk/high-frequency data crossing a
React boundary) are the same problem, so they get the same solution.

### Two independent frame-driven loops, on purpose

`EngineStepper` drives the simulation from R3F's render loop. `MediaPipeHandsProvider` drives
its own detection loop, entirely separate from R3F's. This is _not_ the mistake Phase 2 avoided
(never run two loops competing to do the same job) — camera capture and ML inference are a
genuinely independent subsystem with their own natural cadence, decoupled from whether the 3D
scene is even rendering. Hand tracking should keep running at its own pace regardless of the
simulation's frame rate, not be throttled by it or throttle it.

### Scheduling detection off real camera frames, not display refresh (polish pass)

The detection loop originally rescheduled itself with plain `requestAnimationFrame`, which
fires once per _display_ refresh — on a 120Hz display with a 30fps camera, that's running full
hand-landmark inference roughly four times for every actual new frame the camera delivered,
burning CPU/GPU/battery for three redundant, identical results out of four. `MediaPipeHandsProvider`
now prefers `HTMLVideoElement.requestVideoFrameCallback`, which fires once per _actual new video
frame_ instead, and falls back to `requestAnimationFrame` (feature-detected via
`'requestVideoFrameCallback' in video`) in browsers that don't support it yet (older
Firefox/Safari). `releaseResources()` cancels whichever mechanism is actually in use.

### Coordinate conversion, documented step by step

`coordinateConversion.ts` converts MediaPipe's normalized image-space landmarks (`x, y` in
`[0, 1]`, origin top-left, `y` down; `z` roughly wrist-relative depth) into Aether world space
through five named, isolated steps: optional X-mirroring (for a natural front-camera "mirror"
feel), linear remap of X and Y into a configurable interaction volume, a Y-axis flip (image Y
grows down, world Y grows up), a configurable vertical offset, and a depth scale for Z. Every
constant (`worldHalfExtent`, `worldCenterY`, `worldCenterZ`, `depthScale`, `mirrorX`) is a named
field on `CoordinateConversionConfig` with an inline comment explaining what it controls — the
brief's "avoid magic numbers, document every conversion" requirement, applied literally.

This is a deliberate linear remap into a configurable volume, not a perspective-accurate
unprojection of camera space. That's a real simplification, called out so it isn't mistaken for
an oversight — revisit if the tracked hand ever needs to visually line up with a passthrough
camera feed (an AR-style view).

Palm position uses landmark 0 (wrist) averaged with the four MCP joints (5, 9, 13, 17) rather
than the wrist alone (`palmCenter.ts`) — the wrist sits at the base of the hand, not its center,
which reads as visibly off for a "magnet in the palm" interaction.

### Smoothing is a shared primitive, not a per-provider hack

Raw ML landmark output is visibly jittery frame-to-frame even when a hand is actually still.
`ExponentialMovingAverageVector3` lives in `input/smoothing/`, not inside
`MediaPipeHandsProvider`, because every future tracking source (face, pose, eye) will have the
identical problem — this isn't speculative reuse, it's the same noise source recurring by
construction (all of them are per-frame ML model output).

`MediaPipeHandsProvider` smooths all 21 landmarks individually (one `ExponentialMovingAverageVector3`
per landmark index), and derives the palm center from the _smoothed_ landmarks — not the other
way around. An earlier version only smoothed the derived palm-center position, leaving the raw
landmarks (and therefore `HandLandmarksRenderer`'s visualized skeleton) jittery even though the
attraction target was smooth. Smoothing upstream, once, fixes that inconsistency and is also
simpler: the palm center no longer needs its own separate smoother. Velocity is then derived
from consecutive smoothed positions rather than smoothed separately, avoiding double-smoothing
complexity for no real benefit.

### Why attraction needed to be a self-contained damped spring, not just "a force"

A plain proportional attraction force (`acceleration = k * (target - position)`) paired with
the simulation's existing `DragForce` (tuned for gravity-driven falling, not for this) works out
to a damping ratio around 0.03 at the values that feel right for gravity — badly underdamped.
Particles would visibly overshoot the target and oscillate around it, the opposite of "particles
smoothly move toward the palm." `AttractorForce` computes its own damping term
(`2 * sqrt(strength) * damping`, with `damping = 1` meaning critically damped) so it reads
particle velocity and counteracts it directly, independent of whatever `DragForce` happens to be
configured elsewhere. `AttractorForce.test.ts` verifies this with an actual integration loop —
one test confirms the default (critically damped) configuration never overshoots the target by
more than a small numerical tolerance, and a second, deliberately underdamped configuration is
asserted to overshoot, as a contrast check that the physics reasoning (not just the test) is
correct.

### The `interactions/` layer: the only code allowed to know about both sides

`AttractorForce` takes a `targetRef: { readonly current: Vector3Tuple | null }` — structurally
compatible with a React ref, but not a React type, so `simulations/particles/` still has no
framework dependency. `HandAttractorBinding` (in the new `interactions/` folder) is the only
file in the codebase that imports both `HandFrame`-shaped input and particle-force-shaped
output: it subscribes to `provider.onFrame`, and writes `frame.position` (or `null`, when not
visible or below a confidence threshold) into that ref. `App.tsx` creates the ref and hands it
to both sides; neither `input/` nor `simulations/particles/` import from each other at all.

This directly satisfies the brief's requirement that another input source could replace
MediaPipe without touching the simulation: swapping `MediaPipeHandsProvider` for, say, a future
`XrHandInputProvider` that produces the same `HandFrame` shape requires changing exactly one
line in `App.tsx` (`createProvider={() => new MediaPipeHandsProvider()}`) — `HandAttractorBinding`,
`AttractorForce`, `ParticleSimulation`, and `HandLandmarksRenderer` all stay untouched.

`interactions/` is where Phase 1's roadmap already expected gesture-to-force mapping to live
(originally slated for Phase 4) — it's pulled forward one phase here because Phase 3's own
"open hand attracts" requirement is, by definition, interaction-layer work. Phase 3
deliberately treats "a hand is tracked" as the entire gesture (no open/closed classification
yet); real gesture recognition (pinch, grab) is Phase 4 work that changes what
`HandAttractorBinding` writes and under what conditions, without touching `HumanInputProvider`,
`HandFrame`, or `AttractorForce`.

### Rendering landmarks reuses the Phase 2 zero-copy pattern exactly

`HandLandmarksRenderer` allocates its position buffers once via `useState` (not `useRef` —
reading `.current` during render is flagged by `eslint-plugin-react-hooks`'s newer `refs` rule,
and `useState`'s value is exactly what's needed: a stable reference safe to read during render
_and_ mutate later) and writes landmark positions into those buffers in place on each
`provider.onFrame` callback, flagging `needsUpdate` — the identical technique
`ParticleRenderer` uses for particle positions. The 21-point skeleton (`handConnections.ts`) is
MediaPipe's fixed, published hand topology, rendered as `THREE.LineSegments` with a stock
`LineBasicMaterial` — no custom shaders, per the brief.

### Error handling

`MediaPipeHandsProvider.start()` wraps camera acquisition and HandLandmarker/WASM setup in a
single try/catch: any failure (permission denied, no camera, model fetch failure) releases
whatever was already acquired (camera tracks stopped, video element removed) before setting
`status` to `{ phase: 'error', error }` and rejecting — a failure partway through never leaves
a dangling camera light on. The detection loop itself is also wrapped: if `detectForVideo`
or frame-building ever throws (an out-of-contract MediaPipe result, for instance), the provider
releases its resources and reports `error` status instead of the loop silently dying while
still claiming to be `running`.

**GPU→CPU delegate fallback (polish pass).** `HandLandmarker` is first created with
`delegate: 'GPU'` (MediaPipe's faster path); if that initialization throws — which happens on a
non-trivial slice of real-world browser/GPU combinations, not a hypothetical edge case — it's
retried once with `delegate: 'CPU'` before giving up. Without this, those users would get a
permanently broken hand tracker instead of a working, if somewhat slower, CPU-backed one.

### Lazy-loading MediaPipe (polish pass)

`@mediapipe/tasks-vision` was originally a static import at the top of `MediaPipeHandsProvider.ts`,
which put its JS in the app's critical bundle even for a visitor who never grants camera
permission. It's now imported dynamically (`await import('@mediapipe/tasks-vision')`) inside
`start()`, so it — and the WASM/model it then fetches — only loads once someone actually reaches
that point. Vite code-splits this automatically: the production build now produces a separate
~153KB `vision_bundle` chunk instead of folding it into the main bundle, which dropped by a
corresponding amount. Type-only imports (`import type { HandLandmarker, HandLandmarkerResult }`)
are unaffected — they're erased at compile time regardless, so typing didn't need to change.

### Testing strategy

Pure logic (`coordinateConversion`, `palmCenter`, `ExponentialMovingAverageVector3`,
`AttractorForce`) gets plain Vitest unit tests, same as Phase 2's forces. `MediaPipeHandsProvider`
is tested by mocking `@mediapipe/tasks-vision`, `navigator.mediaDevices.getUserMedia`, and
`HTMLVideoElement.prototype.play`, then driving a manually-captured `requestAnimationFrame`
callback one tick at a time — this tests the orchestration logic actually written (permission
flow, cleanup ordering, error propagation, frame building) without needing genuine camera
hardware or WASM execution, the same philosophy `SimulationEngine.test.ts` used fake
`Simulation` objects for in Phase 2. `HumanInputSystem`, `HandAttractorBinding`, and
`HandLandmarksRenderer` are each tested against a small hand-written fake `HumanInputProvider`
(a `Set`-backed `onFrame` with a test-only `emit` helper) rather than the real MediaPipe
provider, keeping those tests fast and focused on the React wiring they actually own. The GPU→CPU
fallback and requestVideoFrameCallback-vs-requestAnimationFrame scheduling added in the polish
pass are tested the same way — mocked `HandLandmarker.createFromOptions` rejecting once to
force the fallback path, and a prototype-level stub of `requestVideoFrameCallback` added only
for the tests that need it, so the rest of the suite keeps exercising the (default-in-jsdom)
`requestAnimationFrame` fallback path.

**`App.tsx` can't be tested end-to-end through `@react-three/test-renderer` (polish pass
finding).** `App` renders a real `<AetherCanvas>`/`<Canvas>`, which needs a real WebGL context
and a `ResizeObserver` jsdom doesn't provide — test-renderer is for scene _content_, not for a
component that constructs its own genuine Canvas. Rather than deep-polyfill jsdom to force it
through (which wouldn't validate anything real about WebGL behavior anyway),
`src/app/contextBridge.test.tsx` tests the exact mechanism `App`'s `Scene` component relies on —
the same two contexts, the same `useContextBridge` call, the same consumer hooks — confirming a
component rendered inside the bridge observes the identical `SimulationEngine`/
`HumanInputProvider` instances as one rendered outside it. Whole-app composition is otherwise
verified by manual review and a dev-server module-resolution check, not an automated test — worth
knowing if this gets revisited later, since it's a real (if inherent-to-R3F) coverage gap, not
an oversight.

Global test setup (`src/test/setup.ts`) now also calls `@testing-library/react`'s `cleanup()` in
an `afterEach` — `DebugOverlay.test.tsx` was the first test file in the project to run multiple
`render()` calls in one file and assert with global DOM queries (`screen.getByText`), which
surfaced that nothing was unmounting previous renders between tests; matches were silently
picking up leftover DOM from earlier tests in the same file.

### Tooling decisions worth flagging (new in Phase 3)

- **`eslint-plugin-react-hooks`'s `refs` rule shaped two design choices.** Reading `ref.current`
  during render (even inside a closure that only reads it later, as in a `getTarget` callback)
  is flagged. This is _why_ `AttractorForce` takes a ref object directly instead of a getter
  closure, and why `HandLandmarksRenderer`'s typed-array buffers are `useState` values instead
  of `useRef` values — both sidestep the rule by construction rather than suppressing it.
- **`MutableRefObject` is deprecated in favor of `RefObject`** as of the React types this
  project pulls in — React 19 collapsed the old mutable/read-only ref type distinction.
- **Parameter-property constructor shorthand (`constructor(private readonly x: number)`) fails
  under `erasableSyntaxOnly`.** That tsconfig option (set in Phase 1) disallows any TypeScript
  syntax that requires emitting more than type erasure — parameter properties need a synthesized
  `this.x = x` assignment, so they're written out longhand instead.
- **`react-hooks/static-components` flags `useContextBridge`'s returned component (polish
  pass).** The rule assumes a component "created" during render (via a hook call, then rendered
  directly) will get a fresh identity every render, which would reset descendant state. Reading
  drei's actual source shows `useContextBridge` wraps its return in `useMemo(..., [])`, so the
  reference genuinely is stable — the rule just can't see through that memoization from the call
  site. Suppressed with a targeted `eslint-disable-next-line` and a comment explaining why,
  rather than disabling the rule project-wide (it's a real, useful check everywhere else).

## DebugOverlay and bridging context into the Canvas tree (polish pass)

The debug overlay needs to read `SimulationEngine.getStats()` and `HumanInputProvider.status`/
frames, and it's a plain HTML `<div>` overlay, not a 3D scene element — it has no reason to be a
Canvas child. But `SimulationEngineProvider` and `HumanInputSystem` were, before this pass,
rendered _inside_ `<AetherCanvas>`, meaning their contexts only existed inside R3F's separate
reconciler tree. This was flagged as a known limitation at the end of Phase 2 ("if a future phase
needs engine access from outside the Canvas... the provider moves up to App-level and gets
bridged into the Canvas tree via drei's `<ContextBridge>`") — a debug overlay is exactly that
future phase.

**What changed in `App.tsx`:** `SimulationEngineProvider` and `HumanInputSystem` now wrap
`AetherCanvas` from the outside, instead of being its children. A new `Scene` component (also in
`App.tsx`) is rendered inside that outer tree, and is the thing that actually renders
`<AetherCanvas>`. Inside `Scene`, `useContextBridge(SimulationEngineContext, HumanInputContext)`
captures the current values of both contexts and returns a `ContextBridge` component; everything
that needs to run inside the Canvas (`EngineStepper`, `HandAttractorBinding`,
`HandLandmarksRenderer`, `ParticleSimulationView`) is rendered inside `<ContextBridge>`, which
re-provides the same engine/provider instances to R3F's reconciler tree. `DebugOverlay`, rendered
as a plain sibling of `Scene` (not inside `<AetherCanvas>` at all), reads both contexts directly
with the ordinary `useSimulationEngine()`/`useHumanInputProvider()` hooks — no bridge needed for
that direction, since it's already in the same (outer) React tree the providers live in.

This is a real architectural change, not a workaround: `AetherCanvas` itself is untouched and
still has no idea a simulation engine or input system exists (it stays usable as a plain R3F
surface, exactly as documented in Phase 1), and neither `SimulationEngine` nor
`HumanInputProvider` gained any awareness of React, Canvas, or bridging — the bridge is pure
composition glue that lives in `App.tsx` alone.

### `DebugOverlay`

A single `<div>`, absolutely positioned over the canvas (`position: fixed`, `pointerEvents:
'none'` so it never intercepts `OrbitControls` drag input), showing FPS, simulation elapsed
time, total particle count, and hand-tracking status/confidence. Toggled with the `d` key.

It polls both `engine.getStats()` and the latest hand frame on a 250ms interval rather than
updating on every engine step or every hand-tracking frame — this is the same "don't push
high-frequency data through React state/reconciliation" principle used everywhere else in the
codebase (`ParticleRenderer`'s `stepped` subscription, `HandLandmarksRenderer`'s `onFrame`
subscription), just applied in the other direction: a human reading a debug HUD doesn't benefit
from it updating 60 times a second, so throttling the _read_ side to a human-legible rate avoids
re-rendering an HTML tree at simulation/tracking frame rate for no visible benefit. The hand
frame itself is still captured every frame (via a ref, not state) so the polled snapshot is
always reasonably fresh — only the _display update_ is throttled.

Particle count is read via the `getDebugSummary` extension (see [Debug hooks](#debug-hooks)
above) and summed across all registered simulations that implement it, rather than looked up by
a hardcoded `'particles'` id — correct if a second particle-like module is ever registered
alongside this one.

## Planned structure (documented ahead of time, not yet created)

| Directory                                  | Lands in | Responsibility                                                                 |
| ------------------------------------------ | -------- | ------------------------------------------------------------------------------ |
| `interactions/` (more)                     | Phase 4  | Gesture classification (pinch, grab) and more force mappings (vortex, repel)   |
| `gpu/`                                     | Phase 5  | GPGPU simulation (render-target ping-pong, later WebGPU compute passes)        |
| `postprocessing/`                          | Phase 6  | Bloom, tone mapping, FXAA, motion blur pass composition                        |
| `simulations/*` (more)                     | Phase 7  | Additional modules: galaxy, fluid, smoke, boids, black hole                    |
| `input/pose/`, `input/face/`, `input/eye/` | Phase 7+ | Additional `HumanInputProvider` implementations, same pattern as `input/hand/` |
| `ui/` (more)                               | Phase 8  | Controls panel, full performance monitor, landing page                         |

`particles/`, `forces/`, `hand-tracking/` (now `input/`), a first pass at `interactions/`, and a
first (debug-only) piece of `ui/` (`DebugOverlay`, added in the Phase 3 polish pass) have been
removed from this table — they're real, implemented code now, documented above instead of here.

## Render pipeline (current)

```
main.tsx
  └─ App.tsx                              (owns attractorTargetRef, shared below)
       └─ SimulationEngineProvider         (owns one SimulationEngine; OUTSIDE the Canvas)
            └─ HumanInputSystem            (owns one HumanInputProvider; OUTSIDE the Canvas)
                 ├─ Scene
                 │    └─ AetherCanvas.tsx          (owns Canvas, camera, renderer, background)
                 │         ├─ Lights.tsx
                 │         └─ ContextBridge         (from useContextBridge, called in Scene)
                 │              ├─ EngineStepper        (the only simulation useFrame)
                 │              ├─ HandAttractorBinding  (writes frames -> attractorTargetRef)
                 │              ├─ HandLandmarksRenderer (subscribes to 'onFrame'; points + skeleton)
                 │              └─ ParticleSimulationView
                 │                   └─ ParticleRenderer  (subscribes to 'stepped'; <points>)
                 │                        (forces: Gravity, Drag, Attractor(attractorTargetRef))
                 └─ DebugOverlay          (plain HTML sibling of Scene, NOT inside the Canvas)
```

`SimulationEngineProvider` and `HumanInputSystem` moved above `AetherCanvas` in the Phase 3
polish pass — previously both were rendered as children of `AetherCanvas`, which worked for
everything built through Phase 3's first pass (all of it lived inside the Canvas tree) but
couldn't support `DebugOverlay`, a plain HTML element with no reason to be inside `<Canvas>`.
`Scene` (in `App.tsx`) calls `useContextBridge(SimulationEngineContext, HumanInputContext)` and
renders everything that needs R3F (`EngineStepper` and friends) inside the returned
`ContextBridge` component, so they still see the same engine/provider instances despite
`<Canvas>` mounting a separate React reconciler that plain context can't cross on its own.
`AetherCanvas` itself is unchanged — still just a camera/renderer/lights surface with no idea any
of this exists, exactly as designed in Phase 1.

Two independent per-frame sources feed the particle simulation without knowing about each
other: `EngineStepper` (R3F's render loop, driving `Clock`/fixed timestep) and
`MediaPipeHandsProvider`'s own detection loop (camera/ML cadence, driving `HandFrame` delivery,
scheduled via `requestVideoFrameCallback` when available). `AttractorForce` only ever reads
whatever `attractorTargetRef.current` last was, whenever the simulation happens to step — no
synchronization between the two loops is needed beyond that.

`AetherCanvas` caps device pixel ratio at 2 (`RENDERER_CONFIG.maxDpr`) — uncapped DPR on a
5K/Retina display multiplies fragment shader cost for no visible benefit past 2x, and that
cost only grows as particle counts and postprocessing passes stack up in later phases.
