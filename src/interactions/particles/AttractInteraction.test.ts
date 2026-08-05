import { describe, expect, it } from 'vitest'
import { AttractInteraction } from './AttractInteraction'
import { EMPTY_HAND_FRAME } from '../../input/hand/HandFrame'
import { createParticleBuffers } from '../../simulations/particles/ParticleBuffers'

describe('AttractInteraction', () => {
  it('starts with its force disabled', () => {
    const interaction = new AttractInteraction()
    expect(interaction.force.enabled).toBe(false)
  })

  it('enables its force on activate and disables it on deactivate', () => {
    const interaction = new AttractInteraction()
    interaction.activate()
    expect(interaction.force.enabled).toBe(true)
    interaction.deactivate()
    expect(interaction.force.enabled).toBe(false)
  })

  it('applies a visible, confident frame as an attraction target', () => {
    const interaction = new AttractInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [1, 2, 3],
    })

    const buffers = createParticleBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations[0]).toBeGreaterThan(0)
  })

  it('ignores a frame below the confidence threshold', () => {
    const interaction = new AttractInteraction({ minConfidence: 0.6 })
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.3,
      position: [1, 2, 3],
    })

    const buffers = createParticleBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('clears the target on deactivate, so re-activating does not jump to a stale position', () => {
    const interaction = new AttractInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [5, 5, 5],
    })
    interaction.deactivate()
    interaction.activate()

    const buffers = createParticleBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })
})
