import { describe, expect, it } from 'vitest'
import { GrabInteraction } from './GrabInteraction'
import { EMPTY_HAND_FRAME } from '../../input/hand/HandFrame'
import { createParticleBuffers } from '../../simulations/particles/ParticleBuffers'

describe('GrabInteraction', () => {
  it('starts with its force disabled', () => {
    const interaction = new GrabInteraction()
    expect(interaction.force.enabled).toBe(false)
  })

  it('enables its force on activate and disables it on deactivate', () => {
    const interaction = new GrabInteraction()
    interaction.activate()
    expect(interaction.force.enabled).toBe(true)
    interaction.deactivate()
    expect(interaction.force.enabled).toBe(false)
  })

  it('applies a visible, confident frame as a grab target', () => {
    const interaction = new GrabInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [1, 0, 0],
    })

    const buffers = createParticleBuffers(1)
    buffers.positions.set([0.5, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations[0]).toBeGreaterThan(0)
  })

  it('ignores a frame below the confidence threshold', () => {
    const interaction = new GrabInteraction({ minConfidence: 0.6 })
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.3,
      position: [1, 0, 0],
    })

    const buffers = createParticleBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('clears the target on deactivate', () => {
    const interaction = new GrabInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [1, 0, 0],
    })
    interaction.deactivate()
    interaction.activate()

    const buffers = createParticleBuffers(1)
    buffers.positions.set([0.5, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })
})
