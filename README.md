# Aether

A browser-native real-time graphics and simulation engine you manipulate with your bare hands.

## What is Aether

Aether runs GPU-accelerated simulations in WebGL and drives them with real-time hand tracking
from a webcam — no controllers, no markers, no external sensors. Particles are the first
simulation module built on top of the engine; a spiral galaxy is the second, built to prove the
engine generalizes rather than being accidentally particle-shaped (see
[Project Atlas](./docs/galaxy/README.md)). Fluid, smoke, and boids-style modules are meant to
follow the same pattern next. The goal is a system that feels like interacting with invisible
matter: attract it, repel it, spin it into a vortex, grab it.

## Why it exists

Real-time hand tracking and real-time particle simulation are each well-trodden ground on their
own; the interesting, less-explored part is treating a tracked hand as a first-class input
device — on equal footing with a mouse or gamepad — for a physics-driven graphics engine, with
neither side bolted onto the other as an afterthought. Aether is built to prove that's possible
without compromising either half: the simulation core has no idea a camera exists, the tracking
system has no idea particles exist, and the one place they connect is a deliberately small,
inspectable seam.

It's also built as a long-lived reference, not a weekend demo — strict typing, a tested
`Simulation`/`Interaction`/`HumanInputProvider` architecture, and documentation that explains _why_
each structural choice was made, not just what the code does. See [`docs/`](./docs/README.md) and
[`docs/decisions/`](./docs/decisions/README.md) for that reasoning in depth.

