import { describe, expect, it } from 'vitest'
import { detectGpuComputeSupport, type CapabilityProbeRenderer } from './GpuCapabilities'

function fakeRenderer(overrides: {
  maxVertexTextures?: number
  hasFloatColorBuffer?: boolean
}): CapabilityProbeRenderer {
  const maxVertexTextures = overrides.maxVertexTextures ?? 16
  const hasFloatColorBuffer = overrides.hasFloatColorBuffer ?? true
  return {
    capabilities: { maxVertexTextures },
    extensions: { has: (name) => name === 'EXT_color_buffer_float' && hasFloatColorBuffer },
  }
}

describe('detectGpuComputeSupport', () => {
  it('returns true when both vertex-texture-fetch and float color buffers are supported', () => {
    expect(detectGpuComputeSupport(fakeRenderer({}))).toBe(true)
  })

  it('returns false when the renderer has no vertex-shader texture support', () => {
    expect(detectGpuComputeSupport(fakeRenderer({ maxVertexTextures: 0 }))).toBe(false)
  })

  it('returns false when EXT_color_buffer_float is unavailable, even with vertex textures', () => {
    expect(detectGpuComputeSupport(fakeRenderer({ hasFloatColorBuffer: false }))).toBe(false)
  })
})
