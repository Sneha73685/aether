/** The slice of `THREE.WebGLRenderer` capability detection actually reads —
 * a minimal structural type, not the full renderer class, so this stays
 * trivial to unit test with a fake object instead of a real WebGL context. */
export interface CapabilityProbeRenderer {
  readonly capabilities: { readonly maxVertexTextures: number }
  readonly extensions: { has(name: string): boolean }
}

/**
 * Whether this renderer can plausibly run the GPU particle backend.
 * `GPUComputationRenderer.init()` (see `GpuParticleSimulation`) already
 * checks `maxVertexTextures` itself, but does *not* check for a
 * float-renderable color buffer — a real, GPU-dependent gap: without
 * `EXT_color_buffer_float`, rendering into the float `WebGLRenderTarget`s
 * the compute pass depends on silently produces garbage or a WebGL error
 * on some hardware instead of a clean failure. Checking both here, before
 * ever constructing a `GPUComputationRenderer`, is what lets
 * `createParticleSimulation` fall back to CPU *before* wasting a failed
 * GPU init attempt — graceful, not just caught.
 */
export function detectGpuComputeSupport(renderer: CapabilityProbeRenderer): boolean {
  return (
    renderer.capabilities.maxVertexTextures > 0 && renderer.extensions.has('EXT_color_buffer_float')
  )
}
