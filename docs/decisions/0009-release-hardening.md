# ADR-0009: Release hardening: code-split simulation host, composer tone mapping, no composer MSAA

**Status:** Accepted

## Context

Going into the v1.0 release, Aether had three working simulations behind a Studio launcher. A
release audit found four problems that were invisible in unit tests:

1. **The Studio shipped the whole 3D stack.** The simulation _views_ were lazy-loaded, but
   `App.tsx` statically imported `AetherCanvas`, drei's `useContextBridge`, the engine, the
   interactions and the MediaPipe provider class. The Studio entry chunk was 1,204.8 KB minified
   (327.7 KB gzip), almost all of it Three.js, React Three Fiber, drei and postprocessing, for a
   page that renders HTML cards.
2. **Navigation wasn't in the URL.** Choosing a card only changed React state. Refresh dropped
   the user back on the Studio, and Back left the app entirely.
3. **Tone mapping wasn't applied.** `AetherCanvas` set `gl.toneMapping = ACESFilmicToneMapping`,
   but `@react-three/postprocessing`'s `EffectComposer` overrides it to `NoToneMapping` while
   mounted. The documented ACES pipeline (ADR-0006) wasn't running, and dense regions such as the
   galaxy core clipped to flat white.
4. **The composer rendered with 8× MSAA.** This is the library default. Every additive sprite
   fragment was shaded and blended at 8 samples into a half-float target, which dominated frame
   time at high particle counts.

A camera lifecycle race also turned up: `MediaPipeHandsProvider.stop()` during an in-flight
`start()` (the user leaves before granting permission, or StrictMode remounts) didn't cancel the
start, so a camera stream could be acquired after `stop()` and never released.

## Decision

- **One lazy `SimulationHost` module** (`src/app/SimulationHost.tsx`) holds all simulation
  composition. `App.tsx` keeps only the Studio, routing, and loading and error states. The three
  simulation views are imported statically _inside_ that chunk. Once the 3D stack had left the
  entry chunk, a second nested lazy boundary would save only about 10 KB gzip at the cost of a
  serial request waterfall on every launch. Vite/Rolldown `codeSplitting` groups put React and the
  3D vendor libraries into separately cached chunks. Hovering or focusing an available card
  prefetches the host chunk.
- **The URL is the source of truth.** `/` is the Studio and `?simulation=<kind>` (plus the existing
  `?backend=`/`?count=` overrides) is a module. Selecting a card or pressing Home pushes history.
  `popstate` re-reads the URL. `SimulationHost` is keyed by the query string, so any change is a
  full unmount and mount.
- **`<ToneMapping mode={ACES_FILMIC}>` is the last effect in the composer**, replacing the
  ineffective renderer setting.
- **`EffectComposer multisampling={0}`.**
- **Failure states are explicit.** A `SimulationErrorBoundary` covers chunk-load failures and
  render errors. A WebGL 2 probe runs before mounting anything, because React Three Fiber creates
  its renderer asynchronously and a context-creation failure there is an unhandled rejection the
  boundary never sees. `MediaPipeHandsProvider` uses a session counter so a superseded `start()`
  releases what it acquired.

## Alternatives considered

- **Lazy-loading `Scene`/`GalaxyScene`/`BoidsScene` separately.** This was the split originally
  proposed. Each would still pull the shared 3D vendor chunk, so the only additional saving is
  the other two modules' own code (~10 KB gzip), at the price of more chunks and request
  round-trips. Rejected in favour of one host chunk.
- **Prefetching the 3D chunk unconditionally once the Studio is idle.** Rejected. It would
  download ~256 KB gzip for visitors who never open a simulation. Intent-based prefetch gets most
  of the latency benefit without that cost.
- **Lowering bloom intensity or radius instead of removing MSAA.** Bloom's passes are
  full-screen and don't scale with particle count, and every default scene was already vsync-bound
  with bloom on. The cost scaling with count was the multisampled overdraw. Bloom parameters were
  left as they were.
- **Keeping composer MSAA and reducing render DPR further.** That would trade visible sharpness
  on high-DPI screens for a cost that MSAA removal eliminates with no visible change.
- **A router library.** Three query-string states don't justify a dependency. `history.pushState`
  plus `popstate` covers it.

## Consequences

- Studio initial JavaScript fell from 327.7 KB to ~63.7 KB gzip (−81%). The first simulation
  launch downloads the 3D chunk (~256 KB gzip) once, after which it is cached across deploys
  unless the libraries change.
- On the benchmark machine, 500,000 GPU particles went from 28.9 fps to vsync (120 fps). The
  August conclusion that the GPU backend was slower than CPU at high counts no longer holds
  there. See `docs/benchmarks/README.md`. This is one machine's result.
- Tone mapping now actually runs, so bright regions roll off instead of clipping. The galaxy core
  shows its inner spiral structure, and the particle and boid palettes are essentially unchanged.
  This is a deliberate visual change, restoring the look ADR-0006 specified.
- Without MSAA, hard geometric edges in the scene would alias. There are none today (all content
  is soft point sprites plus thin hand-landmark lines). If solid geometry is added later, prefer
  an SMAA/FXAA effect in the composer over reinstating 8× MSAA.
- A browser smoke test (`npm run smoke`) now guards the lifecycle guarantees: camera tracks
  stopped, WebGL contexts released, no surviving animation loop.
