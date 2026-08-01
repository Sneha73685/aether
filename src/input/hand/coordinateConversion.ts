import type { Vector3Tuple } from '../../core/math/Vector3'

export interface CoordinateConversionConfig {
  /** A front-facing webcam feed is conventionally shown mirrored, like a
   * real mirror, so a hand moving right on screen should move right in
   * the scene. Set false for a rear-facing camera or if landmarks should
   * map literally. */
  readonly mirrorX: boolean
  /** World-space half-extent the normalized [0, 1] input maps onto, on
   * both X and Y — defines the size of the interaction volume. */
  readonly worldHalfExtent: number
  /** World-space Y of the interaction volume's vertical center. */
  readonly worldCenterY: number
  /** World-space Z the palm maps to when MediaPipe's relative z is 0
   * (roughly "at the wrist's depth"). */
  readonly worldCenterZ: number
  /** World units per unit of MediaPipe's normalized z. MediaPipe's z has
   * no stable real-world scale, so this is a deliberate tuning constant
   * (not a physical conversion), chosen so a hand moving through its
   * comfortable range in front of the camera produces noticeable but not
   * extreme scene-depth movement. */
  readonly depthScale: number
}

export const DEFAULT_COORDINATE_CONVERSION_CONFIG: CoordinateConversionConfig = {
  mirrorX: true,
  worldHalfExtent: 4,
  worldCenterY: 1,
  worldCenterZ: 0,
  depthScale: 6,
}

/**
 * Converts a single MediaPipe HandLandmarker landmark into Aether world
 * space.
 *
 * MediaPipe's coordinate space (per the Tasks Vision docs):
 *  - x, y are normalized to [0, 1] relative to the input video frame,
 *    origin at the TOP-LEFT, y increasing DOWNWARD.
 *  - z is depth relative to the wrist landmark, roughly the same scale
 *    as x/y; more negative values are closer to the camera.
 *
 * Conversion, one isolated step at a time so each is auditable:
 *  1. Mirror x (`1 - x`) when `mirrorX` is set (see the config doc).
 *  2. Remap [0, 1] on x to [-worldHalfExtent, worldHalfExtent], centering
 *     the interaction volume on the world X origin.
 *  3. Remap [0, 1] on y the same way, flipping it first (`1 - y`) since
 *     MediaPipe's y grows downward while Three.js world Y grows upward.
 *  4. Offset the Y result by `worldCenterY`, so the interaction volume's
 *     height can be tuned independently of X/Z.
 *  5. Map z via `worldCenterZ - z * depthScale`.
 *
 * This is a linear remap into a configurable interaction volume, not a
 * perspective-accurate unprojection of camera space — a deliberate Phase
 * 3 simplification. Revisit if the tracked hand needs to visually line up
 * with a passthrough camera feed (e.g. an AR-style view).
 */
export function convertLandmarkToWorld(
  landmark: { readonly x: number; readonly y: number; readonly z: number },
  config: CoordinateConversionConfig = DEFAULT_COORDINATE_CONVERSION_CONFIG,
): Vector3Tuple {
  const normalizedX = config.mirrorX ? 1 - landmark.x : landmark.x
  const worldX = (normalizedX - 0.5) * 2 * config.worldHalfExtent
  const worldY = config.worldCenterY + (0.5 - landmark.y) * 2 * config.worldHalfExtent
  const worldZ = config.worldCenterZ - landmark.z * config.depthScale
  return [worldX, worldY, worldZ]
}
