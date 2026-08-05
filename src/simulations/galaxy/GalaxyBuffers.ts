import type { Kinematics } from '../../engine/forces/integrate'

/**
 * Structure-of-arrays star state — deliberately the exact same shape as
 * `simulations/particles/ParticleBuffers.ts`'s `ParticleBuffers` (both
 * extend `Kinematics`), so `engine/forces/integrate.ts`'s
 * `integrateSemiImplicitEuler` applies here completely unmodified. This is
 * the shape the engine's own `Kinematics` doc comment anticipated: "any
 * particle-like module... can reuse the same integration step."
 *
 * The galaxy disk lies in the **XY plane** (`radius = length(x, y)`), with
 * Z as the thin disk-thickness axis — a deliberate difference from
 * particles' Y-up convention. `CAMERA_CONFIG.position` is `[0, 0, 8]`,
 * looking down -Z, so a disk in the XY plane is what the *default*,
 * unrotated camera sees face-on; a disk in the XZ plane (particles'
 * ground plane) would be viewed edge-on by default, reading as a line
 * instead of a spiral.
 */
export interface GalaxyBuffers extends Kinematics {
  readonly count: number
  readonly positions: Float32Array
  readonly velocities: Float32Array
  readonly accelerations: Float32Array
}

export function createGalaxyBuffers(count: number): GalaxyBuffers {
  return {
    count,
    positions: new Float32Array(count * 3),
    velocities: new Float32Array(count * 3),
    accelerations: new Float32Array(count * 3),
  }
}

/** Shape/generation tuning — all approximate, chosen without a live
 * rendering session in this environment to visually calibrate against,
 * same caveat as every other visual constant in this project. */
export interface GalaxyShapeConfig {
  /** Number of spiral arms. Real spiral galaxies are usually 2 (grand
   * design) or many, loosely wound (flocculent); 2 is the more
   * recognizable "spiral galaxy" silhouette. */
  armCount: number
  /** Radians of angle added per world unit of radius — how tightly the
   * arms wind. Larger values wind tighter, faster (visually), over a
   * given radius. */
  windingFactor: number
  /** Scale length of the radial exponential falloff — most stars land
   * within a few multiples of this, matching a real disk galaxy's
   * exponential surface-brightness profile. */
  scaleLength: number
  /** Hard outer edge — no star spawns beyond this radius. */
  maxRadius: number
  /** Shapes both the rotation curve (see `orbitalSpeedAt`) and how much
   * fatter the disk is near the center (the central bulge). */
  coreRadius: number
  /** Base disk half-thickness (Z scatter) at large radius, before the
   * near-core bulge multiplier is applied. */
  diskThickness: number
  /** Angular scatter added around each arm's centerline, in radians — arms
   * have width instead of being infinitely thin curves. */
  armScatter: number
  /** `vMax` in the flat rotation-curve formula — the speed stars
   * asymptotically approach at large radius. Deliberately tuned low
   * (a slow rotation): differential rotation (inner stars orbiting faster
   * than outer ones) inevitably winds the spiral pattern tighter over
   * time in a rotation-curve simulation like this one — the same reason
   * real astrophysics needed density-wave theory to explain how spiral
   * arms persist. A slow rotation speed keeps that winding from being
   * visually obvious across a normal interactive session; it isn't
   * counteracted with a fake corrective force, since that would cross
   * from "physically inspired" into "faking a result." */
  rotationSpeed: number
}

export const DEFAULT_GALAXY_SHAPE: GalaxyShapeConfig = {
  armCount: 2,
  windingFactor: 0.6,
  scaleLength: 1.2,
  maxRadius: 4,
  coreRadius: 0.6,
  diskThickness: 0.06,
  armScatter: 0.35,
  rotationSpeed: 1.6,
}

/**
 * Target tangential orbital speed at a given radius: rises near the
 * center, flattens out at large radius (`vMax · r / √(r² + coreRadius²)`
 * → `vMax` as `r → ∞`) — a standard, cheap approximation of a real
 * spiral galaxy's flat rotation curve (the observed fact, attributed to
 * dark matter, that orbital speed doesn't fall off with radius the way
 * pure Keplerian motion around a central mass would). Shared by
 * generation (seeding each star's initial velocity) and
 * `GalacticRotationForce` (the per-step target every star is pulled
 * toward), so the two never disagree about what "in orbit" means.
 */
