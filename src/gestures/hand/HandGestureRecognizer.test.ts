import { describe, expect, it } from 'vitest'
import { HandGestureRecognizer } from './HandGestureRecognizer'
import { EMPTY_HAND_FRAME, type HandFrame } from '../../input/hand/HandFrame'
import { createHandPositions } from './handPoseFixtures'
import type { Vector3Tuple } from '../../core/math/Vector3'

function frameWithPose(
  positions: readonly Vector3Tuple[],
  overrides: Partial<HandFrame> = {},
): HandFrame {
  return {
    ...EMPTY_HAND_FRAME,
    isVisible: true,
    confidence: 0.9,
    landmarks: positions.map((position) => ({ position })),
    velocity: [0, 0, 0],
    ...overrides,
  }
}

describe('HandGestureRecognizer', () => {
  it('recognizes an open hand', () => {
    const recognizer = new HandGestureRecognizer()
    expect(recognizer.recognize(frameWithPose(createHandPositions()))).toBe('open-hand')
  })

  it('recognizes a closed fist', () => {
    const recognizer = new HandGestureRecognizer()
    const positions = createHandPositions({ curled: ['index', 'middle', 'ring', 'pinky'] })
    expect(recognizer.recognize(frameWithPose(positions))).toBe('closed-fist')
  })

  it('recognizes a pinch', () => {
    const recognizer = new HandGestureRecognizer()
    const positions = createHandPositions({ thumbIndexDistance: 0.1 })
    expect(recognizer.recognize(frameWithPose(positions))).toBe('pinch')
  })

  it('recognizes a point', () => {
    const recognizer = new HandGestureRecognizer()
    const positions = createHandPositions({ curled: ['middle', 'ring', 'pinky'] })
    expect(recognizer.recognize(frameWithPose(positions))).toBe('point')
  })

  it('returns none when the hand is not visible', () => {
    const recognizer = new HandGestureRecognizer()
    expect(recognizer.recognize({ ...EMPTY_HAND_FRAME, isVisible: false })).toBe('none')
  })

  it('returns none when confidence is below the threshold', () => {
    const recognizer = new HandGestureRecognizer({ minConfidence: 0.6 })
    const positions = createHandPositions()
    expect(recognizer.recognize(frameWithPose(positions, { confidence: 0.2 }))).toBe('none')
  })

  it('returns none for a pose matching no classifier', () => {
    const recognizer = new HandGestureRecognizer()
    // Two fingers extended, two curled: not open, not fist, not point
    // (which requires exactly index), not pinch (thumb/index far apart).
    const positions = createHandPositions({ curled: ['ring', 'pinky'] })
    expect(recognizer.recognize(frameWithPose(positions))).toBe('none')
  })

  it('prioritizes swipe over a static pose match on the same frame', () => {
    const recognizer = new HandGestureRecognizer({ swipe: { minConsecutiveFrames: 1 } })
    const positions = createHandPositions() // would otherwise read as open-hand
    const fastOpenHandFrame = frameWithPose(positions, { velocity: [10, 0, 0], timestampMs: 0 })
    expect(recognizer.recognize(fastOpenHandFrame)).toBe('swipe')
  })

  it('resets swipe progress when the hand becomes not visible', () => {
    const recognizer = new HandGestureRecognizer({ swipe: { minConsecutiveFrames: 2 } })
    const positions = createHandPositions()
    recognizer.recognize(frameWithPose(positions, { velocity: [10, 0, 0], timestampMs: 0 }))
    recognizer.recognize({ ...EMPTY_HAND_FRAME, isVisible: false })
    // Without the reset, this next fast frame would complete the streak
    // started before visibility was lost and incorrectly report a swipe.
    const result = recognizer.recognize(
      frameWithPose(positions, { velocity: [10, 0, 0], timestampMs: 16 }),
    )
    expect(result).not.toBe('swipe')
  })
})
