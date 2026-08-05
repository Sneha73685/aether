# Galaxy simulation

The galaxy module (`src/simulations/galaxy/`) is Aether's second simulation module — Project
Atlas, the engine's first flagship demonstration beyond particles. It reuses the `Simulation`
interface, the interaction system, the gesture system, and the rendering pipeline exactly as they
already existed; nothing in `engine/`, `interactions/`, `gestures/`, or `input/` changed to
support it. See [ADR-0007](../decisions/0007-galaxy-simulation-module.md) for why it's built the
way it is, and [`docs/architecture/`](../architecture/README.md) for how it fits into the engine
as a whole.

## Try it

```
http://localhost:5173/?simulation=galaxy
```

Interactions (fewer than particles' six — see [Interactions](#interactions) below):

| Gesture   | Key | Interaction  | Effect                                         |
| --------- | --- | ------------ | ---------------------------------------------- |
| Open hand | `1` | Gravity Well | Distorts the local orbit of nearby stars       |
| Pinch     | `2` | Compression  | Pulls nearby stars sharply inward              |
| Swipe     | `3` | Density Wave | A ripple travels outward from the swipe origin |

## Generation algorithm

`generateSpiralGalaxy` (in `GalaxyBuffers.ts`) places every star in three steps:

1. **Radius** — sampled from an exponential distribution truncated to `[0, maxRadius)`, via the
   closed-form inverse CDF (`sampleExponentialRadius`), not rejection sampling — always terminates
   in one draw. This produces the radial density falloff: far more stars land near the center than
   near the edge, matching a real disk galaxy's exponential surface-brightness profile.
2. **Angle** — `armIndex · (2π / armCount) + radius · windingFactor + scatter`, a logarithmic
   spiral. `armIndex = i % armCount` (the star's buffer slot mod arm count) distributes stars
   evenly across arms deterministically; `scatter` is a small random offset so arms have width
   instead of being infinitely thin curves.
3. **Height (Z)** — small random scatter, larger near the core (`bulgeFactor = coreRadius /
(radius + coreRadius)`) than at the edge — a fatter central bulge, a thin outer disk.

Each star's **initial velocity** is set directly from the target orbital speed at its sampled
radius (see [Rotation curve](#rotation-curve-and-orbital-motion) below) — stars start already
orbiting, not at rest, so orbital motion and velocity gradients are visible from the very first
rendered frame rather than needing to "spin up."

**Arm visibility is not a separate signal.** No per-star field marks "this star is in an arm" —
brighter arms emerge for free from generation-time density clustering (more stars land near arm
centerlines than between them) combined with the renderer's additive blending. See
[`docs/rendering/`](../rendering/README.md) for the shared additive-blending mechanism.

## Disk orientation

The disk lies in the **XY plane** (`radius = length(x, y)`), with Z as the thin thickness axis —
deliberately different from particles' Y-up, gravity-along-`-Y` convention.
`CAMERA_CONFIG.position` is `[0, 0, 8]`, looking down `-Z`, so a disk in the XY plane is what the
_default_, unrotated camera sees face-on. A disk in the XZ plane (particles' ground plane) would
be viewed edge-on by default — a thin line, not a recognizable spiral.

## Rotation curve and orbital motion

`orbitalSpeedAt(radius, rotationSpeed, coreRadius)` computes a **flat rotation curve**:

```
v(r) = rotationSpeed · r / √(r² + coreRadius²)
```

This rises near the center and flattens toward `rotationSpeed` at large radius — a cheap, standard
approximation of what real spiral galaxies actually do (orbital speed staying roughly constant
with radius, rather than falling off the way pure Keplerian motion around a point mass would,
usually attributed to dark matter). It's shared by star generation (seeding initial velocity) and
`GalacticRotationForce` (the per-step target every star is pulled toward), so the two never
disagree about what "in orbit" means.

`GalacticRotationForce` is the module's always-on base physics — registered once, always
`enabled`, the galaxy equivalent of Gravity+Drag for particles. Every step, for every star, it
decomposes current velocity into radial and tangential components (relative to the origin, no
stored per-star state — the same "compute fresh from position+velocity every step" approach
`VortexForce` already uses for particles) and contributes:

1. **Centripetal acceleration** toward the center, magnitude `v(r)² / r` — standard circular-orbit
   mechanics.
2. **Tangential proportional correction** — `tangentialStrength · (v(r) − currentTangentialSpeed)`.
   This is what makes the force _self-correcting_: without it, a star perturbed off the target
   curve by a gesture force would only conserve angular momentum on a new, permanently eccentric
   orbit under a purely central force — it would never settle back onto the flat rotation curve. A
   pure `VortexForce`-shaped constant tangential push doesn't have this property, since Vortex
   promises only "some plausible orbit speed," not a specific curve to return to.
3. **Radial damping** — settles radial perturbations instead of letting them oscillate.
4. **A Z-axis restoring spring** — pulls stars back toward the disk plane after a density wave
   bumps them out of it.

## Interactions

Three `Interaction<HandFrame>` implementations in `src/interactions/galaxy/`, each mirroring an
existing particle interaction's shape exactly — see
[`docs/interactions/`](../interactions/README.md) for the general pattern.

- **`GravityWellInteraction`** (Open hand) — a wide, gentle, radius-gated critically-damped spring
  toward the tracked hand (`GravityWellForce`), the same math shape as particles'
  `AttractorForce`/`GrabForce`. Reads as bending nearby orbits, not snapping stars onto the hand.
- **`CompressionInteraction`** (Pinch) — the same spring shape (`CompressionForce`), tuned narrower
  and much stronger — the `GrabForce`-vs-`AttractorForce` relationship, reapplied. Reads as
  visibly clumping nearby stars together.
- **`DensityWaveInteraction`** (Swipe) — event-triggered like particles' `ShockwaveInteraction`
  (owns its own independent `SwipeDetector` so a second swipe re-triggers even while already
  active). `DensityWaveForce` gates its push by proximity to a _moving front_ — a ring expanding
  outward from the swipe origin at `waveSpeed`, using a Gaussian falloff on distance-from-the-front
  (the same falloff shape particles' `FocusedForce` uses for its beam, applied here to "distance
  from an expanding ring" instead of "perpendicular distance from a beam axis"). Composes with
  `GalacticRotationForce`'s Z-restoring spring with no special-casing: the wave bumps stars out of
  the disk plane, and the rotation force settles them back down on its own.

No MediaPipe import anywhere in `simulations/galaxy/` or `interactions/galaxy/` — every
interaction depends only on `HandFrame`, the same as every existing particle interaction.

## Simulation assumptions and known approximations

Stated plainly, not hidden — the same honesty this project applies to every visually-tuned
constant and physical simplification:

- **This is not an N-body simulation.** Stars don't attract each other; the disk's structure comes
  entirely from the rotation-curve force plus the initial spiral distribution, not from mutual
  gravity. This is a deliberate, standard real-time-graphics simplification (true N-body gravity
  is O(n²) and would eliminate any hope of thousands of stars at interactive frame rates), not an
  oversight.
- **Differential rotation will gradually wind the spiral tighter over time.** Inner stars complete
  an orbit faster than outer ones — the same reason real astrophysics needed density-wave theory
  to explain how spiral arms persist despite this. `rotationSpeed` is tuned conservatively (slow)
  so winding isn't visually obvious across a normal interactive session (tens of seconds to a
  couple of minutes); it is _not_ counteracted with a fake corrective force, since that would cross
  from "physically inspired" into "faking a result."
- **A star very close to the center, hit by a strong Compression pulse in the same step the
  rotation force also pulls inward, can numerically tunnel through `r≈0`** under semi-implicit
  Euler integration and re-emerge with its orbital handedness flipped. Radius is softened in the
  centripetal force's denominator to reduce (not eliminate) this; tested explicitly
  (`CompressionForce.test.ts`) to confirm the simulation stays numerically stable (finite, no
  `NaN`) even when this happens, rather than diverging.
- **The floor-style escape-radius respawn** (`GalaxySimulation.respawnEscapedStars`) recycles a
  star that drifts beyond `escapeRadius` back into the spiral distribution — the same "keep the
  demo running indefinitely" reasoning `ParticleSimulation.respawnParticlesBelowFloor` already
  uses, applied to a radius bound instead of a floor plane.
- **Every generation and force tuning constant is approximate**, chosen without a live rendering
  session in this environment to visually calibrate against — the same caveat that applies to
  every other visual constant in this project.

## Why there's no GPU backend yet

Particles' GPU backend (`GpuParticleSimulation`) only ever seeds _position_ in its scatter texture
(`createScatterTexture`) — velocity legitimately starts at rest, since `GravityForce`/`DragForce`
take it from there. Galaxy's design requires **non-zero, correlated initial tangential velocity
per star**, so a GPU port would need a second texture generated in lock-step with position from
the same polar sample — real new work, not a copy of the existing scatter helper. Combined with
`GalacticRotationForce` being meaningfully more expensive per star than Gravity/Drag (a
trigonometric radial/tangential decomposition, not a constant add), a full GPU port is
proportionally a _bigger_ lift than "half of particles' GPU work," not a smaller one — not
something to build blind alongside everything else in this same milestone.

`GalaxySimulation` is written the same way `ParticleSimulation` originally was, before particles
had a GPU backend: a direct `Simulation` implementation, no factory, no dead `backend` parameter
selecting something that doesn't exist yet. See [ADR-0004](../decisions/0004-gpu-backend.md) for
how particles' GPU backend works, and [ADR-0007](../decisions/0007-galaxy-simulation-module.md)
for the full scope decision behind deferring galaxy's.

## Configurable parameters

### `GalaxyShapeConfig` (star field shape — `GalaxyBuffers.ts`)

| Parameter       | Default | Meaning                                                                                                          |
| --------------- | ------- | ---------------------------------------------------------------------------------------------------------------- |
| `armCount`      | `2`     | Number of spiral arms                                                                                            |
| `windingFactor` | `0.6`   | Radians of angle added per world unit of radius (arm tightness)                                                  |
| `scaleLength`   | `1.2`   | Exponential radial falloff scale length                                                                          |
| `maxRadius`     | `4`     | Hard outer edge — no star spawns beyond this                                                                     |
| `coreRadius`    | `0.6`   | Shapes both the rotation curve and the central bulge's thickness                                                 |
| `diskThickness` | `0.06`  | Base disk half-thickness (Z scatter) at large radius                                                             |
| `armScatter`    | `0.35`  | Angular scatter around each arm's centerline, in radians                                                         |
| `rotationSpeed` | `1.6`   | `vMax` in the flat rotation curve — tuned slow (see [winding](#simulation-assumptions-and-known-approximations)) |

### `GalaxySimulationConfig` (`GalaxySimulation.ts`)

| Parameter      | Default                | Meaning                                             |
| -------------- | ---------------------- | --------------------------------------------------- |
| `count`        | `20000`                | Star count — override via `?count=` (see below)     |
| `shape`        | `DEFAULT_GALAXY_SHAPE` | The `GalaxyShapeConfig` above                       |
| `escapeRadius` | `maxRadius × 3`        | Beyond this, a star is respawned back into the disk |

### Runtime (URL params, via `runtimeConfig.ts`)

```
?simulation=galaxy&count=50000
```

`?count=` overrides `GalaxySimulationConfig.count` the same way it overrides particles' count —
one shared parsing surface (`parseRuntimeSimulationConfig`) for both modules. `?backend=` is
accepted but ignored when `?simulation=galaxy` (no GPU backend yet — see above).

### Force tuning (each force's own file, e.g. `GalacticRotationForce.ts`)

Every force's tunable constants (strength, radius, damping, wave speed, etc.) are documented
inline as approximate, following the same per-file `DEFAULT_*` convention every particle force
already uses — see [`docs/architecture/`](../architecture/README.md) for why tuning constants
live locally rather than in a shared config module.
