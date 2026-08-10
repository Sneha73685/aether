/**
 * Pure frame-timing statistics for the particle-simulation benchmark
 * harness (see `run.mjs` and `docs/benchmarks/README.md`). Kept
 * dependency-free and outside `src/` deliberately: this is benchmark
 * tooling, not part of the shipped app, and has no business being
 * importable from anything Vite bundles.
 */

/** @typedef {{ sampleCount: number, avgFps: number, minFps: number, p1LowFps: number, avgFrameMs: number }} FrameStats */

/**
 * @param {number[]} rawFrameDurationsMs Raw milliseconds between
 *   consecutive `requestAnimationFrame` callbacks, sampled over one
 *   measurement window. This is "actual observed frame rate," not a
 *   simulation-side timer — the metric the benchmark's measurement rules
 *   call honestly comparable across the CPU and GPU backends.
 * @returns {FrameStats}
 */
export function computeFrameStats(rawFrameDurationsMs) {
  // A frame duration can never be <= 0; on real hardware under heavy
  // main-thread jank (observed on the CPU backend at high particle
  // counts), rAF timestamps have occasionally been seen to regress by a
  // sub-millisecond amount, which would otherwise corrupt min/p1Low with
  // a nonsensical negative-fps reading. Treated as clock noise, not
  // signal, and dropped rather than clamped, so it doesn't skew the
  // distribution either direction.
  const frameDurationsMs = rawFrameDurationsMs.filter((ms) => ms > 0)
  const sampleCount = frameDurationsMs.length
  if (sampleCount === 0) {
    return { sampleCount: 0, avgFps: 0, minFps: 0, p1LowFps: 0, avgFrameMs: 0 }
  }

  const avgFrameMs = frameDurationsMs.reduce((sum, ms) => sum + ms, 0) / sampleCount
  const fpsPerFrame = frameDurationsMs.map((ms) => 1000 / ms)
  const avgFps = 1000 / avgFrameMs
  const minFps = Math.min(...fpsPerFrame)

  // "1% low": the average FPS of the slowest 1% of frames — the standard
  // game-benchmarking stat for how bad the worst stutters get, which a
  // plain average (or even a single minimum, which one GC pause can spike)
  // can hide.
  const sortedAscending = [...fpsPerFrame].sort((a, b) => a - b)
  const onePercentCount = Math.max(1, Math.round(sampleCount * 0.01))
  const p1LowFps =
    sortedAscending.slice(0, onePercentCount).reduce((sum, fps) => sum + fps, 0) / onePercentCount

  return { sampleCount, avgFps, minFps, p1LowFps, avgFrameMs }
}
