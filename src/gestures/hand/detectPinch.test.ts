import { describe, expect, it } from 'vitest'
import { detectPinch } from './detectPinch'
import { createHandPositions } from './handPoseFixtures'

describe('detectPinch', () => {
  it('detects thumb and index tip close together', () => {
    expect(detectPinch(createHandPositions({ thumbIndexDistance: 0.1 }))).toBe(true)
  })

  it('does not detect it when thumb and index tip are far apart', () => {
    expect(detectPinch(createHandPositions({ thumbIndexDistance: 2 }))).toBe(false)
  })

  it('is unaffected by the other three fingers curling', () => {
    expect(
      detectPinch(
        createHandPositions({ thumbIndexDistance: 0.1, curled: ['middle', 'ring', 'pinky'] }),
      ),
    ).toBe(true)
  })

  it('respects a custom threshold', () => {
    expect(detectPinch(createHandPositions({ thumbIndexDistance: 0.5 }), 0.3)).toBe(false)
    expect(detectPinch(createHandPositions({ thumbIndexDistance: 0.5 }), 0.8)).toBe(true)
  })
})
