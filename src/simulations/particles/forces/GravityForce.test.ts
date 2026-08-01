import { describe, expect, it } from 'vitest'
import { createParticleBuffers } from '../ParticleBuffers'
import { GravityForce } from './GravityForce'

describe('GravityForce', () => {
  it('adds strength * direction to every particle acceleration', () => {
    const buffers = createParticleBuffers(2)
    const force = new GravityForce({ strength: 3, direction: [0, -1, 0] })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[1]).toBeCloseTo(-3)
    expect(buffers.accelerations[4]).toBeCloseTo(-3)
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createParticleBuffers(1)
    buffers.accelerations[1] = 5
    const force = new GravityForce({ strength: 2, direction: [0, -1, 0] })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[1]).toBeCloseTo(3)
  })
})
