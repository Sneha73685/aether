import { describe, expect, it } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import { AdditiveBlending, ShaderMaterial, type BufferAttribute, type Points } from 'three'
import { SimulationEngine } from '../../engine/SimulationEngine'
import { SimulationEngineContext } from '../../engine/react/SimulationEngineContext'
import { createBoidsBuffers, scatterBoidsInSphere } from './BoidsBuffers'
import { BoidsRenderer } from './BoidsRenderer'

describe('BoidsRenderer', () => {
  it('renders a Points object with a position attribute sized to the buffer', async () => {
    const engine = new SimulationEngine()
    const buffers = createBoidsBuffers(20)
    scatterBoidsInSphere(buffers, 4, 1.2)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <BoidsRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const attribute = points.geometry.getAttribute('position')
    expect(attribute.count).toBe(20)
    expect(attribute.array).toBe(buffers.positions)
  })

  it('binds neighborDensity (not velocity) as a per-point attribute', async () => {
    const engine = new SimulationEngine()
    const buffers = createBoidsBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <BoidsRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const densityAttribute = points.geometry.getAttribute('neighborDensity')
    expect(densityAttribute).toBeDefined()
    expect(densityAttribute.array).toBe(buffers.neighborDensity)
    expect(points.geometry.getAttribute('velocity')).toBeUndefined()
  })

  it('flags position and neighborDensity attributes for re-upload when the engine steps', async () => {
    const engine = new SimulationEngine()
    const buffers = createBoidsBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <BoidsRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const positionAttribute = points.geometry.getAttribute('position') as BufferAttribute
    const densityAttribute = points.geometry.getAttribute('neighborDensity') as BufferAttribute
    const positionVersionBefore = positionAttribute.version
    const densityVersionBefore = densityAttribute.version

    engine.step(1 / 60)

    expect(positionAttribute.version).toBeGreaterThan(positionVersionBefore)
    expect(densityAttribute.version).toBeGreaterThan(densityVersionBefore)
  })

  it('uses a custom additive-blended ShaderMaterial, not the default flat PointsMaterial', async () => {
    const engine = new SimulationEngine()
    const buffers = createBoidsBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <BoidsRenderer buffers={buffers} />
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
    const buffers = createBoidsBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <BoidsRenderer
          buffers={buffers}
          baseSize={0.2}
          densitySizeBoost={0.1}
          loneColor="#000000"
          flockedColor="#ffffff"
        />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const material = points.material as ShaderMaterial
    expect(material.uniforms.uBaseSize.value).toBe(0.2)
    expect(material.uniforms.uDensitySizeBoost.value).toBe(0.1)
  })
})
