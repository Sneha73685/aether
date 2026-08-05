import { describe, expect, it } from 'vitest'
import { detectPoint } from './detectPoint'
import { createHandPositions } from './handPoseFixtures'

describe('detectPoint', () => {
  it('detects index extended with the other three curled', () => {
    expect(detectPoint(createHandPositions({ curled: ['middle', 'ring', 'pinky'] }))).toBe(true)
  })

  it('does not detect it for an open hand', () => {
    expect(detectPoint(createHandPositions())).toBe(false)
  })

  it('does not detect it for a closed fist', () => {
    expect(detectPoint(createHandPositions({ curled: ['index', 'middle', 'ring', 'pinky'] }))).toBe(
      false,
    )
  })

  it('does not detect it if a second finger is also extended', () => {
    expect(detectPoint(createHandPositions({ curled: ['ring', 'pinky'] }))).toBe(false)
  })
})
