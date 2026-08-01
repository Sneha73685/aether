import { AetherCanvas } from '../scene/AetherCanvas'
import { SimulationEngineProvider } from '../engine/react/SimulationEngineProvider'
import { EngineStepper } from '../engine/react/EngineStepper'
import { ParticleSimulationView } from '../simulations/particles/ParticleSimulationView'

export function App() {
  return (
    <AetherCanvas>
      <SimulationEngineProvider>
        <EngineStepper />
        <ParticleSimulationView />
      </SimulationEngineProvider>
    </AetherCanvas>
  )
}
