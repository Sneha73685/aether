/** Structure-of-arrays kinematic state: any particle-like module (particles,
 * boids) satisfies this shape and can reuse the same integration step. */
export interface Kinematics {
  readonly count: number
  readonly positions: Float32Array
  readonly velocities: Float32Array
  readonly accelerations: Float32Array
}

/**
 * Semi-implicit (symplectic) Euler: velocity is updated from acceleration
 * first, then position is updated from the *new* velocity. Numerically
 * stable for oscillating/damped systems (e.g. drag, springs) in a way
 * plain explicit Euler isn't, at negligible extra cost — the standard
 * choice for real-time particle integration.
 *
 * Clears each particle's acceleration after integrating so the next
 * step's forces accumulate from zero.
 */
export function integrateSemiImplicitEuler(state: Kinematics, dt: number): void {
  const { positions, velocities, accelerations } = state
  const length = state.count * 3
  for (let i = 0; i < length; i++) {
    velocities[i] += accelerations[i] * dt
    positions[i] += velocities[i] * dt
    accelerations[i] = 0
  }
}
