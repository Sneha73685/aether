import { describe, expect, it } from 'vitest'
import { detectClosedFist } from './detectClosedFist'
import { createHandPositions } from './handPoseFixtures'

describe('detectClosedFist', () => {
  it('detects all four fingers curled', () => {
    expect(
      detectClosedFist(createHandPositions({ curled: ['index', 'middle', 'ring', 'pinky'] })),
    ).toBe(true)
  })

  it('does not detect it when any single finger is extended', () => {
    expect(detectClosedFist(createHandPositions({ curled: ['middle', 'ring', 'pinky'] }))).toBe(
      false,
    )
  })

  it('does not detect it for an open hand', () => {
    expect(detectClosedFist(createHandPositions())).toBe(false)
  })
})
