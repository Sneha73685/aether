# Performance and benchmarks

This page documents how to measure Aether's particle simulation performance, what's known about
each backend's characteristics, and what the numbers below actually show. See
[`docs/gpu/`](../gpu/README.md) for how the two backends work.

**No benchmark numbers are fabricated here.** The table below is real, measured output from
`npm run bench:particles` (see [Automated harness](#automated-harness)), run against a production
build on the machine described in [Environment](#environment). Raw output lives alongside this
file at [`results.json`](./results.json). If you run these benchmarks on different hardware,
please contribute the results back (see [`CONTRIBUTING.md`](../../CONTRIBUTING.md)) — one
machine's numbers are a data point, not a universal truth (see
[Limitations](#current-limitations)).

## Automated harness

`npm run bench:particles` (`scripts/benchmark/run.mjs`) drives the whole procedure below through
Playwright, so it's repeatable without a human watching a debug overlay for ten seconds twelve
times in a row:

1. Builds the production bundle (`npm run build`) and serves it with `vite preview` — benchmarking
   dev-mode (unminified, unbundled) output would misrepresent real performance. Pass `--skip-build`
   to reuse an existing `dist/`.
2. Launches a **headed** (not headless) Chromium via Playwright, with
   `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` so `HumanInputSystem`'s
   camera request resolves instantly against a synthetic feed instead of hanging on a real
   permission prompt or needing a physical webcam. Headed, deliberately: headless Chromium falls
   back to a software GL rasterizer (SwiftShader) with no relationship to the host GPU, which would
   make "gpu" backend numbers meaningless. See [Limitations](#current-limitations) for what this
   means for CI.
3. For each backend/count combination, opens `?simulation=particles&backend=<b>&count=<n>`, waits
   for the debug overlay to confirm the requested particle count actually loaded, then **warms up
   for 8 seconds** (past MediaPipe/shader-compile/initial-scatter-settle — see
   [Reading the numbers](#reading-the-numbers)) before sampling anything.
4. Measures for **8 seconds**, using two independent sources:
   - Raw `requestAnimationFrame`-to-`requestAnimationFrame` deltas, collected directly in the page
     — "actual observed frame rate," independent of `SimulationEngine`'s own smoothed/rounded `fps`
     field. This is what average/min/1%-low FPS are computed from
     (`scripts/benchmark/stats.mjs`, unit-tested in `stats.test.mjs`).
   - The debug overlay's rendered `step: __ms (backend)` text, polled every 250ms (its own update
     interval) and averaged, which is also where "backend actually selected" comes from for
     `?backend=auto` runs.
5. Writes `docs/benchmarks/results.json` and prints the table reproduced below.

Run it yourself with `npm run bench:particles`; narrow the sweep with
`npm run bench:particles -- --backends=cpu,gpu --counts=100000,500000 --warmup-ms=4000
--sample-ms=4000`. Requires Chromium available to Playwright (`npx playwright install chromium` if
not already cached).

## Manual methodology (fallback, no Playwright needed)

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
as dropped frames, the same as any other GPU-bound work. Below, "Avg FPS" is the mean of raw
frame-to-frame deltas over the measurement window; "Min FPS" is the single worst frame; "1% Low
FPS" is the average of the worst 1% of frames — a steadier read on "how bad do the stutters get"
than a single minimum, which one GC pause can spike either way.

## Benchmark results

### Current results (2026-12-07): after removing composer MSAA

Measured with `npm run bench:particles` against the v1.0 production build, after
`AetherCanvas`'s `EffectComposer` was switched from its library default of 8× MSAA to
`multisampling={0}` and ACES Filmic tone mapping was moved into the composer chain (see
[ADR-0009](../decisions/0009-release-hardening.md)). Same harness, same 8s warmup and 8s sample,
same Apple M5 / Chromium 151 / 1280×720 at DPR 2 (render DPR capped at 1.5). Raw JSON:
[`results-2026-12-07.json`](./results-2026-12-07.json).

**This display refreshed at 120Hz** (the August run below was at 72Hz), so ~120 FPS is a vsync
cap, not a ceiling. The two tables are directly comparable only where the August numbers fall
well below 72.

| Backend (requested) | Backend (actual) | Count   | Avg FPS | Min FPS | 1% Low FPS | Avg step (ms) |
| ------------------- | ---------------- | ------- | ------- | ------- | ---------- | ------------- |
| cpu                 | cpu              | 10,000  | 120.1   | 106.4   | 106.4      | 0.42          |
| cpu                 | cpu              | 100,000 | 120.0   | 106.4   | 106.6      | 2.27          |
| cpu                 | cpu              | 250,000 | 118.9   | 19.6    | 82.9       | 3.83          |
| cpu                 | cpu              | 500,000 | 113.1   | 39.5    | 45.6       | 6.28          |
| gpu                 | gpu              | 10,000  | 120.1   | 105.3   | 106.3      | 0.11          |
| gpu                 | gpu              | 100,000 | 120.1   | 106.4   | 106.4      | 0.15          |
| gpu                 | gpu              | 250,000 | 120.1   | 106.4   | 106.4      | 0.12          |
| gpu                 | gpu              | 500,000 | 120.1   | 106.4   | 106.4      | 0.07          |
| auto                | gpu              | 10,000  | 120.1   | 105.3   | 106.3      | 0.14          |
| auto                | gpu              | 100,000 | 120.0   | 106.4   | 107.1      | 0.18          |
| auto                | gpu              | 250,000 | 120.2   | 106.4   | 106.8      | 0.13          |
| auto                | gpu              | 500,000 | 119.3   | 38.9    | 80.6       | 0.11          |

**What changed and why.** The August conclusion that the GPU backend was slower than CPU at high
counts turned out to be dominated by rendering, not simulation. The composer rendered every
additive point sprite into a half-float target at 8 samples per pixel. That is the most
expensive possible way to pay for heavy overdraw, and soft round sprites gain nothing visible
from it. Isolated A/B on the same machine at 120Hz (vsync on, render DPR 1.5):

| Scene (default unless noted) | 8× MSAA (before) | No MSAA (after) |
| ---------------------------- | ---------------- | --------------- |
| Particles, GPU, 500,000      | 28.9 fps         | 120 fps (vsync) |
| Particles, GPU, 250,000      | 71.1 fps         | 120 fps (vsync) |
| Particles / Atlas / Flock    | 120 fps (vsync)  | 120 fps (vsync) |

With that cost removed, the GPU backend holds vsync at 500,000 particles (1% low 106 fps) while
the CPU backend starts to stutter (1% low 46 fps). At this scale it is now the faster backend on
this machine. Captures before and after were visually indistinguishable. Bloom itself (threshold
0.2, intensity 1.5, mipmap blur) was left unchanged: its full-screen passes don't scale with
particle count, and every default scene is vsync-bound with it enabled.

The 1.5 DPR cap (`RENDERER_CONFIG.maxDpr`) was chosen from August measurements that included
the MSAA cost. It was kept because it is still the cheapest fill-rate saving on high-DPI screens,
and these results don't show it was wrong.

### Historical results (2026-08-10)

Measured 2026-08-10 with `npm run bench:particles` (8s warmup, 8s sample window per row — see
[Automated harness](#automated-harness)). Raw JSON: [`results.json`](./results.json).

| Backend (requested) | Backend (actual) | Count   | Avg FPS | Min FPS | 1% Low FPS | Avg step (ms) |
| ------------------- | ---------------- | ------- | ------- | ------- | ---------- | ------------- |
| cpu                 | cpu              | 10,000  | 72.1    | 66.7    | 67.0       | 0.23          |
| cpu                 | cpu              | 100,000 | 65.3    | 23.4    | 23.8       | 1.69          |
| cpu                 | cpu              | 250,000 | 45.2    | 6.0     | 7.3        | 3.92          |
| cpu                 | cpu              | 500,000 | 24.8    | 4.0     | 4.6        | 6.98          |
| gpu                 | gpu              | 10,000  | 72.0    | 66.7    | 67.0       | 0.13          |
| gpu                 | gpu              | 100,000 | 72.0    | 67.1    | 67.3       | 0.10          |
| gpu                 | gpu              | 250,000 | 41.7    | 12.0    | 12.0       | 0.03          |
| gpu                 | gpu              | 500,000 | 21.1    | 4.5     | 4.6        | 0.02          |
| auto                | gpu              | 10,000  | 71.9    | 35.8    | 62.0       | 0.12          |
| auto                | gpu              | 100,000 | 72.0    | 67.1    | 67.1       | 0.10          |
| auto                | gpu              | 250,000 | 42.2    | 14.2    | 14.3       | 0.05          |
| auto                | gpu              | 500,000 | 20.4    | 4.0     | 4.1        | 0.02          |

### Environment

_Apple M5 (integrated GPU, `ANGLE (Apple, ANGLE Metal Renderer: Apple M5,
Unspecified Version)`, WebGL 2.0 via ANGLE/Metal — not native Metal compute), macOS 26.5.2,
Chromium 151.0.7922.34 (headed, via Playwright), 1280×720 viewport, DPR 2. Display was refreshing
at 72Hz, which is why every "Avg FPS" at/near 72 is a **vsync cap, not a performance ceiling** —
neither backend was actually bottlenecked at 10,000/100,000 CPU or 10,000/100,000 GPU._

`?backend=auto` selected `gpu` in every run on this machine — `detectGpuComputeSupport` passes
(Apple's ANGLE/Metal WebGL2 implementation has `EXT_color_buffer_float`), so `auto` never fell back
to CPU here. Its numbers track the explicit `gpu` row closely, as expected.

### What the August data showed (superseded, see above)

**On this hardware, the GPU backend is not faster than the CPU backend at any tested count — and
is measurably slower at 250,000 and 500,000.** This is the opposite of the intuitive assumption
(and of what `avgStepMs` alone would suggest), which is exactly why the measurement rules insist on
FPS as the cross-backend metric instead of `step` time: GPU's `step` reading (0.02-0.03ms) is
submission overhead, not compute cost, and looking at it alone would have implied a GPU backend
10-100x faster than CPU. It's the opposite in observed frames-per-second.

Repeated three times (the table above, plus two standalone confirmation runs at 250k/500k) with
consistent results each time — cpu ~44-45fps vs gpu ~40-42fps at 250,000, cpu ~25-27fps vs gpu
~19-21fps at 500,000 — so this isn't sampling noise.

**No particle-count range was found where the GPU backend became meaningfully advantageous on this
machine.** At 10,000-100,000 both backends sit at the same vsync-capped ~72fps (rendering/display,
not simulation, is the bottleneck there, so this range can't distinguish them at all). Above that,
CPU pulls ahead. A plausible explanation, consistent with [Backend performance
characteristics](#backend-performance-characteristics) below: the GPU path pays render-to-texture
ping-pong and a doubled `computeAcceleration` evaluation through ANGLE's WebGL-to-Metal translation
layer, while Apple Silicon's CPU cores are unusually fast per-core and the simulation's
Float32Array loop is simple enough to stay cache-friendly even at 500,000 particles. This is a
hypothesis, not a re-measurement — profiling the GPU path's actual bottleneck (fill rate vs.
ANGLE translation overhead vs. ping-pong bandwidth) is future work, not something this benchmark
pass isolated. What's measured, not hypothesized, is the FPS gap itself.

This result is specific to Apple Silicon's integrated-GPU-via-ANGLE-Metal path (see
[Limitations](#current-limitations)) — a discrete GPU with native compute shader support, or a
non-Apple platform where `GPUComputationRenderer` doesn't go through this translation layer, could
easily show the opposite. That's exactly why this section states what was measured, not a general
claim about "the GPU backend."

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

- **Single machine, single GPU vendor.** All numbers above are from one Apple Silicon laptop's
  integrated GPU, reached through WebGL2 translated to Metal by ANGLE — not native compute, and not
  representative of discrete NVIDIA/AMD GPUs or non-Apple platforms. The "GPU isn't faster here"
  finding may well not generalize; see [What this data actually shows](#what-this-data-actually-shows).
- **Headed-browser-only measurement.** The harness must launch Chromium with a real window, not
  `headless: true` — headless Chromium renders through SwiftShader, a software rasterizer with no
  connection to the host GPU, which would make "gpu" backend numbers fictitious. This means the
  harness cannot run in a typical headless CI environment and get a meaningful GPU number; it needs
  a machine with an actual display session (or a headless-but-GPU-passthrough setup, which this
  repo doesn't have).
- **Single-run numbers, not multi-trial statistics.** Each cell above is one 8-second window, not
  an average of several runs — real (not fabricated), but a single sample per configuration rather
  than a distribution. The [confirmation runs](#what-this-data-actually-shows) support the
  direction of the result, not tight error bars on it.
- **One observed harness instability.** During benchmark development, one back-to-back sequence of
  heavy GPU runs hit `Target page, context or browser has been closed` — Chromium's renderer
  process died mid-run under sustained GPU load. It did not reproduce on retry, and the results
  above are from clean runs, but it's a real fragility worth knowing about if automating this
  further (e.g. add per-run retry logic before trusting an unattended overnight sweep).
- **Low particle counts are vsync-bound, not simulation-bound**, on this display (72Hz) — the
  10,000/100,000 rows can't distinguish backend performance because neither backend is the
  bottleneck there. A higher-refresh display (or disabling vsync, not attempted here) would be
  needed to see real headroom at those counts.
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
