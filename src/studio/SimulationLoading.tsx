/**
 * Shown while a simulation's code chunk downloads (the `Suspense`
 * fallback in `App.tsx`). Deliberately quiet — a dark full-viewport
 * surface matching the canvas background, so the transition from loading
 * to a running scene doesn't flash a different color.
 */
export function SimulationLoading() {
  return (
    <div className="sim-status" role="status" aria-live="polite">
      <div className="sim-status__spinner" aria-hidden="true" />
      <p className="sim-status__text">Loading simulation…</p>
    </div>
  )
}
