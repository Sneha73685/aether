# Aether

A browser-native real-time graphics and simulation studio you manipulate with your bare hands.

![Aether Studio](./docs/media/studio.jpg)

## What is Aether

Aether is an interactive 3D simulation studio that runs entirely in the browser. Simulations run in
WebGL (including a GPU compute backend for particles), and are steered with real-time hand tracking
from an ordinary webcam: no controllers, markers or external sensors. Hand tracking runs locally
in the browser via MediaPipe, so video never leaves the device.

Under the hood it's a small, reusable simulation engine rather than a single demo: a fixed-timestep
`SimulationEngine` runs any module that implements the `Simulation` interface, a provider-agnostic
`HumanInputProvider` supplies tracked hands, and an `InteractionManager` connects the two. Each
simulation in the Studio is a separate module built on those same three seams.

## Simulations

| Simulation              | Status      | What it does                                                                                     |
| ----------------------- | ----------- | ------------------------------------------------------------------------------------------------ |
| **Particle Playground** | Available   | Glowing particles under gravity and drag; six hand-driven interactions; CPU or GPU backend       |
| **Atlas** (galaxy)      | Available   | A procedurally generated spiral galaxy with orbital motion; distort, compress and ripple it      |
| **Flock** (boids)       | Available   | Reynolds-style flocking (separation, alignment, cohesion); predator, leader and scatter controls |
| Tempest                 | Coming soon | Storm-scale fluid and wind dynamics                                                              |
| Aurora                  | Coming soon | Volumetric light fields                                                                          |
| Event Horizon           | Coming soon | Gravitational lensing around a black hole                                                        |

|                Particle Playground                 |               Atlas               |              Flock               |
| :------------------------------------------------: | :-------------------------------: | :------------------------------: |
| ![Particle Playground](./docs/media/particles.jpg) | ![Atlas](./docs/media/galaxy.jpg) | ![Flock](./docs/media/boids.jpg) |

_Captured on an Apple M5 in Chromium, with the debug overlay visible._

### Controls

Every simulation has an on-screen mode bar (tap or click) mirroring its number keys. Make a
gesture at the camera, press a key, or tap a mode. Without a camera, you can still orbit the
scene by dragging.

**Particle Playground**

| Gesture     | Key | Interaction | Effect                                                |
| ----------- | --- | ----------- | ----------------------------------------------------- |
| Open hand   | `1` | Attract     | Particles drift toward your palm                      |
| Closed fist | `2` | Repel       | Particles are pushed away from your palm              |
| —           | `3` | Vortex      | Particles orbit and spiral around your palm           |
| Pinch       | `4` | Grab        | Nearby particles snap to and follow your palm         |
| Swipe       | `5` | Shockwave   | A radial pulse fires from your palm                   |
| Point       | `6` | Focus       | A narrow directional beam pushes along your fingertip |

**Atlas**

| Gesture   | Key | Interaction  | Effect                                     |
| --------- | --- | ------------ | ------------------------------------------ |
| Open hand | `1` | Gravity well | Bends nearby stellar orbits                |
| Pinch     | `2` | Compression  | Pulls nearby stars inward                  |
| Swipe     | `3` | Density wave | Sends a ripple travelling through the disk |

**Flock**

| Gesture   | Key | Interaction | Effect                         |
| --------- | --- | ----------- | ------------------------------ |
| Open hand | `1` | Predator    | The flock flees from your hand |
| Point     | `2` | Leader      | The flock follows your hand    |
| Swipe     | `3` | Scatter     | Breaks the formation apart     |

Press **`d`** to toggle the debug overlay (FPS, simulation time, body count, per-step cost and
backend, hand-tracking status, recognised gesture, active interaction). It starts hidden on
narrow screens.

## Architecture

```
Studio (HTML only)  ──select──▶  SimulationHost (lazy chunk)
                                   ├─ SimulationEngineProvider  — fixed-timestep engine, one per visit
                                   ├─ HumanInputSystem          — camera + MediaPipe, started on mount
                                   ├─ InteractionManagerProvider — one active interaction at a time
                                   └─ AetherCanvas              — the single R3F <Canvas>, bloom + ACES
```

