import type { WebGLRenderer } from 'three'
import { ParticleSimulation, type ParticleSimulationOptions } from '../ParticleSimulation'
import { GpuParticleSimulation } from './GpuParticleSimulation'
import { detectGpuComputeSupport } from './GpuCapabilities'

export type ParticleSimulationBackend = 'cpu' | 'gpu' | 'auto'

/** A tagged union, not a bare `Simulation` — the one caller that needs to
 * pick a renderer (`ParticleSimulationView`) can switch on `.kind` instead
 * of `instanceof`-checking or casting. `SimulationEngine` never sees this
 * union at all; it only ever gets `.sim`, which satisfies `Simulation`
 * regardless of which branch produced it. */
export type ParticleSimulationResult =
  { kind: 'cpu'; sim: ParticleSimulation } | { kind: 'gpu'; sim: GpuParticleSimulation }

export interface CreateParticleSimulationOptions {
  backend: ParticleSimulationBackend
  /** The live R3F WebGLRenderer, needed for both the GPU capability probe
   * and, if GPU is actually used, `GpuParticleSimulation` itself. Only
   * read when `backend` isn't `'cpu'`. */
  renderer: WebGLRenderer
  config?: ParticleSimulationOptions['config']
  forces?: ParticleSimulationOptions['forces']
}

function createCpu(options: CreateParticleSimulationOptions): ParticleSimulationResult {
  return {
    kind: 'cpu',
    sim: new ParticleSimulation({ config: options.config, forces: options.forces }),
  }
}

/** Probes capability, then constructs and eagerly `init()`s a
 * `GpuParticleSimulation` to validate it actually works — `null` on any
 * failure (unsupported, or a real-world init failure the capability probe
 * alone can't catch). Mirrors this codebase's already-established
 * GPU->CPU fallback shape: `MediaPipeHandsProvider` retries once with a
 * CPU delegate when its GPU one fails to initialize (see ARCHITECTURE.md's
 * "GPU→CPU delegate fallback" section) — same idea, applied to particle
 * compute instead of hand-tracking inference. */
function tryCreateGpu(options: CreateParticleSimulationOptions): GpuParticleSimulation | null {
  if (!detectGpuComputeSupport(options.renderer)) return null

  try {
    const sim = new GpuParticleSimulation({
      renderer: options.renderer,
      config: options.config,
      forces: options.forces,
    })
    sim.init()
    return sim
  } catch {
    return null
  }
}

/**
 * Chooses and constructs the particle simulation backend. `'cpu'` always
 * returns CPU. `'gpu'`/`'auto'` attempt GPU first and fall back to CPU on
 * any failure — silently for `'auto'`, with one console warning for an
 * explicit `'gpu'` request that didn't pan out (still graceful, just not
 * silent about not getting what was asked for).
 */
export function createParticleSimulation(
  options: CreateParticleSimulationOptions,
): ParticleSimulationResult {
  if (options.backend === 'cpu') {
    return createCpu(options)
  }

  const gpuSim = tryCreateGpu(options)
  if (gpuSim) {
    return { kind: 'gpu', sim: gpuSim }
  }

  if (options.backend === 'gpu') {
    console.warn(
      'createParticleSimulation: GPU backend was requested but is unavailable or failed to initialize; falling back to the CPU backend.',
    )
  }
  return createCpu(options)
}
