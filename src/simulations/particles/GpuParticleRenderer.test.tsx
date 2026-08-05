import { describe, expect, it } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import { DataTexture, ShaderMaterial, type Points } from 'three'
import { SimulationEngine } from '../../engine/SimulationEngine'
import { SimulationEngineContext } from '../../engine/react/SimulationEngineContext'
import { GpuParticleRenderer } from './GpuParticleRenderer'
import type { GpuParticleBuffers } from './gpu/GpuParticleSimulation'

function fakeGpuBuffers(overrides: Partial<GpuParticleBuffers> = {}): GpuParticleBuffers {
  return {
    count: 5,
    textureSize: 3,
    positionTexture: new DataTexture(new Float32Array(3 * 3 * 4), 3, 3),
    velocityTexture: new DataTexture(new Float32Array(3 * 3 * 4), 3, 3),
    ...overrides,
  }
}

describe('GpuParticleRenderer', () => {
  it('renders a Points object with position and reference attributes sized to count', async () => {
    const engine = new SimulationEngine()
    const gpuBuffers = fakeGpuBuffers()

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <GpuParticleRenderer
          count={gpuBuffers.count}
          textureSize={gpuBuffers.textureSize}
          getGpuBuffers={() => gpuBuffers}
        />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    expect(points.geometry.getAttribute('position').count).toBe(5)
    expect(points.geometry.getAttribute('reference').count).toBe(5)
  })

  it('uses a custom additive-blended ShaderMaterial sampling the given textures', async () => {
    const engine = new SimulationEngine()
    const gpuBuffers = fakeGpuBuffers()

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <GpuParticleRenderer
          count={gpuBuffers.count}
          textureSize={gpuBuffers.textureSize}
          getGpuBuffers={() => gpuBuffers}
        />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    expect(points.material).toBeInstanceOf(ShaderMaterial)
    const material = points.material as ShaderMaterial
    expect(material.transparent).toBe(true)
    expect(material.depthWrite).toBe(false)
    expect(material.uniforms.uPositionTexture.value).toBe(gpuBuffers.positionTexture)
    expect(material.uniforms.uVelocityTexture.value).toBe(gpuBuffers.velocityTexture)
  })

  it('re-reads getGpuBuffers on every engine step, since GPU ping-pong swaps texture identity', async () => {
    const engine = new SimulationEngine()
    let current = fakeGpuBuffers()

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <GpuParticleRenderer
          count={current.count}
          textureSize={current.textureSize}
          getGpuBuffers={() => current}
        />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    const material = points.material as ShaderMaterial
    const firstPositionTexture: unknown = material.uniforms.uPositionTexture.value

    // Simulate a ping-pong swap: getGpuBuffers now returns a *different*
    // texture pair, the way GpuParticleSimulation.gpuBuffers does after
    // compute() flips its current render target.
    current = fakeGpuBuffers()
    expect(current.positionTexture).not.toBe(firstPositionTexture)

    engine.step(1 / 60)

    expect(material.uniforms.uPositionTexture.value).toBe(current.positionTexture)
    expect(material.uniforms.uVelocityTexture.value).toBe(current.velocityTexture)
    expect(material.uniforms.uPositionTexture.value).not.toBe(firstPositionTexture)
  })

  it('accepts overrides for size, speed sensitivity, and color, same as ParticleRenderer', async () => {
    const engine = new SimulationEngine()
    const gpuBuffers = fakeGpuBuffers()

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <GpuParticleRenderer
          count={gpuBuffers.count}
          textureSize={gpuBuffers.textureSize}
          getGpuBuffers={() => gpuBuffers}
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