> **Status:** Gesture recognition, a rendering pass, a GPU simulation backend, and a second
> simulation module (galaxy — Project Atlas) all ship today, alongside the original CPU particle
> simulation and its six interaction modes. See [Feature status](#feature-status) below and
> [`ROADMAP.md`](./ROADMAP.md) for what's next.

## Screenshots

_Screenshots and a short demo GIF are pending — this project has been developed without a display
to capture them from. Contributions welcome; see [`CONTRIBUTING.md`](./CONTRIBUTING.md)._

## Feature status

| Feature                       | Status  | Notes                                                                                                                         |
| ----------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------- |
| CPU particle simulation       | Done    | The original backend — a `Float32Array`-based `Simulation` implementation                                                     |
| GPU particle simulation       | Done    | `GPUComputationRenderer`-backed; runtime-selectable, graceful CPU fallback                                                    |
| Hand tracking (MediaPipe)     | Done    | Provider-agnostic — a future pose/face/XR source can implement the same interface                                             |
| Gesture recognition           | Done    | Open hand, closed fist, pinch, point, swipe                                                                                   |
| Interactions                  | Done    | Attract, repel, vortex, grab, shockwave, focus — one active at a time                                                         |
| Custom particle shader        | Done    | Soft glow, velocity-driven size/color, additive blending                                                                      |
| Bloom & tone mapping          | Done    | `@react-three/postprocessing` bloom, ACES filmic tone mapping                                                                 |
| Debug overlay                 | Done    | FPS, step time, active backend, hand status, gesture, active interaction                                                      |
| Galaxy simulation module      | Done    | Second `Simulation` module — orbital motion, spiral generation, 3 interactions. See [`docs/galaxy/`](./docs/galaxy/README.md) |
| Real hardware benchmarks      | Pending | This project has no GPU/browser to measure with — see [`docs/benchmarks/`](./docs/benchmarks/README.md)                       |
| HDR / motion blur / FXAA      | Planned | See [`docs/rendering/`](./docs/rendering/README.md)                                                                           |
| Multi-hand gestures           | Planned | `HandFrame` currently tracks one hand                                                                                         |
| Galaxy GPU backend            | Planned | See [`docs/galaxy/`](./docs/galaxy/README.md#why-theres-no-gpu-backend-yet)                                                   |
| Additional simulation modules | Planned | Fluid, smoke, boids — same `Simulation` pattern as particles and galaxy                                                       |

## Architecture overview

Five subsystems, each deliberately unaware of the others' internals except through one small,
named seam:

```
Human input (input/) → Interaction layer (interactions/, gestures/) → Simulation (engine/, simulations/) → Renderer
```

`SimulationEngine` runs a fixed-timestep loop over registered `Simulation` modules;
`HumanInputProvider` is a generic tracking interface with MediaPipe Hands as its first
implementation; `InteractionManager` is the one layer allowed to know about both tracked input
and simulation output. See [`docs/architecture/`](./docs/architecture/README.md) for the full map
and [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the complete engineering narrative behind it.

## Tech stack

| Layer          | Choice                                                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| UI shell       | React 19, TypeScript, Vite                                                                                                          |
| 3D rendering   | Three.js, React Three Fiber, @react-three/drei, @react-three/postprocessing                                                         |
| Hand tracking  | MediaPipe Hands                                                                                                                     |
| GPU simulation | GLSL compute shaders via `THREE.GPUComputationRenderer` (render-target ping-pong, no new dependency; WebGPU compute is future work) |
| Quality gates  | ESLint (typed), Prettier, Husky, lint-staged, Vitest                                                                                |
| CI             | GitHub Actions                                                                                                                      |

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for how these fit together and why.

## Getting started

Requires Node 20+.

```bash
npm install
npm run dev
```

Open the printed local URL and allow camera access when prompted. You should see a few hundred
particles falling under gravity and drag, recycling through the top of the scene once they pass
the floor, rendered as soft additive-blended glows (cool at rest, hot at speed) with bloom on
top. Hold a hand up in view of your webcam — the tracked landmarks appear as a small skeleton,
and the particles respond to it. Drag to orbit the camera.

Switch what your hand does to the particles — make a gesture, or press a key:

| Gesture     | Key | Interaction | Effect                                                |
| ----------- | --- | ----------- | ----------------------------------------------------- |
| Open hand   | `1` | Attract     | Particles smoothly drift toward your palm             |
| Closed fist | `2` | Repel       | Particles are pushed away from your palm              |
| —           | `3` | Vortex      | Particles orbit and spiral around your palm           |
| Pinch       | `4` | Grab        | Nearby particles snap to and stick with your palm     |
| Swipe       | `5` | Shockwave   | A radial pulse fires from your palm and fades         |
| Point       | `6` | Focus       | A narrow directional beam pushes along your fingertip |

Vortex has no dedicated gesture yet — reach it with `3`. A keyboard press always overrides
whatever gesture is currently active, and the next recognized gesture switches it back.

No camera? The particles still fall and recycle on their own — hand tracking degrades to "no
active interaction," not a crash.

Press **`d`** to toggle a small debug overlay showing FPS, simulation elapsed time, particle
count, per-frame step cost and active backend (CPU/GPU), hand-tracking status, the recognized
gesture, and the currently active interaction.

### Try the galaxy module

```
http://localhost:5173/?simulation=galaxy
```

A spiral galaxy — central core, spiral arms, orbital motion, color by radius — with three
interactions: Open hand distorts nearby orbits, Pinch compresses nearby stars, Swipe sends a
density wave rippling outward. See [`docs/galaxy/`](./docs/galaxy/README.md) for the generation
algorithm and every configurable parameter.

## Backend & benchmarking

The particle simulation runs on one of two interchangeable backends, both implementing the same
`Simulation` interface — CPU (always available) and GPU (`GPUComputationRenderer`-backed, no new
dependency). Choose one, and the particle count, via URL query params:

```
http://localhost:5173/?backend=gpu&count=250000
```

| Param      | Values               | Default | Effect                                                                    |
| ---------- | -------------------- | ------- | ------------------------------------------------------------------------- |
| `?backend` | `cpu`, `gpu`, `auto` | `auto`  | `auto` uses GPU if the browser supports it, falling back to CPU otherwise |
| `?count`   | any positive integer | `500`   | overrides the particle count                                              |

If a `gpu` request can't actually run, Aether falls back to CPU automatically and logs a console
warning — the debug overlay's `(backend)` readout confirms which one is actually active.

Full benchmark methodology, current performance characteristics, known bottlenecks, and a results
table (unfilled — this project has no GPU to measure with) live in
[`docs/benchmarks/`](./docs/benchmarks/README.md).

## Scripts

| Command                 | Purpose                                  |
| ----------------------- | ---------------------------------------- |
| `npm run dev`           | Start the Vite dev server                |
| `npm run build`         | Typecheck and produce a production build |
| `npm run preview`       | Preview the production build locally     |
| `npm run lint`          | ESLint (type-checked rules)              |
| `npm run lint:fix`      | ESLint with autofix                      |
| `npm run format`        | Prettier, write mode                     |
| `npm run format:check`  | Prettier, check-only (used in CI)        |
| `npm run typecheck`     | `tsc -b` project-wide                    |
| `npm run test`          | Run the Vitest suite once                |
| `npm run test:watch`    | Vitest in watch mode                     |
| `npm run test:coverage` | Vitest with V8 coverage                  |

A pre-commit hook runs `lint-staged` (ESLint + Prettier on staged files); a pre-push hook runs
`typecheck` and `test`. See [`CONTRIBUTING.md`](./CONTRIBUTING.md).

## Roadmap

Eight phases, five done, three ahead. See [`ROADMAP.md`](./ROADMAP.md) for the current, canonical
list with links into the detail behind each item.

## Documentation

- [`docs/`](./docs/README.md) — topic guides: architecture, input, interactions, rendering, GPU
  backend, galaxy module, benchmarks
- [`docs/decisions/`](./docs/decisions/README.md) — Architecture Decision Records, one per major
  structural choice
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — the full, phase-by-phase engineering narrative
- [`ROADMAP.md`](./ROADMAP.md) — what's done, what's next
- [`CHANGELOG.md`](./CHANGELOG.md) — notable changes

## Contributing

Bug reports, feature proposals, and pull requests are welcome — see
[`CONTRIBUTING.md`](./CONTRIBUTING.md) for setup, verification, and code standards, and
[`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) for how we expect people to treat each other here.
Security issues should go through [`SECURITY.md`](./SECURITY.md) instead of a public issue.

## License

[MIT](./LICENSE)
