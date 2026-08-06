import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { GalaxyBuffers } from '../GalaxyBuffers'

export interface GravityWellForceConfig {
  /** Same target-source seam as `AttractorForce`: this force only reads a
   * point, with no idea what produces it. */
  targetRef: ReadableRef<Vector3Tuple | null>
  /** Stars farther than this from the target feel nothing — the cutoff
   * itself is soft (see `apply()`), not a wall. */
  radius?: number
  strength?: number
  damping?: number
}

const DEFAULT_RADIUS = 2.8
const DEFAULT_STRENGTH = 2.5
const DEFAULT_DAMPING = 0.65
/** Same role as `GrabForce`'s constant of the same name — see there. */
const INNER_RADIUS_FRACTION = 0.5

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Open hand: "distort the local gravitational field." The same
 * radius-gated spring shape `GrabForce` already uses (see there for the
 * damping-coefficient derivation and the soft-edge rationale) — reused
 * rather than reinvented, tuned wide and gentle so it reads as bending
 * nearby orbits rather than snapping stars onto the hand the way the
 * tighter `CompressionForce` does.
 */
export class GravityWellForce implements Force<GalaxyBuffers> {
  readonly id = 'gravity-well'
  enabled = true
  radius: number
  strength: number
  damping: number
  private readonly targetRef: ReadableRef<Vector3Tuple | null>

  constructor(config: GravityWellForceConfig) {
    this.targetRef = config.targetRef
    this.radius = config.radius ?? DEFAULT_RADIUS
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.damping = config.damping ?? DEFAULT_DAMPING
  }

  /** Current target, or null when there's nothing to distort toward. */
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
