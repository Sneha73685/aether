import { describe, expect, it } from 'vitest'
import { integrateSemiImplicitEuler, type Kinematics } from './integrate'

function createState(count: number): Kinematics {
  return {
    count,
    positions: new Float32Array(count * 3),
    velocities: new Float32Array(count * 3),
    accelerations: new Float32Array(count * 3),
  }
}

describe('integrateSemiImplicitEuler', () => {
  it('updates velocity from acceleration, then position from the new velocity', () => {
    const state = createState(1)
    state.accelerations[1] = 10 // downward acceleration on Y
    const dt = 0.1

    integrateSemiImplicitEuler(state, dt)

    expect(state.velocities[1]).toBeCloseTo(1) // v = a*dt = 10*0.1
    expect(state.positions[1]).toBeCloseTo(0.1) // p = v*dt (uses the *new* v)
  })

  it('clears acceleration after integrating', () => {
    const state = createState(1)
    state.accelerations[0] = 5
    integrateSemiImplicitEuler(state, 0.1)
    expect(state.accelerations[0]).toBe(0)
  })

  it('integrates every particle in a multi-particle buffer independently', () => {
    const state = createState(2)
    state.accelerations[0] = 1 // particle 0, x
    state.accelerations[4] = 2 // particle 1, y (offset 3 + 1)

    integrateSemiImplicitEuler(state, 1)

    expect(state.velocities[0]).toBeCloseTo(1)
    expect(state.velocities[4]).toBeCloseTo(2)
    expect(state.velocities[1]).toBe(0)
  })

  it('accumulates velocity across repeated steps under constant acceleration', () => {
    const state = createState(1)
    const dt = 1 / 60
    for (let i = 0; i < 60; i++) {
      state.accelerations[1] = -9.8
      integrateSemiImplicitEuler(state, dt)
    }
    expect(state.velocities[1]).toBeCloseTo(-9.8, 1)
  })
})
