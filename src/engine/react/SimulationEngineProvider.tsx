import { useEffect, useState, type ReactNode } from 'react'
import { SimulationEngine, type EngineConfig } from '../SimulationEngine'
import { SimulationEngineContext } from './SimulationEngineContext'

interface SimulationEngineProviderProps {
  children: ReactNode
  config?: EngineConfig
}

/**
 * Owns one SimulationEngine instance for its subtree and disposes it on
 * unmount. `config` is only read on first mount (lazy initializer) — the
 * engine's own construction-time config isn't meant to change reactively;
 * per-module tuning happens through each module's own `updateConfig`.
 *
 * Rendered as a child of <AetherCanvas> rather than wrapping it: this keeps
 * AetherCanvas usable as a plain R3F surface for non-simulation content
 * (e.g. a future decorative scene), with the simulation layer opted into
 * explicitly by whatever composes the scene.
 */
export function SimulationEngineProvider({ children, config }: SimulationEngineProviderProps) {
  const [engine] = useState(() => new SimulationEngine(config))

  useEffect(() => {
    return () => {
      engine.dispose()
    }
  }, [engine])

  return (
    <SimulationEngineContext.Provider value={engine}>{children}</SimulationEngineContext.Provider>
  )
}
