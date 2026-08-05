import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { ParticleBuffers } from '../ParticleBuffers'

export interface RepelForceConfig {
  /** Same target-source seam as AttractorForce: this force only reads a
   * point, with no idea what produces it. */
  targetRef: ReadableRef<Vector3Tuple | null>
  /** Push strength at unit distance. Larger pushes harder. */
  strength?: number
  /** Added to squared distance before dividing, in world-units². Without
   * it, a particle passing extremely close to the target would get a
   * force approaching infinity — this caps the peak push to something
   * finite and keeps the simulation numerically stable. */
  softening?: number
}

/**
 * Inverse-square repulsion: push strongest close to the target, falling
 * off with distance — unlike AttractorForce's spring (which gets
 * *stronger* with distance, correct for "always settle at this point"),
 * repulsion should feel strongest right at the source and fade out, like
 * an explosion or a magnet's near field. A sign-flipped copy of the
 * spring formula would push harder the *farther* away a particle already
 * is, which reads backwards for "particles move away from the hand."
 *
 * Deliberately has no damping term (unlike AttractorForce). Damping
 * there exists to prevent oscillation around a settle point; repulsion
 * has no settle point to oscillate around, so the simulation's existing
 * DragForce is sufficient to keep things from accelerating forever.
 */
export class RepelForce implements Force<ParticleBuffers> {
  readonly id = 'repel'
  enabled = true
  strength: number
  softening: number
  private readonly targetRef: ReadableRef<Vector3Tuple | null>

  constructor(config: RepelForceConfig) {
    this.targetRef = config.targetRef
    this.strength = config.strength ?? 6
    this.softening = config.softening ?? 0.3
  }

  /** See AttractorForce.target for why this exists. */
  get target(): Vector3Tuple | null {
    return this.targetRef.current
  }

  apply(buffers: ParticleBuffers, _dt: number): void {
    const target = this.targetRef.current
    if (!target) return

    const [tx, ty, tz] = target

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const dx = buffers.positions[offset] - tx
      const dy = buffers.positions[offset + 1] - ty
      const dz = buffers.positions[offset + 2] - tz
      const squaredDistance = dx * dx + dy * dy + dz * dz + this.softening
      const magnitude = this.strength / squaredDistance
      const distance = Math.sqrt(squaredDistance)

      buffers.accelerations[offset] += (dx / distance) * magnitude
      buffers.accelerations[offset + 1] += (dy / distance) * magnitude
      buffers.accelerations[offset + 2] += (dz / distance) * magnitude
    }
  }
}
