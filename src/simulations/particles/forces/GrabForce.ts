import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { ParticleBuffers } from '../ParticleBuffers'

export interface GrabForceConfig {
  targetRef: ReadableRef<Vector3Tuple | null>
  /** Particles farther than this from the target feel nothing at all —
   * unlike AttractorForce's Gaussian-falloff field (which reaches, ever
   * more faintly, across the whole cloud), a grab should only affect
   * what's within reach, the way closing your hand around something only
   * catches what's actually inside it. The cutoff itself is soft (see
   * `apply()`), not a wall — this is a genuine outer bound on *reach*,
   * not a step discontinuity in *strength*. */
  radius?: number
  /** Spring constant within the radius. Tuned well above AttractorForce's
   * default so captured particles snap to the hand quickly rather than
   * drifting in gradually. */
  strength?: number
  /** Same near-critically-damped reasoning as AttractorForce, just closer
   * to 1: a grabbed particle should settle onto the hand's position
   * quickly, with only a faint bounce, not the more pronounced overshoot
   * that reads right for the ambient Attract field. */
  damping?: number
}

const DEFAULT_RADIUS = 2.2
const DEFAULT_STRENGTH = 14
const DEFAULT_DAMPING = 0.9
/** Fraction of `radius` within which a captured particle feels full
 * strength — beyond it, strength ramps smoothly down to zero at the
 * radius boundary itself. Without this, every particle inside the radius
 * pulls at full strength right up until the boundary, where it switches
 * off entirely — a particle drifting across that line visibly snaps
 * between "grabbed" and "not," the "all-or-nothing" edge this softens. */
const INNER_RADIUS_FRACTION = 0.5

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * A short-range, strong spring — the same physics shape as
 * AttractorForce, gated by a radius cutoff and softened to zero over the
 * radius's outer half. That gate is the entire difference and the entire
 * point: Attract's Gaussian field reaches the whole particle cloud
 * (faintly, at range); Grab only affects particles already close enough
 * to plausibly be "in the hand," so it reads as picking up a handful
 * rather than commanding the whole scene.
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
    this.radius = config.radius ?? DEFAULT_RADIUS
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.damping = config.damping ?? DEFAULT_DAMPING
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
    const innerRadius = this.radius * INNER_RADIUS_FRACTION
    const dampingCoefficient = 2 * Math.sqrt(this.strength) * this.damping

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const dx = tx - buffers.positions[offset]
      const dy = ty - buffers.positions[offset + 1]
      const dz = tz - buffers.positions[offset + 2]
      const squaredDistance = dx * dx + dy * dy + dz * dz
      if (squaredDistance > radiusSquared) continue

      const distance = Math.sqrt(squaredDistance)
      const envelope = 1 - smoothstep(innerRadius, this.radius, distance)

      buffers.accelerations[offset] +=
        (dx * this.strength - buffers.velocities[offset] * dampingCoefficient) * envelope
      buffers.accelerations[offset + 1] +=
        (dy * this.strength - buffers.velocities[offset + 1] * dampingCoefficient) * envelope
      buffers.accelerations[offset + 2] +=
        (dz * this.strength - buffers.velocities[offset + 2] * dampingCoefficient) * envelope
    }
  }
}
