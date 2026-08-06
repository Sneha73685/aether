import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { ParticleBuffers } from '../ParticleBuffers'

export interface AttractorForceConfig {
  /** Holds the current world-space attraction target, or null when
   * there's nothing to attract to. Generic on purpose — this force has
   * no idea what produces the target (a tracked hand, a mouse cursor, a
   * future eye-gaze point); it only ever reads a point. This is the seam
   * that keeps the simulation ignorant of MediaPipe entirely. */
  targetRef: ReadableRef<Vector3Tuple | null>
  /** Spring constant: larger pulls harder and settles faster. */
  strength?: number
  /** Damping ratio. 1 = critically damped (no overshoot); less than 1
   * lets the spring visibly overshoot and settle back, which is what
   * reads as "alive" rather than mechanically snapping onto the target.
   * Defaults to a clearly (but not wildly) underdamped ~0.6 — around a
   * 9-10% overshoot of a sudden step, settling within a couple of
   * seconds — since the simulation's own DragForce also bleeds off
   * energy alongside this force's damping term. */
  damping?: number
  /** Gaussian falloff scale (world units): influence is strongest for
   * particles near the target and fades continuously with distance —
   * never a hard cutoff, so there's no boundary where particles switch
   * from "pulled" to "ignored." Without this, the spring's own force
   * (proportional to distance) actually grows *without bound* the
   * farther a particle already is, so distant particles get yanked
   * hardest and the entire cloud rushes to one point in lockstep — the
   * opposite of "nearby particles react strongly, distant particles only
   * slightly." Multiplying by a Gaussian centered on the target converts
   * that into a genuinely local field: particles within roughly one
   * `radius` of the target feel most of the pull, particles several
   * radii out feel only a faint trace of it, matching how RepelForce and
   * ShockwaveForce already fall off with distance (inverse-square)
   * rather than growing with it. */
  radius?: number
}

const DEFAULT_STRENGTH = 6
const DEFAULT_DAMPING = 0.6
const DEFAULT_RADIUS = 3

export class AttractorForce implements Force<ParticleBuffers> {
  readonly id = 'attractor'
  enabled = true
  strength: number
  damping: number
  radius: number
  private readonly targetRef: ReadableRef<Vector3Tuple | null>

  constructor(config: AttractorForceConfig) {
    this.targetRef = config.targetRef
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.damping = config.damping ?? DEFAULT_DAMPING
    this.radius = config.radius ?? DEFAULT_RADIUS
  }

  /** Current target, or null when there's nothing to attract to. Exposed
   * read-only so a GPU-backed simulation (which can't call `apply()` —
   * that mutates CPU-resident typed arrays) can still read this force's
   * live tunable state to build shader uniforms each step. */
  get target(): Vector3Tuple | null {
    return this.targetRef.current
  }

  apply(buffers: ParticleBuffers, _dt: number): void {
    const target = this.targetRef.current
    if (!target) return

    const [tx, ty, tz] = target
    const dampingCoefficient = 2 * Math.sqrt(this.strength) * this.damping
    const twiceRadiusSquared = 2 * this.radius * this.radius

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const dx = tx - buffers.positions[offset]
      const dy = ty - buffers.positions[offset + 1]
      const dz = tz - buffers.positions[offset + 2]
      const distanceSquared = dx * dx + dy * dy + dz * dz
      const envelope = Math.exp(-distanceSquared / twiceRadiusSquared)

      buffers.accelerations[offset] +=
        (dx * this.strength - buffers.velocities[offset] * dampingCoefficient) * envelope
      buffers.accelerations[offset + 1] +=
        (dy * this.strength - buffers.velocities[offset + 1] * dampingCoefficient) * envelope
      buffers.accelerations[offset + 2] +=
        (dz * this.strength - buffers.velocities[offset + 2] * dampingCoefficient) * envelope
    }
  }
}
