import { describe, expect, it } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import type { BufferAttribute, Points } from 'three'
import { SimulationEngine } from '../../engine/SimulationEngine'
import { SimulationEngineContext } from '../../engine/react/SimulationEngineContext'
import { createParticleBuffers, scatterInBox } from './ParticleBuffers'
import { ParticleRenderer } from './ParticleRenderer'

describe('ParticleRenderer', () => {
  it('renders a Points object with a position attribute sized to the buffer', async () => {
    const engine = new SimulationEngine()
    const buffers = createParticleBuffers(20)
    scatterInBox(buffers, 3)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const attribute = points.geometry.getAttribute('position')
    expect(attribute.count).toBe(20)
    expect(attribute.array).toBe(buffers.positions)
  })

  it('flags the position attribute for re-upload when the engine steps', async () => {
    const engine = new SimulationEngine()
    const buffers = createParticleBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    // ParticleRenderer only ever creates a plain BufferAttribute (never
    // interleaved) — getAttribute's return type is a union because
    // BufferGeometry allows either, so narrow it to what we know is true.
    const attribute = points.geometry.getAttribute('position') as BufferAttribute
    // `needsUpdate` is a write-only setter on THREE.BufferAttribute that
    // bumps `.version` — there's no getter, so `.version` is what we can
    // actually observe changing.
    const versionBefore = attribute.version

    engine.step(1 / 60)

    expect(attribute.version).toBeGreaterThan(versionBefore)
  })
})
