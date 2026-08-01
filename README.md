# Aether

A browser-native GPU particle engine you manipulate with your bare hands.

Aether renders large-scale particle systems in WebGL and drives them with real-time hand
tracking from a webcam — no controllers, no markers. The goal is a system that feels like
interacting with invisible matter: attract it, repel it, spin it into a vortex, grab it.

This is a production-grade engineering project, not a demo. It is built and documented as a
long-lived open-source system: strict typing, modular architecture, tested behavior, and a CI
pipeline that gates every change.

> **Status:** Phase 1 — Foundation. The render pipeline is live; particle simulation, hand
> tracking, and GPU compute land in the phases below.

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

Open the printed local URL. You should see a slowly rotating wireframe icosahedron — the
placeholder object that proves the render loop (camera, lighting, per-frame updates) works
before any real simulation code exists. Drag to orbit.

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
- [ ] **Phase 2 — Particle Engine**: CPU simulation, renderer, update loop, force system
- [ ] **Phase 3 — Hand Tracking**: MediaPipe integration, landmark detection, coordinate mapping
- [ ] **Phase 4 — Interaction**: attraction, repulsion, vortex, pinch, grab
- [ ] **Phase 5 — GPU Compute**: CPU → GPU simulation, scaling to 1M+ particles
- [ ] **Phase 6 — Rendering**: bloom, tone mapping, HDR, motion blur, FXAA
- [ ] **Phase 7 — Physics Behaviours**: galaxy, fluid, smoke, electric, magnetic, gravity, boids
- [ ] **Phase 8 — Polish**: landing page, controls, debug overlay, performance monitor, deployment

Each phase is completed, verified, and documented before the next begins.

## License

[MIT](./LICENSE)
