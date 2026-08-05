# ADR-0004: GPU backend

**Status:** Accepted

## Context

The CPU particle simulation (a JS loop over `Float32Array`s) scales linearly with particle count
and the number of enabled forces, with a per-iteration cost dominated by JS execution overhead —
real hardware limits how far that scales before frame rate suffers. Aether needed a GPU-backed
alternative reaching materially higher particle counts, while leaving `SimulationEngine`, the
`Simulation` interface, human input, the interaction system, the gesture system, and the debug
overlay's existing structure unchanged, and while producing graceful, not silent, degradation on
hardware that can't support it.

## Decision

`GpuParticleSimulation` is a second class implementing the same `Simulation` interface
`ParticleSimulation` does, using `THREE.GPUComputationRenderer` — three.js's own official GPGPU
ping-pong render-target utility, already present in the `three` package — to run all 8 particle
forces plus semi-implicit-Euler integration as a GLSL compute pass. It never calls
`force.apply()` (that mutates a CPU-resident array); instead, a pure function
(`buildForceUniforms`) reads each force's already-public tunable state every step and assigns it
onto the compute shaders' uniforms.

A factory (`createParticleSimulation`) probes GPU capability
(`EXT_color_buffer_float` support, vertex-shader texture fetch) and falls back to the CPU backend
on any failure — silently by default, with a warning if GPU was explicitly requested. Backend
choice is exposed via a `?backend=cpu|gpu|auto` URL parameter, read once at load.

## Alternatives considered

- **A single `ParticleSimulation` class with an internal `backend` flag.** Rejected — the two
  backends' actual work differs in kind, not just where it runs (JS mutation vs. shader
  uniform-building plus compute submission). Branching that inside one class would mean every
  method grows conditionals, and the class stops being simply "a CPU simulation" or "a GPU
  simulation."
- **Hand-rolled ping-pong render-target management.** Rejected in favor of
  `GPUComputationRenderer` — three's own official, already-in-the-dependency-tree GPGPU utility.
  Avoids re-implementing float-texture allocation, dependency-texture wiring, and safe
  render-target save/restore that a hand-rolled version would need to get right independently.
- **WebGPU compute.** Rejected for this milestone — a materially larger undertaking (a different
  rendering API, different browser support matrix) than this scope justified. Noted as explicit
  future work.
- **Extending `Force<TState>` with an optional GPU-uniform-description method**, mirroring
  `Simulation.getDebugSummary?()`'s optional-extension pattern. Considered, rejected in favor of
  small public getters on the six forces that needed them (`get target()`, etc.) plus a standalone
  `buildForceUniforms` function — touches less (`GravityForce`/`DragForce` needed zero changes
  either way) and keeps GPU-shaped concerns out of the generic `Force` interface a future boids
  module would also implement.

## Consequences

CPU and GPU are both real, swappable `Simulation` implementations behind one factory;
`SimulationEngine` never knows or cares which one it has. The renderer contract has one
deliberate, documented exception: the GPU backend exposes texture handles, not a
`ParticleBuffers`-shaped `Float32Array` object, since a per-frame GPU→CPU readback just to
preserve the old shape would defeat the entire point of computing on the GPU.

Costs, stated plainly rather than hidden: acceleration is evaluated twice per GPU step (once each
for the velocity and position compute passes — see [`docs/gpu/`](../gpu/README.md) for why);
floor respawn uses a GLSL hash function rather than true randomness; and GLSL physics correctness
has not been verified against real hardware, since this project has been developed without GPU
access. See [`docs/benchmarks/`](../benchmarks/README.md) for what remains to be measured.
