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

> **Status:** Phase 5 — Gesture Intelligence, plus a rendering pass. Aether recognizes five hand
> gestures (open hand, closed fist, pinch, point, swipe) and routes each through the existing
> interaction system — gesture recognition never bypasses it. Six interactions ship today:
> attract, repel, vortex, grab, shockwave, and a focused directional force, switchable by gesture
> or by keyboard (`1`-`6`). Particles render through a custom glow shader with bloom and filmic
> tone mapping (the bloom/tone-mapping slice of Phase 6, taken out of order — see
> `ARCHITECTURE.md`). GPU compute lands in the phase below.

## Tech stack

| Layer          | Choice                                                                      |
| -------------- | --------------------------------------------------------------------------- |
| UI shell       | React 19, TypeScript, Vite                                                  |
| 3D rendering   | Three.js, React Three Fiber, @react-three/drei, @react-three/postprocessing |
| Hand tracking  | MediaPipe Hands                                                             |
| GPU simulation | GLSL (compute-via-render targets, later WebGPU compute)                     |
| Quality gates  | ESLint (typed), Prettier, Husky, lint-staged, Vitest                        |
| CI             | GitHub Actions                                                              |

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
count, hand-tracking status, the recognized gesture, and the currently active interaction.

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
- [x] **v0.4 — Interaction System**: generic `InteractionManager`, attract/repel/vortex as
      independent runtime-switchable interactions, debug overlay shows the active one
- [x] **Phase 4 — Gesture Classification**: open hand/closed fist/pinch/point/swipe recognition,
      three new interactions (grab, shockwave, focus), all routed through the existing
      `InteractionManager` — no bypass, no architecture changes
- [ ] **Phase 5 — GPU Compute**: CPU → GPU simulation, scaling to 1M+ particles
- [ ] **Phase 6 — Rendering**: ~~bloom~~, ~~tone mapping~~ (done, taken out of order — custom
      particle shader, additive glow, `@react-three/postprocessing` bloom pass, ACES filmic tone
      mapping), HDR, motion blur, FXAA remain
- [ ] **Phase 7 — Physics Behaviours**: galaxy, fluid, smoke, electric, magnetic, gravity, boids
- [ ] **Phase 8 — Polish**: landing page, controls, debug overlay, performance monitor, deployment

Each phase is completed, verified, and documented before the next begins.

## License

[MIT](./LICENSE)
