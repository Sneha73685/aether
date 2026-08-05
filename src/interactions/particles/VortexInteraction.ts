import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'
import { VortexForce, type VortexForceConfig } from '../../simulations/particles/forces/VortexForce'

export interface VortexInteractionConfig {
  /** Same role as AttractInteraction's — see there for why this exists. */
  minConfidence?: number
  axis?: VortexForceConfig['axis']
  tangentialStrength?: VortexForceConfig['tangentialStrength']
  inwardStrength?: VortexForceConfig['inwardStrength']
  softening?: VortexForceConfig['softening']
}

/** Same shape as AttractInteraction/RepelInteraction — owns a target ref
 * and a Force. Particles orbit around the tracked hand instead of moving
 * directly toward or away from it. */
export class VortexInteraction implements Interaction<HandFrame> {
  readonly id = 'vortex'
  readonly force: VortexForce

  private readonly targetRef: { current: Vector3Tuple | null } = { current: null }
  private readonly minConfidence: number

  constructor(config: VortexInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new VortexForce({
      targetRef: this.targetRef,
      axis: config.axis,
      tangentialStrength: config.tangentialStrength,
      inwardStrength: config.inwardStrength,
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
