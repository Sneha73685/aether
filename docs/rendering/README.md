# Rendering pipeline

Aether renders particles as soft, additively-blended glows rather than flat dots, with bloom and
filmic tone mapping on top. This page covers the render surface and the particle shader; for how
particle _physics_ runs (which is backend-independent of how particles are drawn), see
[`docs/gpu/`](../gpu/README.md).

For the full narrative, see
[Render pipeline (current)](../../ARCHITECTURE.md#render-pipeline-current) and
[Shader material and bloom](../../ARCHITECTURE.md#shader-material-and-bloom-rendering-pass-no-new-architecture)
in `ARCHITECTURE.md`. For _why_ this pipeline was built this way, see
[ADR-0006: Rendering Pipeline](../decisions/0006-rendering-pipeline.md).

## The render surface

`AetherCanvas` owns the single R3F `<Canvas>` — camera, renderer config, lights, and the
post-processing chain. Nothing else in the codebase is allowed to construct a second WebGL
context; every feature mounts into this one surface.

```
AetherCanvas
  <Canvas dpr={[1, 1.5]} gl={{ antialias: true }}>
    <Lights />
    {children}                    — scene content: particles / stars / boids, hand landmarks
    <OrbitControls />
    <EffectComposer multisampling={0}>
      <Bloom mipmapBlur ... />
      <ToneMapping mode={ACES_FILMIC} />
    </EffectComposer>
  </Canvas>
```

Device pixel ratio is capped at 1.5 (`RENDERER_CONFIG.maxDpr`). The scene is fill-rate bound
(additive sprites overdraw heavily), and that cost scales with DPR². See
[`docs/benchmarks/`](../benchmarks/README.md).

Two details of `@react-three/postprocessing` matter here (see
[ADR-0009](../decisions/0009-release-hardening.md)):

- **Tone mapping must be an effect in the composer chain.** `EffectComposer` forces
  `gl.toneMapping = NoToneMapping` while mounted, so a renderer-level `toneMapping` is silently
  discarded. Until v1.0 that meant no tone mapping was applied at all.
- **Composer MSAA is off.** The library default is 8× MSAA on the composer's half-float target,
  which multiplied the cost of every overdrawn sprite fragment. Turning it off took 500,000 GPU
  particles from 28.9 to 120 fps on the benchmark machine, with no visible difference for soft
  point sprites.

## The particle shader

Both particle renderers (`ParticleRenderer` for the CPU backend, `GpuParticleRenderer` for the
GPU backend) share one fragment shader, factored into `particleGlowShading.ts`: a radial
`smoothstep` falloff (a soft circle instead of a hard-edged point sprite) blended from a cool
color at rest to a hot color at speed, via `AdditiveBlending` so overlapping fast particles
brighten each other — this overlap brightness is what `Bloom` actually has something to bloom.

The two renderers differ only in their _vertex_ shader — where position and velocity come from:

- **CPU (`ParticleRenderer`)** — reads `position`/`velocity` as `BufferAttribute`s that wrap the
  simulation's `Float32Array`s directly (zero-copy); flags `needsUpdate` when the simulation
  reports a step happened.
- **GPU (`GpuParticleRenderer`)** — samples `positionTexture`/`velocityTexture` via `texture2D` at
  a per-particle UV, re-reading the current pair of textures every step (see
  [`docs/gpu/`](../gpu/README.md) for why the texture identity changes every step).

## Tunable constants

| Constant                                      | Where                         |
| --------------------------------------------- | ----------------------------- |
| Point size, size/speed scale, cool/hot color  | `particleGlowShading.ts`      |
| Bloom threshold, smoothing, intensity, radius | `AetherCanvas.tsx`            |
| Composer multisampling, tone-mapping mode     | `AetherCanvas.tsx`            |
| Camera FOV/position, DPR cap, background      | `core/config/scene.config.ts` |

Every visual constant here is documented in-code as approximate — chosen without a live rendering
session in this environment to tune against. Worth a real visual pass the first time this runs
somewhere with an actual screen.

## Known gaps

HDR and motion blur are unbuilt. FXAA is deferred and may turn out unnecessary now that particle
counts can scale via the GPU backend — MSAA (`RENDERER_CONFIG.antialias`) already covers today's
geometry, and a much higher particle count could change what antialiasing approach even applies.
See [Remaining work before v1.0](../../ARCHITECTURE.md#remaining-work-before-v10).
