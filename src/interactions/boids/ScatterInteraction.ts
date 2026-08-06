import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import { ScatterForce, type ScatterForceConfig } from '../../simulations/boids/forces/ScatterForce'
import { SwipeDetector, type SwipeDetectorConfig } from '../../gestures/hand/SwipeDetector'

export interface ScatterInteractionConfig {
  minConfidence?: number
  strength?: ScatterForceConfig['strength']
  durationSeconds?: ScatterForceConfig['durationSeconds']
  softening?: ScatterForceConfig['softening']
  swipe?: SwipeDetectorConfig
}

/**
 * Swipe, for the boids module: "break formation." Structurally identical
 * to `interactions/particles/ShockwaveInteraction.ts`/
 * `interactions/galaxy/DensityWaveInteraction.ts` — event-triggered
 * rather than continuously read, owning its own independent
 * `SwipeDetector` (separate from the one the gesture-recognition
 * subsystem uses to decide "switch to scatter" in the first place) so a
 * second swipe re-triggers the pulse even while scatter is already the
 * active interaction. See `ShockwaveInteraction`'s doc comment for the
 * full "two independent detectors" reasoning.
 */
export class ScatterInteraction implements Interaction<HandFrame> {
  readonly id = 'scatter'
  readonly force: ScatterForce

  private readonly swipeDetector: SwipeDetector
  private readonly minConfidence: number

  constructor(config: ScatterInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new ScatterForce({
      strength: config.strength,
      durationSeconds: config.durationSeconds,
      softening: config.softening,
    })
    this.force.enabled = false
    this.swipeDetector = new SwipeDetector(config.swipe)
  }

  init(): void {
    // Nothing to allocate — the force and detector already exist from the
    // constructor.
  }

  activate(): void {
    this.force.enabled = true
  }

  deactivate(): void {
    this.force.enabled = false
    this.swipeDetector.reset()
  }

  onInputFrame(frame: HandFrame): void {
    if (!frame.isVisible || frame.confidence < this.minConfidence) {
      this.swipeDetector.reset()
      return
    }
    if (this.swipeDetector.update(frame)) {
      this.force.trigger(frame.position)
    }
  }

  dispose(): void {
    // No resources beyond the force, which the simulation owns disposing.
  }
}
