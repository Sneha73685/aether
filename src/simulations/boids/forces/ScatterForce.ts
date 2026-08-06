import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { BoidsBuffers } from '../BoidsBuffers'

export interface ScatterForceConfig {
  /** Push strength at the moment of triggering, at unit distance. */
  strength?: number
  /** Seconds the pulse's push decays over after triggering, linearly to
   * zero. */
  durationSeconds?: number
  /** Same role as particles' `RepelForce.softening`. */
  softening?: number
}

// Weaker than particles' Shockwave (strength 24) — this only needs to
// momentarily break a flock's formation near the swipe origin, not fling
// boids offscreen; FlockingForce and BoundsForce pull the flock back
// together right after the pulse decays.
const DEFAULT_STRENGTH = 14
const DEFAULT_DURATION_SECONDS = 0.5
const DEFAULT_SOFTENING = 0.4

/**
 * Swipe, for the boids module: "break formation." The exact same
 * event-triggered, linearly-decaying inverse-square pulse shape particles'
 * `ShockwaveForce` uses (see there for the full reasoning) — `trigger()`
 * resets the decay clock at an origin, `apply()` spends it down every step
 * until `durationSeconds` elapses, independent of whether anything is
 * still targeting this force.
 */
export class ScatterForce implements Force<BoidsBuffers> {
  readonly id = 'scatter'
  enabled = true
  strength: number
  durationSeconds: number
  softening: number

  private origin: Vector3Tuple | null = null
  private elapsedSincePulse = 0

  constructor(config: ScatterForceConfig = {}) {
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.durationSeconds = config.durationSeconds ?? DEFAULT_DURATION_SECONDS
    this.softening = config.softening ?? DEFAULT_SOFTENING
  }

  /** Fires a new pulse centered at `origin`, resetting the decay clock —
   * safe to call again mid-decay. */
  trigger(origin: Vector3Tuple): void {
    this.origin = origin
    this.elapsedSincePulse = 0
  }

  /** True while a pulse is still decaying. Exposed mainly for tests/debug
   * introspection — `apply()` already no-ops correctly without this. */
  get isActive(): boolean {
    return this.origin !== null
  }

  apply(buffers: BoidsBuffers, dt: number): void {
    if (!this.origin) return
    this.elapsedSincePulse += dt
    if (this.elapsedSincePulse >= this.durationSeconds) {
      this.origin = null
      return
    }

    const remainingFraction = 1 - this.elapsedSincePulse / this.durationSeconds
    const [ox, oy, oz] = this.origin

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const dx = buffers.positions[offset] - ox
      const dy = buffers.positions[offset + 1] - oy
      const dz = buffers.positions[offset + 2] - oz
      const squaredDistance = dx * dx + dy * dy + dz * dz + this.softening
      const distance = Math.sqrt(squaredDistance)
      const magnitude = (this.strength * remainingFraction) / squaredDistance

      buffers.accelerations[offset] += (dx / distance) * magnitude
      buffers.accelerations[offset + 1] += (dy / distance) * magnitude
      buffers.accelerations[offset + 2] += (dz / distance) * magnitude
    }
  }
}
