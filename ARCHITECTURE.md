# Architecture

This document explains how Aether is structured today and why, plus where the structure is
headed as later phases land. It is meant to be read once at the start of a phase and updated
at the end of it.

**Scope note (Phase 2):** Aether is a browser-native real-time graphics and simulation engine,
not a particle simulator with an engine bolted on. Particles are the first of several planned
simulation modules (fluid, smoke, galaxy, aurora, electric/magnetic fields, boids, black
holes). Every abstraction in `engine/` is designed to stay agnostic of what a "particle" is —
see [Simulation core](#simulation-core-phase-2) below.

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

## Current structure (Phase 2)

```
src/
  app/
    App.tsx                       — composition root: wires engine + scene together
  scene/
    AetherCanvas.tsx               — owns the R3F <Canvas>, camera, and renderer config
    Lights.tsx                     — lighting rig, isolated so it can grow independently
  engine/                          — framework-agnostic simulation engine core
    Clock.ts                       — fixed-timestep clock with accumulator
    EventEmitter.ts                — minimal typed pub/sub for low-frequency signals
    Simulation.ts                  — the Simulation interface + SimulationContext/Config
    SimulationEngine.ts            — lifecycle, registry, per-frame stepping, stats
    forces/
      Force.ts                     — generic Force<TState> contract
      integrate.ts                 — shared semi-implicit Euler integrator
    react/
      SimulationEngineContext.ts   — React context for the engine instance
      SimulationEngineProvider.tsx — owns one engine instance per subtree, disposes on unmount
      useSimulationEngine.ts       — context-consumer hook
      EngineStepper.tsx            — the one useFrame that calls engine.step()
  simulations/
    particles/                     — first simulation module (see below)
  core/
    config/
      scene.config.ts              — camera + renderer constants
  styles/
    global.css                     — minimal reset for a full-viewport canvas app
  test/
    setup.ts                       — jest-dom matchers for Vitest
  main.tsx                         — React root
```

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
```

This module is the template every future simulation module (fluid, smoke, boids, ...)
follows: a typed state shape, a class implementing `Simulation`, a renderer depending only on
that state shape (never on the simulation class), and a small view component wiring lifecycle
to the engine.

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
(running, elapsed time, frame count) — a pull-based API with no UI consuming it yet. Phase 8's
performance monitor is the intended consumer; building the API now and the visual overlay
later (as roadmapped) avoids speculative UI work while still giving the core the introspection
seam it needs.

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

## Planned structure (documented ahead of time, not yet created)

| Directory              | Lands in | Responsibility                                                          |
| ---------------------- | -------- | ----------------------------------------------------------------------- |
| `hand-tracking/`       | Phase 3  | MediaPipe Hands setup, landmark → normalized coordinate conversion      |
| `interactions/`        | Phase 4  | Gesture → force mapping (pinch, grab, vortex, attract/repel)            |
| `gpu/`                 | Phase 5  | GPGPU simulation (render-target ping-pong, later WebGPU compute passes) |
| `postprocessing/`      | Phase 6  | Bloom, tone mapping, FXAA, motion blur pass composition                 |
| `simulations/*` (more) | Phase 7  | Additional modules: galaxy, fluid, smoke, boids, black hole             |
| `ui/`                  | Phase 8  | Controls panel, debug overlay, performance monitor, landing page        |

`particles/` and `forces/` have been removed from this table — they're real, implemented
modules now, documented above instead of here.

## Render pipeline (current)

```
main.tsx
  └─ App.tsx
       └─ AetherCanvas.tsx              (owns Canvas, camera, renderer, background color)
            ├─ Lights.tsx
            └─ SimulationEngineProvider  (owns one SimulationEngine for this subtree)
                 ├─ EngineStepper        (the only useFrame; calls engine.step(delta))
                 └─ ParticleSimulationView
                      └─ ParticleRenderer (subscribes to 'stepped'; renders <points>)
```

`AetherCanvas` caps device pixel ratio at 2 (`RENDERER_CONFIG.maxDpr`) — uncapped DPR on a
5K/Retina display multiplies fragment shader cost for no visible benefit past 2x, and that
cost only grows as particle counts and postprocessing passes stack up in later phases.

`SimulationEngineProvider` is rendered as a child of `AetherCanvas`, not a wrapper around it —
this keeps `AetherCanvas` usable as a plain R3F surface for non-simulation content (e.g. a
future decorative background scene) without requiring the simulation engine to exist. If a
future phase needs engine access from _outside_ the Canvas (Phase 8's HTML debug overlay is
the likely candidate), the provider moves up to `App`-level and gets bridged into the Canvas
tree via drei's `<ContextBridge>` — R3F's `<Canvas>` mounts a separate reconciler tree, so
plain React context from an ancestor outside `<Canvas>` does not automatically reach
descendants inside it. That's a real, documented seam for later, not something built now.
