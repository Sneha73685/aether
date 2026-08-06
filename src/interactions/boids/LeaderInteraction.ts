import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'
import { LeaderForce, type LeaderForceConfig } from '../../simulations/boids/forces/LeaderForce'

export interface LeaderInteractionConfig {
  minConfidence?: number
  strength?: LeaderForceConfig['strength']
  damping?: LeaderForceConfig['damping']
  radius?: LeaderForceConfig['radius']
}

/**
 * Point, for the boids module: "follow." Structurally identical to
 * `interactions/galaxy/GravityWellInteraction.ts` — owns a target ref and
 * a Force, gates on visibility/confidence, clears the target on
 * deactivate. Only the concrete force differs.
 */
export class LeaderInteraction implements Interaction<HandFrame> {
  readonly id = 'leader'
  readonly force: LeaderForce

  private readonly targetRef: { current: Vector3Tuple | null } = { current: null }
  private readonly minConfidence: number

  constructor(config: LeaderInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new LeaderForce({
      targetRef: this.targetRef,
      strength: config.strength,
      damping: config.damping,
      radius: config.radius,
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
