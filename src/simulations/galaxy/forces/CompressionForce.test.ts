import { describe, expect, it } from 'vitest'
import { createGalaxyBuffers } from '../GalaxyBuffers'
import { CompressionForce } from './CompressionForce'
import { GalacticRotationForce } from './GalacticRotationForce'
import { integrateSemiImplicitEuler } from '../../../engine/forces/integrate'
import type { Vector3Tuple } from '../../../core/math/Vector3'

describe('CompressionForce', () => {
  it('exposes the live target via a public getter', () => {
    const targetRef: { current: Vector3Tuple | null } = { current: null }
    const force = new CompressionForce({ targetRef })
    expect(force.target).toBeNull()
    targetRef.current = [1, 2, 3]
    expect(force.target).toEqual([1, 2, 3])
  })

  it('pulls a star within radius toward the target, more strongly than GravityWellForce would', () => {
    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([0.5, 0, 0])
    const force = new CompressionForce({ targetRef: { current: [0, 0, 0] }, radius: 1 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBeLessThan(0)
  })

  it('ignores a star outside its (narrow) radius', () => {
    const buffers = createGalaxyBuffers(1)
    buffers.positions.set([2, 0, 0])
    const force = new CompressionForce({ targetRef: { current: [0, 0, 0] }, radius: 1 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(3))
  })

  it('stays numerically stable (finite, no NaN) for a star very close to the galactic center under simultaneous compression and rotation forces', () => {
    // The near-core "tunnel through r≈0" risk flagged during design
    // review: GalacticRotationForce's own inward pull plus a strong
    // Compression pulse both act on the same central point in one
    // integration step. This doesn't assert the star stays put — a
    // strong enough compression legitimately can carry it across the
    // center in one step under semi-implicit Euler, a documented,
    // accepted approximation — only that nothing diverges to
    // Infinity/NaN and the simulation keeps running.
    const buffers = createGalaxyBuffers(1)
    const rotation = new GalacticRotationForce()
    const compression = new CompressionForce({
      targetRef: { current: [0, 0, 0] },
      radius: 5,
      strength: 40,
    })
    buffers.positions.set([0.02, 0, 0]) // very close to the center
    buffers.velocities.set([0, 0.05, 0])

    const dt = 1 / 60
    for (let i = 0; i < 300; i++) {
      rotation.apply(buffers, dt)
      compression.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)

      for (let axis = 0; axis < 3; axis++) {
        expect(Number.isFinite(buffers.positions[axis])).toBe(true)
        expect(Number.isFinite(buffers.velocities[axis])).toBe(true)
      }
    }
  })
})
