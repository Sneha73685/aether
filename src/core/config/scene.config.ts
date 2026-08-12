/**
 * Central scene configuration.
 *
 * Kept separate from components so later phases (postprocessing, GPU particle
 * counts, camera rigs for hand-tracking) can tune these values without
 * touching render code.
 */

export const CAMERA_CONFIG = {
  fov: 50,
  near: 0.1,
  far: 100,
  position: [0, 0, 8] as const,
} as const

export const RENDERER_CONFIG = {
  antialias: true,
  /** Capped below the display's native DPR (often 2 on Retina/high-DPI
   * screens) because this scene's cost is fill-rate bound, not compute
   * bound: additive-blended particle point-sprites overdraw heavily, and
   * every overdrawn fragment (plus the bloom pass reading the result)
   * scales with device-pixel count, i.e. with dpr². Measured on M5 GPU
   * backend at 500k particles: dpr 2 -> ~47ms/frame, dpr 1 -> ~21ms/frame,
   * for a simulation step that itself costs ~0.02ms either way — the
   * frame-time cost is almost entirely rendering, not simulation. 1.5
   * keeps most of the sharpness benefit of a high-DPI display while
   * cutting overdrawn pixels by ~44% relative to dpr 2. See
   * docs/benchmarks/README.md.
   */
  maxDpr: 1.5,
  backgroundColor: '#000000',
} as const
