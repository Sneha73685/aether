export interface ClockConfig {
  /** Seconds per simulation step. Defaults to 1/60 — decouples simulation
   * stability from display refresh rate. */
  fixedDeltaSeconds?: number
  /** Hard cap on fixed steps run per real frame. Without this, a stalled
   * tab (backgrounded, debugger paused) resuming with a huge frameDelta
   * would try to "catch up" with thousands of steps in one tick — the
   * classic fixed-timestep spiral of death. */
  maxSubStepsPerFrame?: number
  /** Real frame deltas larger than this are clamped before accumulating,
   * for the same spiral-of-death reason. */
  maxFrameDeltaSeconds?: number
}

const DEFAULT_CLOCK_CONFIG: Required<ClockConfig> = {
  fixedDeltaSeconds: 1 / 60,
  maxSubStepsPerFrame: 5,
  maxFrameDeltaSeconds: 0.25,
}

/**
 * Fixed-timestep clock with a frame-delta accumulator (the standard
 * "Fix Your Timestep" pattern). Simulations always step by the same dt
 * regardless of display refresh rate, which matters once physics-like
 * modules (fluid, boids, gravity) are involved — a variable dt makes
 * those numerically unstable and non-reproducible.
 *
 * Trade-off: render updates are visually capped at `fixedDeltaSeconds`
 * (60Hz by default) even on a 144Hz display, since there's no state
 * interpolation between steps. Interpolation is a real future option —
 * `accumulatorRemainder` is exposed as the seam for it — but isn't
 * implemented in Phase 2 because it isn't visibly necessary yet.
 */
export class SimulationClock {
  readonly fixedDeltaSeconds: number
  private readonly maxSubSteps: number
  private readonly maxFrameDelta: number

  private accumulator = 0
  private elapsed = 0
  private frame = 0
  private paused = false

  constructor(config: ClockConfig = {}) {
    this.fixedDeltaSeconds = config.fixedDeltaSeconds ?? DEFAULT_CLOCK_CONFIG.fixedDeltaSeconds
    this.maxSubSteps = config.maxSubStepsPerFrame ?? DEFAULT_CLOCK_CONFIG.maxSubStepsPerFrame
    this.maxFrameDelta = config.maxFrameDeltaSeconds ?? DEFAULT_CLOCK_CONFIG.maxFrameDeltaSeconds
  }

  get elapsedSeconds(): number {
    return this.elapsed
  }

  get frameCount(): number {
    return this.frame
  }

  get isPaused(): boolean {
    return this.paused
  }

  /** 0..1 fraction of a fixed step left un-simulated this frame. Not
   * consumed anywhere yet — reserved for future render interpolation. */
  get accumulatorRemainder(): number {
    return this.accumulator / this.fixedDeltaSeconds
  }

  /**
   * Feeds a real frame delta and returns how many fixed steps are due.
   * Deliberately does NOT advance elapsed time or frame count itself —
   * call `advance()` exactly that many times, once per simulated step. If
   * this method advanced elapsed/frame in one batch up front, every
   * substep within the same frame would see the *final* elapsed/frame
   * value instead of its own, breaking anything that reads
   * SimulationContext to detect per-step progress.
   */
  beginFrame(frameDeltaSeconds: number): number {
    if (this.paused) return 0

    this.accumulator += Math.min(frameDeltaSeconds, this.maxFrameDelta)

    let due = 0
    while (this.accumulator >= this.fixedDeltaSeconds && due < this.maxSubSteps) {
      this.accumulator -= this.fixedDeltaSeconds
      due += 1
    }

    // Hit the cap while still owing time: drop the remainder rather than
    // let it carry over and force a catch-up burst next frame too.
    if (due === this.maxSubSteps) {
      this.accumulator = 0
    }

    return due
  }

  /** Advances elapsed time and frame count by exactly one fixed step. */
  advance(): void {
    this.elapsed += this.fixedDeltaSeconds
    this.frame += 1
  }

  pause(): void {
    this.paused = true
  }

  resume(): void {
    this.paused = false
  }

  reset(): void {
    this.accumulator = 0
    this.elapsed = 0
    this.frame = 0
  }
}
