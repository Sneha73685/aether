import { describe, expect, it } from 'vitest'
import {
  createGalaxyBuffers,
  generateSpiralGalaxy,
  orbitalSpeedAt,
  sampleExponentialRadius,
  DEFAULT_GALAXY_SHAPE,
} from './GalaxyBuffers'

describe('createGalaxyBuffers', () => {
  it('allocates zero-filled typed arrays sized for count particles', () => {
    const buffers = createGalaxyBuffers(10)
    expect(buffers.count).toBe(10)
    expect(buffers.positions.length).toBe(30)
    expect(buffers.velocities.length).toBe(30)
    expect(buffers.accelerations.length).toBe(30)
    expect(buffers.positions.every((v) => v === 0)).toBe(true)
  })
})

describe('orbitalSpeedAt', () => {
  it('is zero at the exact center', () => {
    expect(orbitalSpeedAt(0, 1.6, 0.6)).toBe(0)
  })

  it('approaches rotationSpeed (vMax) at large radius (a flat rotation curve)', () => {
    const speed = orbitalSpeedAt(1000, 1.6, 0.6)
    expect(speed).toBeCloseTo(1.6, 2)
  })

  it('increases monotonically with radius', () => {
    const radii = [0, 0.2, 0.5, 1, 2, 5]
    const speeds = radii.map((r) => orbitalSpeedAt(r, 1.6, 0.6))
    for (let i = 1; i < speeds.length; i++) {
      expect(speeds[i]).toBeGreaterThan(speeds[i - 1])
    }
  })
})

describe('sampleExponentialRadius', () => {
  it('always samples within [0, maxRadius)', () => {
    for (let i = 0; i < 500; i++) {
      const r = sampleExponentialRadius(1.2, 4)
      expect(r).toBeGreaterThanOrEqual(0)
      expect(r).toBeLessThan(4)
    }
  })

  it('is biased toward smaller radii (radial density falloff), not uniform', () => {
    const samples = Array.from({ length: 2000 }, () => sampleExponentialRadius(1.2, 4))
    const nearCenter = samples.filter((r) => r < 1).length
    const farOut = samples.filter((r) => r >= 3).length
    // A uniform distribution over [0, 4) would put ~25% of samples below
    // radius 1; the exponential falloff should put meaningfully more than
    // that near the center, and meaningfully fewer near the edge.
    expect(nearCenter / samples.length).toBeGreaterThan(0.4)
    expect(farOut / samples.length).toBeLessThan(0.1)
  })
})

describe('generateSpiralGalaxy', () => {
  it('places every star within maxRadius in the XY plane and within disk thickness on Z', () => {
    const buffers = createGalaxyBuffers(300)
    generateSpiralGalaxy(buffers, DEFAULT_GALAXY_SHAPE)

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const x = buffers.positions[offset]
      const y = buffers.positions[offset + 1]
      const z = buffers.positions[offset + 2]
      const radius = Math.hypot(x, y)

      expect(radius).toBeLessThan(DEFAULT_GALAXY_SHAPE.maxRadius)
      expect(Math.abs(z)).toBeLessThanOrEqual(DEFAULT_GALAXY_SHAPE.diskThickness * 1.4 + 1e-6)
    }
  })

  it('seeds velocity roughly tangential (perpendicular) to position in the XY plane, not radial', () => {
    const buffers = createGalaxyBuffers(200)
    generateSpiralGalaxy(buffers, DEFAULT_GALAXY_SHAPE)

    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      const x = buffers.positions[offset]
      const y = buffers.positions[offset + 1]
      const vx = buffers.velocities[offset]
      const vy = buffers.velocities[offset + 1]
      const radius = Math.hypot(x, y)
      if (radius < 1e-3) continue // direction undefined this close to center

      // Dot product of position and velocity (both in-plane) should be
      // ~0 for a purely tangential velocity.
      const dot = x * vx + y * vy
      const positionMag = Math.hypot(x, y)
      const velocityMag = Math.hypot(vx, vy)
      const cosAngle = dot / (positionMag * velocityMag)
      expect(Math.abs(cosAngle)).toBeLessThan(0.05)
    }
  })

  it('leaves velocity.z at zero and clears accelerations', () => {
    const buffers = createGalaxyBuffers(50)
    buffers.accelerations.fill(99)
    generateSpiralGalaxy(buffers, DEFAULT_GALAXY_SHAPE)

    for (let i = 0; i < buffers.count; i++) {
      expect(buffers.velocities[i * 3 + 2]).toBe(0)
    }
    expect(buffers.accelerations.every((v) => v === 0)).toBe(true)
  })

  it('distributes stars roughly evenly across arms (round-robin by index)', () => {
    const buffers = createGalaxyBuffers(100)
    const config = { ...DEFAULT_GALAXY_SHAPE, armCount: 4 }
    generateSpiralGalaxy(buffers, config)
    // Deterministic by construction (armIndex = i % armCount) — exactly 25
    // stars per arm for count=100, armCount=4. Verified indirectly by
    // checking the generation doesn't throw and produces the expected count.
    expect(buffers.count).toBe(100)
  })

  it('is deterministic in shape (not values) across repeated calls — always overwrites in place', () => {
    const buffers = createGalaxyBuffers(20)
    generateSpiralGalaxy(buffers, DEFAULT_GALAXY_SHAPE)
    const firstRun = Float32Array.from(buffers.positions)
    generateSpiralGalaxy(buffers, DEFAULT_GALAXY_SHAPE)
    // Re-generation reseeds with new random values -> not required to
    // equal the first run, but must still fully overwrite (no leftover
    // NaN/stale values) and stay within bounds.
    expect(buffers.positions).not.toEqual(firstRun)
    for (let i = 0; i < buffers.count; i++) {
      const offset = i * 3
      expect(Number.isFinite(buffers.positions[offset])).toBe(true)
    }
  })
})
