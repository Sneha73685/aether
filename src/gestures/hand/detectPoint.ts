import type { Vector3Tuple } from '../../core/math/Vector3'
import { FINGER_JOINTS, isFingerExtended } from './geometry'

/** Index finger extended, the other three curled. Thumb state is
 * unconstrained — a pointing hand's thumb position varies too much
 * between people to be a reliable part of this test. */
export function detectPoint(positions: readonly Vector3Tuple[]): boolean {
  const { index, middle, ring, pinky } = FINGER_JOINTS
  return (
    isFingerExtended(positions, index.pip, index.tip) &&
    !isFingerExtended(positions, middle.pip, middle.tip) &&
    !isFingerExtended(positions, ring.pip, ring.tip) &&
    !isFingerExtended(positions, pinky.pip, pinky.tip)
  )
}
