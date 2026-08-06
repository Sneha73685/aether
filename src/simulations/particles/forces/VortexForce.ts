import type { Force } from '../../../engine/forces/Force'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { ReadableRef } from '../../../core/ReadableRef'
import type { ParticleBuffers } from '../ParticleBuffers'

export interface VortexForceConfig {
  targetRef: ReadableRef<Vector3Tuple | null>
  /** Orbit axis, e.g. [0, 1, 0] for a vertical (tornado-like) vortex.
   * Normalized internally, so it doesn't need to be unit length. Defaults
   * to world-up, matching gravity's existing -Y bias so the two combine
   * into a funnel/whirlpool shape rather than fighting each other. */
  axis?: Vector3Tuple
  /** Push strength around the orbit direction, at unit distance from the
   * axis. */
  tangentialStrength?: number
  /** Pull strength toward the axis line, at unit distance. Without this,
   * tangential force alone does positive work on every particle forever —
   * orbits only ever expand, spiraling out to infinity rather than
   * settling into a bounded orbit. A real vortex/whirlpool has both
   * components, which is why this isn't just "tangential force." Defaults
   * smaller than tangentialStrength so the dominant motion still reads as
   * orbiting, not just falling toward the center. */
  inwardStrength?: number
  /** Same role as RepelForce's softening: added to distance before
   * dividing, bounding the peak force near the axis and avoiding a
   * division blowing up for a particle exactly on it. */
  softening?: number
}

function normalize(vector: Vector3Tuple): Vector3Tuple {
  const length = Math.sqrt(vector[0] ** 2 + vector[1] ** 2 + vector[2] ** 2)
  return [vector[0] / length, vector[1] / length, vector[2] / length]
}

/**
 * Orbital motion around an axis line through the target point: a
 * tangential force (perpendicular to both the axis and the particle's
 * radial offset from it) plus a weaker inward pull toward the axis, so
 * particles spiral around *and* in, rather than flying outward in an
 * ever-expanding circle.
 *
 * The radial offset is computed relative to the *axis line*, not the
 * target point itself — a particle's offset along the axis (e.g. above
 * or below the target in a vertical vortex) is subtracted out before
 * computing distance/direction, so particles at different heights still
 * orbit correctly in their own horizontal plane, like a tornado column,
 * rather than being pulled toward the exact target point in 3D.
 */
export class VortexForce implements Force<ParticleBuffers> {
  readonly id = 'vortex'
  enabled = true
  tangentialStrength: number
  inwardStrength: number
  softening: number
  private readonly axisValue: Vector3Tuple
  private readonly targetRef: ReadableRef<Vector3Tuple | null>

  constructor(config: VortexForceConfig) {
    this.targetRef = config.targetRef
    this.axisValue = normalize(config.axis ?? [0, 1, 0])
    // Slightly livelier spin, slightly less eager to collapse inward —
    // reads as a wider, more sustained whirlpool instead of a tight,
    // fast-tightening funnel, distinct from Grab's tight inward snap.
    this.tangentialStrength = config.tangentialStrength ?? 4.5
    this.inwardStrength = config.inwardStrength ?? 1.2
    this.softening = config.softening ?? 0.6
  }

  /** See AttractorForce.target for why this exists. */
  get target(): Vector3Tuple | null {
    return this.targetRef.current
  }

  /** Normalized once in the constructor and never reassigned — safe for a
   * GPU-backed simulation to read once (e.g. when it first looks this
   * force up), not every step like target/strength/damping. */
  get axis(): Vector3Tuple {
    return this.axisValue
  }

  apply(buffers: ParticleBuffers, _dt: number): void {
    const target = this.targetRef.current
    if (!target) return

    const [ax, ay, az] = this.axisValue
    const [tx, ty, tz] = target

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const ox = buffers.positions[offset] - tx
      const oy = buffers.positions[offset + 1] - ty
      const oz = buffers.positions[offset + 2] - tz

      // Perpendicular component: subtract out the part of the offset
      // that runs along the axis, leaving only the "how far from the
      // axis line" part.
      const axisComponent = ox * ax + oy * ay + oz * az
      const rx = ox - axisComponent * ax
      const ry = oy - axisComponent * ay
      const rz = oz - axisComponent * az
      const distance = Math.sqrt(rx * rx + ry * ry + rz * rz)

      // Exactly on the axis line: no well-defined orbit direction there.
      if (distance < 1e-6) continue

      const radialX = rx / distance
      const radialY = ry / distance
      const radialZ = rz / distance

      // tangent = axis × radial — already unit length, since axis and
      // radial are unit and perpendicular by construction.
      const tangentX = ay * radialZ - az * radialY
      const tangentY = az * radialX - ax * radialZ
      const tangentZ = ax * radialY - ay * radialX

      const falloff = 1 / (distance + this.softening)
      const tangentialMagnitude = this.tangentialStrength * falloff
      const inwardMagnitude = this.inwardStrength * falloff

      buffers.accelerations[offset] += tangentX * tangentialMagnitude - radialX * inwardMagnitude
      buffers.accelerations[offset + 1] +=
        tangentY * tangentialMagnitude - radialY * inwardMagnitude
      buffers.accelerations[offset + 2] +=
        tangentZ * tangentialMagnitude - radialZ * inwardMagnitude
    }
  }
}
