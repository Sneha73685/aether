import { describe, expect, it } from 'vitest'
import { PredatorInteraction } from './PredatorInteraction'
import { EMPTY_HAND_FRAME } from '../../input/hand/HandFrame'
import { createBoidsBuffers } from '../../simulations/boids/BoidsBuffers'

describe('PredatorInteraction', () => {
  it('starts with its force disabled', () => {
    const interaction = new PredatorInteraction()
    expect(interaction.force.enabled).toBe(false)
  })

  it('enables its force on activate and disables it on deactivate', () => {
    const interaction = new PredatorInteraction()
    interaction.activate()
    expect(interaction.force.enabled).toBe(true)
    interaction.deactivate()
    expect(interaction.force.enabled).toBe(false)
  })

  it('applies a visible, confident frame as a predator target', () => {
    const interaction = new PredatorInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [0.5, 0, 0],
    })

    const buffers = createBoidsBuffers(1)
    buffers.positions.set([0, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations[0]).toBeLessThan(0) // pushed away, toward -x
  })

  it('ignores a frame below the confidence threshold', () => {
    const interaction = new PredatorInteraction({ minConfidence: 0.6 })
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.3,
      position: [0.5, 0, 0],
    })

    const buffers = createBoidsBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('clears the target on deactivate, so re-activating does not jump to a stale position', () => {
    const interaction = new PredatorInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [1, 1, 1],
    })
    interaction.deactivate()
    interaction.activate()

    const buffers = createBoidsBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })
})
