/**
 * The glow/color visual logic for `BoidsRenderer` — a sibling of
 * `simulations/particles/particleGlowShading.ts` and
 * `simulations/galaxy/galaxyGlowShading.ts`, not built from either, since
 * all three modules color by a fundamentally different signal: particles
 * read *speed*, galaxy reads *radius from center*, boids read
 * *neighborDensity* — how flocked a boid currently is (see
 * `BoidsBuffers.neighborDensity`'s doc comment). This is the visual
 * signature specific to flocking: a tightly-packed cluster reads warm and
 * bright, a straggler drifting alone reads cool and dim, directly showing
 * the emergent structure `FlockingForce` produces rather than any single
 * tracked point.
 *
 * `neighborDensity` already arrives normalized to 0..1 (`FlockingForce`
 * does that normalization once, centrally), so — unlike particles' speed,
 * which needs a `uSpeedColorScale` uniform to map an unbounded speed into
 * a 0..1 blend — no extra scale uniform is needed here.
 */
export const BOIDS_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uLoneColor;
  uniform vec3 uFlockedColor;

  varying float vNeighborDensity;

  void main() {
    vec2 fromCenter = gl_PointCoord - vec2(0.5);
    float dist = length(fromCenter);
    if (dist > 0.5) discard;

    // Soft radial falloff — the same glow shape every point-sprite
    // renderer in this codebase shares.
    float alpha = smoothstep(0.5, 0.0, dist);
    vec3 color = mix(uLoneColor, uFlockedColor, vNeighborDensity);

    gl_FragColor = vec4(color, alpha);
  }
`

export const DEFAULT_BASE_SIZE = 0.14
/** Added to base size for a fully-flocked boid (`neighborDensity` == 1),
 * fading to zero for a lone straggler — the same "density reads as
 * bigger/brighter" cheap trick `galaxyGlowShading.ts`'s `coreSizeBoost`
 * uses for the galactic bulge, applied here to flock density instead of
 * radius. */
export const DEFAULT_DENSITY_SIZE_BOOST = 0.06
/** Cool, dim color for a boid with few or no current neighbors. */
export const DEFAULT_LONE_COLOR = '#64748b'
/** Warm, bright color for a boid deep inside a dense local cluster. */
export const DEFAULT_FLOCKED_COLOR = '#fde68a'

/** Shared prop shape `BoidsRenderer` accepts — mirrors `ParticleGlowProps`/
 * `GalaxyGlowProps`'s role for their modules. */
export interface BoidsGlowProps {
  /** World-space point size for a boid with zero neighbors. */
  baseSize?: number
  /** How much a fully-flocked boid's point size grows beyond `baseSize`. */
  densitySizeBoost?: number
  loneColor?: string
  flockedColor?: string
}
