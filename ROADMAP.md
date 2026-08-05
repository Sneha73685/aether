# Roadmap

The canonical, current-state list of what's done and what's next. `README.md` links here rather
than duplicating it. See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the full narrative behind
each phase, and [`docs/decisions/`](./docs/decisions/README.md) for the ADRs behind the major
structural choices.

Phase numbering has a few known quirks — one milestone is labeled "v0.4" instead of a phase
number, and "Phase 5" was used for two unrelated units of work at different times — see the
"Numbering note" near the top of `ARCHITECTURE.md` if you want the full explanation. It isn't
worth reconciling into a clean sequence retroactively; this list is the one to trust going
forward.

- [x] **Phase 1 — Foundation**: tooling, architecture, CI, initial scene
- [x] **Phase 2 — Simulation core**: engine lifecycle, fixed-timestep loop, modular forces, CPU
      particle simulation as the first module
- [x] **Phase 3 — Human input system**: provider-agnostic input abstraction, MediaPipe Hands as
      its first implementation, landmark visualization, hand-driven particle attraction
- [x] **v0.4 — Interaction system**: generic `InteractionManager`, attract/repel/vortex as
      independent runtime-switchable interactions, debug overlay shows the active one
- [x] **Phase 4 — Gesture classification**: open hand/closed fist/pinch/point/swipe recognition,
      three new interactions (grab, shockwave, focus), all routed through the existing
      `InteractionManager` — no bypass, no architecture changes
- [x] **Phase 5 — GPU compute**: CPU → GPU simulation backend (`GPUComputationRenderer`), runtime
      `?backend=` selection, graceful CPU fallback. Still open: scaling validation at 1M+
      particles and real benchmark numbers — see [`docs/benchmarks/`](./docs/benchmarks/README.md).
- [ ] **Phase 6 — Rendering**: custom particle shader, additive glow, bloom, and ACES filmic tone
      mapping are done, built out of order alongside the GPU backend. HDR and motion blur remain;
      FXAA is deferred and may turn out unnecessary now that particle counts scale via the GPU
      backend, since MSAA already covers today's geometry — see
      [`docs/rendering/`](./docs/rendering/README.md).
- [ ] **Phase 7 — Physics behaviours**: fluid, smoke, electric, magnetic, gravity, and boids
      simulation modules remain; galaxy (below) is the first of this phase's modules, pulled
      forward and done.
- [ ] **Phase 8 — Polish**: landing page, on-screen controls, a fuller performance monitor beyond
      the current debug overlay, deployment.
- [x] **Open source readiness**: `docs/` reference guides, ADRs, `ROADMAP.md`/`CHANGELOG.md`/
      `SECURITY.md`/`CODE_OF_CONDUCT.md`, issue and PR templates, consistency pass across all
      project documentation.
- [x] **Project Atlas — galaxy simulation module**: the engine's second `Simulation` module
      (`simulations/galaxy/`), pulled forward from Phase 7 to prove the architecture generalizes
      beyond particles — spiral generation, a flat-rotation-curve orbital force, three
      interactions, runtime `?simulation=galaxy` selection. `simulations/particles/**` untouched.
      No GPU backend yet — see [`docs/galaxy/`](./docs/galaxy/README.md) and
      [ADR-0007](./docs/decisions/0007-galaxy-simulation-module.md).

Each phase is completed, verified, and documented before the next begins. See
[Remaining work before v1.0](./ARCHITECTURE.md#remaining-work-before-v10) in `ARCHITECTURE.md`
for the detailed, per-subsystem punch list behind the summaries above.
