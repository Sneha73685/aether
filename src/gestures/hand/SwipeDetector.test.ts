import { describe, expect, it } from 'vitest'
import { SwipeDetector } from './SwipeDetector'
import { EMPTY_HAND_FRAME, type HandFrame } from '../../input/hand/HandFrame'

function frameWithVelocity(velocity: [number, number, number], timestampMs: number): HandFrame {
  return { ...EMPTY_HAND_FRAME, isVisible: true, velocity, timestampMs }
}

describe('SwipeDetector', () => {
  it('does not trigger on a single fast frame', () => {
    const detector = new SwipeDetector({ minConsecutiveFrames: 2 })
    expect(detector.update(frameWithVelocity([10, 0, 0], 0))).toBe(false)
  })

  it('triggers once enough consecutive fast frames accumulate', () => {
    const detector = new SwipeDetector({ minConsecutiveFrames: 2, speedThreshold: 3 })
    expect(detector.update(frameWithVelocity([10, 0, 0], 0))).toBe(false)
    expect(detector.update(frameWithVelocity([10, 0, 0], 16))).toBe(true)
  })

  it('resets the consecutive-frame count on a slow frame', () => {
    const detector = new SwipeDetector({ minConsecutiveFrames: 2, speedThreshold: 3 })
    detector.update(frameWithVelocity([10, 0, 0], 0))
    detector.update(frameWithVelocity([0, 0, 0], 16)) // slow frame breaks the streak
    expect(detector.update(frameWithVelocity([10, 0, 0], 32))).toBe(false)
  })

  it('does not trigger again during the cooldown window', () => {
    const detector = new SwipeDetector({ minConsecutiveFrames: 1, cooldownMs: 500 })
    expect(detector.update(frameWithVelocity([10, 0, 0], 0))).toBe(true)
    expect(detector.update(frameWithVelocity([10, 0, 0], 100))).toBe(false)
  })

  it('can trigger again once the cooldown elapses and speed rebuilds', () => {
    const detector = new SwipeDetector({ minConsecutiveFrames: 1, cooldownMs: 500 })
    expect(detector.update(frameWithVelocity([10, 0, 0], 0))).toBe(true)
    detector.update(frameWithVelocity([0, 0, 0], 100)) // slows down in between
    expect(detector.update(frameWithVelocity([10, 0, 0], 600))).toBe(true)
  })

  it('reset() clears accumulated state', () => {
    const detector = new SwipeDetector({ minConsecutiveFrames: 2 })
    detector.update(frameWithVelocity([10, 0, 0], 0))
    detector.reset()
    expect(detector.update(frameWithVelocity([10, 0, 0], 16))).toBe(false)
  })
})
