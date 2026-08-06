import type { Force } from '../../../engine/forces/Force'
import type { BoidsBuffers } from '../BoidsBuffers'

export interface FlockingForceConfig {
  /** How far a boid can "see" a neighbor for alignment/cohesion purposes.
   * Also sets the spatial grid's cell size — see the module doc comment
   * below for why. */
  perceptionRadius?: number
  /** Neighbors closer than this actively push apart — smaller than
   * `perceptionRadius`, the same "separation radius nested inside a wider
   * perception radius" shape real boids algorithms use: avoid collisions
   * at close range, only align/flock at longer range. */
  separationRadius?: number
  strength?: {
    separation?: number
    alignment?: number
    cohesion?: number
  }
}

const DEFAULT_PERCEPTION_RADIUS = 1.1
const DEFAULT_SEPARATION_RADIUS = 0.45
const DEFAULT_SEPARATION_STRENGTH = 2.2
const DEFAULT_ALIGNMENT_STRENGTH = 1.1
const DEFAULT_COHESION_STRENGTH = 0.9
/** Normalizes `neighborDensity` into 0..1 — a boid with this many perceived
 * neighbors or more reads as "fully flocked" for rendering purposes. Purely
 * a display scale; doesn't affect any force magnitude. */
const EXPECTED_MAX_NEIGHBORS = 24

/** Guards every `1/distance` division below against a divide-by-zero when
 * two boids land (near) exactly on top of each other. */
const MIN_DISTANCE = 1e-4

/**
 * Reynolds' three classic flocking rules — separation, alignment, cohesion
 * — computed and applied together in one `Force`, not three, because all
 * three need the same neighbor set: finding it once per boid and applying
 * every rule in that same pass is both the standard boids implementation
 * shape and avoids tripling the neighbor-search cost that splitting them
 * into separate `Force` instances would mean (each would have to rebuild
 * or recompute neighbors independently, with no shared state between
 * `Force` instances to cache it in).
 *
 * This is the one piece of genuinely new engineering in the boids module.
 * Every other force in this codebase (particles, galaxy, and every other
 * boids force) reads a single global target and is therefore O(n) already;
 * this is the first force whose naive form is O(n²) — every boid checking
 * every other boid for proximity. A uniform spatial hash grid (built fresh
 * each `apply()` call, since positions move every step and can't be cached
 * across steps) turns that into effectively O(n): boids are bucketed into
 * cells sized to `perceptionRadius`, and each boid only has to check the
 * ~27 neighboring cells (itself plus one cell out in every direction)
 * instead of all `n - 1` other boids. This is what keeps boid counts in
 * the many hundreds smooth on a CPU-only module — see
 * `docs/boids/README.md` for why this stays CPU-only rather than porting
 * to the GPU this milestone.
 *
 * Deliberately no soft-edged falloff at `perceptionRadius`/
 * `separationRadius` the way single-target forces (Grab, GravityWell,
 * Predator, Leader) use — those need it because one hand crossing one
 * boundary is a single, visible, all-or-nothing snap. Here, each boid
 * continuously has *many* neighbors drifting in and out of range every
 * step; the aggregate steering vector already changes smoothly as
 * individual neighbors cross the boundary, the same way real flocks don't
 * visibly stutter as birds drift in and out of a given bird's sensory
 * range.
 */
export class FlockingForce implements Force<BoidsBuffers> {
  readonly id = 'flocking'
  enabled = true
  perceptionRadius: number
  separationRadius: number
  separationStrength: number
  alignmentStrength: number
  cohesionStrength: number

  constructor(config: FlockingForceConfig = {}) {
    this.perceptionRadius = config.perceptionRadius ?? DEFAULT_PERCEPTION_RADIUS
    this.separationRadius = config.separationRadius ?? DEFAULT_SEPARATION_RADIUS
    this.separationStrength = config.strength?.separation ?? DEFAULT_SEPARATION_STRENGTH
    this.alignmentStrength = config.strength?.alignment ?? DEFAULT_ALIGNMENT_STRENGTH
    this.cohesionStrength = config.strength?.cohesion ?? DEFAULT_COHESION_STRENGTH
  }

