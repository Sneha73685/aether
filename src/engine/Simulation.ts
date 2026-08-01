/** Base shape every module's config type extends. */
export interface SimulationConfig {
  readonly id: string
}

export interface SimulationContext {
  readonly elapsedSeconds: number
  readonly fixedDeltaSeconds: number
  readonly frame: number
}

/**
 * The contract every simulation module (particles, fluid, smoke, boids,
 * galaxy, ...) implements to run inside a SimulationEngine.
 *
 * Deliberately minimal: it says nothing about how a module stores or
 * exposes its state. A generic `getState()`/buffer shape was considered
 * and rejected — forcing one data shape here would bake particle-style
 * assumptions (position/velocity arrays) into the core, which breaks the
 * moment a module doesn't look like that (e.g. a grid-based smoke sim).
 * Each module defines and exposes its own typed output; renderers depend
 * on that module-specific contract, not on this interface.
 */
export interface Simulation {
  readonly id: string
  /** Called once by the engine when the simulation is registered. Allocate
   * resources and set initial state here. */
  init(): void
  /** Called once per fixed timestep. */
  step(dt: number, context: SimulationContext): void
  /** Re-initialize state without releasing allocated resources. */
  reset(): void
  /** Called once by the engine when the simulation is unregistered. Release
   * any resources acquired in `init` (GPU buffers/textures, workers, ...). */
  dispose(): void
  /** Optional, module-defined key/value readout for debug tooling (e.g. a
   * particle count). Purely for introspection — the engine only forwards
   * it verbatim via `getStats()`; nothing reads or interprets these
   * values internally, so each module is free to expose whatever is
   * meaningful for it. */
  getDebugSummary?(): Readonly<Record<string, string | number>>
}
