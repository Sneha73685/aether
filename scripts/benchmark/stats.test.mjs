import { describe, expect, it } from 'vitest'
import { computeFrameStats } from './stats.mjs'

describe('computeFrameStats', () => {
  it('returns all zeros for an empty sample window', () => {
    expect(computeFrameStats([])).toEqual({
      sampleCount: 0,
      avgFps: 0,
      minFps: 0,
      p1LowFps: 0,
      avgFrameMs: 0,
    })
  })

  it('reports a steady 60fps window as avg/min/p1Low all equal to 60', () => {
    const frames = Array.from({ length: 120 }, () => 1000 / 60)
    const stats = computeFrameStats(frames)
    expect(stats.sampleCount).toBe(120)
    expect(stats.avgFps).toBeCloseTo(60, 5)
    expect(stats.minFps).toBeCloseTo(60, 5)
    expect(stats.p1LowFps).toBeCloseTo(60, 5)
    expect(stats.avgFrameMs).toBeCloseTo(1000 / 60, 5)
  })

  it('lets a single slow frame drag down min/p1Low without moving avg much', () => {
    // 99 frames at 16.667ms (60fps) plus one 100ms stall (10fps).
    const frames = [...Array.from({ length: 99 }, () => 1000 / 60), 100]
    const stats = computeFrameStats(frames)
    expect(stats.minFps).toBeCloseTo(10, 5)
    // 100 samples -> the worst 1% is exactly the one stalled frame.
    expect(stats.p1LowFps).toBeCloseTo(10, 5)
    expect(stats.avgFps).toBeGreaterThan(stats.p1LowFps)
    expect(stats.avgFps).toBeLessThan(60)
  })

  it('falls back to at least one frame for the 1% low on small samples', () => {
    // 10 samples -> round(10 * 0.01) = 0, clamped up to 1.
    const frames = [10, 20, 30, 40, 50, 60, 70, 80, 90, 1000]
    const stats = computeFrameStats(frames)
    // The single slowest frame (1000ms -> 1fps) is the whole 1%-low bucket.
    expect(stats.p1LowFps).toBeCloseTo(1, 5)
    expect(stats.minFps).toBeCloseTo(1, 5)
  })

  it('drops non-positive durations as clock noise rather than letting them produce negative fps', () => {
    const frames = [1000 / 60, 1000 / 60, -0.4, 1000 / 60, 0]
    const stats = computeFrameStats(frames)
    expect(stats.sampleCount).toBe(3)
    expect(stats.avgFps).toBeCloseTo(60, 5)
    expect(stats.minFps).toBeGreaterThan(0)
  })

  it('handles a single-sample window', () => {
    const stats = computeFrameStats([20])
    expect(stats.sampleCount).toBe(1)
    expect(stats.avgFps).toBeCloseTo(50, 5)
    expect(stats.minFps).toBeCloseTo(50, 5)
    expect(stats.p1LowFps).toBeCloseTo(50, 5)
  })
})
