import { describe, expect, it } from 'vitest'
import { VELOCITY_FRAGMENT_SHADER, POSITION_FRAGMENT_SHADER } from './particleComputeShaders'

// GLSL source isn't type-checked by tsc/eslint, so a typo in a uniform
// name here would otherwise only surface as silent wrong physics in a
// real browser (an unmatched uniform is just ignored by WebGL, not an
// error). This is a cheap tripwire against that: every uniform name
// GpuParticleSimulation.step() sets (see buildForceUniforms.ts's field
// names, `u<Force><Field>`) must actually appear, declared, in both
// shaders that share the FORCES_GLSL chunk.
const EXPECTED_FORCE_UNIFORMS = [
  'uGravityEnabled',
  'uGravityAccel',
  'uDragEnabled',
  'uDragCoefficient',
  'uAttractorEnabled',
  'uAttractorHasTarget',
  'uAttractorTarget',
  'uAttractorStrength',
  'uAttractorDamping',
  'uAttractorRadius',
  'uRepelEnabled',
  'uRepelHasTarget',
  'uRepelTarget',
  'uRepelStrength',
  'uRepelSoftening',
  'uVortexEnabled',
  'uVortexHasTarget',
  'uVortexTarget',
  'uVortexAxis',
  'uVortexTangentialStrength',
  'uVortexInwardStrength',
  'uVortexSoftening',
  'uGrabEnabled',
  'uGrabHasTarget',
  'uGrabTarget',
  'uGrabRadius',
  'uGrabStrength',
  'uGrabDamping',
  'uShockwaveEnabled',
  'uShockwaveActive',
  'uShockwaveOrigin',
  'uShockwaveRemainingFraction',
  'uShockwaveStrength',
  'uShockwaveSoftening',
  'uFocusEnabled',
  'uFocusHasBeam',
  'uFocusOrigin',
  'uFocusDirection',
  'uFocusStrength',
  'uFocusConeWidth',
  'uFocusMaxRange',
]

describe('particleComputeShaders', () => {
  it('declares every expected force uniform in the velocity shader', () => {
    for (const name of EXPECTED_FORCE_UNIFORMS) {
      expect(VELOCITY_FRAGMENT_SHADER).toContain(name)
    }
  })

  it('declares every expected force uniform in the position shader', () => {
    for (const name of EXPECTED_FORCE_UNIFORMS) {
      expect(POSITION_FRAGMENT_SHADER).toContain(name)
    }
  })

  it('calls computeAcceleration in both shaders (the semi-implicit-Euler duplication)', () => {
    expect(VELOCITY_FRAGMENT_SHADER).toContain('computeAcceleration(position, velocity)')
    expect(POSITION_FRAGMENT_SHADER).toContain('computeAcceleration(position, velocity)')
  })

  it('only the position shader performs a respawn scatter (hash-based)', () => {
    expect(POSITION_FRAGMENT_SHADER).toContain('hash(uv')
    expect(VELOCITY_FRAGMENT_SHADER).not.toContain('hash(uv')
  })
})
