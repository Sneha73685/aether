import { describe, expect, it } from 'vitest'
import { computeTextureSize } from './computeTextureSize'

describe('computeTextureSize', () => {
  it('returns a square side length large enough to hold count texels', () => {
    expect(computeTextureSize(100)).toBe(10)
    expect(computeTextureSize(10_000)).toBe(100)
  })

  it('rounds up when count is not a perfect square, so size*size >= count', () => {
    const size = computeTextureSize(10_000)
    // 10k particles -> 100x100 exactly.
    expect(size * size).toBeGreaterThanOrEqual(10_000)

    const oddSize = computeTextureSize(250_000)
    expect(oddSize * oddSize).toBeGreaterThanOrEqual(250_000)
  })

  it('never returns less than 1, even for a count of 0', () => {
    expect(computeTextureSize(0)).toBe(1)
  })
})
