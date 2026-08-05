import type { Vector3Tuple } from '../../core/math/Vector3'

/**
 * Test-only synthetic hand landmark builder (no `describe`/`it` here, so
 * Vitest doesn't pick this up as a test file). Shared across the pose
 * classifier tests rather than duplicated four times — getting 21
 * landmark indices right by hand is exactly the kind of thing that's
 * easy to subtly mismatch on a second and third copy-paste.
 *
 * Produces a hand roughly facing the camera with the wrist at the
 * origin and fingers pointing along +Y by default (all extended);
 * `curl(...)` overrides specific fingertips to sit closer to the wrist
 * than their PIP joint, matching what `isFingerExtended` checks for.
 */

const EXTENDED_TIP_DISTANCE = 1.0
const PIP_DISTANCE = 0.6
const CURLED_TIP_DISTANCE = 0.25

interface FingerColumn {
  x: number
  mcp: number
  pip: number
  tip: number
}

const FINGER_COLUMNS: Record<'index' | 'middle' | 'ring' | 'pinky', FingerColumn> = {
  index: { x: 0.3, mcp: 5, pip: 6, tip: 8 },
  middle: { x: 0.1, mcp: 9, pip: 10, tip: 12 },
  ring: { x: -0.1, mcp: 13, pip: 14, tip: 16 },
  pinky: { x: -0.3, mcp: 17, pip: 18, tip: 20 },
}

export interface HandPoseOptions {
  /** Which non-thumb fingers to render curled instead of extended. */
  curled?: readonly ('index' | 'middle' | 'ring' | 'pinky')[]
  /** Overrides thumb tip (landmark 4) and index tip (landmark 8)
   * distance apart, for pinch tests. */
  thumbIndexDistance?: number
}

export function createHandPositions(options: HandPoseOptions = {}): Vector3Tuple[] {
  const curled = new Set(options.curled ?? [])
  const positions: Vector3Tuple[] = Array.from({ length: 21 }, () => [0, 0, 0])

  positions[0] = [0, 0, 0] // wrist

  for (const [name, column] of Object.entries(FINGER_COLUMNS) as [
    keyof typeof FINGER_COLUMNS,
    FingerColumn,
  ][]) {
    const tipDistance = curled.has(name) ? CURLED_TIP_DISTANCE : EXTENDED_TIP_DISTANCE
    positions[column.mcp] = [column.x, PIP_DISTANCE * 0.6, 0]
    positions[column.pip] = [column.x, PIP_DISTANCE, 0]
    positions[column.tip] = [column.x, tipDistance, 0]
  }

  // Thumb (landmarks 1-4): not part of any pose test except pinch, where
  // only the tip's distance from the index tip matters.
  const indexTip = positions[FINGER_COLUMNS.index.tip]
  const thumbIndexDistance = options.thumbIndexDistance ?? 2 // far apart by default: not pinching
  positions[1] = [0.15, 0.1, 0]
  positions[2] = [0.25, 0.15, 0]
  positions[3] = [0.3, 0.2, 0]
  positions[4] = [indexTip[0] + thumbIndexDistance, indexTip[1], indexTip[2]]

  return positions
}
