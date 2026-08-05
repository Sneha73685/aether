import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'
import { RepelForce, type RepelForceConfig } from '../../simulations/particles/forces/RepelForce'

export interface RepelInteractionConfig {
  /** Same role as AttractInteraction's — see there for why this exists. */
  minConfidence?: number
  strength?: RepelForceConfig['strength']
  softening?: RepelForceConfig['softening']
}

/** Same shape as AttractInteraction — owns a target ref and a Force,
 * differing only in which Force and what "presence" gates it. Particles
 * move away from the tracked hand instead of toward it. */
export class RepelInteraction implements Interaction<HandFrame> {
  readonly id = 'repel'
  readonly force: RepelForce

  private readonly targetRef: { current: Vector3Tuple | null } = { current: null }
  private readonly minConfidence: number

  constructor(config: RepelInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new RepelForce({
      targetRef: this.targetRef,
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
