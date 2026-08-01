import type { Vector3Tuple } from '../../core/math/Vector3'

/**
 * Low-pass filter for noisy per-frame 3D points. ML landmark detectors
 * (MediaPipe Hands today; pose/face/eye tracking later) produce visibly
 * jittery output frame-to-frame even when the tracked point is actually
 * still — smoothing trades a small amount of latency for motion that
 * reads as deliberate rather than noisy. Shared here rather than
 * duplicated per-provider since every tracking source has this problem.
 */
export class ExponentialMovingAverageVector3 {
  private smoothed: Vector3Tuple | null = null
  private readonly smoothingFactor: number

  /** @param smoothingFactor 0..1. Higher = more responsive/less smoothing,
   * lower = smoother/more lag. 1 disables smoothing entirely. */
  constructor(smoothingFactor: number) {
    this.smoothingFactor = smoothingFactor
  }

  next(value: Vector3Tuple): Vector3Tuple {
    if (!this.smoothed) {
      this.smoothed = value
      return value
    }
    const [sx, sy, sz] = this.smoothed
    const [x, y, z] = value
    this.smoothed = [
      sx + (x - sx) * this.smoothingFactor,
      sy + (y - sy) * this.smoothingFactor,
      sz + (z - sz) * this.smoothingFactor,
    ]
    return this.smoothed
  }

  reset(): void {
    this.smoothed = null
  }
}
