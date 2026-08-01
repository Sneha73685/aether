import { describe, expect, it } from 'vitest'
import { createParticleBuffers } from '../ParticleBuffers'
import { DragForce } from './DragForce'

describe('DragForce', () => {
  it('opposes the direction of current velocity', () => {
    const buffers = createParticleBuffers(1)
    buffers.velocities[0] = 10
    const force = new DragForce({ coefficient: 0.5 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeCloseTo(-5)
  })

  it('produces zero acceleration for a stationary particle', () => {
    const buffers = createParticleBuffers(1)
    const force = new DragForce({ coefficient: 0.5 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBe(0)
  })

  it('scales with the configured coefficient', () => {
    const weak = createParticleBuffers(1)
    const strong = createParticleBuffers(1)
    weak.velocities[0] = 4
    strong.velocities[0] = 4

    new DragForce({ coefficient: 0.1 }).apply(weak, 1 / 60)
    new DragForce({ coefficient: 0.9 }).apply(strong, 1 / 60)

    expect(Math.abs(strong.accelerations[0])).toBeGreaterThan(Math.abs(weak.accelerations[0]))
  })
})
