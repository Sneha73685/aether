# Architecture

This document explains how Aether is structured today and why, plus where the structure is
headed as later phases land. It is meant to be read once at the start of a phase and updated
at the end of it.

## Guiding principles

1. **Small, single-responsibility modules.** No file should require scrolling past a screen or
   two to understand. A component that renders, computes physics, and reads input is three
   components wearing a trenchcoat.
2. **Config is data, not code.** Tunable numbers (camera FOV, particle counts, force
   constants) live in `core/config`, not scattered through JSX, so a later phase can expose
   them to a debug UI without hunting for magic numbers.
3. **Don't build for a phase that hasn't started.** Folders exist when they have real content.
   The planned structure below is documented so the _intent_ is clear, but empty placeholder
   directories aren't committed — an empty folder in Git is a lie (Git can't even track it).
4. **The render surface is a single seam.** Every feature mounts into one `<AetherCanvas>`;
   nothing else is allowed to construct a second WebGL context. This matters once GPU compute
   (Phase 5) needs full control over the renderer's frame loop.

## Current structure (Phase 1)

```
src/
  app/
    App.tsx              — composition root: wires the scene into the page
  scene/
    AetherCanvas.tsx      — owns the R3F <Canvas>, camera, and renderer config
    Lights.tsx            — lighting rig, isolated so it can grow independently
    PlaceholderMatter.tsx — temporary rotating mesh proving the render loop works
  core/
    config/
      scene.config.ts     — camera + renderer constants
  styles/
    global.css            — minimal reset for a full-viewport canvas app
  test/
    setup.ts              — jest-dom matchers for Vitest
  main.tsx                — React root
```

### Why `AetherCanvas` is a separate component from `App`

`App` will eventually coordinate more than the 3D scene — webcam permission prompts, a debug
HUD, a landing/marketing shell (Phase 8). Keeping `AetherCanvas` as the sole owner of the R3F
`<Canvas>` means those additions never risk touching renderer setup.

### Why `PlaceholderMatter` exists

It has no purpose beyond Phase 1: it proves the camera, lighting, and per-frame `useFrame`
update loop work end-to-end before any simulation code exists. It is deleted the moment the
Phase 2 particle system can render something real — it is not meant to survive as a "demo
mode" or fallback.

### Testing strategy

`@react-three/test-renderer` (the official R3F testing package) is used instead of mocking
`<Canvas>` by hand. jsdom has no WebGL context, and R3F components (`useFrame`, `useThree`,
`<mesh>`) only work inside R3F's reconciler — a hand-rolled `<div>` mock breaks the moment a
component uses those hooks. The test renderer runs the real reconciler headlessly and exposes
`advanceFrames()` to assert on per-frame behavior (see `PlaceholderMatter.test.tsx`), which is
exactly the pattern particle simulation tests will need in Phase 2.

### Tooling decisions worth flagging

- **ESLint over the scaffold's default oxlint.** The stack this project commits to is
  ESLint + Prettier + Husky + lint-staged. `typescript-eslint`'s `strictTypeChecked` +
  `stylisticTypeChecked` configs are used deliberately — full type-aware linting catches
  unsafe patterns (floating promises, unsafe `any` flow) that syntax-only linting can't.
- **`projectService: true`** in `eslint.config.js` lets typescript-eslint resolve the right
  `tsconfig` per file automatically (the project uses split app/node tsconfigs via project
  references), instead of hardcoding a single `project` path.
- **Vitest config lives in `vite.config.ts`** (via the `/// <reference types="vitest/config" />`
  triple-slash directive) rather than a separate `vitest.config.ts`, so there is one source of
  truth for build-time config instead of two files that can drift apart.

## Planned structure (documented ahead of time, not yet created)

| Directory         | Lands in | Responsibility                                                          |
| ----------------- | -------- | ----------------------------------------------------------------------- |
| `particles/`      | Phase 2  | Particle data model, CPU simulation step, instanced renderer            |
| `forces/`         | Phase 2  | Composable force contributors (gravity, drag, noise) applied per-step   |
| `hand-tracking/`  | Phase 3  | MediaPipe Hands setup, landmark → normalized coordinate conversion      |
| `interactions/`   | Phase 4  | Gesture → force mapping (pinch, grab, vortex, attract/repel)            |
| `gpu/`            | Phase 5  | GPGPU simulation (render-target ping-pong, later WebGPU compute passes) |
| `postprocessing/` | Phase 6  | Bloom, tone mapping, FXAA, motion blur pass composition                 |
| `behaviors/`      | Phase 7  | Named physics presets (galaxy, fluid, smoke, boids, black hole)         |
| `ui/`             | Phase 8  | Controls panel, debug overlay, performance monitor, landing page        |

Each of these becomes a real folder with real modules on the phase it's attached to — this
table exists so the intended seams are visible now, not so the folders can be scaffolded
empty today.

## Render pipeline (current)

```
main.tsx
  └─ App.tsx
       └─ AetherCanvas.tsx   (owns Canvas, camera, renderer, background color)
            ├─ Lights.tsx
            └─ children      (currently PlaceholderMatter; ParticleSystem in Phase 2)
```

`AetherCanvas` caps device pixel ratio at 2 (`RENDERER_CONFIG.maxDpr`) — uncapped DPR on a
5K/Retina display multiplies fragment shader cost for no visible benefit past 2x, and that
cost only grows as particle counts and postprocessing passes stack up in later phases.
