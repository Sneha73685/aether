# Boids simulation

The boids module (`src/simulations/boids/`) is Aether's third simulation module — a flocking
simulation demonstrating a fundamentally different style of behavior from particles or galaxy. It
reuses the `Simulation` interface, the interaction system, the gesture system, and the rendering
pipeline exactly as they already existed; nothing in `engine/`, `interactions/{Interaction.ts,
InteractionManager.ts,react/}`, `gestures/`, `input/`, or `scene/AetherCanvas.tsx` changed to
support it. See [ADR-0008](../decisions/0008-boids-simulation-module.md) for why it's built the way
it is, and [`docs/architecture/`](../architecture/README.md) for how it fits into the engine as a
whole.

## Try it

```
http://localhost:5173/?simulation=boids
```

Interactions (three, the same "fewer than particles' six" shape galaxy already established):

| Gesture   | Key | Interaction | Effect                                                 |
| --------- | --- | ----------- | ------------------------------------------------------ |
| Open hand | `1` | Predator    | Nearby boids flee — a local panic, not a global one    |
| Point     | `2` | Leader      | The flock drifts toward and loosely follows a leader   |
| Swipe     | `3` | Scatter     | A brief pulse disrupts formation near the swipe origin |

## Why flocking

Every simulation module before this one — particles and galaxy — is, at its core, "everything
pulled toward one hand-tracked point," just with different math shapes for the pull (a damped
spring, a flat-rotation-curve orbit). Boids is the opposite kind of simulation: a boid's motion
emerges entirely from **local peer-to-peer rules** applied to its immediate neighbors (separation,
alignment, cohesion — Craig Reynolds' 1987 model), with no global target driving the whole flock at
once. This is deliberately the demonstration this module exists to make: no single point ever
commands the whole cloud.

## The flocking rules

`FlockingForce` (`src/simulations/boids/forces/FlockingForce.ts`) is the module's always-on core
physics — the boids equivalent of Gravity+Drag for particles or `GalacticRotationForce` for galaxy.
Every step, for every boid, it finds nearby boids (see [Neighbor search](#neighbor-search) below)
and applies three rules together in one pass:

1. **Separation** — steer away from neighbors closer than `separationRadius`, weighted more
   strongly the closer they are. Prevents boids from ever visibly overlapping.
2. **Alignment** — steer velocity toward the average velocity of neighbors within
   `perceptionRadius`. The same "proportional correction toward a target" shape every other force
   in this codebase already uses (`AttractorForce` toward a position, `GalacticRotationForce`
   toward a target speed), applied here to an averaged neighbor velocity instead of a single
   tracked point.
3. **Cohesion** — steer (accelerate) toward the centroid of those same neighbors. The same shape
   again, toward an averaged neighbor position.

Deliberately no soft-edged falloff at either radius, unlike every single-target force in this
codebase (Grab, GravityWell, Predator, Leader all soften their radius boundary). Those need it
because one hand crossing one boundary is a single, visible, all-or-nothing snap. Here, each boid
continuously has _many_ neighbors drifting in and out of range every step — the aggregate steering
vector already changes smoothly as individual neighbors cross the boundary, so a hard radius check
per-neighbor doesn't produce a visible discontinuity the way it would for a lone tracked target.

## Neighbor search

Naively, "find every boid within `perceptionRadius` of this boid" is an O(n²) check — every boid
compared against every other boid. Every other force in this codebase (particles, galaxy, and every
other boids force) reads a single global target and is therefore already O(n); `FlockingForce` is
the first force whose naive form isn't.

Instead, `FlockingForce` builds a **uniform spatial hash grid** fresh at the top of every `apply()`
call (positions move every step, so the grid can't be cached across steps): boids are bucketed into
cells sized to `perceptionRadius`, keyed by `floor(position / cellSize)`. Each boid then only checks
the 27 cells immediately surrounding it (itself plus one cell out in every direction) instead of all
`n - 1` other boids, then filters those candidates by actual squared distance. This turns the
neighbor search from O(n²) into effectively O(n) for a boid distribution that isn't pathologically
clustered into one cell — the reason boid counts in the many hundreds stay smooth on a CPU-only
module. `FlockingForce.test.ts` verifies the grid finds the exact same neighbor set a brute-force
O(n²) scan would, for a pseudo-randomly scattered flock.

## Staying in view, without teleporting

Particles' `respawnParticlesBelowFloor` and galaxy's `respawnEscapedStars` both recycle stray
particles/stars by **teleporting** them back into view — invisible in an anonymous cloud of hundreds
of interchangeable particles or stars. A flock reads as one _coherent group_; a single boid
vanishing and instantly reappearing elsewhere would visibly break that illusion in a way it
wouldn't for particles or galaxy.

`BoundsForce` (always-on, alongside `FlockingForce`) instead applies a gentle steer-toward-center
acceleration, zero inside 75% of `boundaryRadius` and ramping in via a smoothstep envelope from
there to the boundary — the same soft-edge shape `GrabForce`/`GravityWellForce`/`CompressionForce`
already use for their own radius cutoffs, ported here. Every boid stays continuously present and
part of the flock's motion; none ever teleport.

## Interactions

Three `Interaction<HandFrame>` implementations in `src/interactions/boids/`, each mirroring an
existing interaction's shape exactly — see [`docs/interactions/`](../interactions/README.md) for
the general pattern.

- **`PredatorInteraction`** (Open hand) — the same radius-gated inverse-square push-away shape
  particles' `RepelForce` uses, but — unlike `RepelForce`, deliberately left unbounded for
  particles — gated by an explicit soft-edged outer radius (`GrabForce`'s smoothstep envelope
  shape, ported again). This gate is a direct callback to a lesson learned tuning particles'/
  galaxy's interactions: an ungated, global-reaching force made an entire cloud collapse toward one
  point instead of reacting locally. A predator should only spook boids that could plausibly
  perceive it — comparable in scale to `FlockingForce.perceptionRadius` — so the flock visibly
  scatters and reorganizes near the hand while boids elsewhere keep flocking undisturbed.
- **`LeaderInteraction`** (Point) — the same damped-spring-times-Gaussian-falloff shape particles'
  `AttractorForce` uses, tuned meaningfully gentler (lower strength, narrower radius) so
  `FlockingForce`'s local rules still dominate a boid's moment-to-moment behavior — the flock drifts
  toward and loosely orbits a followed leader rather than collapsing onto it in lockstep the way
  Attract deliberately does for particles.
- **`ScatterInteraction`** (Swipe) — event-triggered like particles' `ShockwaveInteraction` (owns
  its own independent `SwipeDetector` so a second swipe re-triggers even while already active).
  `ScatterForce` is the same linearly-decaying inverse-square pulse shape `ShockwaveForce` uses,
  tuned weaker — it only needs to momentarily disrupt formation near the swipe origin, not fling
  boids offscreen; `FlockingForce`/`BoundsForce` pull the flock back together right after the pulse
  decays.

No MediaPipe import anywhere in `simulations/boids/` or `interactions/boids/` — every interaction
depends only on `HandFrame`, the same as every existing particle/galaxy interaction.

## Simulation assumptions and known approximations

Stated plainly, not hidden — the same honesty this project applies to every visually-tuned constant
and physical simplification:

- **This is not unlimited-scale flocking.** The spatial grid keeps the neighbor search close to
  O(n) rather than O(n²), but boid count is still bounded by what stays smooth on a single CPU
  thread — the default (`600`) is tuned for that, not for the tens-of-thousands scale galaxy's GPU-
  free module already reaches (galaxy's forces are all O(n) single-target reads; this module's core
  force genuinely isn't).
- **A stalled or runaway boid's velocity is clamped, not integrated purely from forces.**
  `BoidsSimulation.clampSpeeds()` rescales any boid's speed back into `[speedLimits.min,
speedLimits.max]` after each integration step — a kinematic constraint, not a `Force`, the same
  "boundary condition owned by the module" precedent particles'/galaxy's respawn logic already
  sets. Below a near-zero speed threshold a boid's direction is left untouched for one step rather
  than risking a divide-by-near-zero rescale — documented, not fully eliminated, the same honesty
  galaxy's near-core tunneling case already applies to its own edge case.
- **Every force tuning constant is approximate**, chosen without a live rendering session in this
  environment to visually calibrate against initially, then adjusted after a headless-Chromium
  verification pass — the same caveat, and the same follow-up, that applies to every other visual
  constant in this project.

## Why there's no GPU backend yet

`FlockingForce`'s spatial-hash neighbor lookup is straightforward on CPU (a `Map` rebuilt each
step) but has no simple GPU equivalent — a GPU port would need a real bucket-sort of boids into a
grid texture each frame (a parallel prefix-sum / counting-sort pass), genuinely new GPGPU work, not
a copy of particles' existing scatter-texture approach or a port of galaxy's uniform-scaling. Every
other force in this module (`BoundsForce`, `PredatorForce`, `LeaderForce`, `ScatterForce`) is a
simple O(n) single-target read that _would_ port easily — it's specifically the neighbor search that
makes a full GPU backend real, nontrivial future work, the same "deferred and documented, not
silently dropped" shape galaxy's own GPU deferral takes (see
[ADR-0004](../decisions/0004-gpu-backend.md) for how particles' GPU backend works, and
[ADR-0007](../decisions/0007-galaxy-simulation-module.md) for galaxy's own deferral).

`BoidsSimulation` is written the same way `GalaxySimulation`/original `ParticleSimulation` were: a
direct `Simulation` implementation, no factory, no dead `backend` parameter.

## Configurable parameters

### `BoidsSimulationConfig` (`BoidsSimulation.ts`)

| Parameter         | Default | Meaning                                         |
| ----------------- | ------- | ----------------------------------------------- |
| `count`           | `600`   | Boid count — override via `?count=` (see below) |
| `bounds.radius`   | `4`     | `BoundsForce`'s soft containment radius         |
| `initialSpeed`    | `1.2`   | Speed every boid is scattered with initially    |
| `speedLimits.min` | `0.5`   | A boid's speed is never rescaled below this     |
| `speedLimits.max` | `2.2`   | ...nor above this                               |

### `FlockingForce` (`forces/FlockingForce.ts`)

| Parameter             | Default | Meaning                                                                                   |
| --------------------- | ------- | ----------------------------------------------------------------------------------------- |
| `perceptionRadius`    | `1.1`   | How far a boid "sees" a neighbor for alignment/cohesion, and the spatial grid's cell size |
| `separationRadius`    | `0.45`  | Neighbors closer than this actively push apart                                            |
| `strength.separation` | `2.2`   | Separation rule weight                                                                    |
| `strength.alignment`  | `1.1`   | Alignment rule weight                                                                     |
| `strength.cohesion`   | `0.9`   | Cohesion rule weight                                                                      |

### `BoundsForce` (`forces/BoundsForce.ts`)

| Parameter        | Default | Meaning                                              |
| ---------------- | ------- | ---------------------------------------------------- |
| `boundaryRadius` | `4`     | Soft containment radius, centered on the origin      |
| `strength`       | `2`     | Steer-back acceleration once fully past the boundary |

### `PredatorForce` (`forces/PredatorForce.ts`, Open hand)

| Parameter   | Default | Meaning                              |
| ----------- | ------- | ------------------------------------ |
| `radius`    | `1.8`   | Boids farther than this feel nothing |
| `strength`  | `10`    | Push strength at unit distance       |
| `softening` | `0.4`   | Bounds the peak push near the hand   |

### `LeaderForce` (`forces/LeaderForce.ts`, Point)

| Parameter  | Default | Meaning                                                            |
| ---------- | ------- | ------------------------------------------------------------------ |
| `strength` | `2.5`   | Spring constant — deliberately gentler than particles' Attract (6) |
| `damping`  | `0.7`   | Damping ratio                                                      |
| `radius`   | `2.5`   | Gaussian falloff scale                                             |

### `ScatterForce` (`forces/ScatterForce.ts`, Swipe)

| Parameter         | Default | Meaning                                                                            |
| ----------------- | ------- | ---------------------------------------------------------------------------------- |
| `strength`        | `14`    | Push strength at trigger, at unit distance — weaker than particles' Shockwave (24) |
| `durationSeconds` | `0.5`   | Seconds the pulse's push decays over                                               |
| `softening`       | `0.4`   | Bounds the peak push near the pulse origin                                         |

### Runtime (URL params, via `runtimeConfig.ts`)

```
?simulation=boids&count=1000
```

`?count=` overrides `BoidsSimulationConfig.count` the same way it overrides particles'/galaxy's
count — one shared parsing surface (`parseRuntimeSimulationConfig`) for all three modules.
`?backend=` is accepted but ignored when `?simulation=boids` (no GPU backend yet — see above).
