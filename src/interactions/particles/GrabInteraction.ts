import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'
import { GrabForce, type GrabForceConfig } from '../../simulations/particles/forces/GrabForce'

export interface GrabInteractionConfig {
  /** Same role as AttractInteraction's — see there for why this exists. */
  minConfidence?: number
  radius?: GrabForceConfig['radius']
  strength?: GrabForceConfig['strength']
  damping?: GrabForceConfig['damping']
}

/** Same shape as AttractInteraction/RepelInteraction/VortexInteraction —
 * owns a target ref and a Force. Driven by the Pinch gesture (see
 * gestures/hand/detectPinch.ts and App.tsx's gesture map): particles
 * within reach snap onto the hand rather than the whole cloud drifting
 * toward it. */
export class GrabInteraction implements Interaction<HandFrame> {
  readonly id = 'grab'
  readonly force: GrabForce

  private readonly targetRef: { current: Vector3Tuple | null } = { current: null }
  private readonly minConfidence: number

  constructor(config: GrabInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new GrabForce({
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
