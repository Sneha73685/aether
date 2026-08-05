import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { ParticleBuffers } from '../ParticleBuffers'

export interface GrabForceConfig {
  targetRef: ReadableRef<Vector3Tuple | null>
  /** Particles farther than this from the target feel nothing at all —
   * unlike AttractorForce's deliberately unbounded spring (which pulls
   * the whole cloud), a grab should only affect what's within reach,
   * the way closing your hand around something only catches what's
   * actually inside it. */
  radius?: number
  /** Spring constant within the radius. Tuned well above AttractorForce's
   * default so captured particles snap to the hand quickly rather than
   * drifting in gradually. */
  strength?: number
  /** Same critically-damped-by-default reasoning as AttractorForce: a
   * grabbed particle should settle onto the hand's position, not
   * oscillate around it. */
  damping?: number
}

/**
 * A short-range, strong, critically-damped spring — the same physics
 * shape as AttractorForce, gated by a hard radius cutoff. That gate is
 * the entire difference and the entire point: Attract pulls the whole
 * particle cloud toward the hand; Grab only affects particles already
 * close enough to plausibly be "in the hand," so it reads as picking up
 * a handful rather than commanding the whole scene.
 */
export class GrabForce implements Force<ParticleBuffers> {
  readonly id = 'grab'
  enabled = true
  radius: number
  strength: number
  damping: number
  private readonly targetRef: ReadableRef<Vector3Tuple | null>

  constructor(config: GrabForceConfig) {
    this.targetRef = config.targetRef
    this.radius = config.radius ?? 2
    this.strength = config.strength ?? 20
    this.damping = config.damping ?? 1
  }

  /** See AttractorForce.target for why this exists. */
  get target(): Vector3Tuple | null {
    return this.targetRef.current
  }

  apply(buffers: ParticleBuffers, _dt: number): void {
    const target = this.targetRef.current
    if (!target) return

    const [tx, ty, tz] = target
    const radiusSquared = this.radius * this.radius
    const dampingCoefficient = 2 * Math.sqrt(this.strength) * this.damping

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const dx = tx - buffers.positions[offset]
      const dy = ty - buffers.positions[offset + 1]
      const dz = tz - buffers.positions[offset + 2]
      if (dx * dx + dy * dy + dz * dz > radiusSquared) continue

      buffers.accelerations[offset] +=
        dx * this.strength - buffers.velocities[offset] * dampingCoefficient
      buffers.accelerations[offset + 1] +=
        dy * this.strength - buffers.velocities[offset + 1] * dampingCoefficient
      buffers.accelerations[offset + 2] +=
        dz * this.strength - buffers.velocities[offset + 2] * dampingCoefficient
    }
  }
}
