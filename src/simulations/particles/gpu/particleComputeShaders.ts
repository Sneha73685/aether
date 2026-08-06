/**
 * GLSL source for the two `GPUComputationRenderer` "variables" that
 * replace `ParticleSimulation.step()`'s CPU loop (see `GpuParticleSimulation`).
 *
 * Every uniform declared here has a matching, identically-named field
 * `GpuParticleSimulation.step()` sets from `buildForceUniforms()`'s output
 * — the two files must be kept in sync by hand, since GLSL strings aren't
 * type-checked against the TS uniform-building code. The naming
 * convention is `u<Force><Field>` (e.g. `uAttractorTarget`), one block per
 * force, in the same order `buildForceUniforms.ts` declares them.
 *
 * `FORCES_GLSL` is the GLSL port of all 8 CPU `Force` classes' `apply()`
 * math (see `simulations/particles/forces/*.ts` for the original,
 * commented CPU versions this mirrors line-for-line) into one
 * `computeAcceleration(position, velocity)` function, gated per-force by
 * `enabled`/`hasTarget`/`active` uniforms exactly like the CPU path's
 * `if (force.enabled) force.apply(...)`. It's concatenated into *both*
 * shaders below rather than shared via any GLSL-level include mechanism
 * (`GPUComputationRenderer` compiles each variable as a fully independent
 * program, there is no `#include`) — and deliberately evaluated once per
 * shader, not computed once and passed between them: `GPUComputationRenderer`
 * feeds every variable's texture dependencies from the *pre-step* state,
 * so if the position shader merely read the velocity *texture* it would
 * see last frame's velocity (explicit Euler), not the velocity this same
 * step just computed (semi-implicit Euler — what the CPU integrator does,
 * and what e.g. AttractorForce's critically-damped-spring behavior was
 * tuned against). Recomputing the ~8-force sum a second time is the
 * accepted cost of keeping both textures numerically consistent with the
 * CPU path, without restructuring into multi-render-target output.
 */
const FORCES_GLSL = /* glsl */ `
  uniform bool uGravityEnabled;
  uniform vec3 uGravityAccel;

  uniform bool uDragEnabled;
  uniform float uDragCoefficient;

  uniform bool uAttractorEnabled;
  uniform bool uAttractorHasTarget;
  uniform vec3 uAttractorTarget;
  uniform float uAttractorStrength;
  uniform float uAttractorDamping;
  uniform float uAttractorRadius;

  uniform bool uRepelEnabled;
  uniform bool uRepelHasTarget;
  uniform vec3 uRepelTarget;
  uniform float uRepelStrength;
  uniform float uRepelSoftening;

  uniform bool uVortexEnabled;
  uniform bool uVortexHasTarget;
  uniform vec3 uVortexTarget;
  uniform vec3 uVortexAxis;
  uniform float uVortexTangentialStrength;
  uniform float uVortexInwardStrength;
  uniform float uVortexSoftening;

  uniform bool uGrabEnabled;
  uniform bool uGrabHasTarget;
  uniform vec3 uGrabTarget;
  uniform float uGrabRadius;
  uniform float uGrabStrength;
  uniform float uGrabDamping;

  uniform bool uShockwaveEnabled;
  uniform bool uShockwaveActive;
  uniform vec3 uShockwaveOrigin;
  uniform float uShockwaveRemainingFraction;
  uniform float uShockwaveStrength;
  uniform float uShockwaveSoftening;

  uniform bool uFocusEnabled;
  uniform bool uFocusHasBeam;
  uniform vec3 uFocusOrigin;
  uniform vec3 uFocusDirection;
  uniform float uFocusStrength;
  uniform float uFocusConeWidth;
  uniform float uFocusMaxRange;

  vec3 computeAcceleration(vec3 position, vec3 velocity) {
    vec3 accel = vec3(0.0);

    if (uGravityEnabled) {
      accel += uGravityAccel;
    }

    if (uDragEnabled) {
      accel -= velocity * uDragCoefficient;
    }

    if (uAttractorEnabled && uAttractorHasTarget) {
      vec3 delta = uAttractorTarget - position;
      float dampingCoefficient = 2.0 * sqrt(uAttractorStrength) * uAttractorDamping;
      float envelope = exp(-dot(delta, delta) / (2.0 * uAttractorRadius * uAttractorRadius));
      accel += (delta * uAttractorStrength - velocity * dampingCoefficient) * envelope;
    }

    if (uRepelEnabled && uRepelHasTarget) {
      vec3 delta = position - uRepelTarget;
      float squaredDistance = dot(delta, delta) + uRepelSoftening;
      float distance = sqrt(squaredDistance);
      float magnitude = uRepelStrength / squaredDistance;
      accel += (delta / distance) * magnitude;
    }

    if (uVortexEnabled && uVortexHasTarget) {
      vec3 offset = position - uVortexTarget;
      float axisComponent = dot(offset, uVortexAxis);
      vec3 radialVec = offset - axisComponent * uVortexAxis;
      float distance = length(radialVec);
      // Exactly on the axis line: no well-defined orbit direction there
      // (matches VortexForce.ts's continue-if-distance-below-epsilon check).
      if (distance >= 1e-6) {
        vec3 radialDir = radialVec / distance;
        vec3 tangentDir = cross(uVortexAxis, radialDir);
        float falloff = 1.0 / (distance + uVortexSoftening);
        accel += tangentDir * (uVortexTangentialStrength * falloff)
          - radialDir * (uVortexInwardStrength * falloff);
      }
    }

    if (uGrabEnabled && uGrabHasTarget) {
      vec3 delta = uGrabTarget - position;
      float squaredDistance = dot(delta, delta);
      if (squaredDistance <= uGrabRadius * uGrabRadius) {
        // Soft edge over the radius's outer half — see GrabForce.ts's
        // apply() and INNER_RADIUS_FRACTION for why this isn't a hard
        // cutoff in strength, only in reach.
        float distance = sqrt(squaredDistance);
        float envelope = 1.0 - smoothstep(uGrabRadius * 0.5, uGrabRadius, distance);
        float dampingCoefficient = 2.0 * sqrt(uGrabStrength) * uGrabDamping;
        accel += (delta * uGrabStrength - velocity * dampingCoefficient) * envelope;
      }
    }

    if (uShockwaveEnabled && uShockwaveActive) {
      vec3 delta = position - uShockwaveOrigin;
      float squaredDistance = dot(delta, delta) + uShockwaveSoftening;
      float distance = sqrt(squaredDistance);
      float magnitude = (uShockwaveStrength * uShockwaveRemainingFraction) / squaredDistance;
      accel += (delta / distance) * magnitude;
    }

    if (uFocusEnabled && uFocusHasBeam) {
      vec3 offset = position - uFocusOrigin;
      float along = dot(offset, uFocusDirection);
      if (along > 0.0 && along <= uFocusMaxRange) {
        vec3 perp = offset - uFocusDirection * along;
        float perpDistanceSquared = dot(perp, perp);
        float twiceConeWidthSquared = 2.0 * uFocusConeWidth * uFocusConeWidth;
        float perpFalloff = exp(-perpDistanceSquared / twiceConeWidthSquared);
        // Fades over the beam's outer 30% instead of a hard cutoff at
        // uFocusMaxRange — see FocusedForce.ts's RANGE_FADE_START_FRACTION.
        float rangeFalloff = 1.0 - smoothstep(uFocusMaxRange * 0.7, uFocusMaxRange, along);
        accel += uFocusDirection * (uFocusStrength * perpFalloff * rangeFalloff);
      }
    }

    return accel;
  }
`

