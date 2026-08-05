import { describe, expect, it } from 'vitest'
import { CompressionInteraction } from './CompressionInteraction'
import { GravityWellInteraction } from './GravityWellInteraction'
import { EMPTY_HAND_FRAME } from '../../input/hand/HandFrame'
import { createGalaxyBuffers } from '../../simulations/galaxy/GalaxyBuffers'

describe('CompressionInteraction', () => {
  it('starts with its force disabled', () => {
    const interaction = new CompressionInteraction()
    expect(interaction.force.enabled).toBe(false)
  })

  it('enables its force on activate and disables it on deactivate', () => {
    const interaction = new CompressionInteraction()
    interaction.activate()
    expect(interaction.force.enabled).toBe(true)
    interaction.deactivate()
    expect(interaction.force.enabled).toBe(false)
  })

  it('applies a visible, confident frame as a compression target', () => {
    const interaction = new CompressionInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [0.2, 0, 0],
    })

    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([0, 0, 0])
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations[0]).toBeGreaterThan(0)
  })

  it('ignores a frame below the confidence threshold', () => {
    const interaction = new CompressionInteraction({ minConfidence: 0.6 })
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.3,
      position: [0.2, 0, 0],
    })

    const buffers = createGalaxyBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('clears the target on deactivate', () => {
    const interaction = new CompressionInteraction()
    interaction.activate()
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      position: [0.2, 0, 0],
    })
    interaction.deactivate()
    interaction.activate()

    const buffers = createGalaxyBuffers(1)
    interaction.force.apply(buffers, 1 / 60)
    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('is tuned tighter/stronger than GravityWellInteraction by default (narrower radius, higher strength)', () => {
    const compression = new CompressionInteraction()
    const gravityWell = new GravityWellInteraction()

    expect(compression.force.radius).toBeLessThan(gravityWell.force.radius)
    expect(compression.force.strength).toBeGreaterThan(gravityWell.force.strength)
  })
})
