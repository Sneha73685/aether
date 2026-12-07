import { Component, type ErrorInfo, type ReactNode } from 'react'

interface SimulationErrorBoundaryProps {
  children: ReactNode
  onGoHome: () => void
}

interface SimulationErrorBoundaryState {
  error: unknown
}

/** Best-effort detection of "this browser/GPU can't give us WebGL" so the
 * message can say something actionable instead of a raw exception. Three
 * and React Three Fiber both phrase context-creation failures with
 * "WebGL" in the message. */
function isWebGLError(error: unknown): boolean {
  return error instanceof Error && /webgl/i.test(error.message)
}

/** A failed dynamic `import()` — typically a network drop, or a stale tab
 * still pointing at chunk hashes a newer deploy has replaced. */
function isChunkLoadError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(
      error.message,
    )
  )
}

/**
 * Catches anything thrown while loading or running a simulation —
 * chunk-load failures, WebGL context creation failures (React Three
 * Fiber rethrows those out of `<Canvas>`), or a render-time bug in a
 * module — and replaces the blank canvas with a recoverable error screen
 * instead of an empty black page. Hand-tracking failures are *not*
 * routed here: those are non-fatal (keyboard/mouse interactions keep
 * working) and are reported in the debug overlay's `hand:` line instead.
 *
 * Keyed by URL in `App.tsx`, so navigating anywhere resets it.
 */
export class SimulationErrorBoundary extends Component<
  SimulationErrorBoundaryProps,
  SimulationErrorBoundaryState
> {
  state: SimulationErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: unknown): SimulationErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Simulation failed to load or render', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (error === null) return this.props.children

    let title = 'This simulation stopped unexpectedly'
    let detail = 'Something went wrong while running the simulation. Reloading usually fixes it.'
    if (isWebGLError(error)) {
      title = 'WebGL is not available'
      detail =
        'Aether needs WebGL 2 to render. Check that hardware acceleration is enabled in your browser settings, or try a different browser.'
    } else if (isChunkLoadError(error)) {
      title = 'Could not load the simulation'
      detail = 'The simulation files failed to download. Check your connection and reload the page.'
    }

    return (
      <div className="sim-status" role="alert">
        <h1 className="sim-status__title">{title}</h1>
        <p className="sim-status__text">{detail}</p>
        <div className="sim-status__actions">
          <button
            type="button"
            className="sim-status__button"
            onClick={() => {
              window.location.reload()
            }}
          >
            Reload
          </button>
          <button
            type="button"
            className="sim-status__button sim-status__button--secondary"
            onClick={this.props.onGoHome}
          >
            Return to Studio
          </button>
        </div>
      </div>
    )
  }
}
