import { useEffect, useState } from 'react'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import { GalaxySimulation, type GalaxySimulationOptions } from './GalaxySimulation'
import { GalaxyRenderer } from './GalaxyRenderer'

/**
 * Wires a `GalaxySimulation` into the engine's lifecycle and hands its
 * output to `GalaxyRenderer` — the same split `ParticleSimulationView`
 * established (lifecycle here, rendering in the renderer component), and
 * deliberately the *simpler*, single-backend shape
 * `ParticleSimulationView` itself had before particles got a GPU
 * backend: no factory, no `backend` prop, since there's only one galaxy
 * backend today (see `docs/galaxy/README.md` for why).
 */
export function GalaxySimulationView(options: GalaxySimulationOptions = {}) {
  const engine = useSimulationEngine()
  const [simulation] = useState(() => new GalaxySimulation(options))

  useEffect(() => {
    engine.register(simulation)
    return () => {
      engine.unregister(simulation.id)
    }
  }, [engine, simulation])

  return <GalaxyRenderer buffers={simulation.buffers} />
}