export function orbitalSpeedAt(radius: number, rotationSpeed: number, coreRadius: number): number {
  return (rotationSpeed * radius) / Math.sqrt(radius * radius + coreRadius * coreRadius)
}

/**
 * Samples a radius from an exponential distribution truncated to
 * `[0, maxRadius)` — the closed-form inverse CDF, not rejection sampling,
 * so this always terminates in one draw regardless of how `scaleLength`
 * and `maxRadius` relate. Produces the "radial density falloff"
 * requirement: far more stars land near the center than near the edge.
 */
export function sampleExponentialRadius(scaleLength: number, maxRadius: number): number {
  const u = Math.random()
  const normalization = 1 - Math.exp(-maxRadius / scaleLength)
  return -scaleLength * Math.log(1 - u * normalization)
}

/**
 * Fills `buffers` with a spiral-galaxy star distribution: exponential
 * radial falloff, logarithmic-spiral arm assignment, a fattened central
 * bulge, and initial velocities already seeded onto the target orbital
 * curve (see `orbitalSpeedAt`) so stars read as "in orbit" from the very
 * first rendered frame rather than needing to visibly "spin up" from
 * rest. Overwrites in place — used for both initial generation and
 * `GalaxySimulation.reset()`.
 */
export function generateSpiralGalaxy(
  buffers: GalaxyBuffers,
  config: GalaxyShapeConfig = DEFAULT_GALAXY_SHAPE,
): void {
  for (let i = 0; i < buffers.count; i++) {
    writeSpiralStar(buffers, i, config)
  }
}

/**
 * Generates and writes a single star at index `i` — the per-star half of
 * `generateSpiralGalaxy`'s loop, factored out so
 * `GalaxySimulation`'s escape-radius respawn (a star flung out by a
 * strong gesture force) can reseed just one star from the exact same
 * distribution, without duplicating the spiral math. `armIndex = i %
 * armCount` means which arm a respawned star lands on depends on its
 * buffer slot, same as at initial generation — deterministic, not
 * re-randomized, so repeated respawns of the same slot don't bias the
 * arm distribution over time.
 */
export function writeSpiralStar(
  buffers: GalaxyBuffers,
  i: number,
  config: GalaxyShapeConfig,
): void {
  const { positions, velocities, accelerations } = buffers
  const {
    armCount,
    windingFactor,
    scaleLength,
    maxRadius,
    coreRadius,
    diskThickness,
    armScatter,
    rotationSpeed,
  } = config
  const offset = i * 3

  const radius = sampleExponentialRadius(scaleLength, maxRadius)
  const armIndex = i % armCount
  const armBaseAngle = (armIndex / armCount) * Math.PI * 2
  const scatter = (Math.random() - 0.5) * armScatter
  const angle = armBaseAngle + radius * windingFactor + scatter

  const x = Math.cos(angle) * radius
  const y = Math.sin(angle) * radius

  // Fatter near the core (a central bulge), thinner at large radius —
  // real spiral galaxies have a roughly spherical bulge and a thin disk.
  const bulgeFactor = coreRadius / (radius + coreRadius)
  const thickness = diskThickness * (0.4 + bulgeFactor)
  const z = (Math.random() * 2 - 1) * thickness

  positions[offset] = x
  positions[offset + 1] = y
  positions[offset + 2] = z

  const speed = orbitalSpeedAt(radius, rotationSpeed, coreRadius)
  const radiusSafe = Math.max(radius, 1e-6)
  // Tangent direction in the XY plane, perpendicular to the radial
  // vector (x, y) -> (-y, x) normalized.
  velocities[offset] = (-y / radiusSafe) * speed
  velocities[offset + 1] = (x / radiusSafe) * speed
  velocities[offset + 2] = 0

  accelerations[offset] = 0
  accelerations[offset + 1] = 0
  accelerations[offset + 2] = 0
}
