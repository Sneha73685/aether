import { describe, expect, it } from 'vitest'
import { GravityWellInteraction } from './GravityWellInteraction'
import { EMPTY_HAND_FRAME } from '../../input/hand/HandFrame'
import { createGalaxyBuffers } from '../../simulations/galaxy/GalaxyBuffers'

describe('GravityWellInteraction', () => {
  it('starts with its force disabled', () => {
    const interaction = new GravityWellInteraction()
    expect(interaction.force.enabled).toBe(false)
  })

  it('enables its force on activate and disables it on deactivate', () => {
    const interaction = new GravityWellInteraction()
    interaction.activate()
    expect(interaction.force.enabled).toBe(true)
    interaction.deactivate()
    expect(interaction.force.enabled).toBe(false)
  })

  it('applies a visible, confident frame as a gravity-well target', () => {
    const interaction = new GravityWellInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [0.5, 0, 0],
    })

    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([0, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations[0]).toBeGreaterThan(0)
  })

  it('ignores a frame below the confidence threshold', () => {
    const interaction = new GravityWellInteraction({ minConfidence: 0.6 })
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.3,
      position: [0.5, 0, 0],
    })

    const buffers = createGalaxyBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('clears the target on deactivate, so re-activating does not jump to a stale position', () => {
    const interaction = new GravityWellInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [1, 1, 1],
    })
    interaction.deactivate()
    interaction.activate()

    const buffers = createGalaxyBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })
})
