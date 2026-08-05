import { describe, expect, it } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import { AdditiveBlending, ShaderMaterial, type BufferAttribute, type Points } from 'three'
import { SimulationEngine } from '../../engine/SimulationEngine'
import { SimulationEngineContext } from '../../engine/react/SimulationEngineContext'
import { createGalaxyBuffers, generateSpiralGalaxy } from './GalaxyBuffers'
import { GalaxyRenderer } from './GalaxyRenderer'

describe('GalaxyRenderer', () => {
  it('renders a Points object with a position attribute sized to the buffer', async () => {
    const engine = new SimulationEngine()
    const buffers = createGalaxyBuffers(20)
    generateSpiralGalaxy(buffers)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <GalaxyRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const attribute = points.geometry.getAttribute('position')
    expect(attribute.count).toBe(20)
    expect(attribute.array).toBe(buffers.positions)
  })

  it('flags the position attribute for re-upload when the engine steps', async () => {
    const engine = new SimulationEngine()
    const buffers = createGalaxyBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <GalaxyRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const attribute = points.geometry.getAttribute('position') as BufferAttribute
    const versionBefore = attribute.version

    engine.step(1 / 60)

    expect(attribute.version).toBeGreaterThan(versionBefore)
  })

  it('does not bind a velocity attribute (color/size are radius-driven, not speed-driven)', async () => {
    const engine = new SimulationEngine()
    const buffers = createGalaxyBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <GalaxyRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    expect(points.geometry.getAttribute('velocity')).toBeUndefined()
  })

  it('uses a custom additive-blended ShaderMaterial, not the default flat PointsMaterial', async () => {
    const engine = new SimulationEngine()
    const buffers = createGalaxyBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <GalaxyRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    expect(points.material).toBeInstanceOf(ShaderMaterial)
    const material = points.material as ShaderMaterial
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    expect(material.blending).toBe(AdditiveBlending)
  })

  it('accepts overrides for size and color', async () => {
    const engine = new SimulationEngine()
    const buffers = createGalaxyBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <GalaxyRenderer
          buffers={buffers}
          baseSize={0.2}
          coreSizeBoost={0.1}
          maxRadius={6}
          coreColor="#000000"
          rimColor="#ffffff"
        />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const material = points.material as ShaderMaterial
    expect(material.uniforms.uBaseSize.value).toBe(0.2)
    expect(material.uniforms.uCoreSizeBoost.value).toBe(0.1)
    expect(material.uniforms.uMaxRadius.value).toBe(6)
  })
})
