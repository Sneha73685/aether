# Changelog

All notable changes to this project are documented in this file, in
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

This file starts from the current state of the repository — development up to this point
predates changelog tracking, and is described narratively in [`ARCHITECTURE.md`](./ARCHITECTURE.md)
and [`ROADMAP.md`](./ROADMAP.md) rather than reconstructed here as a history of dated entries.
Everything below is a baseline snapshot, not a sequence of releases.

## [1.0.1] - 2026-12-07

### Fixed

- Browser tab, bookmark and home-screen icons showed the Vite scaffold logo (`public/favicon.svg`
  was create-vite's template file, unchanged since the initial scaffold). Replaced with an
  original Aether mark in the app's own palette, generated reproducibly by `npm run icons`:
  `favicon.svg`, `favicon.ico` (16/32/48), `apple-touch-icon.png`, 192/512 and maskable 512
  manifest icons, and a new `site.webmanifest`. `/favicon.ico` used to 404.
- `npm warn Unknown env config "cache-dir"` in Vercel builds. The variable comes from the build
  environment, not the repository. `vercel.json` unsets it for the install and build commands,
  and npm's real cache setting is untouched.

### Security

- `npm audit`: 19 → 0 vulnerabilities (1 critical, 6 high, 12 moderate before). All fixes are
  semver-compatible: `npm audit fix` without `--force`, plus Vitest 4.1.10 → 4.1.12. The one
  production-tree advisory (`cross-spawn`, via `@react-three/drei` → `cross-env`) is in a Node
  CLI helper that is never bundled. All the others were build, lint and test tooling. The
  runtime libraries (three, React Three Fiber, drei, postprocessing, React, MediaPipe) are
  unchanged.

### Changed

- Dev tooling within existing majors: Vite 8.4, ESLint 10.16, typescript-eslint 8.74, Vitest
  4.1.12. typescript-eslint 8.74's new `no-unsafe-class-instance-assignment` rule is disabled
  only for test files, where `@react-three/test-renderer` instances are cast to their real
  Three.js classes.

## [1.0.0] - 2026-12-07

First release: three simulations (Particle Playground, Atlas, Flock) behind the Studio launcher.
See [ADR-0009](./docs/decisions/0009-release-hardening.md).

### Added

- URL-driven navigation. Refresh, deep links and browser Back/Forward work between the Studio and
  each simulation, and the document title reflects the open simulation.
- Loading state while a simulation's code downloads, and a recoverable error screen for chunk
  download failures, missing WebGL 2, and render errors.
- On-screen interaction mode bar for every simulation (touch-friendly, mirrors the number keys),
  with live camera status including a clear notice when the camera is denied or unavailable.
- `npm run smoke`: a Playwright browser smoke test of the full user journey with lifecycle-leak
  instrumentation. It also runs in CI.
- `vercel.json` deployment configuration (SPA fallback, immutable asset caching, camera
  `Permissions-Policy`).
- Re-measured particle benchmarks (`docs/benchmarks/results-2026-12-07.json`) and README
  screenshots from real hardware.

### Changed

- The Studio no longer downloads Three.js and React Three Fiber: initial JavaScript is down from
  327.7 KB to 63.7 KB gzip. The 3D stack is a separate cached chunk, prefetched on card hover or
  focus.
- Post-processing renders without 8× MSAA: 500,000 GPU particles went from 28.9 to 120 fps
  (vsync) on the benchmark machine, with no visible difference.
- The debug overlay's key hint matches each simulation's interaction count, and the overlay
  starts hidden on narrow screens.

### Fixed

- ACES Filmic tone mapping is actually applied. `EffectComposer` was overriding the renderer
  setting, so bright regions such as the galaxy core clipped to white.
- Camera stream (and hand-landmark model) left running when a simulation was closed while camera
  start-up was still in progress.
- No WebGL 2 now shows an explanation instead of a silent black screen.

## Pre-1.0 baseline

### Added

- **Foundation** — Vite + React 19 + TypeScript + React Three Fiber scaffold, CI pipeline
  (format/lint/typecheck/test/build), initial render surface.
- **Simulation core** — fixed-timestep `SimulationEngine`, a data-shape-agnostic `Simulation`
  interface, a modular `Force<TState>` system, and the CPU particle simulation as the first
  module.
- **Human input system** — provider-agnostic `HumanInputProvider`, MediaPipe Hands as its first
  implementation, hand landmark visualization, jitter smoothing.
- **Interaction system** — generic `Interaction`/`InteractionManager`, six particle interactions
  (attract, repel, vortex, grab, shockwave, focus), switchable by keyboard or gesture.
- **Gesture recognition** — five hand gestures (open hand, closed fist, pinch, point, swipe)
  classified from tracked landmarks and routed through the existing interaction system.
- **Rendering pass** — a custom particle glow shader, additive blending, bloom post-processing,
  and ACES filmic tone mapping.
- **GPU particle backend** — a `GPUComputationRenderer`-based GPU simulation implementing the
  same `Simulation` interface as the CPU backend, runtime CPU/GPU selection via URL parameter,
  capability probing with graceful fallback.
- **Open source readiness** — `docs/` reference documentation, Architecture Decision Records,
  `ROADMAP.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, issue and pull request templates.
- **Galaxy simulation module (Project Atlas)** — the engine's second `Simulation` module,
  `simulations/galaxy/`, proving the architecture generalizes beyond particles without changing
  `SimulationEngine`, `Simulation`, `Interaction`, `InteractionManager`, `HumanInputProvider`, the
  gesture system, or `src/simulations/particles/**` (untouched). Spiral galaxy generation
  (exponential radial falloff, logarithmic arms, a central bulge), a flat-rotation-curve orbital
  force with self-correcting tangential damping, three hand-driven interactions (gravity well,
  compression, a traveling density wave), and runtime `?simulation=particles|galaxy` selection.
  CPU only — see [`docs/galaxy/`](./docs/galaxy/README.md) for why a GPU backend is deferred.

### Known limitations

See [`docs/benchmarks/README.md`](./docs/benchmarks/README.md) and
[Remaining work before v1.0](./ARCHITECTURE.md#remaining-work-before-v10) — notably, no particle
or galaxy simulation benchmark/visual numbers have been measured on real hardware yet.
