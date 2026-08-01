import { describe, expect, it } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import type { Points } from 'three'
import { SimulationEngine } from '../../engine/SimulationEngine'
import { SimulationEngineContext } from '../../engine/react/SimulationEngineContext'
import { ParticleSimulationView } from './ParticleSimulationView'

describe('ParticleSimulationView', () => {
  it('registers a particle simulation with the engine on mount and unregisters on unmount', async () => {
    const engine = new SimulationEngine()

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleSimulationView config={{ count: 10 }} />
      </SimulationEngineContext.Provider>,
    )

    expect(engine.getStats().simulations).toHaveLength(1)

    await renderer.unmount()

    expect(engine.getStats().simulations).toHaveLength(0)
  })

  it('moves particles when the engine steps', async () => {
    const engine = new SimulationEngine({ clock: { fixedDeltaSeconds: 1 / 60 } })

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleSimulationView config={{ count: 10 }} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const positions = points.geometry.getAttribute('position').array as Float32Array
    const before = Float32Array.from(positions)

    for (let i = 0; i < 30; i++) {
      engine.step(1 / 60)
    }

    expect(positions).not.toEqual(before)
  })
})
