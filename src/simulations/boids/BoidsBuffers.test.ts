import { describe, expect, it } from 'vitest'
import { createBoidsBuffers, scatterBoidsInSphere } from './BoidsBuffers'

describe('createBoidsBuffers', () => {
  it('allocates zero-filled typed arrays sized for count boids', () => {
    const buffers = createBoidsBuffers(10)
    expect(buffers.count).toBe(10)
    expect(buffers.positions.length).toBe(30)
    expect(buffers.velocities.length).toBe(30)
    expect(buffers.accelerations.length).toBe(30)
    expect(buffers.neighborDensity.length).toBe(10)
    expect(buffers.positions.every((v) => v === 0)).toBe(true)
    expect(buffers.neighborDensity.every((v) => v === 0)).toBe(true)
  })
})

describe('scatterBoidsInSphere', () => {
  it('places every boid within radius of the origin', () => {
    const buffers = createBoidsBuffers(300)
    scatterBoidsInSphere(buffers, 4, 1.2)

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const x = buffers.positions[offset]
      const y = buffers.positions[offset + 1]
      const z = buffers.positions[offset + 2]
      expect(Math.hypot(x, y, z)).toBeLessThanOrEqual(4)
    }
  })

  it('gives every boid a velocity at exactly the requested speed', () => {
    const buffers = createBoidsBuffers(200)
    scatterBoidsInSphere(buffers, 4, 1.2)

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const vx = buffers.velocities[offset]
      const vy = buffers.velocities[offset + 1]
      const vz = buffers.velocities[offset + 2]
      expect(Math.hypot(vx, vy, vz)).toBeCloseTo(1.2, 5)
    }
  })

  it('does not bias velocity direction toward a single axis (isotropic scatter)', () => {
    const buffers = createBoidsBuffers(3000)
    scatterBoidsInSphere(buffers, 4, 1)

    let sumX = 0
    let sumY = 0
    let sumZ = 0
    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      sumX += buffers.velocities[offset]
      sumY += buffers.velocities[offset + 1]
      sumZ += buffers.velocities[offset + 2]
    }
    // A uniform direction distribution should average close to zero on
    // every axis over enough samples; a biased sampler (e.g. bunching near
    // the poles) would show a much larger residual.
    expect(Math.abs(sumX / buffers.count)).toBeLessThan(0.1)
    expect(Math.abs(sumY / buffers.count)).toBeLessThan(0.1)
    expect(Math.abs(sumZ / buffers.count)).toBeLessThan(0.1)
  })

  it('is biased toward smaller radii less than a naive linear sampler would be (uniform-in-volume)', () => {
    const buffers = createBoidsBuffers(3000)
    scatterBoidsInSphere(buffers, 4, 1)

    const innerHalfRadiusCount = countWithin(buffers, 2)
    // Volume scales with r^3, so a true uniform-in-volume distribution puts
    // (2/4)^3 = 12.5% of points within half the radius — far less than the
    // 50% a naive "random() * radius" sampler would put there.
    const fraction = innerHalfRadiusCount / buffers.count
    expect(fraction).toBeGreaterThan(0.05)
    expect(fraction).toBeLessThan(0.25)
  })

  it('clears accelerations and neighborDensity, overwriting any stale values', () => {
    const buffers = createBoidsBuffers(50)
    buffers.accelerations.fill(99)
    buffers.neighborDensity.fill(1)
    scatterBoidsInSphere(buffers, 4, 1.2)

    expect(buffers.accelerations.every((v) => v === 0)).toBe(true)
    expect(buffers.neighborDensity.every((v) => v === 0)).toBe(true)
  })

  it('is deterministic in shape (not values) across repeated calls — always overwrites in place', () => {
    const buffers = createBoidsBuffers(20)
    scatterBoidsInSphere(buffers, 4, 1.2)
    const firstRun = Float32Array.from(buffers.positions)
    scatterBoidsInSphere(buffers, 4, 1.2)

    expect(buffers.positions).not.toEqual(firstRun)
    for (let i = 0; i < buffers.count; i++) {
      expect(Number.isFinite(buffers.positions[i * 3])).toBe(true)
    }
  })
})

function countWithin(buffers: ReturnType<typeof createBoidsBuffers>, radius: number): number {
  let total = 0
  for (let i = 0; i < buffers.count; i++) {
    const offset = i * 3
    const x = buffers.positions[offset]
    const y = buffers.positions[offset + 1]
    const z = buffers.positions[offset + 2]
    if (Math.hypot(x, y, z) <= radius) total += 1
  }
  return total
}
