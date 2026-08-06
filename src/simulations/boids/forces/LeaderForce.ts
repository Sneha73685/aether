import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { BoidsBuffers } from '../BoidsBuffers'

export interface LeaderForceConfig {
  /** Same target-source seam as particles' `AttractorForce`. */
  targetRef: ReadableRef<Vector3Tuple | null>
  /** Spring constant: larger pulls harder and settles faster. */
  strength?: number
  /** Damping ratio — see particles' `AttractorForce.damping` for the full
   * reasoning; the same "clearly but not wildly underdamped" default
   * applies here. */
  damping?: number
  /** Gaussian falloff scale (world units) — see particles'
   * `AttractorForce.radius` for why a Gaussian envelope rather than a hard
   * cutoff. */
  radius?: number
}

// Deliberately gentler than particles' AttractorForce (strength 6,
// radius 3): a followed leader should be one more influence a boid weighs
// alongside FlockingForce's separation/alignment/cohesion, not a command
// that overrides the flock's own local structure the way Attract
// deliberately does for particles. A lower strength and narrower radius
// keep the flock's internal shape visible while it drifts toward and
// loosely orbits the leader, rather than collapsing onto it in lockstep.
const DEFAULT_STRENGTH = 2.5
const DEFAULT_DAMPING = 0.7
const DEFAULT_RADIUS = 2.5

/**
 * Point, for the boids module: "follow this leader." The exact same
 * damped-spring-times-Gaussian-falloff shape particles' `AttractorForce`
 * uses (see there for the full derivation), ported rather than reused —
 * this codebase's established convention (`GravityWellForce` already
 * ports this same shape for galaxy) — with meaningfully gentler defaults
 * so `FlockingForce` still dominates a boid's moment-to-moment behavior.
 */
export class LeaderForce implements Force<BoidsBuffers> {
  readonly id = 'leader'
  enabled = true
  strength: number
  damping: number
  radius: number
  private readonly targetRef: ReadableRef<Vector3Tuple | null>

  constructor(config: LeaderForceConfig) {
    this.targetRef = config.targetRef
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.damping = config.damping ?? DEFAULT_DAMPING
    this.radius = config.radius ?? DEFAULT_RADIUS
  }

  /** See particles' AttractorForce.target for why this exists. */
  get target(): Vector3Tuple | null {
    return this.targetRef.current
  }

  apply(buffers: BoidsBuffers, _dt: number): void {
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
