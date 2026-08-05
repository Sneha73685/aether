import { describe, expect, it, vi, afterEach } from 'vitest'
import type { WebGLRenderer } from 'three'
import { createParticleSimulation } from './createParticleSimulation'

interface FakeRendererOptions {
  supported?: boolean
  throwsOnRender?: boolean
}

function fakeWebGLRenderer(options: FakeRendererOptions = {}): WebGLRenderer {
  const supported = options.supported ?? true
  const throwsOnRender = options.throwsOnRender ?? false
  return {
    capabilities: { maxVertexTextures: supported ? 16 : 0 },
    extensions: { has: () => supported },
    xr: { enabled: false },
    shadowMap: { autoUpdate: false },
    getRenderTarget: () => null,
    setRenderTarget: vi.fn(),
    render: throwsOnRender
      ? vi.fn(() => {
          throw new Error('simulated GPU render failure')
        })
      : vi.fn(),
  } as unknown as WebGLRenderer
}

describe('createParticleSimulation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it("backend: 'cpu' always returns CPU, even on GPU-capable hardware", () => {
    const result = createParticleSimulation({
      backend: 'cpu',
      renderer: fakeWebGLRenderer({ supported: true }),
      config: { count: 16 },
    })
    expect(result.kind).toBe('cpu')
  })

  it("backend: 'gpu' returns GPU when the renderer supports it and init succeeds", () => {
    const result = createParticleSimulation({
      backend: 'gpu',
      renderer: fakeWebGLRenderer({ supported: true }),
      config: { count: 16 },
    })
    expect(result.kind).toBe('gpu')
  })

  it("backend: 'gpu' falls back to CPU (with a warning) when the renderer lacks GPU compute support", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const result = createParticleSimulation({
      backend: 'gpu',
      renderer: fakeWebGLRenderer({ supported: false }),
      config: { count: 16 },
    })
    expect(result.kind).toBe('cpu')
    expect(warn).toHaveBeenCalled()
  })

  it("backend: 'gpu' falls back to CPU (with a warning) when GPU init throws despite passing the capability probe", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const result = createParticleSimulation({
      backend: 'gpu',
      renderer: fakeWebGLRenderer({ supported: true, throwsOnRender: true }),
      config: { count: 16 },
    })
    expect(result.kind).toBe('cpu')
    expect(warn).toHaveBeenCalled()
  })

  it("backend: 'auto' returns GPU when available", () => {
    const result = createParticleSimulation({
      backend: 'auto',
      renderer: fakeWebGLRenderer({ supported: true }),
      config: { count: 16 },
    })
    expect(result.kind).toBe('gpu')
  })

  it("backend: 'auto' falls back to CPU silently (no warning) when GPU is unavailable", () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const result = createParticleSimulation({
      backend: 'auto',
      renderer: fakeWebGLRenderer({ supported: false }),
      config: { count: 16 },
    })
    expect(result.kind).toBe('cpu')
    expect(warn).not.toHaveBeenCalled()
  })

  it('the CPU fallback is a fully usable ParticleSimulation, not a stub', () => {
    const result = createParticleSimulation({
      backend: 'auto',
      renderer: fakeWebGLRenderer({ supported: false }),
      config: { count: 5 },
    })
    result.sim.init()
    expect(result.sim.getDebugSummary()).toMatchObject({ particleCount: 5, backend: 'cpu' })
  })
})
