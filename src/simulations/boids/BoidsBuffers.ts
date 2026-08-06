import type { Kinematics } from '../../engine/forces/integrate'

/**
 * Structure-of-arrays boid state — `count`/`positions`/`velocities`/
 * `accelerations` are the exact same shape `ParticleBuffers` and
 * `GalaxyBuffers` use (all extend `Kinematics`), so
 * `engine/forces/integrate.ts`'s `integrateSemiImplicitEuler` applies here
 * completely unmodified, the same reuse `GalaxyBuffers`'s doc comment
 * already documents.
 *
 * `neighborDensity` is the one boids-specific addition: how flocked a boid
 * currently is (0..1, normalized neighbor count), written by
 * `FlockingForce` each step as a byproduct of the neighbor search it
 * already does for separation/alignment/cohesion, and read by
 * `BoidsRenderer` to color tightly-flocked boids differently from
 * stragglers — the flocking module's equivalent of particles reading
 * `velocity` (speed) and galaxy reading `position` (radius) as their
 * color-driving signal. `integrateSemiImplicitEuler` only reads the four
 * `Kinematics` fields, so this extra array is simply invisible to it.
 */
export interface BoidsBuffers extends Kinematics {
  readonly count: number
  readonly positions: Float32Array
  readonly velocities: Float32Array
  readonly accelerations: Float32Array
  readonly neighborDensity: Float32Array
}

export function createBoidsBuffers(count: number): BoidsBuffers {
  return {
    count,
    positions: new Float32Array(count * 3),
    velocities: new Float32Array(count * 3),
    accelerations: new Float32Array(count * 3),
    neighborDensity: new Float32Array(count),
  }
}

/**
 * Fills `buffers` with a uniform-volume random distribution inside a
 * bounding sphere of `radius`, each boid given a random-direction velocity
 * at exactly `speed`. Unlike particles (which start at rest — Gravity/Drag
 * take it from there) or a respawned galaxy star (which starts on its
 * target orbital curve), a boid needs *some* nonzero, non-correlated
 * initial velocity for `FlockingForce`'s alignment rule to mean anything
 * from frame one — aligning to a neighbor's velocity is meaningless if
 * every velocity is the zero vector. Overwrites in place, used for both
 * initial generation and `BoidsSimulation.reset()`.
 */
export function scatterBoidsInSphere(buffers: BoidsBuffers, radius: number, speed: number): void {
  const { positions, velocities, accelerations, neighborDensity, count } = buffers
  for (let i = 0; i < count; i++) {
    const offset = i * 3

    // Uniform-in-volume point inside the sphere: a uniform direction times
    // a radius drawn so that density doesn't bunch up near the center the
    // way `Math.random() * radius` would (volume grows with r², so the
    // cube root of a uniform sample is the correct radial distribution).
    const direction = randomUnitVector()
    const sampledRadius = radius * Math.cbrt(Math.random())
    positions[offset] = direction[0] * sampledRadius
    positions[offset + 1] = direction[1] * sampledRadius
    positions[offset + 2] = direction[2] * sampledRadius

    const velocityDirection = randomUnitVector()
    velocities[offset] = velocityDirection[0] * speed
    velocities[offset + 1] = velocityDirection[1] * speed
    velocities[offset + 2] = velocityDirection[2] * speed

    accelerations[offset] = 0
    accelerations[offset + 1] = 0
    accelerations[offset + 2] = 0
    neighborDensity[i] = 0
  }
}

/** Uniform random point on the unit sphere via normalized Gaussian
 * components — the standard way to avoid the polar/axis bunching a naive
 * "random spherical angles" approach produces. */
function randomUnitVector(): [number, number, number] {
  let x: number
  let y: number
  let z: number
  let lengthSquared: number
  // Reject only the vanishingly rare near-zero draw (all three Gaussian
  // samples landing at once near the origin), not a shape-biasing region —
  // keeps this a uniform distribution over directions, unlike rejection
  // sampling inside a cube.
  do {
    x = gaussianSample()
    y = gaussianSample()
    z = gaussianSample()
    lengthSquared = x * x + y * y + z * z
  } while (lengthSquared < 1e-12)
  const length = Math.sqrt(lengthSquared)
  return [x / length, y / length, z / length]
}

/** Standard normal sample via the Box-Muller transform. */
function gaussianSample(): number {
  const u1 = Math.max(Math.random(), Number.EPSILON)
  const u2 = Math.random()
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2)
}
