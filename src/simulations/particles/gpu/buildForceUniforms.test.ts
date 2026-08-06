import { describe, expect, it } from 'vitest'
import { buildForceUniforms } from './buildForceUniforms'
import { GravityForce } from '../forces/GravityForce'
import { DragForce } from '../forces/DragForce'
import { AttractorForce } from '../forces/AttractorForce'
import { VortexForce } from '../forces/VortexForce'
import { ShockwaveForce } from '../forces/ShockwaveForce'
import { FocusedForce } from '../forces/FocusedForce'
import type { Vector3Tuple } from '../../../core/math/Vector3'

describe('buildForceUniforms', () => {
  it('reports every force as disabled/neutral when the forces array is empty', () => {
    const uniforms = buildForceUniforms([], 1 / 60)

    expect(uniforms.gravity.enabled).toBe(false)
    expect(uniforms.drag.enabled).toBe(false)
    expect(uniforms.attractor.enabled).toBe(false)
    expect(uniforms.repel.enabled).toBe(false)
    expect(uniforms.vortex.enabled).toBe(false)
    expect(uniforms.grab.enabled).toBe(false)
    expect(uniforms.shockwave.enabled).toBe(false)
    expect(uniforms.focus.enabled).toBe(false)
  })

  it('reads gravity as strength*direction, matching how GravityForce.apply computes acceleration', () => {
    const gravity = new GravityForce({ strength: 3, direction: [0, -1, 0] })
    const uniforms = buildForceUniforms([gravity], 1 / 60)

    expect(uniforms.gravity.enabled).toBe(true)
    expect(uniforms.gravity.accel).toEqual([0, -3, 0])
  })

  it('reads drag coefficient and enabled state directly', () => {
    const drag = new DragForce({ coefficient: 0.4 })
    drag.enabled = false
    const uniforms = buildForceUniforms([drag], 1 / 60)

    expect(uniforms.drag.enabled).toBe(false)
    expect(uniforms.drag.coefficient).toBe(0.4)
  })

  it('reports hasTarget: false and a zero target when a target-driven force has no live target', () => {
    const attractor = new AttractorForce({ targetRef: { current: null } })
    const uniforms = buildForceUniforms([attractor], 1 / 60)

    expect(uniforms.attractor.hasTarget).toBe(false)
    expect(uniforms.attractor.target).toEqual([0, 0, 0])
  })

  it('reports hasTarget: true and the live target once one is set', () => {
    const targetRef: { current: Vector3Tuple | null } = { current: [1, 2, 3] }
    const attractor = new AttractorForce({ targetRef, strength: 5, damping: 0.8, radius: 4 })
    const uniforms = buildForceUniforms([attractor], 1 / 60)

    expect(uniforms.attractor.hasTarget).toBe(true)
    expect(uniforms.attractor.target).toEqual([1, 2, 3])
    expect(uniforms.attractor.strength).toBe(5)
    expect(uniforms.attractor.damping).toBe(0.8)
    expect(uniforms.attractor.radius).toBe(4)
  })

  it("includes vortex's normalized axis alongside its target", () => {
    const vortex = new VortexForce({ targetRef: { current: [0, 0, 0] }, axis: [0, 5, 0] })
    const uniforms = buildForceUniforms([vortex], 1 / 60)

    expect(uniforms.vortex.axis).toEqual([0, 1, 0])
  })

  it("reports focus's hasBeam only when both origin and direction are set", () => {
    const onlyOrigin = new FocusedForce({
      originRef: { current: [0, 0, 0] },
      directionRef: { current: null },
    })
    expect(buildForceUniforms([onlyOrigin], 1 / 60).focus.hasBeam).toBe(false)

    const both = new FocusedForce({
      originRef: { current: [0, 0, 0] },
      directionRef: { current: [1, 0, 0] },
    })
    expect(buildForceUniforms([both], 1 / 60).focus.hasBeam).toBe(true)
  })

  describe('shockwave', () => {
    it('advances the decay clock (via describeForGpu) while enabled', () => {
      const shockwave = new ShockwaveForce({ durationSeconds: 1 })
      shockwave.trigger([0, 0, 0])

      const first = buildForceUniforms([shockwave], 0.5).shockwave
      expect(first.active).toBe(true)
      expect(first.remainingFraction).toBeCloseTo(0.5, 1)

      const second = buildForceUniforms([shockwave], 0.6).shockwave
      expect(second.active).toBe(false) // 1.1s elapsed of a 1s duration
    })

    it('does not advance the clock while disabled, matching the CPU apply() gate', () => {
      const shockwave = new ShockwaveForce({ durationSeconds: 1 })
      shockwave.trigger([0, 0, 0])
      shockwave.enabled = false

      buildForceUniforms([shockwave], 0.9)
      buildForceUniforms([shockwave], 0.9)

      expect(shockwave.isActive).toBe(true) // never advanced past its duration
      shockwave.enabled = true
      const state = buildForceUniforms([shockwave], 0.01).shockwave
      expect(state.remainingFraction).toBeCloseTo(1, 1) // resumes near-fresh
    })
  })
})
