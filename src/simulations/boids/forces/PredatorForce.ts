import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { BoidsBuffers } from '../BoidsBuffers'

export interface PredatorForceConfig {
  /** Same target-source seam as particles' `AttractorForce`/`RepelForce`:
   * this force only reads a point, with no idea what produces it. */
  targetRef: ReadableRef<Vector3Tuple | null>
  /** Boids farther than this from the target feel nothing — see the class
   * doc comment for why this needs an explicit outer bound, unlike
   * particles' `RepelForce`. */
  radius?: number
  /** Push strength at unit distance, within the radius. */
  strength?: number
  /** Same role as `RepelForce.softening`: bounds the peak push near the
   * target so a boid passing extremely close doesn't get an
   * unbounded-magnitude push. */
  softening?: number
}

const DEFAULT_RADIUS = 1.8
const DEFAULT_STRENGTH = 10
const DEFAULT_SOFTENING = 0.4
/** Same role as `GrabForce`'s constant of the same name — see there. */
const INNER_RADIUS_FRACTION = 0.5

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * Open hand, for the boids module: "a predator has appeared — flee." The
 * same inverse-square-push shape particles' `RepelForce` uses (strongest
 * close to the target, falling off with distance), but — unlike
 * `RepelForce`, which is deliberately left unbounded since particles have
 * no neighbor-perception radius to be consistent with — gated by an
 * explicit soft-edged outer `radius`, the same smoothstep envelope shape
 * `GrabForce` uses for its radius cutoff.
 *
 * This gate is deliberate and important, not incidental: it's a direct
 * callback to this session's interaction-polish lesson (an ungated
 * global-reaching force made the *entire* particle cloud collapse toward
 * one point instead of reacting locally). A predator should only spook
 * boids that could plausibly perceive it — comparable in scale to
 * `FlockingForce.perceptionRadius` — so the flock visibly scatters and
 * reorganizes near the hand while boids elsewhere keep flocking
 * undisturbed, rather than the whole cloud panicking in lockstep.
 */
export class PredatorForce implements Force<BoidsBuffers> {
  readonly id = 'predator'
  enabled = true
  radius: number
  strength: number
  softening: number
  private readonly targetRef: ReadableRef<Vector3Tuple | null>

  constructor(config: PredatorForceConfig) {
    this.targetRef = config.targetRef
    this.radius = config.radius ?? DEFAULT_RADIUS
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.softening = config.softening ?? DEFAULT_SOFTENING
  }

  /** See particles' AttractorForce.target for why this exists. */
  get target(): Vector3Tuple | null {
    return this.targetRef.current
  }

  apply(buffers: BoidsBuffers, _dt: number): void {
    const target = this.targetRef.current
    if (!target) return

    const [tx, ty, tz] = target
    const radiusSquared = this.radius * this.radius
    const innerRadius = this.radius * INNER_RADIUS_FRACTION

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const dx = buffers.positions[offset] - tx
      const dy = buffers.positions[offset + 1] - ty
      const dz = buffers.positions[offset + 2] - tz
      const rawSquaredDistance = dx * dx + dy * dy + dz * dz
      if (rawSquaredDistance > radiusSquared) continue

      const rawDistance = Math.sqrt(rawSquaredDistance)
      const envelope = 1 - smoothstep(innerRadius, this.radius, rawDistance)

      // Softening added before sqrt (not just in the magnitude denominator)
      // the same way RepelForce does it, so `distance` itself is never
      // zero — guards the direction normalization below against a boid
      // landing exactly on the target.
      const softenedSquaredDistance = rawSquaredDistance + this.softening
      const softenedDistance = Math.sqrt(softenedSquaredDistance)
      const magnitude = (this.strength * envelope) / softenedSquaredDistance

      buffers.accelerations[offset] += (dx / softenedDistance) * magnitude
      buffers.accelerations[offset + 1] += (dy / softenedDistance) * magnitude
      buffers.accelerations[offset + 2] += (dz / softenedDistance) * magnitude
    }
  }
}
