import { useFrame } from '@react-three/fiber'
import { useSimulationEngine } from './useSimulationEngine'

/**
 * The single point where the engine is advanced. Exactly one of these
 * should exist per SimulationEngineProvider — it is the only useFrame
 * callback in the simulation subsystem. Renderers react to the engine's
 * `stepped` event instead of running their own useFrame, so ordering
 * between "step" and "sync" never depends on R3F's render-priority
 * mechanism (assigning a non-default priority to any useFrame callback
 * silently switches the whole Canvas to manual rendering — not worth the
 * risk for something plain event ordering already solves).
 */
export function EngineStepper() {
  const engine = useSimulationEngine()

  useFrame((_state, delta) => {
    engine.step(delta)
  })

  return null
}
