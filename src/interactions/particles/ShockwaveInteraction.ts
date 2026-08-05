import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import {
  ShockwaveForce,
  type ShockwaveForceConfig,
} from '../../simulations/particles/forces/ShockwaveForce'
import { SwipeDetector, type SwipeDetectorConfig } from '../../gestures/hand/SwipeDetector'

export interface ShockwaveInteractionConfig {
  minConfidence?: number
  strength?: ShockwaveForceConfig['strength']
  durationSeconds?: ShockwaveForceConfig['durationSeconds']
  softening?: ShockwaveForceConfig['softening']
  swipe?: SwipeDetectorConfig
}

/**
 * The one interaction driven by an *event* rather than a held pose or a
 * continuously-read position. `InteractionManager.activate('shockwave')`
 * is a no-op if shockwave is already the active interaction (correct,
 * existing behavior — re-activating an already-active continuous mode
 * really is a no-op for Attract/Repel/Vortex/Grab/Focus) but a *second*
 * swipe while shockwave is already active should still fire a new pulse.
 *
 * Resolved without touching `InteractionManager` or the `Interaction`
 * interface at all: this class owns its *own* `SwipeDetector` instance,
 * separate from the one the gesture-recognition subsystem uses to decide
 * "switch to shockwave" in the first place (see
 * `gestures/hand/HandGestureRecognizer.ts` and
 * `interactions/react/GestureInteractionBinding.tsx`). Every incoming
 * frame — delivered the same way every other interaction receives them,
 * via the existing `InteractionInputBinding` → `manager.onInputFrame` →
 * `onInputFrame` — is fed to this detector too; whenever *it* recognizes
 * a swipe, this interaction triggers its own force's pulse, regardless of
 * whether the outer gesture recognizer's cooldown has it "quiet" right
 * now. Two independent detectors, each serving a different decision.
 */
export class ShockwaveInteraction implements Interaction<HandFrame> {
  readonly id = 'shockwave'
  readonly force: ShockwaveForce

  private readonly swipeDetector: SwipeDetector
  private readonly minConfidence: number

  constructor(config: ShockwaveInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new ShockwaveForce({
      strength: config.strength,
      durationSeconds: config.durationSeconds,
      softening: config.softening,
    })
    this.force.enabled = false
    this.swipeDetector = new SwipeDetector(config.swipe)
  }

  init(): void {
    // Nothing to allocate — the force and detector already exist from
    // the constructor.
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
