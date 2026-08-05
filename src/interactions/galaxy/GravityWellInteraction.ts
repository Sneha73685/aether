import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'
import {
  GravityWellForce,
  type GravityWellForceConfig,
} from '../../simulations/galaxy/forces/GravityWellForce'

export interface GravityWellInteractionConfig {
  /** Below this confidence, treat the hand as not present — same role as
   * `AttractInteraction`'s `minConfidence`. */
  minConfidence?: number
  radius?: GravityWellForceConfig['radius']
  strength?: GravityWellForceConfig['strength']
  damping?: GravityWellForceConfig['damping']
}

/**
 * Open hand, for the galaxy module: "distort the local gravitational
 * field." Structurally identical to `interactions/particles/
 * AttractInteraction.ts` — owns a target ref and a Force, gates on
 * visibility/confidence, clears the target on deactivate so re-activating
 * later doesn't jump to a stale position. Only the concrete force differs.
 */
export class GravityWellInteraction implements Interaction<HandFrame> {
  readonly id = 'gravity-well'
  readonly force: GravityWellForce

  private readonly targetRef: { current: Vector3Tuple | null } = { current: null }
  private readonly minConfidence: number

  constructor(config: GravityWellInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new GravityWellForce({
      targetRef: this.targetRef,
      radius: config.radius,
      strength: config.strength,
      damping: config.damping,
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
