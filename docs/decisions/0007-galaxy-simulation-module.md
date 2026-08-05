# ADR-0007: Galaxy simulation module

**Status:** Accepted

## Context

Every engine abstraction built so far (`Simulation`, `Force`, `InteractionManager`,
`HumanInputProvider`, the gesture system, the render pipeline) had exactly one real consumer: the
particle module. Project Atlas's explicit goal was to prove the engine generalizes to a second,
genuinely different simulation — not to add engine features, and not to touch
`src/simulations/particles/**` at all. A spiral galaxy was chosen as the demonstration: visually
distinct from falling particles, physically motivated (orbital mechanics, a rotation curve,
radial density falloff), and a natural fit for the same three-layer shape (simulation, interaction,
rendering) the particle module already established.

## Decision

`GalaxyBuffers extends Kinematics` — the exact same shape `ParticleBuffers` uses (`count`,
`positions`, `velocities`, `accelerations`) — so `engine/forces/integrate.ts`'s
`integrateSemiImplicitEuler` applies completely unmodified. This is the clearest single piece of
engine reuse in the module: the `Kinematics` interface's own doc comment anticipated exactly this
("any particle-like module... can reuse the same integration step").

Four new `Force<GalaxyBuffers>` implementations (`GalacticRotationForce`, `GravityWellForce`,
`CompressionForce`, `DensityWaveForce`) and three new `Interaction<HandFrame>` implementations
(`GravityWellInteraction`, `CompressionInteraction`, `DensityWaveInteraction`) were written new,
in the galaxy module's own files — not by generalizing or reusing particles' concrete `Force`/
`Interaction` classes, which stay untouched. Each ports the _shape_ of an existing particle
force's math (critically-damped springs, event-triggered decay pulses, Gaussian falloffs) rather
than inventing new formulas from scratch, mirroring how `GrabForce` already reuses
`AttractorForce`'s spring formula and `FocusedForce`'s beam falloff.

`GalaxySimulation implements Simulation` directly — no backend factory, no GPU backend. See
[Consequences](#consequences) for why.

The disk lies in the XY plane (not XZ, which particles use) — see
[`docs/galaxy/README.md`](../galaxy/README.md#disk-orientation) for the camera-orientation
reasoning. `App.tsx` gained a `?simulation=particles|galaxy` runtime switch, defaulting to
`particles`, branching above `InteractionManagerProvider` so exactly one `Scene`/`GalaxyScene`
and one `InteractionManager`/`HandGestureRecognizer` pairing is ever mounted.

## Alternatives considered

- **A GPU backend for galaxy in this same milestone**, mirroring particles' `GpuParticleSimulation`.
  Rejected — particles' GPU scatter only ever seeds _position_, since velocity legitimately starts
  at rest for particles. Galaxy requires correlated, non-zero initial tangential velocity per star
  (so orbits look right immediately), which means a GPU port needs a _second_ populated texture
  generated in lock-step with position — real new work, not a copy of the existing scatter helper.
  Combined with the always-on rotation force being more expensive per star than particles'
  Gravity/Drag, a full GPU port is proportionally a bigger lift than "half of particles' GPU work,"
  not a smaller one — not something to build unverified alongside everything else in this
  milestone. Deferred and documented, not silently dropped; see
  [`docs/galaxy/README.md`](../galaxy/README.md#why-theres-no-gpu-backend-yet).
- **A `VortexForce`-shaped constant-magnitude tangential push** for `GalacticRotationForce`, rather
  than an explicit proportional tangential correction. Rejected during design review: Vortex
  promises only "some plausible orbit speed," with no target to correct toward. Galaxy's rotation
  force promises a _specific_ flat-rotation-curve speed, and — critically — that a star perturbed
  off it by a gesture force settles back onto it. A pure centripetal-plus-constant-tangential force
  doesn't do that (conservation of angular momentum just produces a new, permanently eccentric
  orbit); an explicit `strength · (target − current)` proportional term on the tangential velocity
  component does, using the same error-driven-damping math category `AttractorForce`/`GrabForce`
  already apply to positional error.
- **Reusing particles' concrete `Force`/`Interaction` classes directly** for galaxy (e.g.
  `AttractorForce` for `GravityWellInteraction`). Rejected — the two modules' state shapes
  (`ParticleBuffers` vs. `GalaxyBuffers`) are structurally identical but semantically distinct
  types; a shared concrete force would either need an unsafe cast or a generic rewrite of forces
  that don't need to be generic. Porting the _math shape_, not the class, keeps each module's
  forces owned by that module, the same way `GrabForce` is its own class despite being
  structurally close to `AttractorForce`.
- **Genericizing `App.tsx`'s `Scene` component** to accept either module's forces, instead of adding
  a sibling `GalaxyScene`. Rejected — `Scene`'s props are concretely typed to
  `Force<ParticleBuffers>[]`; genericizing otherwise-stable, working code for the sake of one new
  caller is exactly what this milestone's "don't redesign without a real limitation" guidance warns
  against. The actual duplication between the two components is about five lines
  (`AetherCanvas`/`ContextBridge`/`EngineStepper`/`HandLandmarksRenderer`) — below this codebase's
  own established "wait for a third real need" threshold for extracting a shared abstraction.
- **Moving `simulations/particles/gpu/computeTextureSize.ts` and `GpuCapabilities.ts`** to a
  shared, non-particle-specific location now that a second module could plausibly want them.
  Rejected for this milestone — moving them requires editing files inside `particles/**`, which
  the brief explicitly required stay untouched. Moot in practice, since galaxy doesn't have a GPU
  backend yet anyway; deferred to whenever it does.

## Consequences

`SimulationEngine`, `Simulation`, `Interaction`, `InteractionManager`, `HumanInputProvider`, the
gesture system, and `AetherCanvas` all required zero changes to support a second, structurally
different simulation module — the clearest possible evidence the original architecture
generalizes rather than having been accidentally particle-shaped. `src/simulations/particles/**`
is untouched, confirmed by the full particle test suite staying green throughout.

Costs, stated plainly: galaxy has no GPU backend, so it doesn't yet demonstrate the engine scaling
to very high star counts the way particles' GPU backend does for particle counts — a real,
documented gap, not an oversight. `App.tsx` now has real, if small, duplication between its two
scene branches (`Scene`/`GalaxyScene`, and the two provider trees in `App()`) — accepted as below
the threshold worth a shared abstraction for now, worth revisiting if a third simulation module
ever needs the same shape a third time. The rotation force's tangential correction and radial
softening reduce, but don't eliminate, a near-core numerical edge case (a star tunneling through
`r≈0` under strong compound forces in one integration step) — tested explicitly for stability
(finite, no `NaN`), not treated as fully solved.
