import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { GalaxyBuffers } from '../GalaxyBuffers'

export interface DensityWaveForceConfig {
  /** Push strength at the moment the wave front passes a star. */
  strength?: number
  /** Seconds the pulse decays over after triggering — same role as
   * `ShockwaveForce.durationSeconds`. */
  durationSeconds?: number
  /** World units per second the wave front expands outward. */
  waveSpeed?: number
  /** Half-width (world units) of the Gaussian ring gating which stars
   * currently feel the wave — how "thick" the traveling ripple is. */
  waveWidth?: number
  /** Scales how much the wave lifts stars out of the disk plane (Z),
   * relative to its in-plane push strength. */
  heightBumpScale?: number
}

const DEFAULT_STRENGTH = 6
const DEFAULT_DURATION_SECONDS = 1.4
const DEFAULT_WAVE_SPEED = 3
const DEFAULT_WAVE_WIDTH = 0.4
const DEFAULT_HEIGHT_BUMP_SCALE = 0.4
/** Below this, "push away from the origin" has no defined direction. */
const MIN_DISTANCE = 1e-6
/** Skip a star's contribution once the Gaussian falloff makes it
 * negligible — cheap early-out once the front has moved well past. */
const NEGLIGIBLE_MAGNITUDE = 1e-5

/**
 * Swipe: "create a travelling density wave." Unlike `ShockwaveForce`'s
 * simple radial push (strongest at the origin, monotonically fading with
 * distance), this gates by *proximity to a moving front*: a ring
 * expanding outward from the trigger origin at `waveSpeed`, using the
 * same Gaussian-falloff shape `FocusedForce` already uses for its beam
 * (there: perpendicular distance from a beam axis; here: distance from
 * the current front radius) — so only stars near the front's current
 * position get pushed, not the whole disk at once. Combined with
 * `GalacticRotationForce`'s Z-restoring spring, a passed wave leaves a
 * visible ripple that rises and settles back into the disk plane on its
 * own, with no special-casing needed between the two forces.
 *
 * Event-triggered like `ShockwaveForce`: `trigger()` resets the decay
 * clock at a new origin, safe to call again mid-decay.
 */
export class DensityWaveForce implements Force<GalaxyBuffers> {
  readonly id = 'density-wave'
  enabled = true
  strength: number
  durationSeconds: number
  waveSpeed: number
  waveWidth: number
  heightBumpScale: number

  private origin: Vector3Tuple | null = null
  private elapsedSincePulse = 0

  constructor(config: DensityWaveForceConfig = {}) {
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.durationSeconds = config.durationSeconds ?? DEFAULT_DURATION_SECONDS
    this.waveSpeed = config.waveSpeed ?? DEFAULT_WAVE_SPEED
    this.waveWidth = config.waveWidth ?? DEFAULT_WAVE_WIDTH
    this.heightBumpScale = config.heightBumpScale ?? DEFAULT_HEIGHT_BUMP_SCALE
  }

  /** Fires a new wave centered at `origin` (only the X/Y components are
   * used — the wave propagates in the disk plane), resetting the decay
   * clock. Safe to call again mid-decay. */
  trigger(origin: Vector3Tuple): void {
    this.origin = origin
    this.elapsedSincePulse = 0
  }

  /** True while a wave is still traveling. Exposed for tests/debug —
   * `apply()` already no-ops correctly without a caller checking this. */
  get isActive(): boolean {
    return this.origin !== null
  }

  apply(buffers: GalaxyBuffers, dt: number): void {
    if (!this.origin) return

    this.elapsedSincePulse += dt
    if (this.elapsedSincePulse >= this.durationSeconds) {
      this.origin = null
      return
    }

    const remainingFraction = 1 - this.elapsedSincePulse / this.durationSeconds
    const frontRadius = this.waveSpeed * this.elapsedSincePulse
    const [ox, oy] = this.origin
    const twiceWidthSquared = 2 * this.waveWidth * this.waveWidth

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const dx = buffers.positions[offset] - ox
      const dy = buffers.positions[offset + 1] - oy
      const distanceFromOrigin = Math.hypot(dx, dy)

      const frontDistance = distanceFromOrigin - frontRadius
      const falloff = Math.exp(-(frontDistance * frontDistance) / twiceWidthSquared)
      const magnitude = this.strength * remainingFraction * falloff
      if (magnitude < NEGLIGIBLE_MAGNITUDE) continue

      if (distanceFromOrigin > MIN_DISTANCE) {
        buffers.accelerations[offset] += (dx / distanceFromOrigin) * magnitude
        buffers.accelerations[offset + 1] += (dy / distanceFromOrigin) * magnitude
      }
      buffers.accelerations[offset + 2] += magnitude * this.heightBumpScale
    }
  }
}
