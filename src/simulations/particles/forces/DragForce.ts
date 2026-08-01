import type { Force } from '../../../engine/forces/Force'
import type { ParticleBuffers } from '../ParticleBuffers'

export interface DragForceConfig {
  coefficient?: number
}

/** Linear drag: acceleration contribution opposes current velocity,
 * proportional to it. Keeps gravity-driven particles from accelerating
 * indefinitely and gives the system a settling behavior. */
export class DragForce implements Force<ParticleBuffers> {
  readonly id = 'drag'
  enabled = true
  coefficient: number

  constructor(config: DragForceConfig = {}) {
    this.coefficient = config.coefficient ?? 0.15
  }

  apply(buffers: ParticleBuffers, _dt: number): void {
    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      buffers.accelerations[offset] -= buffers.velocities[offset] * this.coefficient
      buffers.accelerations[offset + 1] -= buffers.velocities[offset + 1] * this.coefficient
      buffers.accelerations[offset + 2] -= buffers.velocities[offset + 2] * this.coefficient
    }
  }
}
