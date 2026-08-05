import type { ParticleSimulationBackend } from '../simulations/particles/gpu/createParticleSimulation'

const VALID_BACKENDS: readonly ParticleSimulationBackend[] = ['cpu', 'gpu', 'auto']

export interface RuntimeParticleConfig {
  backend: ParticleSimulationBackend
  /** Overrides `DEFAULT_PARTICLE_SIMULATION_CONFIG.count` when present —
   * `undefined` (not present in the URL, or not a valid positive integer)
   * means "use the default," not "zero particles." */
  count: number | undefined
}

/**
 * Reads `?backend=` and `?count=` from the page URL — the "runtime backend
 * selection" and benchmarking surface for this milestone (see
 * `App.tsx`/`ParticleSimulationView`). Deliberately *not* a UI control:
 * `DebugOverlay` already shows FPS and per-simulation `lastStepMs`, so
 * changing the URL and watching the overlay for a few seconds is already
 * a complete measurement loop — no auto-cycling harness component needed
 * for what is fundamentally a one-off (or occasional) perf-tuning task.
 *
 * A pure function, not a `window.location.search` read baked into
 * `App.tsx` directly, so this stays trivially unit-testable — the same
 * reasoning behind every other pure-parsing seam in this codebase (e.g.
 * `coordinateConversion.ts`).
 */
export function parseRuntimeParticleConfig(search: string): RuntimeParticleConfig {
  const params = new URLSearchParams(search)

  const requestedBackend = params.get('backend')?.toLowerCase()
  const backend = VALID_BACKENDS.includes(requestedBackend as ParticleSimulationBackend)
    ? (requestedBackend as ParticleSimulationBackend)
    : 'auto'

  const requestedCount = params.get('count')
  const parsedCount = requestedCount === null ? NaN : Number.parseInt(requestedCount, 10)
  const count = Number.isFinite(parsedCount) && parsedCount > 0 ? parsedCount : undefined

  return { backend, count }
}
