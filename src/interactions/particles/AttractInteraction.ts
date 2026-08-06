import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'
import {
  AttractorForce,
  type AttractorForceConfig,
} from '../../simulations/particles/forces/AttractorForce'

export interface AttractInteractionConfig {
  /** Below this confidence, treat the hand as not present. MediaPipe
   * sometimes reports a low-confidence, noisy detection right as a hand
   * enters or leaves frame — without this the attractor target would
   * jitter to that half-detected position instead of just turning off. */
  minConfidence?: number
  strength?: AttractorForceConfig['strength']
  damping?: AttractorForceConfig['damping']
  radius?: AttractorForceConfig['radius']
}

/**
 * Migrated from the old `HandAttractorBinding` + inline `AttractorForce`
 * wiring in `App.tsx` — same defaults, same behavior, now expressed as a
 * self-contained interaction instead of a bespoke binding component. See
 * `RepelInteraction`/`VortexInteraction` (siblings in this folder) for
 * the same pattern applied to two new modes.
 *
 * Owns its own target ref and Force instance internally: nothing outside
 * this class needs to know an AttractorForce is involved, only that this
 * interaction has a `.force` to register with the particle simulation
 * (see `App.tsx`, the one place concrete enough to know that).
 */
export class AttractInteraction implements Interaction<HandFrame> {
  readonly id = 'attract'
  readonly force: AttractorForce

  private readonly targetRef: { current: Vector3Tuple | null } = { current: null }
  private readonly minConfidence: number

  constructor(config: AttractInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new AttractorForce({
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
