import type { Vector3Tuple } from '../../core/math/Vector3'

export type Handedness = 'left' | 'right' | 'unknown'

export interface HandLandmark {
  readonly position: Vector3Tuple
}

/**
 * The stable data contract for "a tracked hand," regardless of what
 * produced it. Any future hand-tracking provider (a different ML model,
 * a depth camera, a WebXR hand-input API) must produce this same shape —
 * that's what lets it replace MediaPipeHandsProvider without the
 * interaction layer or renderer changing.
 */
export interface HandFrame {
  readonly isVisible: boolean
  /** 0..1, from the provider's own detection confidence. */
  readonly confidence: number
  readonly handedness: Handedness
  /** Palm center, in Aether world space. */
  readonly position: Vector3Tuple
  /** World units per second, in Aether world space. */
  readonly velocity: Vector3Tuple
  /** 21 entries when visible (MediaPipe's hand topology), empty when not. */
  readonly landmarks: readonly HandLandmark[]
  readonly timestampMs: number
}

export const EMPTY_HAND_FRAME: HandFrame = {
  isVisible: false,
  confidence: 0,
  handedness: 'unknown',
  position: [0, 0, 0],
  velocity: [0, 0, 0],
  landmarks: [],
  timestampMs: 0,
}
