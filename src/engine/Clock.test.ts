import { describe, expect, it } from 'vitest'
import { SimulationClock } from './Clock'

/** Mirrors how SimulationEngine drives the clock: ask how many steps are
 * due, then advance once per step. */
function runFrame(clock: SimulationClock, frameDeltaSeconds: number): number {
  const due = clock.beginFrame(frameDeltaSeconds)
  for (let i = 0; i < due; i++) {
    clock.advance()
  }
  return due
}

describe('SimulationClock', () => {
  it('runs one fixed step per fixedDeltaSeconds of real time', () => {
    const clock = new SimulationClock({ fixedDeltaSeconds: 1 / 60 })
    const steps = runFrame(clock, 1 / 60)
    expect(steps).toBe(1)
    expect(clock.frameCount).toBe(1)
    expect(clock.elapsedSeconds).toBeCloseTo(1 / 60)
  })

  it('accumulates partial frames across multiple calls', () => {
    const clock = new SimulationClock({ fixedDeltaSeconds: 1 / 60 })
    runFrame(clock, 1 / 120) // half a step, no step yet
    expect(clock.frameCount).toBe(0)
    runFrame(clock, 1 / 120) // completes the accumulated step
    expect(clock.frameCount).toBe(1)
  })

  it('runs multiple steps when a frame delta covers several fixed steps', () => {
    const clock = new SimulationClock({ fixedDeltaSeconds: 1 / 60, maxSubStepsPerFrame: 10 })
    const steps = runFrame(clock, 5 / 60)
    expect(steps).toBe(5)
  })

  it('does not advance elapsed time or frame count until advance() is called', () => {
    const clock = new SimulationClock({ fixedDeltaSeconds: 1 / 60, maxSubStepsPerFrame: 10 })
    const due = clock.beginFrame(3 / 60)
    expect(due).toBe(3)
    expect(clock.elapsedSeconds).toBe(0)
    expect(clock.frameCount).toBe(0)
  })

  it('advances elapsed time and frame count incrementally, one step at a time', () => {
    const clock = new SimulationClock({ fixedDeltaSeconds: 1 / 60, maxSubStepsPerFrame: 10 })
    const due = clock.beginFrame(3 / 60)
    const elapsedAfterEachStep: number[] = []
    for (let i = 0; i < due; i++) {
      clock.advance()
      elapsedAfterEachStep.push(clock.elapsedSeconds)
    }
    expect(elapsedAfterEachStep[0]).toBeLessThan(elapsedAfterEachStep[1])
    expect(elapsedAfterEachStep[1]).toBeLessThan(elapsedAfterEachStep[2])
  })

  it('caps steps per frame and drops the remainder (spiral-of-death guard)', () => {
    const clock = new SimulationClock({
      fixedDeltaSeconds: 1 / 60,
      maxSubStepsPerFrame: 3,
      maxFrameDeltaSeconds: 10,
    })
    const steps = runFrame(clock, 100 / 60)
    expect(steps).toBe(3)
    expect(clock.frameCount).toBe(3)
  })

  it('clamps huge frame deltas before accumulating', () => {
    const clock = new SimulationClock({
      fixedDeltaSeconds: 1,
      maxFrameDeltaSeconds: 2,
      maxSubStepsPerFrame: 100,
    })
    const steps = runFrame(clock, 1000)
    expect(steps).toBe(2)
  })

  it('does not advance while paused', () => {
    const clock = new SimulationClock({ fixedDeltaSeconds: 1 / 60 })
    clock.pause()
    const steps = runFrame(clock, 1)
    expect(steps).toBe(0)
    expect(clock.isPaused).toBe(true)
  })

  it('resets elapsed time, frame count, and accumulator', () => {
    const clock = new SimulationClock({ fixedDeltaSeconds: 1 / 60 })
    runFrame(clock, 1)
    clock.reset()
    expect(clock.elapsedSeconds).toBe(0)
    expect(clock.frameCount).toBe(0)
    expect(runFrame(clock, 1 / 60)).toBe(1)
  })
})
