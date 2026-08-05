/**
 * The contract every interaction mode (attract, repel, vortex, and future
 * ones — pinch, grab, gaze-driven modes) implements to run inside an
 * `InteractionManager`.
 *
 * Generic over `TFrame`, mirroring `HumanInputProvider<TFrame>` and
 * `Simulation` from the input and engine layers: this interface says
 * nothing about what an interaction actually *does* to a simulation. An
 * interaction that drives particle forces and one that (hypothetically)
 * drives a camera rig both implement the same lifecycle; what they
 * translate input into is entirely up to each implementation. That's the
 * seam that keeps this generic layer ignorant of `ParticleBuffers`,
 * `Force`, or any other simulation-specific type.
 */
export interface Interaction<TFrame> {
  readonly id: string
  /** Called once when registered with an InteractionManager. Allocate
   * resources here, not in the constructor, so construction stays cheap
   * and side-effect-free. */
  init(): void
  /** Called when this interaction becomes the active one. */
  activate(): void
  /** Called when this interaction stops being the active one — either
   * switched away from, or the manager is disposing. Must leave the
   * interaction with no ongoing effect (e.g. a force it owns should stop
   * contributing acceleration). */
  deactivate(): void
  /** Called once per incoming input frame, only while this interaction
   * is the active one. */
  onInputFrame(frame: TFrame): void
  /** Called once when unregistered/disposed. Release any resources
   * acquired in `init`. */
  dispose(): void
}
