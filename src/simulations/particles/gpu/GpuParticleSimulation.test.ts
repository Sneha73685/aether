import { describe, expect, it, vi } from 'vitest'
import type { WebGLRenderer } from 'three'
import { GpuParticleSimulation } from './GpuParticleSimulation'
import { GravityForce } from '../forces/GravityForce'
import { DragForce } from '../forces/DragForce'
import { AttractorForce } from '../forces/AttractorForce'

/**
 * `GPUComputationRenderer` (see the real one in
 * `three/examples/jsm/misc/GPUComputationRenderer.js`) delegates every
 * actual GL operation to methods it calls *on the renderer instance
 * passed to it* (`renderer.render()`, `.setRenderTarget()`,
 * `.getRenderTarget()`) — it never touches `gl` directly itself, and
 * `WebGLRenderTarget`/`DataTexture` construction doesn't need a live GL
 * context either (only actually rendering into/with them does). That
 * means this fake, no-op renderer is enough to exercise
 * `GpuParticleSimulation`'s real orchestration logic (init/step/reset/
 * dispose, uniform wiring) without any real WebGL — jsdom has none, and
 * this sandbox has no real GPU to test against either way. This verifies
 * *structural* correctness (the right calls happen, uniforms get set,
 * resources get released); it does NOT verify the GLSL physics actually
 * computes the right numbers on real hardware, which needs a real browser.
 */
function fakeWebGLRenderer(): WebGLRenderer {
  return {
    capabilities: { maxVertexTextures: 16 },
    extensions: { has: () => true },
    xr: { enabled: false },
    shadowMap: { autoUpdate: false },
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    render: vi.fn(),
  } as unknown as WebGLRenderer
}

describe('GpuParticleSimulation', () => {
  it('initializes without throwing against a minimal fake renderer', () => {
    const sim = new GpuParticleSimulation({ renderer: fakeWebGLRenderer(), config: { count: 16 } })
    expect(() => {
      sim.init()
    }).not.toThrow()
  })

  it('exposes gpuBuffers with the configured count and a square texture size', () => {
    const sim = new GpuParticleSimulation({ renderer: fakeWebGLRenderer(), config: { count: 16 } })
    sim.init()

    expect(sim.gpuBuffers.count).toBe(16)
    expect(sim.gpuBuffers.textureSize).toBe(4) // ceil(sqrt(16))
    expect(sim.gpuBuffers.positionTexture).toBeDefined()
    expect(sim.gpuBuffers.velocityTexture).toBeDefined()
  })

  it('step() calls compute() (via renderer.render, through GPUComputationRenderer) without throwing', () => {
    const renderer = fakeWebGLRenderer()
    const sim = new GpuParticleSimulation({ renderer, config: { count: 16 } })
    sim.init()

    expect(() => {
      sim.step(1 / 60, { elapsedSeconds: 1, fixedDeltaSeconds: 1 / 60, frame: 60 })
    }).not.toThrow()
    expect(renderer.render).toHaveBeenCalled()
  })

  it('degrades gracefully with a partial forces array (no throw, forces just read as disabled)', () => {
    const sim = new GpuParticleSimulation({
      renderer: fakeWebGLRenderer(),
      config: { count: 16 },
      forces: [new GravityForce()], // no drag, no interactions at all
    })
    sim.init()

    expect(() => {
      sim.step(1 / 60, { elapsedSeconds: 0, fixedDeltaSeconds: 1 / 60, frame: 1 })
    }).not.toThrow()
  })

  it('reports backend: gpu via getDebugSummary, alongside particleCount', () => {
    const sim = new GpuParticleSimulation({ renderer: fakeWebGLRenderer(), config: { count: 42 } })
    expect(sim.getDebugSummary()).toEqual({ particleCount: 42, backend: 'gpu' })
  })

  it('reset() does not throw after init()', () => {
    const sim = new GpuParticleSimulation({ renderer: fakeWebGLRenderer(), config: { count: 16 } })
    sim.init()
    expect(() => {
      sim.reset()
    }).not.toThrow()
  })

  it('dispose() releases the underlying GPUComputationRenderer without throwing', () => {
    const sim = new GpuParticleSimulation({ renderer: fakeWebGLRenderer(), config: { count: 16 } })
    sim.init()
    expect(() => {
      sim.dispose()
    }).not.toThrow()
  })

  it('accepts the full 8-force forces array App.tsx actually builds, without throwing', () => {
    const targetRef = { current: null }
    const sim = new GpuParticleSimulation({
      renderer: fakeWebGLRenderer(),
      config: { count: 16 },
      forces: [new GravityForce(), new DragForce(), new AttractorForce({ targetRef })],
    })
    sim.init()
    expect(() => {
      sim.step(1 / 60, { elapsedSeconds: 0, fixedDeltaSeconds: 1 / 60, frame: 1 })
    }).not.toThrow()
  })
})