- **Studio** (`src/studio/`) is plain React and HTML. It never loads Three.js and never asks for
  the camera. The whole 3D stack sits behind one dynamic import, `src/app/SimulationHost.tsx`.
- **Navigation is URL-driven.** `/` is the Studio and `/?simulation=particles|galaxy|boids` opens
  a module, so refresh, deep links and the browser's Back/Forward buttons all work. Opening a
  simulation mounts a fresh engine, camera session and WebGL context. Leaving it disposes all
  three (verified by the browser smoke test).
- **Engine** (`src/engine/`): `SimulationEngine` steps registered `Simulation`s on a fixed
  timestep, driven by a single `useFrame` (`EngineStepper`). Forces are modular `Force<TState>`s.
- **Input** (`src/input/`, `src/gestures/`): `HumanInputProvider` is a generic tracking interface.
  `MediaPipeHandsProvider` is the implementation, and `HandGestureRecognizer` classifies
  open hand, fist, pinch, point and swipe.
- **Interactions** (`src/interactions/`): each `Interaction` owns a force and is the only layer
  that knows about both tracked hands and simulation state.
- **Rendering** (`src/scene/`, each module's renderer): custom additive glow shaders, bloom, and
  ACES Filmic tone mapping in one post-processing chain.

The full engineering narrative is in [`ARCHITECTURE.md`](./ARCHITECTURE.md), topic guides are in
[`docs/`](./docs/README.md), and the reasoning behind each structural choice is in
[`docs/decisions/`](./docs/decisions/README.md).

## Technologies

| Layer          | Choice                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------- |
| UI shell       | React 19, TypeScript, Vite 8                                                                 |
| 3D rendering   | Three.js, React Three Fiber, @react-three/drei, @react-three/postprocessing / postprocessing |
| GPU simulation | GLSL compute via `GPUComputationRenderer` (WebGL 2 render-target ping-pong)                  |
| Hand tracking  | MediaPipe Tasks Vision (Hand Landmarker), loaded on demand                                   |
| Testing        | Vitest + Testing Library (unit/component), Playwright (browser smoke test, benchmarks)       |
| Quality gates  | ESLint (type-checked), Prettier, Husky, lint-staged, GitHub Actions                          |

## Getting started

Requirements: **Node.js 20+** and a browser with **WebGL 2** (current Chrome, Edge, Firefox or
Safari). A webcam is optional.

```bash
npm install
npm run dev
```

Open the printed URL (`http://localhost:5173`). The Studio loads first. Choose a simulation and
allow camera access when prompted. Camera access only works in a
[secure context](https://developer.mozilla.org/docs/Web/Security/Secure_Contexts), which means
`localhost` or HTTPS. Opening the dev server from another device over plain-HTTP LAN will run the
simulations, but without hand tracking.

### URL parameters

| Param         | Values                         | Default            | Effect                                                     |
| ------------- | ------------------------------ | ------------------ | ---------------------------------------------------------- |
| `?simulation` | `particles`, `galaxy`, `boids` | _(Studio)_         | Opens a simulation directly; unknown values open particles |
| `?backend`    | `cpu`, `gpu`, `auto`           | `auto`             | Particle backend; `auto` uses GPU if supported, else CPU   |
| `?count`      | positive integer               | module's own value | Overrides the particle / star / boid count                 |

Example: `http://localhost:5173/?simulation=particles&backend=gpu&count=250000`. If a `gpu`
request can't run, Aether falls back to CPU and the debug overlay shows which backend is active.

### Environment variables

None. Aether is a fully static front end with no API keys, secrets or server. The MediaPipe
WASM runtime and hand-landmark model are fetched at runtime from public CDNs (`cdn.jsdelivr.net`
and `storage.googleapis.com`), with the WASM pinned to the installed package version. The
`.gitignore` excludes `.env*` files in case local overrides are ever added.

## Testing

| Command                   | What it runs                                                                    |
| ------------------------- | ------------------------------------------------------------------------------- |
| `npm test`                | Vitest unit and component suite (jsdom)                                         |
| `npm run test:coverage`   | The same suite with V8 coverage                                                 |
| `npm run smoke`           | Production build + headless-Chromium smoke test of the full user journey        |
| `npm run bench:particles` | Headed-Chromium particle benchmark ([methodology](./docs/benchmarks/README.md)) |
| `npm run lint`            | ESLint with type-checked rules                                                  |
| `npm run typecheck`       | `tsc -b` across the project                                                     |
| `npm run format:check`    | Prettier check (`npm run format` to fix)                                        |
| `npm run icons`           | Regenerate the favicon and app icons in `public/` from one SVG definition       |

`npm run smoke` (`scripts/smoke/run.mjs`) builds the app, serves it with `vite preview`, and
drives a real Chromium through the Studio, all three simulations, keyboard and on-screen
interaction switching, hand-tracking start-up with a synthetic camera, Back/Forward/refresh/deep
links, a mobile viewport, and the failure paths (chunk download failure, no WebGL, camera
denied). It instruments the page to confirm that camera tracks are stopped, WebGL contexts are
released and no animation loop survives after leaving each simulation. Headless Chromium uses a
software GL rasteriser, so the smoke test checks behaviour, not real-GPU performance. First run
may need `npx playwright install chromium`.

## Production build

```bash
npm run build     # tsc -b && vite build → dist/
npm run preview   # serve dist/ locally on http://localhost:4173
```

The Studio's initial JavaScript is about 63 KB gzip (app code plus React). Three.js, React Three
Fiber, drei and postprocessing (~256 KB gzip) are a separately cached chunk, fetched only when a
simulation opens and prefetched on hover or focus of a simulation card. MediaPipe (~45 KB gzip,
plus its WASM and model) loads only after camera permission is granted.

## Deployment

Aether builds to static files and deploys to any static host that serves HTTPS. HTTPS is
**required** for camera access in production.

### Vercel (recommended, configured)

[`vercel.json`](./vercel.json) sets the Vite framework preset, `npm ci` / `npm run build` /
`dist`, an SPA fallback to `index.html`, long-lived immutable caching for hashed `assets/`, and a
`Permissions-Policy` that allows the camera for this origin only.

1. Import the GitHub repository at [vercel.com/new](https://vercel.com/new) (or run
   `npx vercel login` and then `npx vercel --prod` from the repository root).
2. Keep the detected settings. No environment variables are needed.
3. Every push to `main` then deploys to production, and pull requests get preview URLs.

`vercel.json` also unsets `npm_config_cache_dir`, an environment variable Vercel's build image
exports that npm 11 doesn't recognise (`npm warn Unknown env config "cache-dir"`). Vercel's own
dependency caching is unaffected.

### Other static hosts

Serve `dist/` over HTTPS with a fallback from unknown paths to `/index.html` (Netlify
`_redirects`, Cloudflare Pages, GitHub Pages with a `404.html` copy, nginx `try_files`). Every
route is a query string on `/`, so the fallback only matters for mistyped paths.

## Performance

On the documented benchmark machine (Apple M5, Chromium, 1280×720 at 2× with the render DPR
capped at 1.5), all three simulations at their default sizes, and the GPU particle backend up to
500,000 particles, run at the display's 120 Hz refresh rate. Full methodology, raw data and caveats
are in [`docs/benchmarks/`](./docs/benchmarks/README.md). Those numbers come from one machine and
aren't a claim about other hardware.

## Documentation

- [`docs/`](./docs/README.md): architecture, input, interactions, rendering, GPU backend, galaxy,
  boids, benchmarks
- [`docs/decisions/`](./docs/decisions/README.md): Architecture Decision Records
- [`ARCHITECTURE.md`](./ARCHITECTURE.md): the phase-by-phase engineering narrative
- [`ROADMAP.md`](./ROADMAP.md) and [`CHANGELOG.md`](./CHANGELOG.md)

## Contributing

Bug reports, proposals and pull requests are welcome. See [`CONTRIBUTING.md`](./CONTRIBUTING.md)
for setup and code standards and [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md) for community
expectations. Report security issues through [`SECURITY.md`](./SECURITY.md), not a public issue.

## License

[MIT](./LICENSE)
