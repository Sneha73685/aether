/**
 * The glow/color visual logic for `GalaxyRenderer` — a sibling of
 * `simulations/particles/particleGlowShading.ts`, not built from it,
 * since the two modules color particles by fundamentally different
 * signals: particles read *speed* (how fast is this particle moving
 * right now); galaxy reads *radius* (how far from the galactic center is
 * this star). Both share the same soft-radial-falloff point-sprite shape
 * and the same "compute the color input fresh from state already
 * available, no extra stored per-star field" principle.
 */
export const GALAXY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCoreColor;
  uniform vec3 uRimColor;
  uniform float uMaxRadius;

  varying float vRadius;

  void main() {
    vec2 fromCenter = gl_PointCoord - vec2(0.5);
    float dist = length(fromCenter);
    if (dist > 0.5) discard;

    float alpha = smoothstep(0.5, 0.0, dist);
    float radialFraction = clamp(vRadius / uMaxRadius, 0.0, 1.0);
    vec3 color = mix(uCoreColor, uRimColor, radialFraction);

    gl_FragColor = vec4(color, alpha);
  }
`

export const DEFAULT_BASE_SIZE = 0.05
/** Added to base size near the core, fading to zero at `maxRadius` — a
 * cheap way to make the central bulge read as denser/brighter without a
 * second stored per-star field, on top of the density-from-generation
 * effect additive blending already gives arms vs. interarm regions. */
export const DEFAULT_CORE_SIZE_BOOST = 0.05
export const DEFAULT_MAX_RADIUS = 4
/** Warm, older-population core color. */
export const DEFAULT_CORE_COLOR = '#fff4d6'
/** Cooler, young-star-forming outer-disk color. */
export const DEFAULT_RIM_COLOR = '#7fb2ff'

/** Shared prop shape `GalaxyRenderer` accepts — mirrors
 * `ParticleGlowProps`'s role for the particle module, one level down
 * since there's currently only one galaxy renderer (no GPU backend yet,
 * see `docs/galaxy/README.md`), but kept as a named, documented type
 * rather than inlined, for the same reason `ParticleGlowProps` is: a
 * clear, single place these tunables and their rationale live. */
export interface GalaxyGlowProps {
  baseSize?: number
  coreSizeBoost?: number
  /** Must match the simulation's `GalaxyShapeConfig.maxRadius` for the
   * color gradient and size falloff to span the actual star field —
   * passed separately rather than read off the simulation, since the
   * renderer depends only on `GalaxyBuffers` (positions), never on
   * `GalaxySimulation` or its config, the same seam
   * `ParticleRenderer`/`ParticleBuffers` establishes. */
  maxRadius?: number
  coreColor?: string
  rimColor?: string
}