  apply(buffers: BoidsBuffers, _dt: number): void {
    const { positions, velocities, accelerations, neighborDensity, count } = buffers
    const grid = buildSpatialGrid(positions, count, this.perceptionRadius)
    const perceptionRadiusSquared = this.perceptionRadius * this.perceptionRadius
    const separationRadiusSquared = this.separationRadius * this.separationRadius

    for (let i = 0; i < count; i++) {
      const offset = i * 3
      const px = positions[offset]
      const py = positions[offset + 1]
      const pz = positions[offset + 2]
      const vx = velocities[offset]
      const vy = velocities[offset + 1]
      const vz = velocities[offset + 2]

      let separationX = 0
      let separationY = 0
      let separationZ = 0
      let velocitySumX = 0
      let velocitySumY = 0
      let velocitySumZ = 0
      let positionSumX = 0
      let positionSumY = 0
      let positionSumZ = 0
      let neighborCount = 0

      forEachNearbyIndex(grid, this.perceptionRadius, px, py, pz, (j) => {
        if (j === i) return
        const jOffset = j * 3
        const dx = px - positions[jOffset]
        const dy = py - positions[jOffset + 1]
        const dz = pz - positions[jOffset + 2]
        const squaredDistance = dx * dx + dy * dy + dz * dz
        if (squaredDistance > perceptionRadiusSquared) return

        neighborCount += 1
        velocitySumX += velocities[jOffset]
        velocitySumY += velocities[jOffset + 1]
        velocitySumZ += velocities[jOffset + 2]
        positionSumX += positions[jOffset]
        positionSumY += positions[jOffset + 1]
        positionSumZ += positions[jOffset + 2]

        if (squaredDistance < separationRadiusSquared) {
          const distance = Math.max(Math.sqrt(squaredDistance), MIN_DISTANCE)
          // Weighted by 1/distance² (unit direction times an extra 1/distance):
          // the closer a neighbor is, the more sharply a boid steers away.
          const weight = 1 / (distance * distance)
          separationX += (dx / distance) * weight
          separationY += (dy / distance) * weight
          separationZ += (dz / distance) * weight
        }
      })

      neighborDensity[i] = Math.min(neighborCount / EXPECTED_MAX_NEIGHBORS, 1)
      if (neighborCount === 0) continue

      // Alignment and cohesion are both the same "proportional correction
      // toward a target" shape every other force in this codebase already
      // uses (AttractorForce toward a position, GalacticRotationForce
      // toward a target speed) — just averaged over neighbors instead of
      // read from a single tracked point.
      const averageVelocityX = velocitySumX / neighborCount
      const averageVelocityY = velocitySumY / neighborCount
      const averageVelocityZ = velocitySumZ / neighborCount
      const averagePositionX = positionSumX / neighborCount
      const averagePositionY = positionSumY / neighborCount
      const averagePositionZ = positionSumZ / neighborCount

      accelerations[offset] +=
        separationX * this.separationStrength +
        (averageVelocityX - vx) * this.alignmentStrength +
        (averagePositionX - px) * this.cohesionStrength
      accelerations[offset + 1] +=
        separationY * this.separationStrength +
        (averageVelocityY - vy) * this.alignmentStrength +
        (averagePositionY - py) * this.cohesionStrength
      accelerations[offset + 2] +=
        separationZ * this.separationStrength +
        (averageVelocityZ - vz) * this.alignmentStrength +
        (averagePositionZ - pz) * this.cohesionStrength
    }
  }
}

type SpatialGrid = Map<string, number[]>

function cellKey(cellX: number, cellY: number, cellZ: number): string {
  return `${cellX},${cellY},${cellZ}`
}

/** Buckets every boid index into a cell keyed by its floor-divided
 * position — the whole grid, rebuilt fresh from current positions every
 * `apply()` call (see the class doc comment for why it can't be cached
 * across steps). */
function buildSpatialGrid(positions: Float32Array, count: number, cellSize: number): SpatialGrid {
  const grid: SpatialGrid = new Map()
  for (let i = 0; i < count; i++) {
    const offset = i * 3
    const key = cellKey(
      Math.floor(positions[offset] / cellSize),
      Math.floor(positions[offset + 1] / cellSize),
      Math.floor(positions[offset + 2] / cellSize),
    )
    const bucket = grid.get(key)
    if (bucket) {
      bucket.push(i)
    } else {
      grid.set(key, [i])
    }
  }
  return grid
}

/** Visits every boid index in the 3×3×3 block of cells surrounding
 * `(px, py, pz)` — a superset of "within `cellSize` of this point," since
 * cells are square and a point near a cell's corner can have a genuine
 * neighbor in a diagonal cell. Callers still filter by actual squared
 * distance, so this over-inclusion is harmless, just a cheap coarse pass
 * that turns an O(n) scan into a handful of Map lookups. */
function forEachNearbyIndex(
  grid: SpatialGrid,
  cellSize: number,
  px: number,
  py: number,
  pz: number,
  visit: (index: number) => void,
): void {
  const cellX = Math.floor(px / cellSize)
  const cellY = Math.floor(py / cellSize)
  const cellZ = Math.floor(pz / cellSize)

  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = grid.get(cellKey(cellX + dx, cellY + dy, cellZ + dz))
        if (!bucket) continue
        for (const index of bucket) {
          visit(index)
        }
      }
    }
  }
}
