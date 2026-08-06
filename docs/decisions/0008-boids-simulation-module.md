# ADR-0008: Boids simulation module

**Status:** Accepted

## Context

Particles and galaxy — the two simulation modules built so far — are both, at their core, the same
kind of simulation: everything pulled toward one hand-tracked point, just with different math
shapes for the pull (a damped spring, a flat-rotation-curve orbit). The next showcase asked for a
third module demonstrating a _fundamentally different style of simulation_ — not another
single-target attraction system.

This is already anticipated in the codebase: `engine/forces/Force.ts` and
`engine/forces/integrate.ts`'s `Kinematics` interface both explicitly call out "boids (Phase 7)" as
the next module the shared `Force<TState>`/`Kinematics` shapes were designed to generalize to.
Flocking is the right fit for "fundamentally different": behavior emerges from **local
peer-to-peer rules** (separation/alignment/cohesion among nearby boids — Craig Reynolds' 1987
model) rather than a global field pulling everything toward one point. No single point ever
commands the whole cloud — a direct, deliberate contrast with the "global collapse" failure mode
just fixed in an interaction-polish pass on particles' and galaxy's own single-target forces
(ungated forces reaching the whole cloud instead of reacting locally).

## Decision

`BoidsBuffers extends Kinematics` — the same `count`/`positions`/`velocities`/`accelerations` shape
`ParticleBuffers` and `GalaxyBuffers` use — so `integrateSemiImplicitEuler` applies completely
unmodified, the third module in a row to reuse it exactly as the `Kinematics` doc comment
anticipated. One boids-specific addition: `neighborDensity`, a `Float32Array` written by
`FlockingForce` as a byproduct of the neighbor search it already performs, read by `BoidsRenderer`
to color boids by how flocked they currently are — the module's own color-driving signal, the same
way particles read speed and galaxy reads radius.

Five new `Force<BoidsBuffers>` implementations: `FlockingForce` (the always-on core — separation,
alignment, and cohesion computed together in one pass, since all three need the same neighbor set),
`BoundsForce` (always-on soft containment), and three gesture-driven forces (`PredatorForce`,
`LeaderForce`, `ScatterForce`), each porting an existing force's _math shape_ rather than reusing
the concrete class — `RepelForce`'s inverse-square push for Predator, `AttractorForce`'s
damped-spring-times-Gaussian for Leader, `ShockwaveForce`'s decaying pulse for Scatter — the same
"port the shape, new module-owned class" convention `GravityWellForce`/`CompressionForce` already
established for galaxy. Three new `Interaction<HandFrame>` implementations
(`PredatorInteraction`/`LeaderInteraction`/`ScatterInteraction`), each structurally identical to an
existing galaxy or particle interaction.

`FlockingForce`'s neighbor search is the one genuinely new engineering problem in this module:
every existing force (particles, galaxy, and every other boids force) reads a single global target
and is O(n) already; a naive "every boid checks every other boid" neighbor search is O(n²). Solved
with a uniform spatial hash grid, private to `FlockingForce.ts`, rebuilt fresh every `apply()` call
(positions move every step) — boids bucket into cells sized to `perceptionRadius`, and each boid
only checks its 27 surrounding cells instead of scanning the whole flock. Verified directly:
`FlockingForce.test.ts` confirms the grid finds the exact same neighbor set a brute-force O(n²)
scan would, for a pseudo-randomly scattered flock.

Boundary handling deliberately does **not** reuse particles'/galaxy's teleporting respawn pattern.
`BoundsForce` instead applies a gentle, soft-edged (smoothstep-ramped) steer-toward-center
acceleration — a stray boid teleporting back into view would visibly break the "one coherent
moving group" read a flock depends on, in a way one particle or star recycling invisibly into an
anonymous cloud of hundreds does not.

