import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'
import {
  CompressionForce,
  type CompressionForceConfig,
} from '../../simulations/galaxy/forces/CompressionForce'

export interface CompressionInteractionConfig {
  minConfidence?: number
  radius?: CompressionForceConfig['radius']
  strength?: CompressionForceConfig['strength']
  damping?: CompressionForceConfig['damping']
}

/**
 * Pinch, for the galaxy module: "compress nearby stars." Same shape as
 * `GravityWellInteraction` — owns a target ref and a `CompressionForce` —
 * differing only in which force and how tightly/strongly it's tuned, the
 * same `GrabInteraction`-vs-`AttractInteraction` relationship already
 * established for particles.
 */
export class CompressionInteraction implements Interaction<HandFrame> {
  readonly id = 'compression'
  readonly force: CompressionForce

  private readonly targetRef: { current: Vector3Tuple | null } = { current: null }
  private readonly minConfidence: number

  constructor(config: CompressionInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new CompressionForce({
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
