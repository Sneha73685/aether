import { useEffect, useState, type ReactNode } from 'react'
import { SimulationEngine, type EngineConfig } from '../SimulationEngine'
import { SimulationEngineContext } from './SimulationEngineContext'

interface SimulationEngineProviderProps {
  children: ReactNode
  config?: EngineConfig
}

/**
 * Owns one SimulationEngine instance for its subtree and disposes it on
 * unmount. `config` is captured once, on first mount — the engine's own
 * construction-time config isn't meant to change reactively; per-module
 * tuning happens through each module's own `updateConfig`.
 *
 * Rendered as a child of <AetherCanvas> rather than wrapping it: this keeps
 * AetherCanvas usable as a plain R3F surface for non-simulation content
 * (e.g. a future decorative scene), with the simulation layer opted into
 * explicitly by whatever composes the scene.
 *
 * The engine is constructed *inside* the effect below, not via `useState`'s
 * lazy initializer — deliberately, to survive React StrictMode's dev-only
 * mount -> cleanup -> remount double-invoke. An earlier version constructed
 * the engine once via `useState` but disposed it in this effect's cleanup;
 * `useState`'s initializer never re-runs on StrictMode's simulated remount,
 * but the cleanup *does* run on its simulated unmount — so the remounted
 * app was left holding a permanently-disposed, paused engine that never
 * stepped again (`SimulationEngine.dispose()` sets `running = false`, and
 * nothing else ever calls `.start()`). Constructing here instead makes
 * setup and cleanup symmetric: run twice in dev, the second setup simply
 * builds a fresh instance to replace the one the first cleanup disposed.
 */
export function SimulationEngineProvider({ children, config }: SimulationEngineProviderProps) {
  const [initialConfig] = useState(() => config)
  const [engine, setEngine] = useState<SimulationEngine | null>(null)

  useEffect(() => {
    const instance = new SimulationEngine(initialConfig)
    // This is the "connect to an external system" pattern the rule's own
    // linked guidance (react.dev/learn/you-might-not-need-an-effect)
    // describes as legitimate, not the "derive state from props/state"
    // anti-pattern it exists to catch: SimulationEngine is an external,
    // non-React resource (owns a clock and a simulation registry) that
    // must be constructed and disposed in lockstep with this component's
    // mount lifecycle, exactly like the docs' own WebSocket-connection
    // example. Reads back as one extra render on mount, not a
    // synchronization loop — nothing here re-runs this effect in response
    // to the state it sets.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEngine(instance)
    return () => {
      instance.dispose()
    }
  }, [initialConfig])

  // Nothing to provide yet on the very first render, before the effect
  // above has run — resolves within the same commit, not a perceptible
  // flash, since this sits at the app root before anything visual mounts.
  if (!engine) return null

  return (
    <SimulationEngineContext.Provider value={engine}>{children}</SimulationEngineContext.Provider>
  )
}
