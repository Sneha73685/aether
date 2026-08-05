import type { Vector3Tuple } from '../../core/math/Vector3'
import { FINGER_JOINTS, isFingerExtended } from './geometry'

/** All four non-thumb fingers extended. */
export function detectOpenHand(positions: readonly Vector3Tuple[]): boolean {
  return Object.values(FINGER_JOINTS).every(({ pip, tip }) => isFingerExtended(positions, pip, tip))
}
