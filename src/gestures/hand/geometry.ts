import type { Vector3Tuple } from '../../core/math/Vector3'

const WRIST_INDEX = 0

/** A finger is "extended" if its fingertip sits further from the wrist
 * than its PIP joint does — a curled finger folds the tip back toward
 * the wrist, past the joint. Deliberately a distance comparison, not a
 * true joint-angle computation: cheap, and accurate enough for a hand
 * roughly facing the camera, which is the common case for this
 * interaction volume. Less reliable at extreme hand rotations relative
 * to the camera — a known, documented simplification, not an oversight. */
const EXTENSION_MARGIN = 1.1

export function distance(a: Vector3Tuple, b: Vector3Tuple): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

export function isFingerExtended(
  positions: readonly Vector3Tuple[],
  pipIndex: number,
  tipIndex: number,
): boolean {
  const wrist = positions[WRIST_INDEX]
  const pipDistance = distance(positions[pipIndex], wrist)
  const tipDistance = distance(positions[tipIndex], wrist)
  return tipDistance > pipDistance * EXTENSION_MARGIN
}

/** MediaPipe's landmark indices for each non-thumb finger's PIP joint and
 * fingertip. The thumb is excluded — it doesn't curl the same way the
 * other four do, and none of the pose classifiers built on this need a
 * thumb-extension signal (pinch reads the thumb tip's position directly
 * instead, see `detectPinch.ts`). */
export const FINGER_JOINTS = {
  index: { pip: 6, tip: 8 },
  middle: { pip: 10, tip: 12 },
  ring: { pip: 14, tip: 16 },
  pinky: { pip: 18, tip: 20 },
} as const

export const THUMB_TIP_INDEX = 4
export const INDEX_TIP_INDEX = 8
export const INDEX_PIP_INDEX = 6
