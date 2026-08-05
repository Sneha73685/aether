import { describe, expect, it } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import { AdditiveBlending, ShaderMaterial, type BufferAttribute, type Points } from 'three'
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

  it('wires a velocity attribute sharing the same memory as buffers.velocities', async () => {
    const engine = new SimulationEngine()
    const buffers = createParticleBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const attribute = points.geometry.getAttribute('velocity')
    expect(attribute.count).toBe(5)
    expect(attribute.array).toBe(buffers.velocities)
  })

  it('flags the velocity attribute for re-upload when the engine steps', async () => {
    const engine = new SimulationEngine()
    const buffers = createParticleBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const attribute = points.geometry.getAttribute('velocity') as BufferAttribute
    const versionBefore = attribute.version

    engine.step(1 / 60)

    expect(attribute.version).toBeGreaterThan(versionBefore)
  })

  it('uses a custom additive-blended ShaderMaterial, not the default flat PointsMaterial', async () => {
    const engine = new SimulationEngine()
    const buffers = createParticleBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleRenderer buffers={buffers} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    expect(points.material).toBeInstanceOf(ShaderMaterial)
    const material = points.material as ShaderMaterial
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    expect(material.blending).toBe(AdditiveBlending)
  })

  it('accepts overrides for size, speed sensitivity, and color', async () => {
    const engine = new SimulationEngine()
    const buffers = createParticleBuffers(5)

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleRenderer
          buffers={buffers}
          baseSize={0.5}
          sizeVelocityScale={0.1}
          speedColorScale={0.3}
          coolColor="#000000"
          hotColor="#ffffff"
        />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const material = points.material as ShaderMaterial
    expect(material.uniforms.uBaseSize.value).toBe(0.5)
    expect(material.uniforms.uSizeVelocityScale.value).toBe(0.1)
    expect(material.uniforms.uSpeedColorScale.value).toBe(0.3)
  })
})
