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

// Tuned down slightly from the original 30 now that the rest of the
// force system reads gentler — Shockwave should still clearly be the
// biggest, punchiest burst of the six, just not so dominant it makes
// every other interaction feel timid by comparison. A shorter duration
// keeps it reading as a snappy pulse rather than a lingering push.
const DEFAULT_STRENGTH = 24
const DEFAULT_DURATION_SECONDS = 0.5
const DEFAULT_SOFTENING = 0.4

/** Current pulse state, as read by a GPU-backed simulation building shader
 * uniforms — see `ShockwaveForce.describeForGpu`. `origin`/`remainingFraction`
 * are meaningless when `active` is false; always present (rather than
 * optional) so the shader-uniform-building code never has to branch on
 * their presence, only on `active`. */
export interface ShockwaveGpuState {
  active: boolean
  origin: Vector3Tuple
  remainingFraction: number
  strength: number
  softening: number
}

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

  /** Advances the decay clock by `dt` and clears `origin` once the pulse's
   * duration has elapsed. Shared by `apply()` (CPU: advance, then push
   * particles in the same call) and `describeForGpu()` (GPU: advance,
   * then hand off the resulting state as uniforms instead of pushing
   * anything directly) — exactly one of those two ever runs per engine
   * step for a given instance, so the clock never double-advances. */
  private advance(dt: number): void {
    if (!this.origin) return
    this.elapsedSincePulse += dt
    if (this.elapsedSincePulse >= this.durationSeconds) {
      this.origin = null
    }
  }

  /** GPU-backed simulations can't call `apply()` — it mutates CPU-resident
   * typed arrays directly — so this is the equivalent read for building
   * shader uniforms: advances the same clock `apply()` would, then
   * returns the current pulse state. */
  describeForGpu(dt: number): ShockwaveGpuState {
    this.advance(dt)
    if (!this.origin) {
      return {
        active: false,
        origin: [0, 0, 0],
        remainingFraction: 0,
        strength: this.strength,
        softening: this.softening,
      }
    }
    const remainingFraction = 1 - this.elapsedSincePulse / this.durationSeconds
    return {
      active: true,
      origin: this.origin,
      remainingFraction,
      strength: this.strength,
      softening: this.softening,
    }
  }

  apply(buffers: ParticleBuffers, dt: number): void {
    this.advance(dt)
    if (!this.origin) return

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
