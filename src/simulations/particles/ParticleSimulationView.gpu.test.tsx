import { describe, expect, it, vi } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import { DataTexture, type Points, type ShaderMaterial } from 'three'
import { SimulationEngine } from '../../engine/SimulationEngine'
import { SimulationEngineContext } from '../../engine/react/SimulationEngineContext'
import { ParticleSimulationView } from './ParticleSimulationView'

// A separate file (rather than adding to ParticleSimulationView.test.tsx)
// specifically so mocking `createParticleSimulation` here can't affect
// that file's CPU-path tests, which rely on the *real* factory (safe to
// do, since backend defaults to 'cpu' there, and the real factory's CPU
// path never touches the renderer at all).
vi.mock('./gpu/createParticleSimulation', () => ({
  createParticleSimulation: vi.fn(() => ({
    kind: 'gpu',
    sim: {
      id: 'particles',
      init: vi.fn(),
      step: vi.fn(),
      reset: vi.fn(),
      dispose: vi.fn(),
      getDebugSummary: () => ({ particleCount: 8, backend: 'gpu' }),
      gpuBuffers: {
        count: 8,
        textureSize: 3,
        positionTexture: new DataTexture(new Float32Array(3 * 3 * 4), 3, 3),
        velocityTexture: new DataTexture(new Float32Array(3 * 3 * 4), 3, 3),
      },
    },
  })),
}))

describe('ParticleSimulationView (GPU backend)', () => {
  it('renders GpuParticleRenderer, not ParticleRenderer, when the factory returns a GPU result', async () => {
    const engine = new SimulationEngine()

    const renderer = await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleSimulationView backend="gpu" config={{ count: 8 }} />
      </SimulationEngineContext.Provider>,
    )

    const points = renderer.scene.children[0].instance as Points
    // GpuParticleRenderer's geometry carries a `reference` UV attribute;
    // ParticleRenderer's does not — the clearest structural signal of
    // which renderer actually mounted.
    expect(points.geometry.getAttribute('reference')).toBeDefined()
    expect(points.geometry.getAttribute('reference').count).toBe(8)

    const material = points.material as ShaderMaterial
    expect(material.uniforms.uPositionTexture).toBeDefined()
  })

  it('still registers whatever the factory returned with the engine, regardless of backend', async () => {
    const engine = new SimulationEngine()

    await ReactThreeTestRenderer.create(
      <SimulationEngineContext.Provider value={engine}>
        <ParticleSimulationView backend="gpu" config={{ count: 8 }} />
      </SimulationEngineContext.Provider>,
    )

    expect(engine.getStats().simulations).toHaveLength(1)
    expect(engine.getStats().simulations[0].debugSummary).toEqual({
      particleCount: 8,
      backend: 'gpu',
    })
  })
})
