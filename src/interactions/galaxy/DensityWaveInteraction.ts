import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import {
  DensityWaveForce,
  type DensityWaveForceConfig,
} from '../../simulations/galaxy/forces/DensityWaveForce'
import { SwipeDetector, type SwipeDetectorConfig } from '../../gestures/hand/SwipeDetector'

export interface DensityWaveInteractionConfig {
  minConfidence?: number
  strength?: DensityWaveForceConfig['strength']
  durationSeconds?: DensityWaveForceConfig['durationSeconds']
  waveSpeed?: DensityWaveForceConfig['waveSpeed']
  waveWidth?: DensityWaveForceConfig['waveWidth']
  heightBumpScale?: DensityWaveForceConfig['heightBumpScale']
  swipe?: SwipeDetectorConfig
}

/**
 * Swipe, for the galaxy module: "create a travelling density wave." The
 * same event-driven exception `interactions/particles/
 * ShockwaveInteraction.ts` already establishes — owns its *own*
 * `SwipeDetector` instance, separate from the one the app-level gesture
 * recognizer uses to decide "switch to this interaction" in the first
 * place, so a second swipe while this is already the active interaction
 * still fires a new wave rather than being a no-op (since
 * `InteractionManager.activate(id)` is idempotent for an
 * already-active id — correct behavior for every held-pose interaction,
 * wrong for an event like this one). See `ShockwaveInteraction` for the
 * full reasoning; this is the same resolution, reapplied.
 */
export class DensityWaveInteraction implements Interaction<HandFrame> {
  readonly id = 'density-wave'
  readonly force: DensityWaveForce

  private readonly swipeDetector: SwipeDetector
  private readonly minConfidence: number

  constructor(config: DensityWaveInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new DensityWaveForce({
      strength: config.strength,
      durationSeconds: config.durationSeconds,
      waveSpeed: config.waveSpeed,
      waveWidth: config.waveWidth,
      heightBumpScale: config.heightBumpScale,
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
