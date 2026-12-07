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

**Scope note (v0.4):** Same principle, applied to interaction. Aether has a generic interaction
system, not "an attraction feature." A single-purpose `HandAttractorBinding` component (built in
Phase 3, hardened in the polish pass) has been replaced entirely — attraction now lives as one
of three independent, runtime-switchable `Interaction` implementations
(`AttractInteraction`/`RepelInteraction`/`VortexInteraction`), orchestrated by a new
`InteractionManager`. Neither `input/` nor `engine/`/`simulations/particles/` changed in any way
that affects their own contracts — the whole redesign is contained within `interactions/`. See
[Interaction system (v0.4)](#interaction-system-v04) below.

**Scope note (Phase 5 — Gesture Intelligence):** Gesture _recognition_ is new; the interaction
architecture it plugs into is not, and was not changed. A new `gestures/` subsystem classifies
`HandFrame`s into named gestures (open hand, closed fist, pinch, point, swipe); a thin binding
maps each recognized gesture to `InteractionManager.activate(id)` — the exact same call
`InteractionKeyboardSwitcher` already made for keyboard input. `HumanInputProvider` and
`HandFrame` are untouched; `Interaction` and `InteractionManager` are untouched. Three new
interactions (Grab, Shockwave, Focused Force) were added using the established
`Interaction`/`Force` pattern, not a new one. See
[Gesture recognition (Phase 5)](#gesture-recognition-phase-5) below.

**Numbering note:** "Phase 5" is the label this unit of work (gesture classification) was
requested under. `ROADMAP.md` had separately reserved "Phase 4" for gesture classification and
"Phase 5" for GPU compute — what's built in this section _is_ that Phase 4 work. GPU compute was
later built under the same "Phase 5" label it was originally reserved under (see
[GPU particle backend](#gpu-particle-backend)) — so, confusingly, both senses of "Phase 5" are now
real, finished work, just not the same work. Two more numbering quirks worth knowing about rather
than tripping over: file-tree comments and section titles elsewhere in this document tag
gesture-classification-era code as "(Phase 5)" too (`GrabForce.ts`, `GestureInteractionBinding.tsx`,
"Current structure (Phase 5)") — a third, informal use of the same label, meaning "landed in this
unit of work," not a fourth distinct phase. And the roadmap's numbering briefly switches from
"Phase N" to "v0.4" for the interaction-system milestone before reverting to "Phase N" afterward —
a one-off naming choice from that point in time, not a scheme change worth propagating forward.
None of this is meant to be reconciled into one clean sequence; `ROADMAP.md` is the canonical,
current-state list if you need one.

**Scope note (rendering pass):** Taken out of roadmap order, ahead of GPU compute — the bloom
and tone-mapping slice of `ROADMAP.md`'s "Phase 6 — Rendering" entry (HDR, motion blur, and FXAA
remain unbuilt). `ParticleRenderer`'s flat `pointsMaterial` was replaced with a custom
`THREE.ShaderMaterial` (soft radial glow, velocity-driven size/color, additive blending), and
`AetherCanvas` now renders through `@react-three/postprocessing`'s `EffectComposer` with a `Bloom`
pass plus `ACESFilmicToneMapping`. No new architecture: `ParticleRenderer` still depends only on
`ParticleBuffers`, and `AetherCanvas` still just owns the render surface (see
[Guiding principle 4](#guiding-principles)). See
[Shader material and bloom](#shader-material-and-bloom-rendering-pass-no-new-architecture) below
for the full design.

**Scope note (GPU particle backend):** `ROADMAP.md`'s "Phase 5 — GPU compute" entry, same
numbering caveat as above — pulled forward under this label rather than reconciled into one
sequence.
`GpuParticleSimulation` implements the exact same `Simulation` interface `ParticleSimulation`
(CPU) does — `SimulationEngine`, `Simulation`, `HumanInput`, `InteractionManager`, the gesture
system, and `DebugOverlay`'s existing structure are all unchanged (`DebugOverlay` gained one new
readout line, not a redesign — see below). GPU compute runs via `THREE.GPUComputationRenderer`
(three's own official GPGPU utility, already inside the `three` package — no new dependency), not
a hand-rolled render-target ping-pong, which is what the "planned structure" table already
reserved this seam for. `ParticleSimulationView` — already documented as "the seam a future GPU
backend swaps behind" — is the one file that actually branches on backend; every `Interaction`
and `Force` class keeps working completely unmodified, except six of the eight forces gained
small public getters (their target refs were `private`, unreachable from outside the class) and
`ShockwaveForce` had its decay-clock logic extracted into a shared private helper. See
[GPU particle backend](#gpu-particle-backend) below for the full design.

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
   nothing else is allowed to construct a second WebGL context. In the event, the GPU particle
   backend (see [GPU particle backend](#gpu-particle-backend)) didn't need to take control of the
   renderer's frame loop after all — `GPUComputationRenderer.compute()` runs as a plain call
   inside the existing `SimulationEngine.step()` cycle — but the single-seam rule is still what
   made that possible without `AetherCanvas` itself needing to change.
5. **Core abstractions must not leak module-specific assumptions.** The engine's `Simulation`
   interface, event system, and lifecycle know nothing about positions, velocities, or
   particles — a grid-based smoke solver must fit the same contract a particle system does.
6. **Subsystems don't know about each other's sources.** The simulation engine doesn't know
   input exists; the input system doesn't know simulations exist. Where the two need to
   connect (a hand attracting particles), a small, separate interaction-layer file is the only
   code allowed to know about both — see [Human input system](#human-input-system-phase-3).

## Current structure (Phase 5)

```
src/
  app/
    App.tsx                       — composition root: providers, context bridge, scene, overlay
  scene/
    AetherCanvas.tsx               — owns the R3F <Canvas>, camera, renderer config, and the
                                      bloom/tone-mapping postprocessing pipeline
    Lights.tsx                     — lighting rig, isolated so it can grow independently
  engine/                          — framework-agnostic simulation engine core (Phase 2)
    Clock.ts, EventEmitter.ts, Simulation.ts, SimulationEngine.ts, forces/, react/
  simulations/
    particles/                     — first simulation module (see below)
  input/                           — framework-agnostic human input subsystem (see below)
  gestures/                        — gesture classification subsystem (see below)
    Gesture.ts, hand/
  interactions/                     — generic interaction layer (see below)
    Interaction.ts, InteractionManager.ts, react/, particles/
  ui/
    DebugOverlay.tsx                — FPS/sim-time/particle-count/hand-status/gesture/interaction HUD
  core/
    config/
      scene.config.ts              — camera + renderer constants
    math/
      Vector3.ts                   — Vector3Tuple, shared across input/interactions/forces
    ReadableRef.ts                  — { current: T } shape, shared by every particle Force
  styles/
    global.css                     — minimal reset for a full-viewport canvas app
  test/
    setup.ts                       — jest-dom matchers for Vitest, RTL cleanup
  main.tsx                         — React root
```

`engine/` is unchanged from Phase 2 — see that section below for its internals.

### `simulations/particles/` in detail

```
particles/
  ParticleBuffers.ts          — SoA typed-array state (positions/velocities/accelerations)
  ParticleSimulation.ts       — implements Simulation (CPU backend); owns buffers, forces, integration
  ParticleSimulationView.tsx  — glue: picks a backend, registers the simulation, renders it
  ParticleRenderer.tsx        — CPU-backend R3F renderer; zero-copy read of ParticleBuffers
  GpuParticleRenderer.tsx     — GPU-backend R3F renderer; samples position/velocity textures
  particleGlowShading.ts      — fragment shader + color/size defaults shared by both renderers
  forces/
    GravityForce.ts
    DragForce.ts
    AttractorForce.ts        — Phase 3: self-contained critically-damped spring toward a target
    RepelForce.ts             — v0.4: inverse-square push away from a target
    VortexForce.ts            — v0.4: tangential + inward orbit around an axis through a target
    GrabForce.ts               — Phase 5: short-range strong pull (Pinch)
    ShockwaveForce.ts          — Phase 5: event-triggered decaying pulse (Swipe)
    FocusedForce.ts            — Phase 5: narrow directional beam (Point)
  gpu/                         — GPU particle backend (see below)
    computeTextureSize.ts      — particle count -> square compute-texture side length
    GpuCapabilities.ts         — detectGpuComputeSupport(renderer): float-color-buffer + vertex-texture check
    buildForceUniforms.ts      — pure: forces array -> flat, shader-ready uniform values
    particleComputeShaders.ts  — GLSL: all 8 forces + integration, ported from forces/*.ts
    GpuParticleSimulation.ts   — implements Simulation (GPU backend), via GPUComputationRenderer
    createParticleSimulation.ts — backend factory: capability probe + graceful CPU fallback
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

### `gestures/` in detail

```
gestures/
  Gesture.ts                        — the recognized-gesture string union
  hand/
    geometry.ts                     — distance(), isFingerExtended(), shared landmark index constants
    detectOpenHand.ts
    detectClosedFist.ts
    detectPinch.ts
    detectPoint.ts                  — four stateless per-frame pose classifiers
    SwipeDetector.ts                — the one stateful, motion-based gesture
    HandGestureRecognizer.ts        — combines all five into one recognize(frame) call
    handPoseFixtures.ts             — test-only synthetic landmark builder (no describe/it; not a test file)
```

See [Gesture recognition (Phase 5)](#gesture-recognition-phase-5) below for the full design.

### `interactions/` in detail

```
interactions/
  Interaction.ts                    — generic lifecycle interface (works for any input/output pairing)
  InteractionManager.ts             — registry, mutually-exclusive activation, error isolation
  react/
    InteractionManagerContext.ts
    useInteractionManager.ts
    InteractionManagerProvider.tsx   — owns one manager; registers + optionally activates on mount
    InteractionInputBinding.tsx      — forwards HumanInputProvider frames to the manager
    InteractionKeyboardSwitcher.tsx  — keyboard (1-6) -> manager.activate(id)
    GestureInteractionBinding.tsx    — recognized gesture -> manager.activate(id) (Phase 5)
  particles/                         — interactions that drive the particle simulation
    AttractInteraction.ts            — migrated from Phase 3's HandAttractorBinding
    RepelInteraction.ts
    VortexInteraction.ts
    GrabInteraction.ts               — Phase 5: short-range strong pull (Pinch)
    ShockwaveInteraction.ts          — Phase 5: event-triggered decaying pulse (Swipe)
    FocusedForceInteraction.ts       — Phase 5: narrow directional beam (Point)
```

See [Interaction system (v0.4)](#interaction-system-v04) and
[Gesture recognition (Phase 5)](#gesture-recognition-phase-5) below for the full design.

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

`AttractorForce` (and, since v0.4, `RepelForce`/`VortexForce`) take a
`targetRef: { readonly current: Vector3Tuple | null }` — structurally compatible with a React
ref, but not a React type, so `simulations/particles/` still has no framework dependency.
Code in `interactions/` is the only code in the codebase that imports both `HandFrame`-shaped
input and particle-force-shaped output — that boundary hasn't moved since Phase 3, only what
lives on the `interactions/` side of it has grown considerably. See
[Interaction system (v0.4)](#interaction-system-v04) below for the current shape of that layer —
a single-purpose `HandAttractorBinding` component (Phase 3) has been replaced by a generic
`InteractionManager` plus three independent `Interaction` implementations.

`interactions/` is where Phase 1's roadmap already expected gesture-to-force mapping to live
(originally slated for Phase 4) — it was pulled forward into Phase 3 because "open hand
attracts" was, by definition, interaction-layer work, and pulled forward again into v0.4 for
repel/vortex and the runtime switch. Real gesture _classification_ (distinguishing an open hand
from a pinch or a fist, rather than just "a hand is tracked") was genuine Phase 4 work at the
time this section was written — it's since been built; see
[Gesture recognition](#gesture-recognition-phase-5) below.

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
time, total particle count, hand-tracking status/confidence, and (as of v0.4) the currently
active interaction. Toggled with the `d` key.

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
alongside this one. As of v0.4 it also reads `InteractionManager.getState().activeId`, via its
own hook — see below.

## Interaction system (v0.4)

### The scaling problem this replaces

Phase 3 wired attraction with a single-purpose `HandAttractorBinding` component: it subscribed
to `HumanInputProvider.onFrame`, applied a confidence threshold, and wrote the result into a ref
that one hardcoded `AttractorForce` instance read. That was the right amount of architecture for
_one_ interaction. It does not generalize to three (this phase) or more (later): there's no
lifecycle for "which one is currently doing anything," no shared registration/switching
mechanism, and adding Repel or Vortex would have meant either three separate binding components
each independently subscribing to the same provider, or one binding component that has to know
about all three forces and which one is "on" — coupling that keeps growing with every new mode.

### `Interaction<TFrame>`: the same move as `Simulation` and `HumanInputProvider`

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

Generic over `TFrame`, lifecycle-only, and silent about what an interaction actually _does_ —
the third time this exact shape of design decision has been made in this codebase (after
`Simulation` in Phase 2 and `HumanInputProvider` in Phase 3). An interaction that drives
particle forces and a hypothetical future one that drives a camera rig both implement the same
five methods; what either one translates input into is entirely its own business. That's what
keeps this generic interface — and `InteractionManager`, which only ever calls these five
methods — ignorant of `ParticleBuffers`, `Force`, or any other simulation-specific type.

The React bindings (`InteractionManagerContext`, `useInteractionManager`,
`InteractionManagerProvider`) are, like `HumanInputContext`, concretely typed to `HandFrame`
rather than generic — same rationale: if a second input domain ever drives its own interaction
set, it gets its own context tree rather than this one growing a union type.

### `InteractionManager`: registration, mutually-exclusive activation, error isolation

Exactly one interaction is active at a time — the brief's "runtime interaction switch" is
inherently exclusive-choice (keys 1/2/3 select a mode, they don't layer effects), so
`InteractionManager` enforces that directly: `activate(id)` deactivates whatever's currently
active before activating the next one. Not a singleton — instantiated explicitly per
`InteractionManagerProvider` (one per app/test), same reasoning as `SimulationEngine` and every
`HumanInputProvider` instance: isolated state, nothing shared globally to leak between tests or
multiple mounts.

**Fault isolation, and a real bug it caught.** `onInputFrame`/`activate`/`deactivate` are each
wrapped in try/catch. If the active interaction's `onInputFrame` throws, the manager deactivates
it rather than leaving it running in a possibly-broken state — and critically, rather than
letting the exception propagate up through `provider.onFrame`'s listener loop, which would
otherwise take down _every other_ listener on that same provider (including, in principle, a
future second `InteractionInputBinding` for a different input domain) and trip
`MediaPipeHandsProvider`'s own top-level error handling, incorrectly tearing down the whole
camera pipeline over a bug in interaction code that has nothing to do with tracking.

Writing the test for this (`InteractionManager.test.ts`, "isolates a failure in onInputFrame by
deactivating rather than propagating") caught a genuine bug during development: the internal
`deactivateActive()` cleanup helper unconditionally cleared `lastError` to `null` after a
_successful_ deactivate call — which, when called from inside `onInputFrame`'s own catch block
as cleanup, immediately erased the very error that catch block had just recorded. Fixed by
making `deactivateActive()` only ever _set_ `lastError` (on its own failure), never clear it on
success; only a subsequent successful `activate()` or `onInputFrame()` clears it. This is
exactly the kind of bug a plausible-looking error-handling path hides until something asserts on
the actual resulting state, not just "did it throw."

### Interactions own their Force and target ref; the simulation only ever sees `enabled`

`AttractInteraction`, `RepelInteraction`, and `VortexInteraction` each construct their own Force
(`AttractorForce`/`RepelForce`/`VortexForce`) and their own private target ref in their
constructor, with the force starting `enabled = false`. `activate()`/`deactivate()` just flip
that flag; `deactivate()` additionally clears the target ref to `null` so re-activating later
doesn't momentarily use a stale position. `onInputFrame(frame)` applies the same
visibility/confidence gating Phase 3's `HandAttractorBinding` used, now duplicated across the
three (small, ~10-line) interactions rather than shared — three near-identical copies read more
clearly here than a premature shared base class would, and if a fourth interaction reveals a
genuinely reusable piece, that's the moment to extract one.

All three forces are registered with `ParticleSimulation` simultaneously (see `App.tsx`), and
stay registered for the app's entire lifetime — switching interactions never adds or removes a
force from the simulation's force list, it only flips which one is `enabled`. This reuses a
mechanism `ParticleSimulation.step()` already had from Phase 2 (`if (force.enabled) force.apply(...)`)
with zero changes to `ParticleSimulation`, `SimulationEngine`, or the `Force` interface — the
simulation engine has no idea "interactions" exist as a concept, satisfying the brief's
requirement about as literally as possible.

### Physics: why Repel isn't just Attract with a flipped sign, and why Vortex needs two force components

**RepelForce** uses inverse-square falloff (`strength / distance²`, softened near zero) instead
of a sign-flipped spring. A spring's force _grows_ with distance — correct for "always settle at
this exact point," wrong for "push away": sign-flipping it would push particles _harder_ the
farther they already are from the hand, which reads backwards. Repulsion should feel strongest
close up and fade with distance, like a magnet's near field or an explosion. It also has no
self-damping term (unlike `AttractorForce`) — damping there exists to prevent oscillation around
a settle point, and repulsion has no settle point to oscillate around; the simulation's existing
`DragForce` is enough to keep it stable.

**VortexForce** computes a tangential direction (`axis × radialDirection`, both unit vectors,
automatically perpendicular) plus a _weaker inward pull_ toward the axis line — not tangential
force alone. A pure tangential force does positive work on every particle forever; without
something pulling back in, orbits only ever expand, spiraling out to infinity rather than
settling into a bounded motion. A real vortex/whirlpool has both components, which is the whole
reason this isn't simpler. The radial offset is computed relative to the _axis line_ through the
target (subtracting out the offset's component along the axis first), not the target point
itself, so a particle above or below the target's height still orbits correctly in its own
horizontal plane — like a tornado column — rather than being pulled toward one exact 3D point.

`VortexForce.test.ts` verifies the bounded-orbit claim by combining `VortexForce` with the
simulation's actual `DragForce` in the test, rather than testing `VortexForce` alone — an
earlier version of the test asserted boundedness for the vortex force in isolation and failed,
because that claim genuinely depends on drag being present too (a real physics fact this force
relies on, not a test artifact): a pure tangential-plus-inward system with zero velocity damping
is a driven oscillator, not something that settles on its own. The isolated-force test that
remains instead makes the narrower, true-in-isolation claim: inward pull measurably slows
outward drift compared to tangential force alone.

### Runtime switching and the debug overlay

`InteractionKeyboardSwitcher` takes its key→id mapping as a prop (`{'1': 'attract', '2': 'repel',
'3': 'vortex'}`, supplied in `App.tsx`) rather than hardcoding it, so the specific keybinding
choice stays an App-level composition decision. `DebugOverlay` reads
`InteractionManager.getState().activeId` on the same 250ms poll it already used for FPS/hand
status, requiring no new update mechanism.

`InteractionManagerContext` is **not** bridged into the Canvas tree, unlike
`SimulationEngineContext`/`HumanInputContext` (see
[bridging context into the Canvas tree](#debugoverlay-and-bridging-context-into-the-canvas-tree-polish-pass)
above) — nothing inside `<Canvas>` needs it. `App.tsx` reads the three interactions' `.force`
properties directly (it's the one place concrete enough to know these three interactions exist
and that each happens to own a particle Force) and passes them down as an ordinary `forces`
prop, which works across the Canvas boundary regardless of reconciler because it's a plain prop,
not context.

### Testing strategy

Each interaction is tested as a plain object (no React, no manager) — `activate()`/`deactivate()`
flip `force.enabled` as expected, `onInputFrame` respects the confidence gate, deactivating
clears the target. `InteractionManager` is tested the same way `SimulationEngine` was in Phase
2: fake `Interaction` objects, asserting on call counts and resulting state rather than needing
real particle physics. React bindings (`InteractionManagerProvider`, `InteractionInputBinding`,
`InteractionKeyboardSwitcher`) each get a focused test against fakes, mirroring the equivalent
Phase 3 input-layer tests.

One TypeScript quirk worth flagging: a test asserting on a value captured by a `let` variable
that's _only_ reassigned inside a React callback (e.g. a context-reading child component's
prop) can have that variable's type narrowed all the way to `never` at the read site — verified
via `tsc` directly, not just an eslint quirk. TypeScript's control-flow analysis doesn't treat a
closure's execution as provably happening before the read, so it falls back to the variable's
literal initial value (`null`) instead of its declared union type. The fix used throughout
`InteractionManagerProvider.test.tsx`: capture into a property of a `const` object instead of
reassigning a bare `let` — property access on an object doesn't get the same closure-narrowing
treatment.

### Tooling / structure decisions worth flagging (new in v0.4)

- **`ReadableRef<T>` moved from `AttractorForce.ts` to `core/ReadableRef.ts`.** It was already a
  standalone, force-agnostic type; with `RepelForce` and `VortexForce` needing it too, leaving it
  defined inside one specific force's file and imported sideways from the others was the wrong
  shape. A three-line file, but the right three lines to have a real home.
- **`interactions/particles/` mirrors `simulations/particles/` and `input/hand/`.** Both existing
  domain subfolders were created at the exact moment a _second_ concrete thing appeared in that
  layer, not preemptively — `interactions/particles/` follows the same rule, created now because
  this is the moment three concrete interactions exist, all targeting particles specifically.
- **No shared base class for the three particle interactions.** Each duplicates roughly ten
  lines of confidence-gating and force-enabling logic. Extracting an `AbstractParticleInteraction`
  base class was considered and rejected for the same reason Phase 2's `ConfigManager` was: three
  data points aren't enough to know what the _right_ shared shape is yet, and guessing risks
  building an abstraction two of three call sites have to fight against later.

## Gesture recognition (Phase 5)

### Why gestures are a third, separate subsystem — not folded into input or interactions

The brief's explicit constraint: `HumanInputProvider` stays gesture-agnostic, and gesture
classification is its own subsystem. Concretely, `gestures/` depends on `input/hand/HandFrame`
(it classifies frames) but nothing in `input/` imports anything from `gestures/` — the
dependency arrow points one way. `gestures/` does _not_ depend on `interactions/` at all; it
only produces a `Gesture` value. The only code that knows about both gestures and interactions
is `GestureInteractionBinding` (in `interactions/react/`), which mirrors
`InteractionKeyboardSwitcher` exactly: recognize something, call `manager.activate(id)`. Neither
`Interaction` nor `InteractionManager` changed at all — the brief's "use the existing
architecture, don't redesign it" constraint, satisfied by construction rather than by
discipline.

### Four stateless poses, one stateful motion pattern

Open hand, closed fist, pinch, and point are pure functions of a single frame's landmark
geometry — `detectOpenHand`/`detectClosedFist`/`detectPinch`/`detectPoint` take
`readonly Vector3Tuple[]` and return a boolean, no history required. Swipe is fundamentally
different: it's a pattern _over time_ (a sustained speed spike), not a single frame's geometry,
so it needed its own stateful `SwipeDetector` rather than fitting the same
`(positions) => boolean` shape as the other four. Trying to force it into that shape would have
meant smuggling state in some other way (a module-level variable, most likely) — worse, not
better.

**Finger extension** (`geometry.ts`) is a distance comparison — a fingertip farther from the
wrist than its own PIP joint counts as extended — not a true joint-angle computation. Cheap, and
accurate enough for a hand roughly facing the camera (the common case for this interaction
volume); a known, explicitly documented simplification for extreme hand rotations, not an
oversight swept under the rug.

**Priority order** in `HandGestureRecognizer.recognize()`: swipe is checked first (a transient
motion event should override whatever static pose the hand happens to be settling into that same
frame), then pinch (the most tightly-constrained pose — one small distance check — so it should
win over broader poses it could otherwise be confused with), then point/closed-fist/open-hand
(mutually exclusive by construction, so their relative order doesn't change the result, only
reads top-to-bottom as "most to least specific").

`recognize()` must be called at most once per incoming frame for a given recognizer instance,
because `SwipeDetector`'s internal state (consecutive-fast-frame count, cooldown timer) would be
corrupted by being advanced twice for the same frame. `GestureInteractionBinding` is the only
caller for the app's shared recognizer instance; anything else needing "what gesture is this"
reads the _result_ (via `latestGestureRef`, see below), never calls `recognize()` a second time
on the same instance.

### A real design tension: Shockwave is an event, `InteractionManager.activate()` is idempotent

`InteractionManager.activate(id)` is a no-op if `id` is already the active interaction — correct,
existing, tested behavior, and exactly right for Attract/Repel/Vortex/Grab/Focus: re-activating
an already-active continuous mode really should do nothing. But Shockwave models a _discrete
event_ (a swipe), not a held mode — a second swipe while shockwave is already active should
still fire a new pulse, and a naive read of "call `activate('shockwave')` again" would silently
do nothing, since `activeId` is already `'shockwave'`.

This was resolved without touching `InteractionManager` or the `Interaction` interface at all:
`ShockwaveInteraction` owns its _own_ `SwipeDetector` instance, completely separate from the one
`HandGestureRecognizer` uses to decide "switch to shockwave" in the first place. Every incoming
frame reaches `ShockwaveInteraction.onInputFrame` the same way every other interaction receives
frames — via the existing, unmodified `InteractionInputBinding` → `manager.onInputFrame` →
whichever interaction is active — and if _this_ detector recognizes a swipe, it calls
`this.force.trigger(frame.position)` directly, regardless of what the outer gesture recognizer's
own cooldown is doing. Two independent detectors, each serving a different decision, both built
from the same reusable `SwipeDetector` class. The general lesson: `onInputFrame` was already
defined generically enough ("do whatever makes sense with each frame while active") that an
event-driven interaction fits inside it without any interface change — the abstraction absorbed
a requirement it wasn't originally designed around, which is a reasonable signal it was
factored well the first time.

### Three new forces, three new physical shapes

- **`GrabForce`** is the same critically-damped-spring math as `AttractorForce`, gated by a hard
  radius cutoff. That gate is the entire difference: Attract pulls the whole particle cloud
  toward the hand; Grab only affects particles already close enough to plausibly be "in the
  hand." Reusing Attract's spring formula rather than inventing new math for "pull, but local"
  was a deliberate, small reuse — the radius check is genuinely the only new idea here.
- **`ShockwaveForce`** is the one force in the whole codebase driven by an explicit `trigger()`
  call rather than a continuously-read target ref — see the design tension above for why. Its
  push uses the same inverse-square shape as `RepelForce`, scaled by a linearly-decaying
  "how much of the pulse's duration remains" factor, so it reads as fading rather than switching
  off.
- **`FocusedForce`** is the one force that isn't roughly omnidirectional around a point — every
  other force in this codebase affects a sphere or a perpendicular plane around a target; this
  one is a narrow cone along an aim direction (Gaussian falloff perpendicular to the beam, hard
  cutoff beyond `maxRange`), because "focused" specifically implied narrow and directional. It
  also needs more than `frame.position`: a beam needs an origin _and_ a direction, both derived
  from `frame.landmarks[6]`/`frame.landmarks[8]` (the index finger's PIP and tip) directly in
  `FocusedForceInteraction`, reusing the same landmark index constants `gestures/hand/geometry.ts`
  already names for the same finger.

All three tuning constants (radius, strengths, cone width, durations) are approximate and
documented as such, for the same reason Attract/Repel/Vortex's were: this environment has no
camera to calibrate against empirically.

### Gesture-to-interaction mapping, and coexistence with the keyboard switch

`App.tsx` owns `GESTURE_INTERACTION_MAP` (Open Hand→attract, Closed Fist→repel, Pinch→grab,
Point→focus, Swipe→shockwave) as a plain object, the same way it owns `INTERACTION_KEYMAP` for
the keyboard — both are App-level composition decisions, not hardcoded into
`GestureInteractionBinding` or `InteractionKeyboardSwitcher`. `'none'` (no gesture recognized,
the common case) is deliberately absent from the map, so a frame with no matched gesture leaves
whatever's currently active untouched rather than deactivating everything every single frame.

Both switchers run simultaneously and neither knows the other exists — `InteractionManager`
doesn't care whether `activate()` was called by a keypress or a recognized gesture, so a keyboard
press can always override whatever gesture-driven state is active, and the next recognized
gesture switches it again. No special-casing was needed to make these coexist correctly; it falls
out of `InteractionManager` already being the single, uncontested owner of "what's active."

`DebugOverlay` now also displays the currently recognized gesture, written by
`GestureInteractionBinding` into a `latestGestureRef` (the same "one writer, one poller on the
existing 250ms interval" pattern already used for hand-frame and interaction-state display).

### Testing strategy

The four pose classifiers are tested against synthetic 21-landmark hand fixtures
(`gestures/hand/handPoseFixtures.ts`) rather than duplicating the same by-hand landmark
construction four times — getting MediaPipe's finger-joint indices right by hand is exactly the
kind of thing that silently drifts on a second and third copy-paste. `SwipeDetector` is tested
with synthetic frames carrying controlled `velocity`/`timestampMs` values, so cooldown timing is
deterministic without fake timers. `HandGestureRecognizer`'s priority order is tested directly
(a fast-moving, pose-matching frame recognizes as swipe, not the pose it would otherwise match).
`GestureInteractionBinding` is tested against a stub recognizer returning a fixed gesture — it
verifies the binding's own logic (maps correctly, ignores `'none'`, calls `recognize()` exactly
once per frame, stops after unmount), not re-testing classification the recognizer's own test
file already covers.

### Tooling / structure decisions worth flagging (new in Phase 5)

- **`gestures/hand/handPoseFixtures.ts` has no `describe`/`it` blocks**, so Vitest doesn't pick
  it up as a test file, even though it only exists to support other test files. Named without a
  `.test.` segment specifically to make that distinction visible from the filename alone.
- **`ShockwaveInteraction` and `FocusedForceInteraction` import from `gestures/hand/`**
  (`SwipeDetector`, and the index-finger landmark index constants respectively) — a deliberate
  exception to "interactions don't depend on gestures" as a blanket rule. Both imports are of
  well-defined, exported utilities whose _concept_ genuinely belongs to both layers (what counts
  as a swipe; which landmarks are the index finger's), not a layering violation — the same kind
  of relationship every `interactions/particles/*.ts` file already has with `input/hand/HandFrame`.

## Planned structure (documented ahead of time, not yet created)

| Directory                                  | Lands in | Responsibility                                                                       |
| ------------------------------------------ | -------- | ------------------------------------------------------------------------------------ |
| `gestures/` (more)                         | Phase 6+ | Multi-hand gestures, two-handed interactions (e.g. pinch-to-scale the cloud)         |
| `postprocessing/` (more)                   | Phase 6  | FXAA, motion blur, additional passes beyond the bloom pass already in `AetherCanvas` |
| `simulations/*` (more)                     | Phase 7  | Additional modules: galaxy, fluid, smoke, boids, black hole                          |
| `input/pose/`, `input/face/`, `input/eye/` | Phase 7+ | Additional `HumanInputProvider` implementations, same pattern as `input/hand/`       |
| `ui/` (more)                               | Phase 8  | Controls panel, full performance monitor, landing page                               |

`particles/`, `forces/`, `hand-tracking/` (now `input/`), `interactions/` (generic system plus
six concrete interactions), `gestures/` (five recognized gestures), a first (debug-only) piece of
`ui/` (`DebugOverlay`), and `simulations/particles/gpu/` (the GPU compute backend) have all been
removed from this table — they're real, implemented code now, documented above/below instead of
here. What's left for gesture-driven interaction is specifically multi-hand support (see
[Remaining work before v1.0](#remaining-work-before-v10) at the end of this document) —
single-hand gesture classification and the switching mechanism are both done.

## Render pipeline (current)

```
main.tsx
  └─ App.tsx                              (owns the six Interaction instances + gesture recognizer)
       └─ SimulationEngineProvider         (owns one SimulationEngine; OUTSIDE the Canvas)
            └─ HumanInputSystem            (owns one HumanInputProvider; OUTSIDE the Canvas)
                 └─ InteractionManagerProvider (owns one InteractionManager; OUTSIDE the Canvas)
                      ├─ InteractionInputBinding    (forwards frames -> manager.onInputFrame)
                      ├─ InteractionKeyboardSwitcher (1-6 -> manager.activate(id))
                      ├─ GestureInteractionBinding  (recognized gesture -> manager.activate(id))
                      ├─ Scene
                      │    └─ AetherCanvas.tsx       (owns Canvas, camera, renderer, background)
                      │         ├─ Lights.tsx
                      │         └─ ContextBridge      (from useContextBridge, called in Scene)
                      │              ├─ EngineStepper        (the only simulation useFrame)
                      │              ├─ HandLandmarksRenderer (subscribes to 'onFrame'; points + skeleton)
                      │              └─ ParticleSimulationView  (picks backend via createParticleSimulation)
                      │                   ├─ [cpu] ParticleRenderer     (subscribes to 'stepped'; mutated Float32Array attrs)
                      │                   └─ [gpu] GpuParticleRenderer  (subscribes to 'stepped'; samples position/velocity textures)
                      │                        (forces: Gravity, Drag, + 6 interaction forces — one enabled;
                      │                         CPU calls force.apply(); GPU reads them via buildForceUniforms instead)
                      │                        (fragment shader shared by both — see particleGlowShading.ts)
                      │              [EffectComposer > Bloom]  (sibling of the above, inside AetherCanvas)
                      └─ DebugOverlay      (plain HTML sibling of Scene, NOT inside the Canvas;
                                             reads InteractionManager directly, not bridged)
```

`SimulationEngineProvider` and `HumanInputSystem` moved above `AetherCanvas` in the Phase 3
polish pass; `InteractionManagerProvider` was added alongside them at that same level in v0.4,
for the same reason — `InteractionKeyboardSwitcher` (a global keydown listener) and
`DebugOverlay` (a plain HTML element) both need it and neither belongs inside `<Canvas>`.
`GestureInteractionBinding` (Phase 5) joined the same level for the same reason again — it needs
`HumanInputProvider` and `InteractionManager`, neither of which requires being inside the Canvas.
`Scene` (in `App.tsx`) calls `useContextBridge(SimulationEngineContext, HumanInputContext)` and
renders everything that needs R3F (`EngineStepper` and friends) inside the returned
`ContextBridge` component, so they still see the same engine/provider instances despite
`<Canvas>` mounting a separate React reconciler that plain context can't cross on its own.
`InteractionManagerContext` is deliberately _not_ in that bridge list — nothing inside the
Canvas tree reads it; each interaction's `.force` instance reaches `ParticleSimulationView` as
an ordinary prop instead. `AetherCanvas` itself is unchanged — still just a camera/renderer/lights
surface with no idea any of this exists, exactly as designed in Phase 1.

Two independent per-frame sources feed the particle simulation without knowing about each
other: `EngineStepper` (R3F's render loop, driving `Clock`/fixed timestep) and
`MediaPipeHandsProvider`'s own detection loop (camera/ML cadence, driving `HandFrame` delivery,
scheduled via `requestVideoFrameCallback` when available). Whichever interaction is currently
active only ever reads whatever its own target ref (or, for Shockwave, its own trigger state)
last held, whenever the simulation happens to step — no synchronization between the two loops is
needed beyond that.

`AetherCanvas` caps device pixel ratio at 2 (`RENDERER_CONFIG.maxDpr`) — uncapped DPR on a
5K/Retina display multiplies fragment shader cost for no visible benefit past 2x, and that
cost only grows as particle counts and postprocessing passes stack up in later phases.

### Shader material and bloom (rendering pass, no new architecture)

`ParticleRenderer`'s flat `pointsMaterial` from Phase 1 has been replaced with a custom
`THREE.ShaderMaterial`: a soft circular glow (radial `smoothstep` falloff instead of a hard-edged
square point sprite) blended from a cool color at rest to a hot color at speed, using additive
blending so overlapping fast particles brighten each other. Point size and color both read a
`velocity` attribute wired the same zero-copy way `position` already was — `buffers.velocities`
was computed by the simulation since Phase 2 but never previously reached the renderer.
`AetherCanvas` now renders through `@react-three/postprocessing`'s `EffectComposer` with a single
`Bloom` pass, plus `ACESFilmicToneMapping` on the renderer, so the additively-blended particles
actually glow instead of just being a brighter flat color, and bright highlights roll off instead
of clipping to flat white. This is a rendering-quality change to existing seams (`ParticleRenderer`
still only depends on `ParticleBuffers`; `AetherCanvas` still just owns the render surface) — no
new context, provider, or cross-cutting abstraction was introduced.

## GPU particle backend

### Why a second `Simulation` implementation, not a mode inside `ParticleSimulation`

`GpuParticleSimulation` is a separate class implementing the same `Simulation` interface
`ParticleSimulation` does — not a `backend: 'cpu' | 'gpu'` flag inside one class. The two
backends' actual work is different in kind, not just in where it runs: CPU mutates
`Float32Array`s in a JS loop; GPU builds shader uniforms and submits a compute pass via
`THREE.GPUComputationRenderer`. Branching that inside one class would mean every method grows an
`if (this.backend === 'gpu')` and the class stops being "a CPU particle simulation" or "a GPU
particle simulation" and starts being both, badly. Two small classes sharing an interface — the
same move `Simulation`/`HumanInputProvider`/`Interaction` already make throughout this codebase —
keeps each one simple and lets `SimulationEngine` stay completely unaware the split exists.

### Data flow, one step

```
forces: Force<ParticleBuffers>[]        (constructed in App.tsx — unchanged)
  │
  ├─ CPU: for (force of forces) if (force.enabled) force.apply(buffers, dt)
  │         → integrateSemiImplicitEuler(buffers, dt) → ParticleRenderer reads buffers.positions
  │
  └─ GPU: buildForceUniforms(forces, dt)                  (pure; reads each force's public state)
            → GpuParticleSimulation.step() assigns the result onto both compute
              materials' uniforms
            → gpuCompute.compute()                        (GPUComputationRenderer: ping-pong
                                                             render targets, runs particleComputeShaders.ts)
            → GpuParticleRenderer samples the resulting position/velocity textures per-vertex
```

Both paths start from the exact same `forces` array `App.tsx` already builds — no new wiring
there. The divergence is entirely inside `simulations/particles/`: `ParticleSimulationView` picks
which `Simulation` implementation (and which renderer) to use once, at mount (see below).

### Reading forces without calling `force.apply()`

`GpuParticleSimulation` can't call `force.apply(buffers, dt)` — that mutates a CPU-resident
`Float32Array`, and there is no such array on the GPU path. Instead, `buildForceUniforms.ts` looks
up each of the 8 known forces by its stable `.id` string from the injected `forces` array and
reads its already-public tunable fields (`strength`, `damping`, `target`, `enabled`, ...) into a
flat, GPU-shader-shaped value object, once per step. A force absent from the array (e.g. a test
constructing `GpuParticleSimulation` with just `[new GravityForce()]`) simply reads as disabled —
the same graceful-degradation the CPU path already gets for free from iterating whatever array it
was given.

Six of the eight forces (`AttractorForce`, `RepelForce`, `VortexForce`, `GrabForce`,
`FocusedForce`, `ShockwaveForce`) needed one small addition to make this possible: their target/
origin/direction/axis refs were `private`, unreachable from `buildForceUniforms` (a different
module) without it. Each gained a tiny public getter (`get target()`, etc.) that just returns
what the private ref already holds — zero behavior change, and `GravityForce`/`DragForce` needed
no changes at all since their tunable fields were already public.

**`ShockwaveForce` needed a real, if still small, refactor.** Unlike the other seven forces, it
has time-based internal state — a decay clock that `apply(buffers, dt)` used to advance and spend
down in the same method call. Since the GPU path never calls `apply()`, that clock would simply
never advance on GPU. Fixed by extracting the clock-advance into a private `advance(dt)` helper
that `apply()` already calls internally (pure refactor, CPU behavior identical), plus one new
public method, `describeForGpu(dt)`, that calls the same `advance(dt)` and returns the resulting
pulse state. Exactly one of `apply()`/`describeForGpu()` ever runs per engine step for a given
instance (whichever backend is active), so the clock never double-advances — and critically,
`buildForceUniforms` only calls `describeForGpu()` while the force is `enabled`, mirroring the CPU
path's `if (force.enabled) force.apply(...)` gate exactly: a shockwave mid-decay that gets
switched away from _freezes_, on both backends, rather than continuing to decay in the background.

### The GLSL port, and why acceleration is computed twice per step

`particleComputeShaders.ts` ports all 8 forces' math (gravity, drag, the attractor/grab
critically-damped springs, repel/shockwave inverse-square pushes, vortex's tangential+inward pair,
focus's cone beam) into one shared `computeAcceleration(position, velocity)` GLSL function, gated
per-force by `enabled`/`hasTarget`/`active` uniforms exactly like the CPU loop's `if
(force.enabled)` gate — same formulas, same variable names where practical, so the two are easy to
compare side by side.

That function is concatenated into _both_ of `GPUComputationRenderer`'s two "variables"
(`textureVelocity`, `texturePosition`) — not computed once and shared, because it can't be:
`GPUComputationRenderer` feeds every variable's texture dependencies from the _pre-step_ state, so
if the position shader merely sampled the velocity _texture_, it would read last frame's velocity
(explicit Euler), not the velocity this same step just computed (semi-implicit Euler — what
`integrateSemiImplicitEuler` does on CPU, and what e.g. `AttractorForce`'s critically-damped-spring
behavior was tuned against, see [its section above](#why-attraction-needed-to-be-a-self-contained-damped-spring-not-just-a-force)).
Recomputing the ~8-force sum a second time per step is the accepted cost of keeping both textures
numerically consistent with the CPU integrator, without restructuring into multi-render-target
output (which would add a WebGL2 MRT capability requirement for no real benefit at these particle
counts).

Floor respawn (`ParticleSimulation.respawnParticlesBelowFloor`'s GPU equivalent) needed a
GLSL-side pseudo-random scatter, since GLSL has no `Math.random()` — a small hash function seeded
by each texel's UV plus a per-step counter. **Documented approximation, not a bug to chase
further:** this reads as more visibly _patterned_ than the CPU path's true randomness, especially
at low particle counts — worth a real look once a live GPU session is available to judge it
against, same caveat as every other visual constant in this codebase chosen without one.

### Square compute textures, and the padding that implies

`GPUComputationRenderer` requires **square** textures. `computeTextureSize(count)` —
`Math.ceil(Math.sqrt(count))` — is the one formula both `GpuParticleSimulation` (texture
allocation) and `GpuParticleRenderer` (the `reference` UV attribute mapping a particle index to a
texel) call, so the two can never disagree about layout. `size * size` is always `>= count`; the
texels beyond `count` are harmless padding — computed every step like any other texel, never
drawn (the renderer only builds `count` vertices) — a minor, documented inefficiency rather than a
correctness concern. At the benchmark's largest count (500,000), that's a 708×708 texture holding
501,264 texels for 500,000 real particles — about 0.25% overhead.

### Capability probing and graceful fallback

`GpuCapabilities.ts`'s `detectGpuComputeSupport(renderer)` checks two things
`GPUComputationRenderer.init()` itself does _not_ fully cover: vertex-shader texture fetch support
(`renderer.capabilities.maxVertexTextures > 0`, needed since the renderer samples position/
velocity textures in the _vertex_ shader, not just the fragment shader) and, more importantly,
`EXT_color_buffer_float` — a WebGL2 extension some real GPUs lack, without which rendering into
the float `WebGLRenderTarget`s the compute pass depends on can silently misbehave instead of
cleanly failing. `createParticleSimulation.ts` probes this _before_ ever constructing a
`GPUComputationRenderer`, and additionally wraps construction + an eager `init()` call in
try/catch, falling back to CPU on any failure — silently for `?backend=auto` (the default), with
one `console.warn` for an explicit `?backend=gpu` request that didn't pan out. This mirrors an
already-existing precedent in this codebase: `MediaPipeHandsProvider`'s GPU→CPU delegate
retry-once fallback (see the [Error handling](#error-handling) section above) — same shape of
problem (a GPU-preferring feature that must degrade gracefully on real, imperfect hardware),
applied to particle compute instead of hand-tracking inference.

**Why the factory calls `init()` eagerly, and the idempotency guard that makes that safe.**
`SimulationEngine.register()` always calls `simulation.init()` itself, exactly once, in the normal
flow — but a capability probe alone can't catch every real-world GPU failure (some only surface
once `GPUComputationRenderer.init()` actually runs). So `createParticleSimulation`'s GPU attempt
constructs `GpuParticleSimulation` and calls `.init()` itself first, to validate — then hands the
already-initialized instance to `ParticleSimulationView`, which registers it normally, which calls
`.init()` _again_. Without a guard, that second call would construct a second
`GPUComputationRenderer` and leak the first one's GPU-side render targets. `GpuParticleSimulation`
tracks this with a plain `initialized` boolean and no-ops on a repeat call — a small, deliberate
exception to "`Simulation.init()` runs once," scoped to exactly the one caller that needs it.

### `ParticleSimulationView`: the seam, used as documented

`ParticleSimulationView` gained a `backend?: 'cpu' | 'gpu' | 'auto'` prop, **defaulting to
`'cpu'`** — deliberately not `'auto'`. Two independent reasons converge on the same default:
`App.tsx` is the one place that actually wants `'auto'`/`'gpu'` (see below), and every existing
test exercising this component asserts CPU-shaped behavior (a real, mutated `Float32Array`
position attribute) that would otherwise need `@react-three/test-renderer`'s mock `gl` to answer
"is this GPU-capable" — fragile to depend on. Backend selection happens once, inside the
`useState` lazy initializer that already existed here before a GPU backend did — this component
never re-read its `options` prop after mount even for the CPU-only version, so this isn't a new
limitation, just documented accurately now that it matters more.

`createParticleSimulation` returns a tagged union (`{ kind: 'cpu'; sim } | { kind: 'gpu'; sim }`),
not a bare `Simulation` — `ParticleSimulationView` switches on `.kind` to choose
`ParticleRenderer`/`GpuParticleRenderer`, no `instanceof` or casting needed. `SimulationEngine`
never sees this union at all; it only ever receives `.sim`, which satisfies plain `Simulation`
regardless of which branch produced it.

### `GpuParticleRenderer`: same fragment shader, different vertex shader

`particleGlowShading.ts` factors out the glow/color logic `ParticleRenderer` already had (radial
`smoothstep` falloff, cool→hot color blend by speed) into a module both renderers import —
genuinely identical between backends, since it only depends on a per-particle speed varying, not
on _how_ position/velocity were obtained. Only the vertex shader differs:
`GpuParticleRenderer`'s samples `positionTexture`/`velocityTexture` via `texture2D` at a
per-particle UV (a `reference` attribute, built once from `computeTextureSize`), instead of
reading a CPU-mutated `position`/`velocity` `BufferAttribute`.

One real wrinkle `ParticleRenderer` never had: `GpuParticleSimulation.gpuBuffers` returns a
_different pair of texture objects every step_ (`GPUComputationRenderer` ping-pongs between two
render targets per variable), unlike `ParticleSimulation.buffers`, whose Float32Arrays keep the
same identity forever and are just mutated in place. A `gpuBuffers` prop captured once would go
stale after the first step. `GpuParticleRenderer` instead takes a `getGpuBuffers: () =>
GpuParticleBuffers` getter, called fresh on every `stepped` event, so the sampled textures are
always the current pair. This is the one place the GPU backend's data contract genuinely diverges
from "same shape as the CPU path" — texture handles, not a `ParticleBuffers`-shaped
`Float32Array` object, because a per-frame GPU→CPU readback just to preserve the old shape would
defeat the entire point of computing on the GPU. The milestone brief's "same logical data contract
wherever practical" is honored in spirit (both still expose `count` and per-particle
position/velocity, conceptually) but not letter, and that's called out here rather than left
implicit.

### `DebugOverlay`: one new line, not a redesign

`DebugOverlay` gained a `step: __ms (backend)` line, reading `SimulationStepStats.lastStepMs`
(already computed by `SimulationEngine.step()`'s `performance.now()` wrap around every
simulation's `step()` call — no new engine plumbing needed) and each simulation's
`getDebugSummary().backend` (a new key alongside the existing `particleCount`, using the exact
same optional-extension mechanism `Simulation.getDebugSummary?()` already provided). `backend` is
looked up via `.find()`, not summed like `particleCount` — it isn't additive across simulations.
This is the one "absolutely necessary" exception to "`DebugOverlay` stays unchanged": without it,
a GPU→CPU fallback would be completely invisible, which would undercut the whole point of calling
the fallback "graceful."

**A real methodological caveat, worth restating here as well as in the README:**
`lastStepMs` measures CPU-side wall-clock time around `step()`. For CPU that's real simulation
cost. For GPU, `step()` mostly just builds uniforms and _submits_ a compute pass —
actual GPU execution is asynchronous and largely invisible to `performance.now()` timing on the
CPU side. GPU's `step: __ms` reading should be understood as "CPU-side submission overhead," not
"true GPU simulation cost." FPS is the metric that's honestly comparable across backends, since
real GPU cost shows up there as dropped frames.

### Testing strategy, and what genuinely isn't tested here

No headless-GPU tooling exists in this repo (no puppeteer/playwright/`gl` package), and this
sandbox has no real GPU either — the same "no live rendering session in this environment"
limitation already documented repeatedly elsewhere in this file. What _is_ fully unit-tested,
without any real WebGL: `computeTextureSize`, `detectGpuComputeSupport` (against a fake renderer
object), `buildForceUniforms` (including the shockwave enabled/disabled clock-gating behavior),
`parseRuntimeSimulationConfig` (named `parseRuntimeParticleConfig` at the time this section was
written, before it also selected which simulation module to mount — see
[Project Atlas](#project-atlas-the-galaxy-module) below), the six forces' new getters, and
`createParticleSimulation`'s
cpu/gpu/auto branching and fallback-on-failure behavior (against a fake `WebGLRenderer` whose
`render`/`setRenderTarget` can be made to throw on demand).

More surprisingly, `GpuParticleSimulation`'s own lifecycle (`init`/`step`/`reset`/`dispose`) _is_
also unit-tested, against a fully-stubbed fake `WebGLRenderer` — this worked because
`GPUComputationRenderer` delegates every actual GL operation to methods it calls _on the renderer
instance passed to it_ (`.render()`, `.setRenderTarget()`, `.getRenderTarget()`) and never touches
`gl` directly itself; `WebGLRenderTarget`/`DataTexture` construction doesn't need a live GL context
either, only actually rendering into them does. `GpuParticleRenderer` is tested the same way
`ParticleRenderer` already is, via `@react-three/test-renderer`, using real (but never-rendered)
`THREE.DataTexture` instances.

**What this does _not_ verify: that the GLSL physics computes the right numbers on real
hardware.** These tests confirm the right calls happen, uniforms get set to the right values, and
resources get released — structural/orchestration correctness. Whether
`particleComputeShaders.ts`'s GLSL, running on an actual GPU, produces the same particle motion
the CPU path's tested-and-verified TypeScript does is a real, open question this environment
cannot answer — flagged explicitly rather than assumed, the same honesty this document already
applies to every visually-tuned constant that's never been seen rendered.

## Project Atlas (the galaxy module)

Aether's second simulation module — `src/simulations/galaxy/` — built to demonstrate the engine
generalizes, not to extend it. `src/simulations/particles/**` is completely untouched by this
work. Full depth lives in [`docs/galaxy/README.md`](docs/galaxy/README.md) (generation algorithm,
rotation curve, interactions, configurable parameters) and
[ADR-0007](docs/decisions/0007-galaxy-simulation-module.md) (the design decisions and rejected
alternatives); this section is the short version.

`GalaxyBuffers extends Kinematics` — the same shape `ParticleBuffers` uses — so
`integrateSemiImplicitEuler` applies completely unmodified, the clearest single piece of reuse in
the module. Four new `Force<GalaxyBuffers>` implementations port the _shape_ of existing particle
forces' math (critically-damped springs, event-triggered decay pulses, Gaussian falloffs) without
reusing the particle classes themselves, since `ParticleBuffers`/`GalaxyBuffers` are structurally
identical but semantically distinct types. Three new `Interaction<HandFrame>` implementations
mirror `AttractInteraction`/`GrabInteraction`/`ShockwaveInteraction`'s shapes exactly. No GPU
backend — `GalaxySimulation` is written the same direct-`Simulation`-implementation shape
`ParticleSimulation` had before particles' own GPU milestone existed; see
[`docs/galaxy/README.md`](docs/galaxy/README.md#why-theres-no-gpu-backend-yet) for the concrete
technical reason (galaxy needs a correlated, non-zero initial-velocity texture on top of position,
which particles' GPU scatter never needed).

`App.tsx` gained a `?simulation=particles|galaxy` runtime switch (`parseRuntimeSimulationConfig`,
renamed from `parseRuntimeParticleConfig` — see the note earlier in this document), branching
above `InteractionManagerProvider` so exactly one `Scene`/`GalaxyScene` and one
`InteractionManager`/`HandGestureRecognizer` pairing is ever mounted, never both.

## Remaining work before v1.0

Four of `ROADMAP.md`'s phases now have real, if each incomplete-in-a-documented-way,
implementations: gesture classification, a rendering pass, a GPU simulation backend, and — pulled
forward from Phase 7 as Project Atlas, the engine's first proof-of-generalization — the galaxy
module. What's left before an actual v1.0:

- **Gesture classification** — geometric pose classifiers for open hand/closed fist/pinch/point,
  plus a motion-based swipe detector, all wired to `InteractionManager.activate()` through
  `GestureInteractionBinding`. What's _not_ done yet:
  - **Multi-hand support.** `MediaPipeHandsProvider` already accepts `maxHands` but `HandFrame`
    still hard-codes tracking to one hand's worth of state. Two-handed gestures (e.g.
    pinch-to-scale the whole cloud) would need `HandFrame` (or a sibling type) to carry more than
    one hand — and `gestures/hand/` would need per-hand recognizer instances, not a shared one.
  - **ML-based classification as an alternative to geometric heuristics.** The current pose
    classifiers are distance comparisons, deliberately simple and explicitly documented as less
    reliable at extreme hand rotations. A learned classifier (e.g. a small model trained on
    landmark sequences) would be more robust but is a meaningfully bigger undertaking — worth
    doing only if the geometric approach proves unreliable in actual use, not preemptively.
  - **Gesture-specific tuning.** Pinch's distance threshold, swipe's speed/cooldown, and every
    force's strength constants are all documented as approximate, chosen without a camera to
    calibrate against in this environment. Real hands will need real tuning.
- **A visible interaction affordance beyond the debug overlay.** Right now, discovering that 1-6
  or a specific gesture switches modes requires reading the README or the overlay. Some minimal
  on-screen indicator for end users (not just developers) is Phase 8 polish territory, not
  urgent, but worth tracking.
- **Rendering pass is partially done.** Custom particle shader, additive glow, bloom, and ACES
  filmic tone mapping all ship today (see
  [Shader material and bloom](#shader-material-and-bloom-rendering-pass-no-new-architecture)
  above). HDR and motion blur remain unbuilt; FXAA specifically may turn out unnecessary now that
  particle counts can scale via the GPU backend, since MSAA (`RENDERER_CONFIG.antialias`) already
  covers today's geometry and a much higher particle count/format could change what antialiasing
  approach even applies. Every bloom/glow tuning constant is documented as approximate, chosen
  without a live rendering session to calibrate against.
- **GPU simulation backend is built but not benchmarked in a real browser.** See
  [GPU particle backend](#gpu-particle-backend) above for the full design. Specifically still
  open:
  - **No real FPS/step-time numbers exist yet.** This sandbox has no GPU/browser to produce them
    — [`docs/benchmarks/`](docs/benchmarks/README.md)'s results table (10k/100k/250k/500k ×
    CPU/GPU) ships with a documented protocol and empty cells, for a real browser to fill in.
    Until that happens, claims like "scales to 500k+ particles" are architectural, not measured.
  - **GLSL physics correctness on real hardware is unverified.** Testing here confirms
    orchestration (right uniforms, right calls, resources released) against a stubbed renderer,
    not that `particleComputeShaders.ts` produces the same motion the CPU path's
    tested-and-verified TypeScript does. Worth a visual side-by-side (same seed, same forces,
    CPU vs. GPU) the first time this runs somewhere with a real GPU.
  - **Acceleration is computed twice per step** (once each for `textureVelocity`/`texturePosition`
    — see the GLSL-port section above for why). A single-pass multi-render-target version would
    halve that redundant work; not done here since MRT adds a capability requirement this
    milestone's fallback logic doesn't currently check for, and the 2x cost is on the GPU, not the
    metric (`lastStepMs`) this milestone could actually measure without hardware.
  - **The floor-respawn PRNG is a known, visibly-patterned approximation** (GLSL has no
    `Math.random()`) — worth revisiting once there's a live session to actually judge how
    noticeable the patterning is.
  - **Backend selection is load-time only** (`?backend=` URL param, read once at mount), not a
    live in-app toggle. Deliberate scope call for this milestone (see
    [`ParticleSimulationView`: the seam, used as documented](#particlesimulationview-the-seam-used-as-documented)
    above) — worth reconsidering if interactive backend comparison turns out to matter more than
    benchmarking via page reloads.
  - **WebGPU compute** (README's tech-stack table calls this out as later work) remains
    completely unstarted — the current GPU backend is WebGL2 fragment-shader compute via
    `GPUComputationRenderer`, not WebGPU.
- **Galaxy module has no GPU backend and hasn't been visually verified in a real browser.** See
  [Project Atlas](#project-atlas-the-galaxy-module) above and
  [`docs/galaxy/README.md`](docs/galaxy/README.md) for the full design. Specifically still open:
  - **No GPU backend**, deliberately deferred — see
    [`docs/galaxy/README.md`](docs/galaxy/README.md#why-theres-no-gpu-backend-yet) for the
    concrete technical reason (a correlated initial-velocity texture, not just position).
  - **Not an N-body simulation** — stars don't attract each other; disk structure comes from the
    rotation-curve force plus the initial spiral distribution alone. A deliberate, standard
    real-time-graphics simplification (true N-body is O(n²)), not an oversight.
  - **Differential-rotation winding is accepted, not solved.** Rotation speed is tuned slow enough
    that it shouldn't be visually obvious across a normal interactive session, but this has never
    been checked against a real screen.
  - **A near-core numerical edge case** (a star tunneling through `r≈0` under compound forces in
    one integration step) is tested for stability (finite, no `NaN`) but not fully eliminated —
    softened, not solved.
  - **Only the CPU-side orchestration and force math have been tested** (Vitest, no real WebGL
    needed for a CPU-only module) — nothing about how the spiral actually _looks_ has been
    confirmed, the same "no live rendering session in this environment" gap every visual constant
    in this project already carries.

## v1.0 release hardening

The release pass audited the whole app in a real browser for the first time end to end. It changed
no simulation, force or interaction logic. The decisions are recorded in
[ADR-0009](docs/decisions/0009-release-hardening.md). In summary:

**App shell and bundle.** Everything that needs Three.js moved from `App.tsx` into
`src/app/SimulationHost.tsx`, loaded with `React.lazy`. `App.tsx` now owns only the Studio,
URL-driven routing (`/` and `?simulation=`, via `pushState`/`popstate`), a `Suspense` loading
state (`SimulationLoading`) and an error boundary (`SimulationErrorBoundary`). The Studio entry
chunk fell from 1,204.8 KB to 199.6 KB minified (327.7 KB to 63.7 KB gzip). React and the 3D
vendor libraries are separate long-cacheable chunks (`vite.config.ts`).

```
index (9 KB) + react-vendor (190 KB)            ← Studio
  └─ SimulationHost (71 KB) + three-vendor (970 KB)   ← on first launch / card hover
       └─ vision_bundle (153 KB) + WASM + model       ← after camera permission
```

**Rendering.** `EffectComposer` silently overrode the renderer's ACES tone mapping, so tone
mapping now runs as a `<ToneMapping>` effect in the composer. The composer's default 8× MSAA was
the dominant cost under heavy additive overdraw and is now off. See
[`docs/benchmarks/`](docs/benchmarks/README.md) for the before/after measurements (500,000 GPU
particles: 28.9 → 120 fps, vsync-bound, on the documented machine).

**Lifecycle.**

- `MediaPipeHandsProvider` carries a session counter. A `stop()` during an in-flight `start()`
  now makes that start release the camera stream and `HandLandmarker` it goes on to acquire,
  instead of leaving them running. This could happen when a user leaves a simulation before
  answering the permission prompt, or under StrictMode's double mount. Covered by three new unit
  tests that fail against the previous code.
- `SimulationHost` probes for WebGL 2 before mounting anything. React Three Fiber creates its
  renderer asynchronously, so a context failure previously surfaced as an unhandled rejection: a
  silent black screen with the camera still requested. Now the error boundary explains it.

**Usability.** An on-screen `InteractionPanel` mirrors each module's keymap (usable by touch) and
shows camera status, including a clear notice when the camera is denied or missing. This closes
the "visible interaction affordance" item above. The debug overlay's key hint reflects the
module's real interaction count (`[1-3]` for Atlas and Flock), and it starts hidden on narrow
screens.

**Verification.** `npm run smoke` (`scripts/smoke/run.mjs`) drives the production build through
the full journey in headless Chromium. It instruments `getUserMedia`, WebGL context creation and
release, and `requestAnimationFrame` to assert that leaving a simulation stops every camera track,
releases its WebGL context and leaves no animation loop running, including across five
open/close cycles. Several items listed above as unverified have now been seen running on real
hardware (Apple M5, Chromium): the GPU backend, the galaxy and boids modules, and real benchmark
numbers. Still open: a CPU-vs-GPU physics side-by-side, gesture tuning with real hands, and
measurements on any non-Apple GPU.
