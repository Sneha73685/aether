# ADR-0001: Engine architecture

**Status:** Accepted

## Context

Aether needed a simulation core capable of hosting multiple, unrelated simulation modules
(particles first; fluid, smoke, boids, and galaxy simulations planned later) driven by React
Three Fiber's render loop, without becoming coupled to React or Three.js itself, and without
baking in assumptions specific to any one module's data (positions and velocities make sense for
particles; they mean nothing to a grid-based smoke solver). It also needed to be numerically
stable under a variable, display-driven frame rate — physics like springs and drag misbehave
under a variable timestep in ways that are easy to miss until frame rate actually varies.

## Decision

`SimulationEngine` owns a fixed-timestep `Clock` and a registry of `Simulation` modules.
`Simulation` is a minimal lifecycle interface — `init`, `step(dt, context)`, `reset`, `dispose`,
plus an optional `getDebugSummary()` — and says nothing about how a module stores or exposes its
state. `SimulationEngine` itself has zero React or Three.js imports; it's driven by a single
external caller (`EngineStepper`, a component whose entire job is
`useFrame((_, delta) => engine.step(delta))`).

Renderers learn a step happened via an `EventEmitter`-based `stepped` event fired once per
rendered frame, not via their own `useFrame` — R3F silently switches the whole Canvas to
manual-render mode if any `useFrame` callback is given a non-default priority, which makes
priority an unsafe tool for sequencing "simulate, then render" across two separate callbacks.

`Force<TState>` and `integrateSemiImplicitEuler` live one layer below the true core
(`engine/forces/`), as an opt-in shared layer any point-mass module can use — not folded into
`Simulation` itself, since a force-based integration model fits particles and boids but not a
grid-based solver.

## Alternatives considered

- **Variable timestep, passed straight from R3F.** Rejected — physics like drag and springs are
  numerically unstable under a variable timestep (the classic "Fix Your Timestep" problem);
  `Clock` accumulates real time and steps in fixed increments instead, with safety valves against
  the resulting "spiral of death" failure mode.
- **A generic `getState()`/buffer shape on `Simulation`.** Rejected — forcing one data shape into
  the core would bake particle-style assumptions (flat position/velocity arrays) into a contract
  every future module has to satisfy, breaking the moment a module doesn't look like that.
- **Giving renderers their own `useFrame` at a custom render priority**, ordered after the
  simulation's. Rejected once the manual-render-mode side effect was discovered — not a safe
  mechanism for this.
- **A shared `ConfigManager` base class** for module configuration. Rejected as premature with
  only one module built; each module owns its own config object and `updateConfig` method by
  convention instead, revisited once a second module reveals what's actually shared.

## Consequences

The engine core is fully unit-testable in isolation, with no renderer or browser APIs involved.
Adding a new simulation module means implementing four methods and registering an instance — no
changes to `SimulationEngine`, `Clock`, or any other module. The cost: because the core
deliberately has no opinion on data shape or configuration conventions, each module has
independently decided its own (`ParticleSimulation`'s buffer shape and config pattern), and there
is no cross-module convergence yet — fine with one real module, worth revisiting once a second
one (Phase 7) exists to compare against.
