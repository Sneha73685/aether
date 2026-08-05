import type { Force } from '../../../engine/forces/Force'
import type { GalaxyBuffers } from '../GalaxyBuffers'
import { orbitalSpeedAt } from '../GalaxyBuffers'

export interface GalacticRotationForceConfig {
  /** `vMax` in the flat rotation-curve formula — see `orbitalSpeedAt`. */
  rotationSpeed?: number
  coreRadius?: number
  /** How strongly a star's tangential speed is pulled back toward the
   * target rotation curve when perturbed. This is the term that makes
   * the force self-correcting — see the class doc comment. */
  tangentialStrength?: number
  /** Damps radial velocity (motion directly toward/away from center) so
   * perturbations settle instead of oscillating. */
  radialDamping?: number
  /** Spring constant pulling stars back toward the disk plane (Z=0). */
  zRestoreStrength?: number
  zDamping?: number
  /** Added (in quadrature) to radius in the centripetal term's
   * denominator only — bounds peak acceleration near the center. Doesn't
   * affect radial/tangential direction, which is separately guarded for
   * `radius` below `1e-6`. */
  softening?: number
}

const DEFAULT_ROTATION_SPEED = 1.6
const DEFAULT_CORE_RADIUS = 0.6
const DEFAULT_TANGENTIAL_STRENGTH = 3
const DEFAULT_RADIAL_DAMPING = 1.5
const DEFAULT_Z_RESTORE_STRENGTH = 8
const DEFAULT_Z_DAMPING = 3
const DEFAULT_SOFTENING = 0.15
/** Below this radius, the radial/tangential decomposition has no
 * well-defined direction — matches the epsilon `VortexForce` uses for
 * the same reason. */
const MIN_RADIUS = 1e-6

/**
 * The galaxy's always-on base physics — the equivalent of Gravity+Drag
 * for the particle module, always `enabled`, registered once and never
 * toggled by any interaction. Keeps every star oscillating around a
 * target flat rotation curve (`orbitalSpeedAt`) instead of either
 * standing still or flying apart.
 *
 * This is *not* a `VortexForce`-shaped constant tangential push. Vortex
 * promises only "some plausible whirlpool speed" with no target value to
 * correct toward. This force promises a *specific* `v(r)` curve, and —
 * critically — that a star perturbed off it (by a gesture force) settles
 * back onto it. A pure centripetal term alone doesn't do that: applying
 * only `v(r)²/r` toward the center is standard circular-orbit mechanics,
 * but if a gesture force changes a star's actual tangential speed away
 * from `v(r)` at its new radius, conservation of angular momentum under
 * a purely central force just puts it on a new, permanently eccentric
 * orbit — it never re-circularizes. The `tangentialStrength` term is an
 * explicit proportional correction (`strength * (target - current)`) on
 * the tangential velocity component, the same error-driven-damping
 * *category* of math `AttractorForce`/`GrabForce` already use for
 * positional error, applied here to a velocity component instead —
 * still no stored per-star state, since both the radial and tangential
 * components are decomposed fresh from position+velocity every step,
 * the same way `VortexForce` already decomposes position into
 * radial/perpendicular components without remembering anything.
 */
export class GalacticRotationForce implements Force<GalaxyBuffers> {
  readonly id = 'galactic-rotation'
  enabled = true
  rotationSpeed: number
  coreRadius: number
  tangentialStrength: number
  radialDamping: number
  zRestoreStrength: number
  zDamping: number
  softening: number

  constructor(config: GalacticRotationForceConfig = {}) {
    this.rotationSpeed = config.rotationSpeed ?? DEFAULT_ROTATION_SPEED
    this.coreRadius = config.coreRadius ?? DEFAULT_CORE_RADIUS
    this.tangentialStrength = config.tangentialStrength ?? DEFAULT_TANGENTIAL_STRENGTH
    this.radialDamping = config.radialDamping ?? DEFAULT_RADIAL_DAMPING
    this.zRestoreStrength = config.zRestoreStrength ?? DEFAULT_Z_RESTORE_STRENGTH
    this.zDamping = config.zDamping ?? DEFAULT_Z_DAMPING
    this.softening = config.softening ?? DEFAULT_SOFTENING
  }

  apply(buffers: GalaxyBuffers, _dt: number): void {
    const { positions, velocities, accelerations, count } = buffers

    for (let i = 0; i < count; i++) {
      const offset = i * 3
      const x = positions[offset]
      const y = positions[offset + 1]
      const z = positions[offset + 2]
      const vx = velocities[offset]
      const vy = velocities[offset + 1]
      const vz = velocities[offset + 2]

      const radius = Math.hypot(x, y)

      if (radius < MIN_RADIUS) {
        // No well-defined radial/tangential direction exactly at the
        // center — just damp velocity so a star sitting there doesn't
        // accelerate wildly forever instead of settling.
        accelerations[offset] -= vx * this.radialDamping
        accelerations[offset + 1] -= vy * this.radialDamping
      } else {
        const radialDirX = x / radius
        const radialDirY = y / radius
        // Tangent = radial rotated 90 degrees in the XY plane.
        const tangentDirX = -radialDirY
        const tangentDirY = radialDirX

        const vRadial = vx * radialDirX + vy * radialDirY
        const vTangential = vx * tangentDirX + vy * tangentDirY

        const targetSpeed = orbitalSpeedAt(radius, this.rotationSpeed, this.coreRadius)
        const radiusSafe = Math.sqrt(radius * radius + this.softening * this.softening)

        const centripetal = (targetSpeed * targetSpeed) / radiusSafe
        const tangentialCorrection = this.tangentialStrength * (targetSpeed - vTangential)
        const radialCorrection = -this.radialDamping * vRadial
        const radialAccel = -centripetal + radialCorrection

        accelerations[offset] += radialDirX * radialAccel + tangentDirX * tangentialCorrection
        accelerations[offset + 1] += radialDirY * radialAccel + tangentDirY * tangentialCorrection
      }

      // Z-axis restoring spring: settles height perturbations (e.g. from
      // DensityWaveForce's bump) back into the disk plane. Same one-axis
      // critically-damped-spring shape AttractorForce uses on all three
      // axes, applied here to Z alone.
      accelerations[offset + 2] += -this.zRestoreStrength * z - this.zDamping * vz
    }
  }
}
