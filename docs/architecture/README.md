# Architecture overview

Aether is a browser-native real-time graphics and simulation engine, not a particle demo with an
engine bolted on. Particles are the first simulation module built on a set of subsystems that are
each designed to stay agnostic of what a "particle" is. This page is a map of those subsystems and
how they connect; see [`ARCHITECTURE.md`](../../ARCHITECTURE.md) at the repository root for the
full reasoning behind each one.

## The five subsystems

```
┌─────────────────┐     ┌──────────────────┐     ┌───────────────────┐
│  SimulationEngine │◄────│  Interaction layer │◄────│  Human input system │
│  (engine/)        │     │  (interactions/)   │     │  (input/)            │
└─────────┬─────────┘     └─────────┬─────────┘     └──────────┬───────────┘
          │                          │                          │
          │ registers                │ activates by id          │ produces HandFrame
          ▼                          ▼                          │
┌───────────────────┐     ┌───────────────────┐                 │
│  Simulation modules │     │  InteractionManager │◄───────────────┘
│  (simulations/)     │     │  (interactions/)     │
└─────────┬───────────┘     └───────────────────────┘
          │
          │ exposes typed output (ParticleBuffers, or GPU textures)
          ▼
┌───────────────────┐
│  Renderers          │
│  (simulations/*/)   │
└───────────────────┘
```

1. **`engine/`** — the simulation core. `SimulationEngine` owns a fixed-timestep clock and a
   registry of `Simulation` modules; it has zero React or Three.js imports, so it's unit-testable
   in complete isolation. See [Simulation core](../../ARCHITECTURE.md#simulation-core-phase-2).
2. **`input/`** — the human input subsystem. `HumanInputProvider` is a generic tracking-lifecycle
   interface; MediaPipe Hands is its first implementation. See [`docs/input/`](../input/README.md).
3. **`interactions/`** — the layer that translates tracked input into simulation effects.
   `InteractionManager` runs exactly one `Interaction` at a time. See
   [`docs/interactions/`](../interactions/README.md).
4. **`gestures/`** — classifies raw hand frames into named gestures (open hand, fist, pinch,
   point, swipe), consumed by the interaction layer to switch modes. See
   [`docs/interactions/`](../interactions/README.md#gesture-recognition).
5. **`simulations/`** — the modules themselves. `particles/` was the first, and defined the pattern
   `galaxy/` (Project Atlas — see [`docs/galaxy/`](../galaxy/README.md)) then followed exactly,
   proving it generalizes: a typed state shape, a class implementing `Simulation`, one or more
   renderers depending only on that state shape, never on the simulation class. See
   [`docs/gpu/`](../gpu/README.md) and [`docs/rendering/`](../rendering/README.md) for particles'
   two halves of that story — how its physics runs (CPU or GPU) and how its output gets drawn —
   and [`docs/galaxy/`](../galaxy/README.md) for the same story told for a second, structurally
   different module.

## Guiding principles

These hold across every subsystem, not just one — see
[Guiding principles](../../ARCHITECTURE.md#guiding-principles) for the full list with rationale.
The two most load-bearing:

- **Subsystems don't know about each other's sources.** The simulation engine doesn't know input
  exists; the input system doesn't know simulations exist. Where two need to connect, a small,
  separate file in `interactions/` is the only code allowed to know about both.
- **Core abstractions stay data-shape-agnostic.** `Simulation`, `HumanInputProvider`, and
  `Interaction` all define lifecycle and nothing about what data flows through them — the same
  design move, made three times, once per subsystem.

## Where to go next

- Modifying how tracked hands are turned into forces? Start at
  [`docs/interactions/`](../interactions/README.md).
- Modifying tracking itself (a new input source, smoothing, coordinate mapping)? Start at
  [`docs/input/`](../input/README.md).
- Modifying how particles look? Start at [`docs/rendering/`](../rendering/README.md).
- Modifying particle physics or scaling particle count? Start at
  [`docs/gpu/`](../gpu/README.md).
- Modifying the galaxy module, or building a third simulation module of your own? Start at
  [`docs/galaxy/`](../galaxy/README.md) — it's the clearest existing example of the pattern applied
  to something other than particles.
- Understanding _why_ a structural choice was made, not just what it is? Check
  [`docs/decisions/`](../decisions/README.md) for an ADR before assuming it needs to change.
