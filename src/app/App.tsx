import { useRef, type RefObject } from 'react'
import { useContextBridge } from '@react-three/drei'
import { AetherCanvas } from '../scene/AetherCanvas'
import { SimulationEngineProvider } from '../engine/react/SimulationEngineProvider'
import { SimulationEngineContext } from '../engine/react/SimulationEngineContext'
import { EngineStepper } from '../engine/react/EngineStepper'
import { ParticleSimulationView } from '../simulations/particles/ParticleSimulationView'
import { GravityForce } from '../simulations/particles/forces/GravityForce'
import { DragForce } from '../simulations/particles/forces/DragForce'
import { AttractorForce } from '../simulations/particles/forces/AttractorForce'
import { HumanInputSystem } from '../input/react/HumanInputSystem'
import { HumanInputContext } from '../input/react/HumanInputContext'
import { MediaPipeHandsProvider } from '../input/hand/mediapipe/MediaPipeHandsProvider'
import { HandLandmarksRenderer } from '../input/hand/HandLandmarksRenderer'
import { HandAttractorBinding } from '../interactions/HandAttractorBinding'
import { DebugOverlay } from '../ui/DebugOverlay'
import type { Vector3Tuple } from '../core/math/Vector3'

interface SceneProps {
  attractorTargetRef: RefObject<Vector3Tuple | null>
}

/**
 * The R3F Canvas and everything inside it. SimulationEngineProvider and
 * HumanInputSystem live *above* this component (see App below), not
 * inside it, so DebugOverlay — a plain HTML sibling, not a Canvas child —
 * can read them with the ordinary (non-bridged) hooks. `<Canvas>` mounts
 * a separate React reconciler, so context from an ancestor outside it
 * doesn't automatically reach descendants inside it; `useContextBridge`
 * (called here, above the Canvas, where both contexts are available)
 * re-provides the same values to everything rendered inside <ContextBridge>.
 */
function Scene({ attractorTargetRef }: SceneProps) {
  const ContextBridge = useContextBridge(SimulationEngineContext, HumanInputContext)

  return (
    <AetherCanvas>
      {/* eslint-disable-next-line react-hooks/static-components -- verified in
        drei's source: useContextBridge wraps the returned component in
        useMemo(..., []), so this reference is stable across re-renders and
        won't remount its children; the rule can't see through that. */}
      <ContextBridge>
        <EngineStepper />
        <HandAttractorBinding targetRef={attractorTargetRef} />
        <HandLandmarksRenderer />
        <ParticleSimulationView
          forces={[
            new GravityForce(),
            new DragForce(),
            new AttractorForce({ targetRef: attractorTargetRef }),
          ]}
        />
      </ContextBridge>
    </AetherCanvas>
  )
}

export function App() {
  // Shared, framework-agnostic conduit between the input and simulation
  // layers: HandAttractorBinding writes to it, AttractorForce reads from
  // it. Neither side knows the other exists.
  const attractorTargetRef = useRef<Vector3Tuple | null>(null)

  return (
    <SimulationEngineProvider>
      <HumanInputSystem createProvider={() => new MediaPipeHandsProvider()}>
        <Scene attractorTargetRef={attractorTargetRef} />
        <DebugOverlay />
      </HumanInputSystem>
    </SimulationEngineProvider>
  )
}
