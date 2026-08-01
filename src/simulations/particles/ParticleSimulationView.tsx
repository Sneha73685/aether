import { useEffect, useState } from 'react'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import { ParticleSimulation, type ParticleSimulationOptions } from './ParticleSimulation'
import { ParticleRenderer } from './ParticleRenderer'

/**
 * Wires a ParticleSimulation into the engine's lifecycle and hands its
 * output buffers to the renderer. This split — lifecycle here, rendering
 * in ParticleRenderer — is the template future modules (fluid, boids,
 * smoke) follow too.
 */
export function ParticleSimulationView(options: ParticleSimulationOptions = {}) {
  const engine = useSimulationEngine()
  const [simulation] = useState(() => new ParticleSimulation(options))

  useEffect(() => {
    engine.register(simulation)
    return () => {
      engine.unregister(simulation.id)
    }
  }, [engine, simulation])

  return <ParticleRenderer buffers={simulation.buffers} />
}
