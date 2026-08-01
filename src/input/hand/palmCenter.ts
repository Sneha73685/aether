import type { Vector3Tuple } from '../../core/math/Vector3'

/** MediaPipe landmark indices for the wrist and the four metacarpophalangeal
 * (finger-base) joints. Averaging these approximates the palm's center;
 * landmark 0 (the wrist) alone sits at the base of the hand, not its
 * center, which reads as visibly off for a "magnet in the palm" feel. */
const PALM_LANDMARK_INDICES = [0, 5, 9, 13, 17] as const

export function computePalmCenter(landmarks: readonly Vector3Tuple[]): Vector3Tuple {
  let x = 0
  let y = 0
  let z = 0
  for (const index of PALM_LANDMARK_INDICES) {
    const [lx, ly, lz] = landmarks[index]
    x += lx
    y += ly
    z += lz
  }
  const count = PALM_LANDMARK_INDICES.length
  return [x / count, y / count, z / count]
}
