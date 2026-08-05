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
  /** Damping ratio. 1 = critically damped (approaches the target as fast
   * as possible with no overshoot); less than 1 oscillates; more than 1
   * is sluggish. Defaults to 1 deliberately — a naive proportional-only
   * attraction paired with the simulation's own (much weaker, tuned for
   * falling motion) DragForce would be badly underdamped and visibly
   * overshoot/oscillate around the target, which is the opposite of
   * "particles smoothly move toward the palm." Being self-contained
   * means this force's smoothness doesn't depend on what else is
   * configured alongside it. */
  damping?: number
}

export class AttractorForce implements Force<ParticleBuffers> {
  readonly id = 'attractor'
  enabled = true
  strength: number
  damping: number
  private readonly targetRef: ReadableRef<Vector3Tuple | null>

  constructor(config: AttractorForceConfig) {
    this.targetRef = config.targetRef
    this.strength = config.strength ?? 8
    this.damping = config.damping ?? 1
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

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      buffers.accelerations[offset] +=
        (tx - buffers.positions[offset]) * this.strength -
        buffers.velocities[offset] * dampingCoefficient
      buffers.accelerations[offset + 1] +=
        (ty - buffers.positions[offset + 1]) * this.strength -
        buffers.velocities[offset + 1] * dampingCoefficient
      buffers.accelerations[offset + 2] +=
        (tz - buffers.positions[offset + 2]) * this.strength -
        buffers.velocities[offset + 2] * dampingCoefficient
    }
  }
}
