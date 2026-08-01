import type { Force } from '../../../engine/forces/Force'
import type { ParticleBuffers } from '../ParticleBuffers'

export interface GravityForceConfig {
  strength?: number
  direction?: readonly [number, number, number]
}

/** Public fields are mutated directly for live tuning (e.g. a future debug
 * panel) — a force is a small value-holder plus a pure `apply`, not
 * complex enough to warrant an `updateConfig` ceremony. */
export class GravityForce implements Force<ParticleBuffers> {
  readonly id = 'gravity'
  enabled = true
  strength: number
  direction: readonly [number, number, number]

  constructor(config: GravityForceConfig = {}) {
    this.strength = config.strength ?? 2
    this.direction = config.direction ?? [0, -1, 0]
  }

  apply(buffers: ParticleBuffers, _dt: number): void {
    const [dx, dy, dz] = this.direction
    const ax = dx * this.strength
    const ay = dy * this.strength
    const az = dz * this.strength
    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      buffers.accelerations[offset] += ax
      buffers.accelerations[offset + 1] += ay
      buffers.accelerations[offset + 2] += az
    }
  }
}
