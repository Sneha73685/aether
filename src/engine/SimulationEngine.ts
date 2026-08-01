import { SimulationClock, type ClockConfig } from './Clock'
import { EventEmitter } from './EventEmitter'
import type { Simulation, SimulationContext } from './Simulation'

export interface EngineConfig {
  clock?: ClockConfig
}

export interface SimulationStepStats {
  readonly id: string
  /** Wall-clock time the simulation's last `step()` call took, in
   * milliseconds. Feeds Phase 8's performance monitor. */
  readonly lastStepMs: number
  /** Whatever the simulation's own `getDebugSummary()` returned, verbatim.
   * Absent if the module doesn't implement it. */
  readonly debugSummary?: Readonly<Record<string, string | number>>
}

export interface EngineStats {
  readonly isRunning: boolean
  readonly elapsedSeconds: number
  readonly frame: number
  readonly simulations: readonly SimulationStepStats[]
  /** Smoothed render frame rate — how often `step()` is actually being
   * called, not the simulation's fixed step rate (those two differ:
   * a 144Hz display still steps a 60Hz-fixed-timestep simulation at
   * 60Hz). 0 until at least one frame has been observed. */
  readonly fps: number
}

/** Exponential-smoothing factor for the FPS estimate: low enough that a
 * single slow frame (a GC pause, a dropped frame) doesn't make the
 * displayed number visibly jump, since this feeds a debug readout meant
 * to convey a trend, not instantaneous per-frame timing. */
const FPS_SMOOTHING_FACTOR = 0.1

export interface EngineEvents {
  'simulation:registered': { id: string }
  'simulation:unregistered': { id: string }
  /** Fired once per render frame, after every fixed step for that frame
   * has run — the signal renderers wait for before reading buffers. */
  stepped: { elapsedSeconds: number; frame: number }
  /** A simulation's step() threw. The engine isolates the failure (skips
   * that simulation for the step) so one broken module can't take down
   * every other module sharing the frame loop. */
  error: { error: unknown; simulationId: string }
}

/**
 * Orchestrates the simulation update loop: owns the clock, the registry of
 * active simulations, and lifecycle (start/pause/reset/dispose).
 *
 * Deliberately not a singleton — instantiated explicitly (see
 * `engine/react/SimulationEngineProvider`) so each React tree/test owns an
 * isolated instance instead of fighting over shared global state.
 *
 * `step()` is expected to be called exactly once per rendered frame, by a
 * single caller (see `EngineStepper`). The engine has no requestAnimationFrame
 * loop of its own — R3F's Canvas already owns the only one that should exist.
 */
export class SimulationEngine {
  private readonly clock: SimulationClock
  private readonly emitter = new EventEmitter<EngineEvents>()
  private readonly simulations = new Map<string, Simulation>()
  private readonly lastStepMs = new Map<string, number>()
  private running = true
  private fps = 0

  constructor(config: EngineConfig = {}) {
    this.clock = new SimulationClock(config.clock)
  }

  register(simulation: Simulation): void {
    if (this.simulations.has(simulation.id)) {
      throw new Error(`Simulation "${simulation.id}" is already registered`)
    }
    simulation.init()
    this.simulations.set(simulation.id, simulation)
    this.emitter.emit('simulation:registered', { id: simulation.id })
  }

  unregister(id: string): void {
    const simulation = this.simulations.get(id)
    if (!simulation) return
    simulation.dispose()
    this.simulations.delete(id)
    this.lastStepMs.delete(id)
    this.emitter.emit('simulation:unregistered', { id })
  }

  /** Advance the simulation by one rendered frame's worth of real time. */
  step(frameDeltaSeconds: number): void {
    // Tracked ahead of the running check: this measures the render frame
    // rate (how often step() is being called at all), which is still
    // meaningful while paused — a debug overlay showing "60fps, paused"
    // is more informative than one that goes silent.
    this.updateFps(frameDeltaSeconds)

    if (!this.running) return

    const subSteps = this.clock.beginFrame(frameDeltaSeconds)
    for (let i = 0; i < subSteps; i++) {
      this.clock.advance()
      const context: SimulationContext = {
        elapsedSeconds: this.clock.elapsedSeconds,
        fixedDeltaSeconds: this.clock.fixedDeltaSeconds,
        frame: this.clock.frameCount,
      }
      for (const simulation of this.simulations.values()) {
        const start = performance.now()
        try {
          simulation.step(this.clock.fixedDeltaSeconds, context)
        } catch (error) {
          this.emitter.emit('error', { error, simulationId: simulation.id })
        }
        this.lastStepMs.set(simulation.id, performance.now() - start)
      }
    }

    if (subSteps > 0) {
      this.emitter.emit('stepped', {
        elapsedSeconds: this.clock.elapsedSeconds,
        frame: this.clock.frameCount,
      })
    }
  }

  start(): void {
    this.running = true
  }

  pause(): void {
    this.running = false
  }

  get isRunning(): boolean {
    return this.running
  }

  reset(): void {
    this.clock.reset()
    for (const simulation of this.simulations.values()) {
      simulation.reset()
    }
  }

  getStats(): EngineStats {
    return {
      isRunning: this.running,
      elapsedSeconds: this.clock.elapsedSeconds,
      frame: this.clock.frameCount,
      simulations: Array.from(this.simulations.entries()).map(([id, simulation]) => ({
        id,
        lastStepMs: this.lastStepMs.get(id) ?? 0,
        debugSummary: simulation.getDebugSummary?.(),
      })),
      fps: this.fps,
    }
  }

  private updateFps(frameDeltaSeconds: number): void {
    if (frameDeltaSeconds <= 0) return
    const instantaneous = 1 / frameDeltaSeconds
    this.fps =
      this.fps === 0 ? instantaneous : this.fps + (instantaneous - this.fps) * FPS_SMOOTHING_FACTOR
  }

  on<K extends keyof EngineEvents>(
    event: K,
    listener: (payload: EngineEvents[K]) => void,
  ): () => void {
    return this.emitter.on(event, listener)
  }

  dispose(): void {
    for (const id of Array.from(this.simulations.keys())) {
      this.unregister(id)
    }
    this.emitter.clear()
    this.running = false
  }
}
