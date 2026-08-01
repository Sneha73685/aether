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
  /** Capped to 2 to avoid destroying frame time on high-DPI displays. */
  maxDpr: 2,
  backgroundColor: '#000000',
} as const
