# Changelog

All notable changes to this project are documented in this file, in
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

This file starts from the current state of the repository — development up to this point
predates changelog tracking, and is described narratively in [`ARCHITECTURE.md`](./ARCHITECTURE.md)
and [`ROADMAP.md`](./ROADMAP.md) rather than reconstructed here as a history of dated entries.
Everything below is a baseline snapshot, not a sequence of releases.

## [Unreleased]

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
