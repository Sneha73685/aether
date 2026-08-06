import { useEffect, useState } from 'react'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import { BoidsSimulation, type BoidsSimulationOptions } from './BoidsSimulation'
import { BoidsRenderer } from './BoidsRenderer'

/**
 * Wires a `BoidsSimulation` into the engine's lifecycle and hands its
 * output to `BoidsRenderer` — the same split `ParticleSimulationView`/
 * `GalaxySimulationView` established (lifecycle here, rendering in the
 * renderer component), and the same simpler, single-backend shape
 * `GalaxySimulationView` uses (no factory, no `backend` prop, since
 * there's only one boids backend today — see `docs/boids/README.md`).
 */
export function BoidsSimulationView(options: BoidsSimulationOptions = {}) {
  const engine = useSimulationEngine()
  const [simulation] = useState(() => new BoidsSimulation(options))

  useEffect(() => {
    engine.register(simulation)
    return () => {
      engine.unregister(simulation.id)
    }
  }, [engine, simulation])

  return <BoidsRenderer buffers={simulation.buffers} />
}
