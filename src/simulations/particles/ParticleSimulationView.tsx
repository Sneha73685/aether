import { useEffect, useState } from 'react'
import { useThree } from '@react-three/fiber'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import type { ParticleSimulationOptions } from './ParticleSimulation'
import { ParticleRenderer } from './ParticleRenderer'
import { GpuParticleRenderer } from './GpuParticleRenderer'
import {
  createParticleSimulation,
  type ParticleSimulationBackend,
} from './gpu/createParticleSimulation'

interface ParticleSimulationViewProps extends ParticleSimulationOptions {
  /** Which simulation backend actually runs the particles — the seam
   * `createParticleSimulation` picks behind (see there for the capability
   * probe + graceful CPU fallback). Defaults to `'cpu'`, deliberately not
   * `'auto'`: this is the file `ARCHITECTURE.md` already documented as
   * "the seam a future GPU backend swaps behind," and every existing
   * test exercising it asserts CPU-shaped behavior (a real, mutated
   * `Float32Array` position attribute) — keeping the default conservative
   * means none of that has to change just because a GPU backend now
   * exists. `App.tsx` is the one place that actually wants `'auto'`/
   * `'gpu'` (see `runtimeConfig.ts`'s `?backend=` param). */
  backend?: ParticleSimulationBackend
}

/**
 * Wires a particle simulation into the engine's lifecycle and hands its
 * output to the matching renderer. This split — lifecycle here, rendering
 * in ParticleRenderer/GpuParticleRenderer — is the template future
 * modules (fluid, boids, smoke) follow too.
 *
 * Backend selection happens once, inside the `useState` lazy initializer
 * below — the same "captured once, never re-read" behavior this component
 * already had for `options` before a GPU backend existed. `useThree()`'s
 * `gl` is only actually used when `backend` isn't `'cpu'` (see
 * `createParticleSimulation`), but is always available here since this
 * component only ever mounts inside `<Canvas>`.
 */
export function ParticleSimulationView({
  backend = 'cpu',
  ...options
}: ParticleSimulationViewProps = {}) {
  const engine = useSimulationEngine()
  const gl = useThree((state) => state.gl)
  const [result] = useState(() =>
    createParticleSimulation({
      backend,
      renderer: gl,
      config: options.config,
      forces: options.forces,
    }),
  )

  useEffect(() => {
    engine.register(result.sim)
    return () => {
      engine.unregister(result.sim.id)
    }
  }, [engine, result])

  if (result.kind === 'gpu') {
    const { sim } = result
    return (
      <GpuParticleRenderer
        count={sim.gpuBuffers.count}
        textureSize={sim.gpuBuffers.textureSize}
        getGpuBuffers={() => sim.gpuBuffers}
      />
    )
  }

  return <ParticleRenderer buffers={result.sim.buffers} />
}
