# Architecture Decision Records

An ADR records a significant structural choice: what was decided, what else was considered, and
what tradeoffs were accepted — so a future contributor (including a future maintainer) can tell
the difference between "this is load-bearing, here's why" and "this just hasn't been revisited
yet." See [`template.md`](./template.md) for the format.

Only decisions with real, existing implementation behind them get an ADR — this list grows as the
engine does, not ahead of it.

| ADR                                             | Decision                                                                                     |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------- |
| [0001](./0001-engine-architecture.md)           | Fixed-timestep `SimulationEngine`, data-shape-agnostic `Simulation` interface                |
| [0002](./0002-human-input-system.md)            | Provider-agnostic `HumanInputProvider`, MediaPipe Hands as first implementation              |
| [0003](./0003-interaction-system.md)            | Generic `Interaction`/`InteractionManager`, mutually-exclusive activation                    |
| [0004](./0004-gpu-backend.md)                   | `GpuParticleSimulation` as a second `Simulation` implementation via `GPUComputationRenderer` |
| [0005](./0005-gesture-recognition-subsystem.md) | Gesture classification as a third, independent subsystem                                     |
| [0006](./0006-rendering-pipeline.md)            | Custom particle shader, bloom, and ACES tone mapping                                         |
| [0007](./0007-galaxy-simulation-module.md)      | Galaxy as the engine's second `Simulation` module, proving the architecture generalizes      |
| [0008](./0008-boids-simulation-module.md)       | Boids as a third module with neighbour-driven (not single-target) dynamics                   |
| [0009](./0009-release-hardening.md)             | v1.0 hardening: code-split simulation host, composer tone mapping, no composer MSAA          |

## Adding a new ADR

1. Copy [`template.md`](./template.md) to `NNNN-short-title.md`, using the next sequential number.
2. Fill in Context, Decision, Alternatives considered, and Consequences — all four, including the
   rejected alternatives and the honest costs. An ADR that only lists benefits isn't a decision
   record, it's marketing copy.
3. Add a row to the table above.
4. If the decision changes or replaces an earlier one, update that ADR's **Status** to
   `Superseded by ADR-NNNN` rather than deleting it — the record of why the old approach was
   chosen stays useful even after it's no longer current.
