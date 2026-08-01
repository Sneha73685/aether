# Aether

A browser-native real-time graphics and simulation engine you manipulate with your bare hands.

Aether runs GPU-accelerated simulations in WebGL and drives them with real-time hand tracking
from a webcam — no controllers, no markers. Particles are the first simulation module built on
top of the engine; fluid, smoke, galaxy, aurora, and boids-style modules follow the same
pattern. The goal is a system that feels like interacting with invisible matter: attract it,
repel it, spin it into a vortex, grab it.

This is a production-grade engineering project, not a demo. It is built and documented as a
long-lived open-source system: strict typing, modular architecture, tested behavior, and a CI
pipeline that gates every change.

> **Status:** Phase 3 — Human Input System, polished. A provider-agnostic input subsystem is
> live, with MediaPipe Hands as its first implementation. An open, tracked hand attracts
> particles in the existing simulation. A recent pass hardened bundle size, detection scheduling,
> device compatibility, and visual consistency, and added a debug overlay. GPU compute and richer
> gestures land in the phases below.

## Tech stack

| Layer          | Choice                                                  |
| -------------- | ------------------------------------------------------- |
| UI shell       | React 19, TypeScript, Vite                              |
| 3D rendering   | Three.js, React Three Fiber, @react-three/drei          |
| Hand tracking  | MediaPipe Hands                                         |
| GPU simulation | GLSL (compute-via-render targets, later WebGPU compute) |
| Quality gates  | ESLint (typed), Prettier, Husky, lint-staged, Vitest    |
| CI             | GitHub Actions                                          |

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for how these fit together and why.

## Getting started

Requires Node 20+.

```bash
npm install
npm run dev
```

Open the printed local URL and allow camera access when prompted. You should see a few hundred
particles falling under gravity and drag, recycling through the top of the scene once they pass
the floor. Hold a hand up in view of your webcam — the tracked landmarks appear as a small
skeleton, and the particles smoothly drift toward your palm. Drag to orbit the camera.

No camera? The particles still fall and recycle on their own — hand tracking degrades to "no
attractor," not a crash.

Press **`d`** to toggle a small debug overlay showing FPS, simulation elapsed time, particle
count, and hand-tracking status.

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

- [x] **Phase 1 — Foundation**: tooling, architecture, CI, initial scene
- [x] **Phase 2 — Simulation Core**: engine lifecycle, fixed-timestep loop, modular forces,
      CPU particle simulation as the first module
- [x] **Phase 3 — Human Input System**: provider-agnostic input abstraction, MediaPipe Hands as
      its first implementation, landmark visualization, hand-driven particle attraction
- [ ] **Phase 4 — Interaction**: gesture classification (pinch, grab), repulsion, vortex
- [ ] **Phase 5 — GPU Compute**: CPU → GPU simulation, scaling to 1M+ particles
- [ ] **Phase 6 — Rendering**: bloom, tone mapping, HDR, motion blur, FXAA
- [ ] **Phase 7 — Physics Behaviours**: galaxy, fluid, smoke, electric, magnetic, gravity, boids
- [ ] **Phase 8 — Polish**: landing page, controls, debug overlay, performance monitor, deployment

Each phase is completed, verified, and documented before the next begins.

## License

[MIT](./LICENSE)
