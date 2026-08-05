import { describe, expect, it } from 'vitest'
import { VortexInteraction } from './VortexInteraction'
import { EMPTY_HAND_FRAME } from '../../input/hand/HandFrame'
import { createParticleBuffers } from '../../simulations/particles/ParticleBuffers'

describe('VortexInteraction', () => {
  it('starts with its force disabled', () => {
    const interaction = new VortexInteraction()
    expect(interaction.force.enabled).toBe(false)
  })

  it('enables its force on activate and disables it on deactivate', () => {
    const interaction = new VortexInteraction()
    interaction.activate()
    expect(interaction.force.enabled).toBe(true)
    interaction.deactivate()
    expect(interaction.force.enabled).toBe(false)
  })

  it('applies a visible, confident frame as an orbit target', () => {
    const interaction = new VortexInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [0, 0, 0],
    })

    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).not.toEqual(new Float32Array(3))
  })

  it('ignores a frame below the confidence threshold', () => {
    const interaction = new VortexInteraction({ minConfidence: 0.6 })
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.3,
      position: [0, 0, 0],
    })

    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('clears the target on deactivate', () => {
    const interaction = new VortexInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [0, 0, 0],
    })
    interaction.deactivate()
    interaction.activate()

    const buffers = createParticleBuffers(1)
    buffers.positions.set([2, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })
})
