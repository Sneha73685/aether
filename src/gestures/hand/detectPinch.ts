import type { Vector3Tuple } from '../../core/math/Vector3'
import { distance, INDEX_TIP_INDEX, THUMB_TIP_INDEX } from './geometry'

/** Approximate world-space distance below which thumb and index tips
 * count as pinched. Tuned for the existing coordinate-conversion scale
 * (worldHalfExtent=4, see input/hand/coordinateConversion.ts) — a rough,
 * documented estimate rather than an empirically measured value, since
 * this environment has no camera to calibrate against. Expect to retune
 * once this runs against a real hand. */
const DEFAULT_PINCH_DISTANCE_THRESHOLD = 0.6

/** Unlike the other pose classifiers, pinch doesn't care about the other
 * three fingers' state at all — it's purely "are thumb and index tip
 * close together," the standard definition of a pinch regardless of what
 * the rest of the hand is doing. */
export function detectPinch(
  positions: readonly Vector3Tuple[],
  threshold = DEFAULT_PINCH_DISTANCE_THRESHOLD,
): boolean {
  return distance(positions[THUMB_TIP_INDEX], positions[INDEX_TIP_INDEX]) < threshold
}
