import type { Force } from '../../../engine/forces/Force'
import type { BoidsBuffers } from '../BoidsBuffers'

export interface BoundsForceConfig {
  /** Soft containment radius, centered on the origin. */
  boundaryRadius?: number
  strength?: number
}

const DEFAULT_BOUNDARY_RADIUS = 4
const DEFAULT_STRENGTH = 2
/** Fraction of `boundaryRadius` inside which a boid feels no pull at all —
 * see the class doc comment for why this needs to be soft rather than a
 * hard wall or a teleporting respawn. */
const SOFT_START_FRACTION = 0.75

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Always-on containment, the boids module's equivalent of Gravity+Drag for
 * particles or GalacticRotationForce for galaxy: registered once, always
 * enabled, keeping the simulation visually bounded.
 *
 * Deliberately a gentle steer-toward-center *force*, not the teleporting
 * "respawn" boundary condition particles' `respawnParticlesBelowFloor` and
 * galaxy's `respawnEscapedStars` use. Those work for their modules because
 * particles/stars are visually interchangeable — one particle teleporting
 * back to the top of the box, or one star recycling into the spiral, is
 * invisible in a cloud of hundreds or thousands. A flock reads as one
 * *coherent group*; a single boid instantly vanishing and reappearing
 * elsewhere would visibly break that illusion in a way it wouldn't for an
 * anonymous particle cloud. Steering back in, gradually, keeps every boid
 * continuously present and part of the flock's motion.
 *
 * Zero pull inside `boundaryRadius * SOFT_START_FRACTION`, ramping in via
 * `smoothstep` from there to `boundaryRadius` — the same soft-edge shape
 * `GrabForce`/`GravityWellForce`/`CompressionForce` already use for their
 * radius cutoffs, ported here for the same reason: a boid crossing the
 * boundary should feel a smoothly increasing correction, not a discontinuous
 * snap.
 */
export class BoundsForce implements Force<BoidsBuffers> {
  readonly id = 'bounds'
  enabled = true
  boundaryRadius: number
  strength: number

  constructor(config: BoundsForceConfig = {}) {
    this.boundaryRadius = config.boundaryRadius ?? DEFAULT_BOUNDARY_RADIUS
    this.strength = config.strength ?? DEFAULT_STRENGTH
  }

  apply(buffers: BoidsBuffers, _dt: number): void {
    const { positions, accelerations, count } = buffers
    const softStart = this.boundaryRadius * SOFT_START_FRACTION

    for (let i = 0; i < count; i++) {
      const offset = i * 3
      const x = positions[offset]
      const y = positions[offset + 1]
      const z = positions[offset + 2]
      const distance = Math.sqrt(x * x + y * y + z * z)
      if (distance <= softStart) continue

      const envelope = smoothstep(softStart, this.boundaryRadius, distance)
      const magnitude = (this.strength * envelope) / distance

      // Pull toward the origin: -position, scaled to a unit direction by
      // dividing by distance, then by the ramped-in magnitude.
      accelerations[offset] -= x * magnitude
      accelerations[offset + 1] -= y * magnitude
      accelerations[offset + 2] -= z * magnitude
    }
  }
}
