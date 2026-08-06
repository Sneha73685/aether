import { describe, expect, it } from 'vitest'
import { createBoidsBuffers } from '../BoidsBuffers'
import { FlockingForce } from './FlockingForce'

describe('FlockingForce', () => {
  it('does nothing to a boid with no neighbors within perceptionRadius', () => {
    const buffers = createBoidsBuffers(2)
    buffers.positions.set([0, 0, 0, 100, 0, 0]) // far apart
    const force = new FlockingForce({ perceptionRadius: 1 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations).toEqual(new Float32Array(6))
    expect(buffers.neighborDensity[0]).toBe(0)
    expect(buffers.neighborDensity[1]).toBe(0)
  })

  it('separation pushes two very close boids apart', () => {
    const buffers = createBoidsBuffers(2)
    buffers.positions.set([0, 0, 0, 0.1, 0, 0]) // well within separationRadius
    const force = new FlockingForce({ perceptionRadius: 1, separationRadius: 0.4 })

    force.apply(buffers, 1 / 60)

    // Boid 0 is pushed toward -x (away from boid 1); boid 1 pushed toward +x.
    expect(buffers.accelerations[0]).toBeLessThan(0)
    expect(buffers.accelerations[3]).toBeGreaterThan(0)
  })

  it('alignment steers a boid toward the average neighbor velocity', () => {
    const buffers = createBoidsBuffers(2)
    buffers.positions.set([0, 0, 0, 0.9, 0, 0]) // within perceptionRadius, outside separationRadius
    buffers.velocities.set([0, 0, 0, 5, 0, 0]) // neighbor moving fast in +x
    const force = new FlockingForce({
      perceptionRadius: 1,
      separationRadius: 0.2,
      strength: { separation: 0, alignment: 1, cohesion: 0 },
    })

    force.apply(buffers, 1 / 60)

    // Boid 0 should accelerate toward the neighbor's +x velocity.
    expect(buffers.accelerations[0]).toBeGreaterThan(0)
  })

  it('cohesion steers a boid toward the local neighbor centroid', () => {
    const buffers = createBoidsBuffers(2)
    buffers.positions.set([0, 0, 0, 0.9, 0, 0])
    const force = new FlockingForce({
      perceptionRadius: 1,
      separationRadius: 0.2,
      strength: { separation: 0, alignment: 0, cohesion: 1 },
    })

    force.apply(buffers, 1 / 60)

    // Boid 0 should accelerate toward +x, toward boid 1's position.
    expect(buffers.accelerations[0]).toBeGreaterThan(0)
    // Boid 1 should accelerate toward -x, toward boid 0's position.
    expect(buffers.accelerations[3]).toBeLessThan(0)
  })

  it('ignores neighbors farther than perceptionRadius for alignment/cohesion', () => {
    const buffers = createBoidsBuffers(2)
    buffers.positions.set([0, 0, 0, 5, 0, 0])
    buffers.velocities.set([0, 0, 0, 5, 0, 0])
    const force = new FlockingForce({ perceptionRadius: 1 })

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).toBe(0)
  })

  it('writes neighborDensity proportional to how many neighbors a boid has', () => {
    const buffers = createBoidsBuffers(4)
    // Boids 0-2 form a tight cluster (each sees the other two); boid 3 sits
    // far away, entirely alone.
    buffers.positions.set([0, 0, 0, 0.3, 0, 0, 0, 0.3, 0, 100, 100, 100])
    const force = new FlockingForce({ perceptionRadius: 1 })

    force.apply(buffers, 1 / 60)

    expect(buffers.neighborDensity[0]).toBeGreaterThan(buffers.neighborDensity[3])
    expect(buffers.neighborDensity[0]).toBeGreaterThan(0)
    expect(buffers.neighborDensity[3]).toBe(0)
    expect(buffers.neighborDensity[0]).toBeLessThanOrEqual(1)
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createBoidsBuffers(2)
    buffers.positions.set([0, 0, 0, 0.1, 0, 0])
    buffers.accelerations[0] = 100
    const force = new FlockingForce()

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).not.toBe(100)
  })

  it('the spatial grid finds the same neighbor set a brute-force O(n²) scan would', () => {
    const count = 150
    const buffers = createBoidsBuffers(count)
    // A pseudo-random but deterministic scatter, dense enough that most
    // boids have several neighbors and the grid's 27-cell neighborhood
    // logic is meaningfully exercised (not just "everyone in one cell").
    let seed = 42
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed / 0x7fffffff
    }
    for (let i = 0; i < count; i++) {
      const offset = i * 3
      buffers.positions[offset] = (rand() - 0.5) * 4
      buffers.positions[offset + 1] = (rand() - 0.5) * 4
      buffers.positions[offset + 2] = (rand() - 0.5) * 4
      buffers.velocities[offset] = rand() - 0.5
      buffers.velocities[offset + 1] = rand() - 0.5
      buffers.velocities[offset + 2] = rand() - 0.5
    }

    const perceptionRadius = 0.8
    const force = new FlockingForce({ perceptionRadius, separationRadius: 0.3 })
    force.apply(buffers, 1 / 60)
    const gridDensity = Float32Array.from(buffers.neighborDensity)

    // Brute-force reference: recompute expected neighbor counts directly.
    const expectedCounts = new Array<number>(count).fill(0)
    const radiusSquared = perceptionRadius * perceptionRadius
    for (let i = 0; i < count; i++) {
      for (let j = 0; j < count; j++) {
        if (i === j) continue
        const dx = buffers.positions[i * 3] - buffers.positions[j * 3]
        const dy = buffers.positions[i * 3 + 1] - buffers.positions[j * 3 + 1]
        const dz = buffers.positions[i * 3 + 2] - buffers.positions[j * 3 + 2]
        if (dx * dx + dy * dy + dz * dz <= radiusSquared) expectedCounts[i] += 1
      }
    }

    for (let i = 0; i < count; i++) {
      const expectedDensity = Math.min(expectedCounts[i] / 24, 1)
      expect(gridDensity[i]).toBeCloseTo(expectedDensity, 5)
    }
  })
})
