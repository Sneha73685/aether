import type { Kinematics } from '../../engine/forces/integrate'

/**
 * Structure-of-arrays particle state. Flat typed arrays (not an array of
 * `{x,y,z}` objects) so the same memory can later be handed to a Web
 * Worker or, once the GPU backend lands in Phase 5, uploaded directly as
 * a texture/vertex buffer without a conversion step.
 */
export interface ParticleBuffers extends Kinematics {
  readonly count: number
  readonly positions: Float32Array
  readonly velocities: Float32Array
  readonly accelerations: Float32Array
}

export function createParticleBuffers(count: number): ParticleBuffers {
  return {
    count,
    positions: new Float32Array(count * 3),
    velocities: new Float32Array(count * 3),
    accelerations: new Float32Array(count * 3),
  }
}

/** Scatters particles randomly inside a cube and zeroes velocity, for
 * initial placement or a full reset. */
export function scatterInBox(buffers: ParticleBuffers, halfExtent: number): void {
  for (let i = 0; i < buffers.count; i++) {
    const offset = i * 3
    buffers.positions[offset] = (Math.random() * 2 - 1) * halfExtent
    buffers.positions[offset + 1] = Math.random() * halfExtent * 2
    buffers.positions[offset + 2] = (Math.random() * 2 - 1) * halfExtent
    buffers.velocities[offset] = 0
    buffers.velocities[offset + 1] = 0
    buffers.velocities[offset + 2] = 0
  }
}
