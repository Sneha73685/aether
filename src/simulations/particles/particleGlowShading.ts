/**
 * The glow/color visual logic shared by both particle renderers
 * (`ParticleRenderer`, CPU-backed; `GpuParticleRenderer`, GPU-backed).
 * Genuinely identical between the two — a soft radial falloff blended
 * from a cool color at rest to a hot color at speed — since it only
 * depends on a per-particle speed (`vSpeed`), not on *how* position/
 * velocity were obtained. Only the vertex shader (and how the `velocity`
 * value reaches it — a mutated CPU attribute vs. a sampled GPU texture)
 * differs between the two renderers; each defines its own vertex shader
 * next to its own renderer.
 */
export const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uCoolColor;
  uniform vec3 uHotColor;
  uniform float uSpeedColorScale;

  varying float vSpeed;

  void main() {
    vec2 fromCenter = gl_PointCoord - vec2(0.5);
    float dist = length(fromCenter);
    if (dist > 0.5) discard;

    // Soft radial falloff instead of a hard-edged square/circle — this is
    // the whole "glow" of the glow.
    float alpha = smoothstep(0.5, 0.0, dist);
    float heat = clamp(vSpeed * uSpeedColorScale, 0.0, 1.0);
    vec3 color = mix(uCoolColor, uHotColor, heat);

    gl_FragColor = vec4(color, alpha);
  }
`

export const DEFAULT_BASE_SIZE = 0.16
// Bumped up from 0.02/0.15 now that the interaction forces read locally
// (radius-gated, soft-edged) rather than globally: speed genuinely varies
// across the cloud in a single frame — particles caught by a hand vs. ones
// drifting at rest — and a stronger size/color response to that speed is
// what makes the local motion actually *visible* rather than uniform.
export const DEFAULT_SIZE_VELOCITY_SCALE = 0.03
export const DEFAULT_SPEED_COLOR_SCALE = 0.2
export const DEFAULT_COOL_COLOR = '#5eead4'
export const DEFAULT_HOT_COLOR = '#f0abfc'

/** Shared prop shape both renderers accept — the same tunable
 * size/color knobs, regardless of backend. */
export interface ParticleGlowProps {
  /** World-space point size at zero velocity. Small because it's scaled
   * by viewport height in the shader, matching how three.js's own
   * PointsMaterial derives on-screen size from `sizeAttenuation` — see
   * the vertex shader below. Approximate for the current camera/scene
   * scale (fov 50, camera at z=8, scene half-extent ~4); there's no live
   * rendering session in this environment to tune it against visually. */
  baseSize?: number
  /** How much a particle's speed (world units/sec) adds to its size. */
  sizeVelocityScale?: number
  /** How much a particle's speed maps to the cool→hot color blend below.
   * Small because typical particle speeds are single digits; this scales
   * that into a roughly 0..1 blend factor. */
  speedColorScale?: number
  /** Color at rest / low speed. */
  coolColor?: string
  /** Color at high speed — a fast-moving particle (mid-shockwave,
   * orbiting in Vortex, snapping into Grab) reads as "hotter." */
  hotColor?: string
}
