/**
 * `GPUComputationRenderer` (three.js's GPGPU ping-pong utility, see
 * `GpuParticleSimulation`) requires **square** compute textures. This is
 * the one formula that turns a particle count into a texture side length —
 * shared by `GpuParticleSimulation` (which allocates the textures) and
 * `GpuParticleRenderer` (which builds a `reference` UV attribute pointing
 * into them), so the two can never drift into disagreement about layout.
 *
 * `size * size` is always >= `count`; the extra texels beyond `count` are
 * harmless padding (never drawn, but still computed each step — a minor,
 * documented inefficiency, not a correctness issue).
 */
export function computeTextureSize(count: number): number {
  return Math.max(1, Math.ceil(Math.sqrt(count)))
}
