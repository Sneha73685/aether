# GPU particle backend

The particle simulation runs on one of two interchangeable backends, both implementing the same
engine `Simulation` interface: CPU (`ParticleSimulation`, a plain JS loop over `Float32Array`s)
and GPU (`GpuParticleSimulation`, the same physics run as a GLSL compute pass via
`THREE.GPUComputationRenderer`). This page covers the GPU backend specifically; for how backend
selection and rendering work together, see [`docs/rendering/`](../rendering/README.md).

For the full narrative, see [GPU particle backend](../../ARCHITECTURE.md#gpu-particle-backend) in
`ARCHITECTURE.md`. For _why_ a second `Simulation` implementation instead of a mode flag, and why
`GPUComputationRenderer` instead of a hand-rolled solution or WebGPU, see
[ADR-0004: GPU Backend](../decisions/0004-gpu-backend.md).

## Data flow, one step

```
forces: Force<ParticleBuffers>[]          (built once in App.tsx — identical for both backends)
  │
  ├─ CPU: for (force of forces) if (force.enabled) force.apply(buffers, dt)
  │         → integrateSemiImplicitEuler(buffers, dt)
  │
  └─ GPU: buildForceUniforms(forces, dt)               — pure; reads each force's public state
            → assigned onto both compute materials' uniforms
            → gpuCompute.compute()                      — GPUComputationRenderer: ping-pong
                                                            render targets, runs the GLSL below
```

Both backends start from the exact same `forces` array. `GpuParticleSimulation` never calls
`force.apply()` — that mutates a CPU-resident `Float32Array`, and GPU-resident data has no such
array. Instead, `buildForceUniforms.ts` looks up each of the 8 known forces by its `.id` and reads
its already-public tunable fields into a flat, shader-ready value object once per step. A force
absent from the array just reads as disabled — no special-casing required.

## Backend selection

```
createParticleSimulation({ backend: 'cpu' | 'gpu' | 'auto', renderer, config, forces })
  → { kind: 'cpu'; sim: ParticleSimulation } | { kind: 'gpu'; sim: GpuParticleSimulation }
```

`'auto'` (the default) probes GPU capability (`EXT_color_buffer_float` support, vertex-shader
texture fetch) and falls back to CPU silently on any failure. `'gpu'` does the same but logs a
warning if it had to fall back — still graceful, just not silent about not getting what was
requested. Choose the backend at runtime via URL query params:

```
?backend=cpu|gpu|auto     (default: auto)
?count=<positive integer> (overrides the default particle count)
```

`DebugOverlay` (press `d` in the app) shows which backend actually ended up active — necessary
since a silent fallback would otherwise be invisible.

## What lives where

```
simulations/particles/
  ParticleSimulation.ts        — CPU backend
  gpu/
    computeTextureSize.ts       — particle count -> square compute-texture side length
    GpuCapabilities.ts          — detectGpuComputeSupport(renderer)
    buildForceUniforms.ts       — pure: forces array -> flat, shader-ready uniform values
    particleComputeShaders.ts   — GLSL: all 8 forces + integration, ported from forces/*.ts
    GpuParticleSimulation.ts    — GPU backend, via GPUComputationRenderer
    createParticleSimulation.ts — the factory above
  ParticleSimulationView.tsx    — the one file that branches on backend
  ParticleRenderer.tsx          — CPU renderer
  GpuParticleRenderer.tsx       — GPU renderer
```

## Known limitations

- **No real hardware benchmark numbers yet** — see [`docs/benchmarks/`](../benchmarks/README.md).
- **Acceleration is computed twice per step** (once each for the velocity and position compute
  passes), since `GPUComputationRenderer` feeds every pass the _pre-step_ state — reading the
  velocity pass's just-computed output from the position pass isn't possible without restructuring
  into multi-render-target output, which isn't done. A documented, minor inefficiency, not a
  correctness issue.
- **Floor respawn uses a GLSL hash function**, not true randomness (GLSL has no `Math.random()`) —
  visibly more patterned than the CPU path's scatter, especially at low particle counts.
- **Backend selection is load-time only** (a URL param, read once at mount), not a live in-app
  toggle.
- **GLSL physics correctness on real hardware is unverified.** Tests confirm orchestration (right
  uniforms, right calls, resources released) against a stubbed renderer — not that the GLSL
  produces the same motion the CPU path's tested TypeScript does, since this environment has no
  GPU to check against.
