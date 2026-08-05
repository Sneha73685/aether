import { describe, expect, it } from 'vitest'
import { ShockwaveInteraction } from './ShockwaveInteraction'
import { EMPTY_HAND_FRAME, type HandFrame } from '../../input/hand/HandFrame'

function fastFrame(timestampMs: number, position: [number, number, number] = [0, 0, 0]): HandFrame {
  return {
    ...EMPTY_HAND_FRAME,
    isVisible: true,
    confidence: 0.9,
    velocity: [10, 0, 0],
    position,
    timestampMs,
  }
}

describe('ShockwaveInteraction', () => {
  it('starts with its force disabled', () => {
    const interaction = new ShockwaveInteraction()
    expect(interaction.force.enabled).toBe(false)
  })

  it('enables its force on activate and disables it on deactivate', () => {
    const interaction = new ShockwaveInteraction()
    interaction.activate()
    expect(interaction.force.enabled).toBe(true)
    interaction.deactivate()
    expect(interaction.force.enabled).toBe(false)
  })

  it('triggers a pulse once its own swipe detector recognizes enough fast frames', () => {
    const interaction = new ShockwaveInteraction({ swipe: { minConsecutiveFrames: 2 } })
    interaction.activate()

    interaction.onInputFrame(fastFrame(0))
    expect(interaction.force.isActive).toBe(false)

    interaction.onInputFrame(fastFrame(16))
    expect(interaction.force.isActive).toBe(true)
  })

  it('can trigger a second pulse after the cooldown, even while still the active interaction', () => {
    const interaction = new ShockwaveInteraction({
      swipe: { minConsecutiveFrames: 1, cooldownMs: 100 },
    })
    interaction.activate()

    interaction.onInputFrame(fastFrame(0))
    expect(interaction.force.isActive).toBe(true)

    // Slow frame in between, then another fast one past the cooldown.
    interaction.onInputFrame({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      confidence: 0.9,
      velocity: [0, 0, 0],
      timestampMs: 50,
    })
    interaction.onInputFrame(fastFrame(200))

    expect(interaction.force.isActive).toBe(true)
  })

  it('ignores frames below the confidence threshold', () => {
    const interaction = new ShockwaveInteraction({
      minConfidence: 0.6,
      swipe: { minConsecutiveFrames: 1 },
    })
    interaction.activate()
    interaction.onInputFrame({ ...fastFrame(0), confidence: 0.2 })
    expect(interaction.force.isActive).toBe(false)
  })

  it('resets its swipe detector on deactivate', () => {
    const interaction = new ShockwaveInteraction({ swipe: { minConsecutiveFrames: 2 } })
    interaction.activate()
    interaction.onInputFrame(fastFrame(0)) // one fast frame, streak = 1
    interaction.deactivate()
    interaction.activate()
    interaction.onInputFrame(fastFrame(16)) // would complete a streak of 2 if not reset
    expect(interaction.force.isActive).toBe(false)
  })
})