/** Cheap GLSL hash, seeded by a texel's UV plus a caller-supplied seed —
 * GLSL has no `Math.random()`, so this stands in for `scatterInBox`'s use
 * of it when a particle respawns after falling below the floor. A known,
 * documented approximation: this produces a more visibly *patterned*
 * scatter than true randomness (especially reusing the same seed across
 * many texels in the same step), not a bug to chase further without a
 * live GPU to actually judge it against. */
const HASH_GLSL = /* glsl */ `
  float hash(vec2 uv, float seed) {
    vec3 p3 = fract(vec3(uv.xyx) * 0.1031 + seed);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
`

/** Updates `textureVelocity`. Also checks (via `newPositionY`, cheaper
 * than computing the full new position vector) whether this step's
 * integration would carry the particle below the floor — if so, zeroes
 * velocity to match `texturePosition`'s respawn on the very same frame,
 * since the two textures are otherwise computed independently and would
 * disagree for exactly one step without this. */
export const VELOCITY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uDt;
  uniform float uFloorY;

  ${FORCES_GLSL}

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec3 position = texture2D(texturePosition, uv).xyz;
    vec3 velocity = texture2D(textureVelocity, uv).xyz;

    vec3 accel = computeAcceleration(position, velocity);
    vec3 newVelocity = velocity + accel * uDt;
    float newPositionY = position.y + newVelocity.y * uDt;

    if (newPositionY < uFloorY) {
      newVelocity = vec3(0.0);
    }

    gl_FragColor = vec4(newVelocity, 1.0);
  }
`

/** Updates `texturePosition`. Recomputes acceleration/velocity itself
 * (see the module doc comment above for why) purely to advance position;
 * on a below-floor respawn, scatters to a fresh random position within
 * bounds — the GPU-side equivalent of `ParticleBuffers.ts`'s
 * `scatterInBox`/`ParticleSimulation.respawnParticlesBelowFloor`. */
export const POSITION_FRAGMENT_SHADER = /* glsl */ `
  uniform float uDt;
  uniform float uFloorY;
  uniform float uHalfExtent;
  uniform float uRespawnSeed;

  ${FORCES_GLSL}
  ${HASH_GLSL}

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec3 position = texture2D(texturePosition, uv).xyz;
    vec3 velocity = texture2D(textureVelocity, uv).xyz;

    vec3 accel = computeAcceleration(position, velocity);
    vec3 newVelocity = velocity + accel * uDt;
    vec3 newPosition = position + newVelocity * uDt;

    if (newPosition.y < uFloorY) {
      float rx = hash(uv, uRespawnSeed) * 2.0 - 1.0;
      float rz = hash(uv, uRespawnSeed + 17.0) * 2.0 - 1.0;
      float ry = hash(uv, uRespawnSeed + 41.0);
      newPosition = vec3(rx * uHalfExtent, ry * uHalfExtent * 2.0, rz * uHalfExtent);
    }

    gl_FragColor = vec4(newPosition, 1.0);
  }
`
