# Performance and benchmarks

This page documents how to measure Aether's particle simulation performance, what's known about
each backend's characteristics, and what hasn't been measured yet. See
[`docs/gpu/`](../gpu/README.md) for how the two backends work.

**No benchmark numbers are fabricated here.** This project has been developed in a sandboxed
environment with no GPU and no browser — every number below is a placeholder for a real
measurement, not a guess dressed up as one. If you run these benchmarks, please contribute the
results back (see [`CONTRIBUTING.md`](../../CONTRIBUTING.md)).

## Methodology

1. Open the app with a specific backend and particle count:
   `http://localhost:5173/?backend=<cpu|gpu>&count=<N>`
2. Let it run for ~10 seconds past the initial scatter settling under gravity — the first second
   or two is not representative (particles are still falling from their spawn height).
3. Press **`d`** to show the debug overlay.
4. Record `fps` and the `step: __ms` reading.
5. Repeat for each backend/count combination below.

### Reading the numbers

`SimulationEngine` times each backend's `step()` call with `performance.now()`. For the CPU
backend, that's real, meaningful wall-clock cost. For the GPU backend, `step()` mostly just builds
uniforms and _submits_ a compute pass — actual GPU execution is asynchronous and largely invisible
to CPU-side timing, so the GPU backend's `step` reading should be understood as **CPU-side
submission overhead**, not true simulation cost.

**FPS is the metric that's honestly comparable across backends** — real GPU cost shows up there,
as dropped frames, the same as any other GPU-bound work.

## Benchmark results

| Backend | Count   | FPS | Step time (ms) | Notes |
| ------- | ------- | --- | -------------- | ----- |
| cpu     | 10,000  |     |                |       |
| cpu     | 100,000 |     |                |       |
| cpu     | 250,000 |     |                |       |
| cpu     | 500,000 |     |                |       |
| gpu     | 10,000  |     |                |       |
| gpu     | 100,000 |     |                |       |
| gpu     | 250,000 |     |                |       |
| gpu     | 500,000 |     |                |       |

_Environment: [fill in — GPU model, browser + version, OS]._

## Backend performance characteristics

### CPU backend (`ParticleSimulation`)

A single-threaded JS loop over `Float32Array`s, one pass per registered force, plus one
integration pass. Cost scales linearly with particle count and with the number of _enabled_
forces (disabled forces are skipped entirely, not evaluated at zero strength). No GPU upload cost
beyond flagging `BufferAttribute.needsUpdate` — position/velocity are already the same memory the
renderer reads, so there's no copy.

**Expected bottleneck at high particle counts:** the per-particle JS loop itself. There's no SIMD,
no worker-thread parallelism, and no spatial partitioning (every force currently considers every
particle unconditionally, even ones far outside its effective radius) — pure O(particles ×
enabled forces) with a per-iteration constant that includes JS's dynamic dispatch and bounds
checking overhead.

### GPU backend (`GpuParticleSimulation`)

All particles are updated in parallel by the GPU as a fragment-shader compute pass. Cost is
dominated by GPU fill rate and shader complexity, not particle count in the way CPU is — the same
`computeAcceleration` GLSL function runs for every texel regardless of how many particles are
"real" (see [`docs/gpu/`](../gpu/README.md) on square-texture padding), so cost scales with the
_texture area_, not linearly with count in the naive sense. Two full evaluations of
`computeAcceleration` happen per step (once for velocity, once for position — see
[`docs/gpu/`](../gpu/README.md) for why), effectively doubling shader cost compared to a
theoretical single-pass version.

**Expected bottleneck at high particle counts:** fill rate and the doubled shader evaluation, not
JS execution. CPU-side cost per step should stay roughly flat regardless of particle count, since
it's mostly uniform-setting overhead, not per-particle work.

## Current limitations

- No benchmark numbers exist yet (see above).
- No spatial partitioning on either backend — every force considers every particle, every step,
  regardless of distance. Fine at hundreds to low thousands of particles; increasingly wasteful as
  count grows, especially for short-range forces like Grab.
- GPU backend recomputes forces twice per step (see [`docs/gpu/`](../gpu/README.md)).
- No frame-budget adaptive behavior (e.g. reducing particle count under sustained low FPS) — the
  count is fixed for the simulation's lifetime.

## Future optimization ideas

Not planned work — ideas worth considering if/when a real bottleneck is measured, not before:

- **Single-pass GPU compute** via multi-render-target output, removing the doubled
  `computeAcceleration` evaluation — requires confirming MRT support as an additional capability
  check.
- **Spatial partitioning** (a uniform grid or similar) for short-range forces (Grab, Focus), so
  they only evaluate nearby particles instead of the whole set — meaningful for both backends, but
  more valuable on CPU where the per-particle constant is higher.
- **WebGPU compute**, as a longer-term alternative to the current WebGL2 `GPUComputationRenderer`
  approach — noted as future work in the project's tech stack, not started.
- **Web Worker CPU backend variant**, keeping the main thread free for input/render work at high
  CPU particle counts — `ParticleBuffers`' structure-of-arrays typed-array shape was chosen partly
  because it transfers to a worker without a conversion step, though nothing currently uses that.
