import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'
import {
  PredatorForce,
  type PredatorForceConfig,
} from '../../simulations/boids/forces/PredatorForce'

export interface PredatorInteractionConfig {
  /** Below this confidence, treat the hand as not present — same role as
   * particles' `AttractInteraction.minConfidence`. */
  minConfidence?: number
  radius?: PredatorForceConfig['radius']
  strength?: PredatorForceConfig['strength']
  softening?: PredatorForceConfig['softening']
}

/**
 * Open hand, for the boids module: "flee." Structurally identical to
 * `interactions/galaxy/GravityWellInteraction.ts` — owns a target ref and
 * a Force, gates on visibility/confidence, clears the target on
 * deactivate so re-activating later doesn't jump to a stale position.
 * Only the concrete force differs.
 */
export class PredatorInteraction implements Interaction<HandFrame> {
  readonly id = 'predator'
  readonly force: PredatorForce

  private readonly targetRef: { current: Vector3Tuple | null } = { current: null }
  private readonly minConfidence: number

  constructor(config: PredatorInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new PredatorForce({
      targetRef: this.targetRef,
      radius: config.radius,
      strength: config.strength,
      softening: config.softening,
    })
    this.force.enabled = false
  }

  init(): void {
    // Nothing to allocate — the force already exists from the constructor.
  }

  activate(): void {
    this.force.enabled = true
  }

  deactivate(): void {
    this.force.enabled = false
    this.targetRef.current = null
  }

  onInputFrame(frame: HandFrame): void {
    this.targetRef.current =
      frame.isVisible && frame.confidence >= this.minConfidence ? frame.position : null
  }

  dispose(): void {
    // No resources beyond the force, which the simulation owns disposing.
  }
}
