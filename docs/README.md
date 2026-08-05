# Aether documentation

This directory is the topic-focused entry point into how Aether works. Each guide below is a
short, scannable orientation to one part of the system, written for someone who wants to
understand or modify that part without reading the whole engineering history first.

For the full, phase-by-phase engineering narrative — the reasoning behind each decision, in the
order it was made — see [`ARCHITECTURE.md`](../ARCHITECTURE.md) at the repository root. These
guides link into specific `ARCHITECTURE.md` sections wherever more depth is useful; they don't
duplicate it.

## Guides

| Guide                                       | Covers                                                                            |
| ------------------------------------------- | --------------------------------------------------------------------------------- |
| [`architecture/`](./architecture/README.md) | System-level map: engine core, module pattern, how subsystems connect             |
| [`input/`](./input/README.md)               | The human input subsystem — `HumanInputProvider`, MediaPipe Hands, hand tracking  |
| [`interactions/`](./interactions/README.md) | The interaction layer and gesture recognition — how tracked hands drive forces    |
| [`rendering/`](./rendering/README.md)       | The particle shader, bloom, and tone-mapping pipeline                             |
| [`gpu/`](./gpu/README.md)                   | The GPU-backed particle simulation and CPU/GPU backend selection                  |
| [`galaxy/`](./galaxy/README.md)             | The galaxy simulation module — generation, orbital motion, interactions           |
| [`benchmarks/`](./benchmarks/README.md)     | Performance characteristics, benchmark methodology, current bottlenecks           |
| [`decisions/`](./decisions/README.md)       | Architecture Decision Records (ADRs) — why the major structural choices were made |

## Other project documentation

- [`README.md`](../README.md) — project overview, getting started, feature list
- [`ARCHITECTURE.md`](../ARCHITECTURE.md) — the full engineering narrative
- [`ROADMAP.md`](../ROADMAP.md) — what's done, what's next
- [`CONTRIBUTING.md`](../CONTRIBUTING.md) — how to set up, verify, and submit changes
- [`CHANGELOG.md`](../CHANGELOG.md) — notable changes over time

## Terminology

A few terms are used consistently across all of this documentation and the codebase — worth
knowing up front, since they're easy to conflate:

- **Simulation** — a module implementing the engine's `Simulation` interface (`init`/`step`/
  `reset`/`dispose`), registered with a `SimulationEngine`. Particles and galaxy (see
  [`docs/galaxy/`](./galaxy/README.md)) are the two modules that exist today.
- **Backend** — an interchangeable implementation of a simulation. The particle simulation has
  two: CPU (`ParticleSimulation`) and GPU (`GpuParticleSimulation`). "Backend" always means
  "which implementation is computing the physics," never a server or network concept. The galaxy
  simulation has one backend (CPU) so far — see [`docs/galaxy/`](./galaxy/README.md#why-theres-no-gpu-backend-yet).
- **Interaction** — a mode that translates tracked input into a simulation effect (e.g. Attract,
  Repel, Vortex). Exactly one is active at a time, coordinated by `InteractionManager`.
- **Renderer** — an R3F component that reads a simulation's output and draws it (`ParticleRenderer`
  for CPU, `GpuParticleRenderer` for GPU). Renderers never compute physics.
- **Human input** — the framework-agnostic tracking subsystem (`HumanInputProvider`), of which
  MediaPipe Hands is the first concrete implementation. Not the same as "interactions," which is
  a separate layer that consumes human input.
- **`ParticleBuffers`** — the flat, structure-of-arrays typed-array shape (`positions`,
  `velocities`, `accelerations`) the CPU particle backend exposes to its renderer.
