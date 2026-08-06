import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { ParticleBuffers } from '../ParticleBuffers'

export interface FocusedForceConfig {
  /** Beam origin — the fingertip position, for the Point gesture. */
  originRef: ReadableRef<Vector3Tuple | null>
  /** Unit-length beam direction — the direction the finger is aiming. */
  directionRef: ReadableRef<Vector3Tuple | null>
  /** Push strength along the beam. */
  strength?: number
  /** Half-width (world units) of the beam's Gaussian falloff — how far
   * perpendicular to the aim direction a particle can be and still feel
   * a meaningful push. Small on purpose: "focused" means narrow, unlike
   * every other force in this codebase, which affects particles roughly
   * omnidirectionally around a point. */
  coneWidth?: number
  /** How far along the aim direction the beam reaches. Particles beyond
   * this, even sitting exactly on the beam's axis, feel nothing — an
   * unbounded beam would eventually just read as "another Repel," not a
   * focused one. */
  maxRange?: number
}

const DEFAULT_STRENGTH = 9
const DEFAULT_CONE_WIDTH = 0.75
const DEFAULT_MAX_RANGE = 5.5
/** Fraction of `maxRange` beyond which the beam's push fades smoothly to
 * zero at the range boundary, instead of every particle inside maxRange
 * feeling full push right up to a hard "off" edge. A particle drifting
 * to the end of the beam fades out rather than snapping off. */
const RANGE_FADE_START_FRACTION = 0.7

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1)
  return t * t * (3 - 2 * t)
}

/**
 * A narrow directional push: particles near the aim axis, within range,
 * are pushed further along the pointing direction — a tractor-beam/laser
 * feel driven by the Point gesture. Every other force in this codebase is
 * effectively omnidirectional around a point (a sphere, a plane
 * perpendicular to an axis); this is the one exception, hence "focused."
 *
 * Particles behind the origin (negative projection onto the aim
 * direction) are ignored entirely — the beam only extends forward from
 * the fingertip, in the direction it's pointing.
 */
export class FocusedForce implements Force<ParticleBuffers> {
  readonly id = 'focus'
  enabled = true
  strength: number
  coneWidth: number
  maxRange: number
  private readonly originRef: ReadableRef<Vector3Tuple | null>
  private readonly directionRef: ReadableRef<Vector3Tuple | null>

  constructor(config: FocusedForceConfig) {
    this.originRef = config.originRef
    this.directionRef = config.directionRef
    this.strength = config.strength ?? DEFAULT_STRENGTH
    this.coneWidth = config.coneWidth ?? DEFAULT_CONE_WIDTH
    this.maxRange = config.maxRange ?? DEFAULT_MAX_RANGE
  }

  /** See AttractorForce.target for why this exists. */
  get origin(): Vector3Tuple | null {
    return this.originRef.current
  }

  /** See AttractorForce.target for why this exists. */
  get direction(): Vector3Tuple | null {
    return this.directionRef.current
  }

  apply(buffers: ParticleBuffers, _dt: number): void {
    const origin = this.originRef.current
    const direction = this.directionRef.current
    if (!origin || !direction) return

    const [ox, oy, oz] = origin
    const [dirX, dirY, dirZ] = direction
    const twiceConeWidthSquared = 2 * this.coneWidth * this.coneWidth

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const tx = buffers.positions[offset] - ox
      const ty = buffers.positions[offset + 1] - oy
      const tz = buffers.positions[offset + 2] - oz

      const along = tx * dirX + ty * dirY + tz * dirZ
      if (along <= 0 || along > this.maxRange) continue

      const perpX = tx - dirX * along
      const perpY = ty - dirY * along
      const perpZ = tz - dirZ * along
      const perpDistanceSquared = perpX * perpX + perpY * perpY + perpZ * perpZ

      const perpFalloff = Math.exp(-perpDistanceSquared / twiceConeWidthSquared)
      const rangeFalloff =
        1 - smoothstep(this.maxRange * RANGE_FADE_START_FRACTION, this.maxRange, along)
      const magnitude = this.strength * perpFalloff * rangeFalloff

      buffers.accelerations[offset] += dirX * magnitude
      buffers.accelerations[offset + 1] += dirY * magnitude
      buffers.accelerations[offset + 2] += dirZ * magnitude
    }
  }
}
