import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { GalaxyBuffers } from '../GalaxyBuffers'

export interface CompressionForceConfig {
  targetRef: ReadableRef<Vector3Tuple | null>
  /** Same soft-cutoff reasoning as `GravityWellForce.radius`. */
  radius?: number
  strength?: number
  damping?: number
}

const DEFAULT_RADIUS = 1.2
const DEFAULT_STRENGTH = 9
const DEFAULT_DAMPING = 0.85
/** Same role as `GrabForce`'s constant of the same name — see there. */
const INNER_RADIUS_FRACTION = 0.5

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Pinch: "compress nearby stars." Same radius-gated spring shape as
 * `GravityWellForce` — the `GrabForce`-vs-`AttractorForce` relationship,
 * reapplied: a narrower radius and much stronger pull so nearby stars
 * visibly clump together, rather than the wide, gentle field distortion
 * `GravityWellForce` produces. That gate-and-tuning difference is the
 * entire distinction between the two, deliberately, the same way
 * `GrabForce`'s own doc comment describes its relationship to
 * `AttractorForce`.
 */
export class CompressionForce implements Force<GalaxyBuffers> {
  readonly id = 'compression'
  enabled = true
  radius: number
  strength: number
  damping: number
  private readonly targetRef: ReadableRef<Vector3Tuple | null>

  constructor(config: CompressionForceConfig) {
    this.targetRef = config.targetRef
    this.radius = config.radius ?? DEFAULT_RADIUS
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.damping = config.damping ?? DEFAULT_DAMPING
  }

  get target(): Vector3Tuple | null {
    return this.targetRef.current
  }

  apply(buffers: GalaxyBuffers, _dt: number): void {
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
