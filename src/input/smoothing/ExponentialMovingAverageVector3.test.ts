import { describe, expect, it } from 'vitest'
import { ExponentialMovingAverageVector3 } from './ExponentialMovingAverageVector3'

describe('ExponentialMovingAverageVector3', () => {
  it('returns the first value unchanged (nothing to smooth against yet)', () => {
    const smoother = new ExponentialMovingAverageVector3(0.5)
    expect(smoother.next([1, 2, 3])).toEqual([1, 2, 3])
  })

  it('moves partway toward a new value rather than jumping straight to it', () => {
    const smoother = new ExponentialMovingAverageVector3(0.5)
    smoother.next([0, 0, 0])
    const result = smoother.next([10, 0, 0])
    expect(result[0]).toBeGreaterThan(0)
    expect(result[0]).toBeLessThan(10)
    expect(result[0]).toBeCloseTo(5)
  })

  it('converges toward a constant input over repeated calls', () => {
    const smoother = new ExponentialMovingAverageVector3(0.2)
    smoother.next([0, 0, 0])
    let result: readonly [number, number, number] = [0, 0, 0]
    for (let i = 0; i < 50; i++) {
      result = smoother.next([100, 0, 0])
    }
    expect(result[0]).toBeCloseTo(100, 0)
  })

  it('does not smooth at all when the factor is 1', () => {
    const smoother = new ExponentialMovingAverageVector3(1)
    smoother.next([0, 0, 0])
    expect(smoother.next([42, -7, 3])).toEqual([42, -7, 3])
  })

  it('reset() forgets prior history so the next value passes through unchanged', () => {
    const smoother = new ExponentialMovingAverageVector3(0.5)
    smoother.next([0, 0, 0])
    smoother.reset()
    expect(smoother.next([9, 9, 9])).toEqual([9, 9, 9])
  })
})
