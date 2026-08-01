import { describe, expect, it } from 'vitest'
import { computePalmCenter } from './palmCenter'
import type { Vector3Tuple } from '../../core/math/Vector3'

function landmarksAt(positions: Record<number, Vector3Tuple>): Vector3Tuple[] {
  const landmarks: Vector3Tuple[] = Array.from({ length: 21 }, () => [0, 0, 0])
  for (const [index, position] of Object.entries(positions)) {
    landmarks[Number(index)] = position
  }
  return landmarks
}

describe('computePalmCenter', () => {
  it('averages the wrist and four MCP joints', () => {
    const landmarks = landmarksAt({
      0: [0, 0, 0],
      5: [10, 0, 0],
      9: [0, 10, 0],
      13: [-10, 0, 0],
      17: [0, -10, 0],
    })
    expect(computePalmCenter(landmarks)).toEqual([0, 0, 0])
  })

  it('ignores landmarks outside the palm set', () => {
    const landmarks = landmarksAt({
      0: [1, 1, 1],
      5: [1, 1, 1],
      9: [1, 1, 1],
      13: [1, 1, 1],
      17: [1, 1, 1],
      8: [999, 999, 999], // fingertip — should not affect the result
    })
    expect(computePalmCenter(landmarks)).toEqual([1, 1, 1])
  })
})