`BoidsSimulation implements Simulation` directly — no backend factory, no GPU backend, the same
shape `GalaxySimulation` already established for a CPU-only module. See
[Consequences](#consequences) for why a GPU port isn't built this milestone.

`App.tsx` gained a third `?simulation=boids` branch. The existing binary
`galaxy ? GalaxyScene : Scene` ternary became a 3-way `if/else if/else` for readability, still
respecting the "exactly one Scene/GalaxyScene/BoidsScene, exactly one
InteractionManagerProvider/HandGestureRecognizer pairing, ever mounted" invariant every module has
maintained since galaxy was added.

## Alternatives considered

- **Splitting separation/alignment/cohesion into three separate `Force<BoidsBuffers>`
  implementations**, mirroring how particles' Attract/Repel/Vortex are three independent classes.
  Rejected — those three particle forces are independent because each reads its own single global
  target; separation/alignment/cohesion all need the _same_ neighbor set for the _same_ boid on the
  _same_ step. Three separate forces would each have to rebuild or recompute that neighbor set
  independently (no shared state exists between `Force` instances to cache it in), tripling the
  neighbor-search cost for no behavioral benefit — one `Force` computing the neighbor set once and
  applying all three weighted rules in that pass is both the standard boids implementation shape
  and the only one that doesn't waste the work.
- **A GPU backend for boids in this same milestone.** Rejected for the same category of reason
  galaxy's GPU backend was deferred, but for a different underlying cause: galaxy's GPU port needed
  a second correlated-velocity scatter texture (real but bounded new work); boids' GPU port would
  need the neighbor search itself to move to the GPU — a genuine bucket-sort-into-a-grid-texture
  algorithm (parallel counting sort / prefix sum), unrelated to anything particles' or galaxy's
  existing GPU code does. Every _other_ force in this module (`BoundsForce`, `PredatorForce`,
  `LeaderForce`, `ScatterForce`) is a simple O(n) single-target force that would port easily — it's
  specifically `FlockingForce` that makes a full port real, nontrivial future work, not something to
  build unverified alongside everything else in this milestone. Deferred and documented, not
  silently dropped; see [`docs/boids/README.md`](../boids/README.md#why-theres-no-gpu-backend-yet).
- **Teleporting/respawn boundary handling**, mirroring `respawnParticlesBelowFloor`/
  `respawnEscapedStars`. Rejected — those work for particles/galaxy because a single particle or
  star is visually interchangeable with any other in a cloud of hundreds or thousands; a flock reads
  as one _coherent group_, and one boid vanishing and instantly reappearing elsewhere would visibly
  break that illusion in a way it wouldn't for an anonymous particle cloud. A soft steer-back force
  keeps every boid continuously present and part of the flock's motion.
- **Rendering boids as oriented instanced meshes** (cones/wedges pointing in each boid's velocity
  direction) instead of point sprites, for a more visually distinctive "directional flock" read.
  Considered and set aside for this milestone — the differentiator this module is about is the
  _simulation_ (local emergent rules vs. global attraction), not a new rendering technique; the
  existing point-sprite/additive-blending pipeline is proven and low-risk, and `neighborDensity`-
  driven coloring already gives the module its own distinct visual signature (tightly-flocked boids
  glow warm/bright, stragglers cool/dim) without introducing per-instance rotation matrices, a new
  geometry type, or a first use of `InstancedMesh` in this codebase. Worth revisiting as a follow-up
  polish pass, not required to prove the architectural point this module exists to make.
- **Soft-edged (smoothstep) falloff at `FlockingForce`'s `perceptionRadius`/`separationRadius`**,
  mirroring every single-target force's radius handling. Rejected — that softening exists
  specifically because one hand crossing one boundary is a single, visible, all-or-nothing snap.
  Each boid continuously has many neighbors drifting in and out of range every step; the aggregate
  steering vector already changes smoothly as individual neighbors cross the boundary, so a hard
  per-neighbor cutoff doesn't produce the same visible discontinuity a lone tracked target's hard
  cutoff would.

## Consequences

`SimulationEngine`, `Simulation`, `Force`, `Interaction`, `InteractionManager`,
`HumanInputProvider`, the gesture system, and `AetherCanvas` all required zero changes to support a
third, structurally different simulation module — further evidence (beyond galaxy's own ADR-0007)
that the original architecture generalizes rather than having been accidentally particle-shaped.
`src/simulations/particles/**` and `src/simulations/galaxy/**` are both untouched, confirmed by
their full test suites staying green throughout.

Costs, stated plainly: boids has no GPU backend, so — like galaxy — it doesn't demonstrate the
engine scaling to very high counts the way particles' GPU backend does. Its default count (`600`)
is meaningfully lower than galaxy's (`20000`) for the same reason: `FlockingForce`'s neighbor search
is the first non-O(n) force in this codebase, and while the spatial grid keeps it far from the naive
O(n²), it's still real per-step work beyond a single global-target read. `App.tsx` now has real, if
small, duplication across three scene branches and three provider trees — the same "below the
threshold worth a shared abstraction, revisit if a fourth module needs the same shape a fourth time"
call ADR-0007 already made for two, now extended to three. `FlockingForce`'s deliberate choice not
to soft-edge its neighbor radii means a boid's _individual_ separation/alignment/cohesion
contribution from one specific neighbor does have a hard cutoff at that neighbor's exact distance —
accepted because the aggregate (summed across all neighbors) is what's actually rendered and
visible, and that aggregate does change smoothly.
