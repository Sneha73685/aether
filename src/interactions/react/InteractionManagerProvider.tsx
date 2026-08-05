import { useEffect, useState, type ReactNode } from 'react'
import { InteractionManager } from '../InteractionManager'
import { InteractionManagerContext } from './InteractionManagerContext'
import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'

interface InteractionManagerProviderProps {
  children: ReactNode
  /** A factory, not interaction instances directly — called once, mirroring
   * HumanInputSystem's `createProvider`. Keeps this component from needing
   * to know which concrete interactions exist. */
  createInteractions: () => readonly Interaction<HandFrame>[]
  /** Activated once, after every interaction is registered, on mount. */
  initialActiveId?: string
}

/**
 * Owns one InteractionManager's lifecycle: constructs it, registers
 * whatever `createInteractions` produces, optionally activates one
 * initially, and disposes everything on unmount.
 *
 * Interaction construction happens in a `useState` lazy initializer
 * (cheap, render-safe, called exactly once regardless of re-renders —
 * the same trick `HumanInputSystem` uses for its provider factory).
 * Registration is deferred to an effect, mirroring
 * `ParticleSimulationView`'s split between "construct" (render-phase)
 * and "register with an external system" (effect-phase): `register()`
 * calls each interaction's `init()`, a side effect that belongs in a
 * committed effect, not render.
 */
export function InteractionManagerProvider({
  children,
  createInteractions,
  initialActiveId,
}: InteractionManagerProviderProps) {
  const [manager] = useState(() => new InteractionManager<HandFrame>())
  const [interactions] = useState(createInteractions)

  useEffect(() => {
    for (const interaction of interactions) {
      manager.register(interaction)
    }
    if (initialActiveId) {
      manager.activate(initialActiveId)
    }
    return () => {
      manager.dispose()
    }
  }, [manager, interactions, initialActiveId])

  return (
    <InteractionManagerContext.Provider value={manager}>
      {children}
    </InteractionManagerContext.Provider>
  )
}
