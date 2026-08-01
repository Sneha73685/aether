/**
 * A composable contributor to a simulation's per-step acceleration.
 *
 * Generic over `TState` rather than hardcoded to particle buffers: boids
 * (Phase 7) are steering-force-driven kinematic points too, and sharing
 * this interface means the integrator and force-composition pattern don't
 * need to be reinvented per module. Modules that don't fit this shape
 * (e.g. a grid-based smoke solver) simply don't use it — it lives outside
 * the engine core so nothing is forced to depend on it.
 */
export interface Force<TState> {
  readonly id: string
  enabled: boolean
  /** Accumulate this force's contribution into `state`'s acceleration.
   * Should only ever add to acceleration, never overwrite it — multiple
   * forces accumulate before a single integration step consumes them. */
  apply(state: TState, dt: number): void
}
