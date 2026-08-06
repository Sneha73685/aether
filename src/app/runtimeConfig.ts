import type { ParticleSimulationBackend } from '../simulations/particles/gpu/createParticleSimulation'

const VALID_BACKENDS: readonly ParticleSimulationBackend[] = ['cpu', 'gpu', 'auto']

/** Which simulation module `App.tsx` mounts. See `App.tsx`'s branch above
 * `InteractionManagerProvider` — exactly one is ever mounted at a time,
 * never both, respecting the single-`<Canvas>` guiding principle. */
export type SimulationKind = 'particles' | 'galaxy' | 'boids'
const VALID_SIMULATIONS: readonly SimulationKind[] = ['particles', 'galaxy', 'boids']

export interface RuntimeSimulationConfig {
  /** Defaults to `'particles'`, so anyone not passing `?simulation=` sees
   * exactly the behavior this app has always had. */
  simulation: SimulationKind
  /** Only meaningful when `simulation: 'particles'` — neither galaxy nor
   * boids has a GPU backend yet (see `docs/galaxy/README.md` and
   * `docs/boids/README.md` for why), so this is simply ignored for either
   * of those. */
  backend: ParticleSimulationBackend
  /** Overrides the selected module's own default star/particle/boid count
   * (`DEFAULT_PARTICLE_SIMULATION_CONFIG.count`,
   * `DEFAULT_GALAXY_SIMULATION_CONFIG.count`, or
   * `DEFAULT_BOIDS_SIMULATION_CONFIG.count`). `undefined` (not present in
   * the URL, or not a valid positive integer) means "use that module's own
   * default," not "zero." */
  count: number | undefined
}

/**
 * Reads `?simulation=`, `?backend=`, and `?count=` from the page URL —
 * the runtime module-selection, backend-selection, and benchmarking
 * surface this app exposes (see `App.tsx`/`ParticleSimulationView`/
 * `GalaxySimulationView`). Deliberately *not* a UI control: `DebugOverlay`
 * already shows FPS and per-simulation `lastStepMs`, so changing the URL
 * and watching the overlay for a few seconds is already a complete
 * measurement loop — no auto-cycling harness component needed for what
 * is fundamentally a one-off (or occasional) perf-tuning task.
 *
 * A pure function, not a `window.location.search` read baked into
 * `App.tsx` directly, so this stays trivially unit-testable — the same
 * reasoning behind every other pure-parsing seam in this codebase (e.g.
 * `coordinateConversion.ts`).
 */
export function parseRuntimeSimulationConfig(search: string): RuntimeSimulationConfig {
  const params = new URLSearchParams(search)

  const requestedSimulation = params.get('simulation')?.toLowerCase()
  const simulation = VALID_SIMULATIONS.includes(requestedSimulation as SimulationKind)
    ? (requestedSimulation as SimulationKind)
    : 'particles'

  const requestedBackend = params.get('backend')?.toLowerCase()
  const backend = VALID_BACKENDS.includes(requestedBackend as ParticleSimulationBackend)
    ? (requestedBackend as ParticleSimulationBackend)
    : 'auto'

  const requestedCount = params.get('count')
  const parsedCount = requestedCount === null ? NaN : Number.parseInt(requestedCount, 10)
  const count = Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : undefined

  return { simulation, backend, count }
}
