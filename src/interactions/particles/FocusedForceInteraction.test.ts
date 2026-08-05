import { describe, expect, it } from 'vitest'
import { FocusedForceInteraction } from './FocusedForceInteraction'
import { EMPTY_HAND_FRAME, type HandFrame } from '../../input/hand/HandFrame'
import { createParticleBuffers } from '../../simulations/particles/ParticleBuffers'
import { INDEX_PIP_INDEX, INDEX_TIP_INDEX } from '../../gestures/hand/geometry'
import type { Vector3Tuple } from '../../core/math/Vector3'

function pointingFrame(overrides: Partial<HandFrame> = {}): HandFrame {
  const landmarks: { position: Vector3Tuple }[] = Array.from({ length: 21 }, () => ({
    position: [0, 0, 0],
  }))
  landmarks[INDEX_PIP_INDEX] = { position: [0, 0, 0] }
  landmarks[INDEX_TIP_INDEX] = { position: [1, 0, 0] } // aiming along +X
  return {
    ...EMPTY_HAND_FRAME,
    isVisible: true,
    confidence: 0.9,
    landmarks,
    ...overrides,
  }
}

describe('FocusedForceInteraction', () => {
  it('starts with its force disabled', () => {
    const interaction = new FocusedForceInteraction()
    expect(interaction.force.enabled).toBe(false)
  })

  it('enables its force on activate and disables it on deactivate', () => {
    const interaction = new FocusedForceInteraction()
    interaction.activate()
    expect(interaction.force.enabled).toBe(true)
    interaction.deactivate()
    expect(interaction.force.enabled).toBe(false)
  })

  it('derives an origin and direction from the index finger landmarks', () => {
    const interaction = new FocusedForceInteraction()
    interaction.activate()
    interaction.onInputFrame(pointingFrame())

    const buffers = createParticleBuffers(1)
    buffers.positions.set([3, 0, 0]) // ahead of the fingertip along the aim direction
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations[0]).toBeGreaterThan(0)
  })

  it('ignores a frame below the confidence threshold', () => {
    const interaction = new FocusedForceInteraction({ minConfidence: 0.6 })
    interaction.activate()
    interaction.onInputFrame(pointingFrame({ confidence: 0.2 }))

    const buffers = createParticleBuffers(1)
    buffers.positions.set([3, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('clears origin and direction on deactivate', () => {
    const interaction = new FocusedForceInteraction()
    interaction.activate()
    interaction.onInputFrame(pointingFrame())
    interaction.deactivate()
    interaction.activate()

    const buffers = createParticleBuffers(1)
    buffers.positions.set([3, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })
})
