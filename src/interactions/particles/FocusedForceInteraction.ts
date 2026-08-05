import type { Interaction } from '../Interaction'
import type { HandFrame } from '../../input/hand/HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'
import {
  FocusedForce,
  type FocusedForceConfig,
} from '../../simulations/particles/forces/FocusedForce'
import { INDEX_PIP_INDEX, INDEX_TIP_INDEX } from '../../gestures/hand/geometry'

export interface FocusedForceInteractionConfig {
  minConfidence?: number
  strength?: FocusedForceConfig['strength']
  coneWidth?: FocusedForceConfig['coneWidth']
  maxRange?: FocusedForceConfig['maxRange']
}

function normalize(vector: Vector3Tuple): Vector3Tuple {
  const length = Math.hypot(vector[0], vector[1], vector[2])
  if (length === 0) return [0, 0, 0]
  return [vector[0] / length, vector[1] / length, vector[2] / length]
}

/**
 * Driven by the Point gesture: unlike the other five interactions, this
 * one needs more than `frame.position` (the palm center) — a directional
 * beam needs an origin (the fingertip) *and* an aim direction, both
 * derived from `frame.landmarks` directly. The direction is the index
 * finger's own PIP→tip vector (the same two landmark indices
 * `gestures/hand/geometry.ts` already names for its finger-extension
 * checks), reused here rather than re-declared, since both places mean
 * the exact same "index finger's pointing segment."
 */
export class FocusedForceInteraction implements Interaction<HandFrame> {
  readonly id = 'focus'
  readonly force: FocusedForce

  private readonly originRef: { current: Vector3Tuple | null } = { current: null }
  private readonly directionRef: { current: Vector3Tuple | null } = { current: null }
  private readonly minConfidence: number

  constructor(config: FocusedForceInteractionConfig = {}) {
    this.minConfidence = config.minConfidence ?? 0.6
    this.force = new FocusedForce({
      originRef: this.originRef,
      directionRef: this.directionRef,
      strength: config.strength,
      coneWidth: config.coneWidth,
      maxRange: config.maxRange,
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
    this.originRef.current = null
    this.directionRef.current = null
  }

  onInputFrame(frame: HandFrame): void {
    if (
      !frame.isVisible ||
      frame.confidence < this.minConfidence ||
      frame.landmarks.length <= INDEX_TIP_INDEX
    ) {
      this.originRef.current = null
      this.directionRef.current = null
      return
    }

    const pip = frame.landmarks[INDEX_PIP_INDEX].position
    const tip = frame.landmarks[INDEX_TIP_INDEX].position
    this.originRef.current = tip
    this.directionRef.current = normalize([tip[0] - pip[0], tip[1] - pip[1], tip[2] - pip[2]])
  }

  dispose(): void {
    // No resources beyond the force, which the simulation owns disposing.
  }
}
