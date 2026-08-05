# ADR-0003: Interaction system

**Status:** Accepted

## Context

The project's earliest version wired hand-driven attraction with a single-purpose
`HandAttractorBinding` component: it subscribed to tracked input, applied a confidence threshold,
and wrote the result into a ref that one hardcoded `AttractorForce` instance read. That was the
right amount of architecture for exactly one interaction. Adding a second and third (repel,
vortex), with a runtime switch between them, couldn't reuse that shape without either duplicating
the subscription/confidence-gating logic per mode, or building one binding with a growing
if/else across every concrete force it might drive.

## Decision

`Interaction<TFrame>` is a generic lifecycle interface — `init`/`activate`/`deactivate`/
`onInputFrame`/`dispose` — paired with `InteractionManager`, which enforces mutually-exclusive
activation (`activate(id)` deactivates whatever's currently active before activating the next)
and isolates faults: if an interaction's `onInputFrame` throws, the manager deactivates just that
interaction rather than letting the exception propagate up through the shared input provider's
listener loop, which would otherwise take down every other listener on that provider.

Each interaction owns its own `Force` instance and target ref privately, starting with the force
disabled. `activate()`/`deactivate()` just flip that flag. All interactions' forces stay
registered with the simulation for the app's entire lifetime — switching modes never adds or
removes a force from the simulation's force list, it only flips which one is `enabled`.

## Alternatives considered

- **One binding component per interaction, each independently subscribing to the input
  provider.** Rejected — duplicates subscription and confidence-gating logic per mode, with no
  shared concept of "which one is currently active."
- **One binding component with an internal switch statement over every mode.** Rejected — couples
  the binding to every concrete force type it might drive, growing unboundedly as modes are
  added, and still has no generic activation/deactivation lifecycle.
- **A shared `AbstractParticleInteraction` base class** for the roughly ten lines of
  confidence-gating logic duplicated across interactions. Rejected as premature — three data
  points weren't enough to know the right shared shape; revisit if a future interaction reveals a
  genuinely reusable piece worth extracting.
- **Adding/removing forces from the simulation's force list on activation/deactivation.**
  Rejected — reuses `ParticleSimulation`'s existing `if (force.enabled)` gate with zero changes to
  `ParticleSimulation` itself, instead of adding a second mechanism for the same concern.

## Consequences

Adding a new interaction means one new class implementing five methods plus one line in
`App.tsx`'s forces array — no changes to `InteractionManager`, `ParticleSimulation`, or any
existing interaction. The generic-interface pattern this establishes (`Simulation`,
`HumanInputProvider`, now `Interaction`) is reused a third time, keeping each subsystem ignorant
of the others' concrete types. The cost: roughly ten lines of confidence-gating logic are
duplicated across each of the six interaction classes rather than shared — a deliberate,
revisitable tradeoff, not an oversight.
