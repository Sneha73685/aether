# ADR-0006: Rendering pipeline

**Status:** Accepted. Amended by [ADR-0009](./0009-release-hardening.md): tone mapping moved into the composer chain, where it actually takes effect, and composer MSAA disabled.

## Context

The project's earliest particle renderer used a flat, stock `pointsMaterial` — uniform,
hard-edged dots with no visual read on velocity or speed, and no bloom or tone mapping on the
renderer. A project aiming to be a serious, flagship-quality engine needed render quality that
moved well past that placeholder, pulled forward ahead of its originally roadmapped phase since
visual quality mattered independent of the physics/backend work landing around it.

## Decision

`ParticleRenderer`'s flat `pointsMaterial` was replaced with a custom `THREE.ShaderMaterial`: a
soft circular glow via a radial `smoothstep` falloff (instead of a hard-edged square point
sprite), blended from a cool color at rest to a hot color at speed, using `AdditiveBlending` so
overlapping fast particles brighten each other. `AetherCanvas` renders through
`@react-three/postprocessing`'s `EffectComposer` with a `Bloom` pass, plus `ACESFilmicToneMapping`
on the renderer.

## Alternatives considered

- **Sprite textures** (an image-based glow) instead of a procedural shader. Rejected — a
  procedural shader stays resolution-independent and avoids shipping and loading an image asset
  for something a few lines of GLSL already accomplish.
- **A hand-rolled post-processing pipeline** instead of `@react-three/postprocessing`. Rejected as
  unnecessary — the existing library's `EffectComposer`/`Bloom` already does exactly what was
  needed; hand-rolling one would duplicate well-tested functionality for no real benefit.
- **Reinhard or no tone mapping**, instead of ACES filmic. Rejected — ACES gives bright highlights
  a filmic rolloff instead of clipping to flat white, which specifically matters here because
  additively-blended particles can genuinely overexpose where several overlap.

## Consequences

`ParticleRenderer` (and, since the GPU backend, `GpuParticleRenderer`) still depend only on their
respective data contracts; `AetherCanvas` still just owns the render surface — no new
cross-cutting abstraction was introduced to get bloom and glow working. The fragment shader logic
is shared between both particle renderers (`particleGlowShading.ts`), since it's identical
regardless of which backend supplied the position/velocity data.

Cost: every glow/bloom tuning constant (point size, threshold, intensity, radius, cool/hot
colors) was chosen without a live rendering session in this environment to visually calibrate
against — documented as approximate throughout, not presented as final. HDR and motion blur
remain unbuilt; FXAA is deferred and may turn out unnecessary now that particle counts can scale
via the GPU backend, since MSAA already covers today's geometry.
