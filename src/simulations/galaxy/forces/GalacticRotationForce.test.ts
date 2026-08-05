import { describe, expect, it } from 'vitest'
import { createGalaxyBuffers } from '../GalaxyBuffers'
import { GalacticRotationForce } from './GalacticRotationForce'
import { integrateSemiImplicitEuler } from '../../../engine/forces/integrate'

describe('GalacticRotationForce', () => {
  it('keeps a star already on the target circular orbit in a stable, bounded orbit', () => {
    const buffers = createGalaxyBuffers(1)
    const radius = 2
    const force = new GalacticRotationForce({ rotationSpeed: 1.6, coreRadius: 0.6 })
    const targetSpeed = (1.6 * radius) / Math.sqrt(radius * radius + 0.6 * 0.6)

    buffers.positions.set([radius, 0, 0])
    buffers.velocities.set([0, targetSpeed, 0]) // tangential, matching the target curve

    const dt = 1 / 60
    let minRadius = Infinity
    let maxRadius = 0
    for (let i = 0; i < 600; i++) {
      force.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
      const r = Math.hypot(buffers.positions[0], buffers.positions[1])
      minRadius = Math.min(minRadius, r)
      maxRadius = Math.max(maxRadius, r)
    }

    // A star starting exactly on its target orbit should stay close to
    // that radius indefinitely, not spiral in or fly outward.
    expect(minRadius).toBeGreaterThan(radius * 0.85)
    expect(maxRadius).toBeLessThan(radius * 1.15)
  })

  it('pulls a star with too little tangential speed back toward the target curve (tangential correction)', () => {
    const buffers = createGalaxyBuffers(1)
    const radius = 2
    const force = new GalacticRotationForce({ rotationSpeed: 1.6, coreRadius: 0.6 })
    const targetSpeed = (1.6 * radius) / Math.sqrt(radius * radius + 0.6 * 0.6)

    buffers.positions.set([radius, 0, 0])
    buffers.velocities.set([0, targetSpeed * 0.2, 0]) // badly underspeed for this radius

    const dt = 1 / 60
    for (let i = 0; i < 300; i++) {
      force.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
    }

    // Recompute the star's actual tangential speed at its current position.
    const x = buffers.positions[0]
    const y = buffers.positions[1]
    const vx = buffers.velocities[0]
    const vy = buffers.velocities[1]
    const r = Math.hypot(x, y)
    const tangentialSpeed = (vx * -y + vy * x) / r
    const currentTarget = (1.6 * r) / Math.sqrt(r * r + 0.6 * 0.6)

    // Should have relaxed close to whatever the target curve says at its
    // (possibly shifted) current radius, not stayed underspeed forever.
    expect(tangentialSpeed).toBeGreaterThan(currentTarget * 0.7)
  })

  it('damps radial drift instead of letting it oscillate forever', () => {
    const buffers = createGalaxyBuffers(1)
    const force = new GalacticRotationForce()
    buffers.positions.set([2, 0, 0])
    buffers.velocities.set([1.5, 0, 0]) // moving straight outward, no tangential component at all

    const dt = 1 / 60
    const radialSpeeds: number[] = []
    for (let i = 0; i < 300; i++) {
      force.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
      const x = buffers.positions[0]
      const y = buffers.positions[1]
      const vx = buffers.velocities[0]
      const vy = buffers.velocities[1]
      const r = Math.hypot(x, y)
      if (r > 1e-6) {
        radialSpeeds.push(Math.abs((vx * x + vy * y) / r))
      }
    }

    // Radial speed should trend down over time (damped), not stay large
    // or grow.
    const earlyAverage = radialSpeeds.slice(0, 20).reduce((a, b) => a + b, 0) / 20
    const lateAverage = radialSpeeds.slice(-20).reduce((a, b) => a + b, 0) / 20
    expect(lateAverage).toBeLessThan(earlyAverage)
  })

  it('pulls a star away from the disk plane (Z) back toward Z=0', () => {
    const buffers = createGalaxyBuffers(1)
    const force = new GalacticRotationForce()
    buffers.positions.set([2, 0, 0.8]) // bumped out of the disk plane
    buffers.velocities.set([0, 1, 0])

    const dt = 1 / 60
    for (let i = 0; i < 200; i++) {
      force.apply(buffers, dt)
      integrateSemiImplicitEuler(buffers, dt)
    }

    expect(Math.abs(buffers.positions[2])).toBeLessThan(0.1)
  })

  it('stays finite and does not blow up for a star exactly at the center', () => {
    const buffers = createGalaxyBuffers(1)
    const force = new GalacticRotationForce()
    buffers.positions.set([0, 0, 0])
    buffers.velocities.set([0, 0, 0])

    force.apply(buffers, 1 / 60)

    expect(Number.isFinite(buffers.accelerations[0])).toBe(true)
    expect(Number.isFinite(buffers.accelerations[1])).toBe(true)
    expect(Number.isFinite(buffers.accelerations[2])).toBe(true)
  })

  it('accumulates onto existing acceleration rather than overwriting it', () => {
    const buffers = createGalaxyBuffers(1)
    const force = new GalacticRotationForce()
    buffers.positions.set([2, 0, 0])
    buffers.accelerations[0] = 100

    force.apply(buffers, 1 / 60)

    expect(buffers.accelerations[0]).not.toBe(100)
  })
})
