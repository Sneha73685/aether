import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ParticleBuffers } from '../ParticleBuffers'

export interface ShockwaveForceConfig {
  /** Push strength at the moment of triggering, at unit distance. */
  strength?: number
  /** Seconds the pulse's push decays over after triggering, linearly to
   * zero. After this, apply() is a no-op until triggered again. */
  durationSeconds?: number
  /** Same role as RepelForce's softening: bounds the peak push near the
   * pulse's origin. */
  softening?: number
}

const DEFAULT_STRENGTH = 30
const DEFAULT_DURATION_SECONDS = 0.6
const DEFAULT_SOFTENING = 0.3

/**
 * Unlike every other force in this codebase, Shockwave isn't driven by a
 * continuously-read target — it's an *event*. A swipe is a momentary
 * motion, not a held pose, so its effect should be a one-shot pulse that
 * fires and fades, not a field that persists for as long as some
 * position ref happens to be non-null. `trigger()` is the seam that
 * models that: called once per detected swipe (see
 * `interactions/particles/ShockwaveInteraction.ts`), it resets the decay
 * clock at a given origin; `apply()` spends down from there every step
 * until the pulse's duration elapses, independent of whether anything is
 * still "targeting" this force.
 *
 * Push magnitude uses the same inverse-square shape as RepelForce
 * (strongest close to the origin, falling off with distance), scaled by
 * how much of the pulse's duration remains — a linear decay from full
 * strength to zero, not a instant cutoff, so the shockwave reads as
 * fading rather than switching off.
 */
export class ShockwaveForce implements Force<ParticleBuffers> {
  readonly id = 'shockwave'
  enabled = true
  strength: number
  durationSeconds: number
  softening: number

  private origin: Vector3Tuple | null = null
  private elapsedSincePulse = 0

  constructor(config: ShockwaveForceConfig = {}) {
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.durationSeconds = config.durationSeconds ?? DEFAULT_DURATION_SECONDS
    this.softening = config.softening ?? DEFAULT_SOFTENING
  }

  /** Fires a new pulse centered at `origin`, resetting the decay clock —
   * safe to call again mid-decay, which simply restarts the pulse from
   * full strength at the new origin. */
  trigger(origin: Vector3Tuple): void {
    this.origin = origin
    this.elapsedSincePulse = 0
  }

  /** True while a pulse is still decaying. Exposed mainly for tests and
   * debug introspection — apply() already no-ops correctly without a
   * caller ever checking this. */
  get isActive(): boolean {
    return this.origin !== null
  }

  apply(buffers: ParticleBuffers, dt: number): void {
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
