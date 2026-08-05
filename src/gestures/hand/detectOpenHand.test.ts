import { describe, expect, it } from 'vitest'
import { detectOpenHand } from './detectOpenHand'
import { createHandPositions } from './handPoseFixtures'

describe('detectOpenHand', () => {
  it('detects all four fingers extended', () => {
    expect(detectOpenHand(createHandPositions())).toBe(true)
  })

  it('does not detect it when any single finger is curled', () => {
    expect(detectOpenHand(createHandPositions({ curled: ['pinky'] }))).toBe(false)
  })

  it('does not detect it for a closed fist', () => {
    expect(
      detectOpenHand(createHandPositions({ curled: ['index', 'middle', 'ring', 'pinky'] })),
    ).toBe(false)
  })
})
