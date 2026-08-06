import type { Force } from '../../../engine/forces/Force'
import type { ParticleBuffers } from '../ParticleBuffers'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { GravityForce } from '../forces/GravityForce'
import type { DragForce } from '../forces/DragForce'
import type { AttractorForce } from '../forces/AttractorForce'
import type { RepelForce } from '../forces/RepelForce'
import type { VortexForce } from '../forces/VortexForce'
import type { GrabForce } from '../forces/GrabForce'
import type { ShockwaveForce } from '../forces/ShockwaveForce'
import type { FocusedForce } from '../forces/FocusedForce'

const ZERO: Vector3Tuple = [0, 0, 0]

/**
 * The flat, GPU-shader-friendly description of every known particle force's
 * current state — every field always present (never `undefined`), since
 * GLSL uniforms can't be optional; a force that's absent or disabled just
 * reads as `enabled: false` with neutral values the shader never uses.
 */
export interface ForceUniformValues {
  gravity: { enabled: boolean; accel: Vector3Tuple }
  drag: { enabled: boolean; coefficient: number }
  attractor: {
    enabled: boolean
    hasTarget: boolean
    target: Vector3Tuple
    strength: number
    damping: number
    radius: number
  }
  repel: {
    enabled: boolean
    hasTarget: boolean
    target: Vector3Tuple
    strength: number
    softening: number
  }
  vortex: {
    enabled: boolean
    hasTarget: boolean
    target: Vector3Tuple
    axis: Vector3Tuple
    tangentialStrength: number
    inwardStrength: number
    softening: number
  }
  grab: {
    enabled: boolean
    hasTarget: boolean
    target: Vector3Tuple
    radius: number
    strength: number
    damping: number
  }
  shockwave: {
    enabled: boolean
    active: boolean
    origin: Vector3Tuple
    remainingFraction: number
    strength: number
    softening: number
  }
  focus: {
    enabled: boolean
    hasBeam: boolean
    origin: Vector3Tuple
    direction: Vector3Tuple
    strength: number
    coneWidth: number
    maxRange: number
  }
}

/** Looks up one of the 8 known concrete force types by its stable `id`
 * string. Absent from the injected array -> `undefined`, handled by each
 * builder below as "disabled" rather than an error — a `GpuParticleSimulation`
 * constructed with a partial forces array (e.g. just gravity+drag, as in a
 * test) degrades gracefully instead of throwing. */
function findForce(
  forces: readonly Force<ParticleBuffers>[],
  id: string,
): Force<ParticleBuffers> | undefined {
  return forces.find((force) => force.id === id)
}

/** Shockwave is the one force with time-based internal state: `apply()`
 * only ever runs (and so only ever advances its decay clock) while
 * `enabled` — the CPU path's `if (force.enabled) force.apply(...)` gate
 * has that effect implicitly. `describeForGpu(dt)` has the same
 * clock-advancing side effect, so it must be skipped whenever `enabled`
 * is false, or a shockwave triggered just before switching away from it
 * would keep decaying in the background instead of freezing — the exact
 * behavior the CPU path already has (and this GPU path must match). */
function buildShockwaveUniforms(
  force: ShockwaveForce | undefined,
  dt: number,
): ForceUniformValues['shockwave'] {
  if (!force?.enabled) {
    return {
      enabled: false,
      active: force?.isActive ?? false,
      origin: ZERO,
      remainingFraction: 0,
      strength: force?.strength ?? 0,
      softening: force?.softening ?? 0,
    }
  }
  const state = force.describeForGpu(dt)
  return { enabled: true, ...state }
}

export function buildForceUniforms(
  forces: readonly Force<ParticleBuffers>[],
  dt: number,
): ForceUniformValues {
  const gravity = findForce(forces, 'gravity') as GravityForce | undefined
  const drag = findForce(forces, 'drag') as DragForce | undefined
  const attractor = findForce(forces, 'attractor') as AttractorForce | undefined
  const repel = findForce(forces, 'repel') as RepelForce | undefined
  const vortex = findForce(forces, 'vortex') as VortexForce | undefined
  const grab = findForce(forces, 'grab') as GrabForce | undefined
  const shockwave = findForce(forces, 'shockwave') as ShockwaveForce | undefined
  const focus = findForce(forces, 'focus') as FocusedForce | undefined

  return {
    gravity: gravity
      ? {
          enabled: gravity.enabled,
          accel: [
            gravity.direction[0] * gravity.strength,
            gravity.direction[1] * gravity.strength,
            gravity.direction[2] * gravity.strength,
          ],
        }
      : { enabled: false, accel: ZERO },
    drag: drag
      ? { enabled: drag.enabled, coefficient: drag.coefficient }
      : { enabled: false, coefficient: 0 },
    attractor: attractor
      ? {
          enabled: attractor.enabled,
          hasTarget: attractor.target !== null,
          target: attractor.target ?? ZERO,
          strength: attractor.strength,
          damping: attractor.damping,
          radius: attractor.radius,
        }
      : { enabled: false, hasTarget: false, target: ZERO, strength: 0, damping: 0, radius: 1 },
    repel: repel
      ? {
          enabled: repel.enabled,
          hasTarget: repel.target !== null,
          target: repel.target ?? ZERO,
          strength: repel.strength,
          softening: repel.softening,
        }
      : { enabled: false, hasTarget: false, target: ZERO, strength: 0, softening: 0 },
    vortex: vortex
      ? {
          enabled: vortex.enabled,
          hasTarget: vortex.target !== null,
          target: vortex.target ?? ZERO,
          axis: vortex.axis,
          tangentialStrength: vortex.tangentialStrength,
          inwardStrength: vortex.inwardStrength,
          softening: vortex.softening,
        }
      : {
          enabled: false,
          hasTarget: false,
          target: ZERO,
          axis: [0, 1, 0],
          tangentialStrength: 0,
          inwardStrength: 0,
          softening: 0,
        },
    grab: grab
      ? {
          enabled: grab.enabled,
          hasTarget: grab.target !== null,
          target: grab.target ?? ZERO,
          radius: grab.radius,
          strength: grab.strength,
          damping: grab.damping,
        }
      : { enabled: false, hasTarget: false, target: ZERO, radius: 0, strength: 0, damping: 0 },
    shockwave: buildShockwaveUniforms(shockwave, dt),
    focus: focus
      ? {
          enabled: focus.enabled,
          hasBeam: focus.origin !== null && focus.direction !== null,
          origin: focus.origin ?? ZERO,
          direction: focus.direction ?? ZERO,
          strength: focus.strength,
          coneWidth: focus.coneWidth,
          maxRange: focus.maxRange,
        }
      : {
          enabled: false,
          hasBeam: false,
          origin: ZERO,
          direction: ZERO,
          strength: 0,
          coneWidth: 0,
          maxRange: 0,
        },
  }
}
