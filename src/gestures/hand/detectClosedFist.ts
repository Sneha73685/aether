import type { Vector3Tuple } from '../../core/math/Vector3'
import { FINGER_JOINTS, isFingerExtended } from './geometry'

/** All four non-thumb fingers curled — the exact opposite test of
 * detectOpenHand, not merely "not open" (a hand mid-transition between
 * poses should classify as neither). */
export function detectClosedFist(positions: readonly Vector3Tuple[]): boolean {
  return Object.values(FINGER_JOINTS).every(
    ({ pip, tip }) => !isFingerExtended(positions, pip, tip),
  )
}
