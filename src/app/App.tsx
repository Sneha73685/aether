import { useRef, useState } from 'react'
import { useContextBridge } from '@react-three/drei'
import { AetherCanvas } from '../scene/AetherCanvas'
import { SimulationEngineProvider } from '../engine/react/SimulationEngineProvider'
import { SimulationEngineContext } from '../engine/react/SimulationEngineContext'
import { EngineStepper } from '../engine/react/EngineStepper'
import { ParticleSimulationView } from '../simulations/particles/ParticleSimulationView'
import { GravityForce } from '../simulations/particles/forces/GravityForce'
import { DragForce } from '../simulations/particles/forces/DragForce'
import { HumanInputSystem } from '../input/react/HumanInputSystem'
import { HumanInputContext } from '../input/react/HumanInputContext'
import { MediaPipeHandsProvider } from '../input/hand/mediapipe/MediaPipeHandsProvider'
import { HandLandmarksRenderer } from '../input/hand/HandLandmarksRenderer'
import { InteractionManagerProvider } from '../interactions/react/InteractionManagerProvider'
import { InteractionInputBinding } from '../interactions/react/InteractionInputBinding'
import { InteractionKeyboardSwitcher } from '../interactions/react/InteractionKeyboardSwitcher'
import { GestureInteractionBinding } from '../interactions/react/GestureInteractionBinding'
import { AttractInteraction } from '../interactions/particles/AttractInteraction'
import { RepelInteraction } from '../interactions/particles/RepelInteraction'
import { VortexInteraction } from '../interactions/particles/VortexInteraction'
import { GrabInteraction } from '../interactions/particles/GrabInteraction'
import { ShockwaveInteraction } from '../interactions/particles/ShockwaveInteraction'
import { FocusedForceInteraction } from '../interactions/particles/FocusedForceInteraction'
import { HandGestureRecognizer } from '../gestures/hand/HandGestureRecognizer'
import type { Gesture } from '../gestures/Gesture'
import { DebugOverlay } from '../ui/DebugOverlay'
import type { Force } from '../engine/forces/Force'
import type { ParticleBuffers } from '../simulations/particles/ParticleBuffers'
import { parseRuntimeParticleConfig } from './runtimeConfig'
import type { ParticleSimulationBackend } from '../simulations/particles/gpu/createParticleSimulation'

/** Which keyboard key activates which registered interaction id — an
 * App-level composition choice, not baked into InteractionKeyboardSwitcher.
 * Every interaction is reachable by key regardless of camera/gesture
 * availability. */
const INTERACTION_KEYMAP = {
  '1': 'attract',
  '2': 'repel',
  '3': 'vortex',
  '4': 'grab',
  '5': 'shockwave',
  '6': 'focus',
}

/** Which recognized gesture activates which registered interaction id —
 * the brief's Open Hand/Closed Fist/Pinch/Point/Swipe -> Attract/Repel/
 * Grab/Focus/Shockwave mapping. 'none' (the common case: no gesture
 * matched) is deliberately absent, so it leaves whatever's currently
 * active untouched rather than deactivating everything every frame. */
const GESTURE_INTERACTION_MAP: Partial<Record<Gesture, string>> = {
  'open-hand': 'attract',
  'closed-fist': 'repel',
  pinch: 'grab',
  point: 'focus',
  swipe: 'shockwave',
}

interface SceneProps {
  forces: Force<ParticleBuffers>[]
  backend: ParticleSimulationBackend
  particleCount: number | undefined
}

/**
 * The R3F Canvas and everything inside it. SimulationEngineProvider,
 * HumanInputSystem, and InteractionManagerProvider all live *above* this
 * component (see App below), not inside it, so DebugOverlay and the
 * keyboard/gesture switchers — plain HTML/global-listener concerns, not
 * Canvas children — can read/use them with the ordinary (non-bridged)
 * hooks. `<Canvas>` mounts a separate React reconciler, so context from
 * an ancestor outside it doesn't automatically reach descendants inside
 * it; `useContextBridge` (called here, above the Canvas, where both
 * contexts are available) re-provides the same values to everything
 * rendered inside <ContextBridge>.
 *
 * Note InteractionManagerContext is *not* bridged here — nothing inside
 * the Canvas tree needs it. The interaction forces are plain objects
 * (not context), passed down as an ordinary `forces` prop instead.
 */
function Scene({ forces, backend, particleCount }: SceneProps) {
  const ContextBridge = useContextBridge(SimulationEngineContext, HumanInputContext)

  return (
    <AetherCanvas>
      {/* eslint-disable-next-line react-hooks/static-components -- verified in
        drei's source: useContextBridge wraps the returned component in
        useMemo(..., []), so this reference is stable across re-renders and
        won't remount its children; the rule can't see through that. */}
      <ContextBridge>
        <EngineStepper />
        <HandLandmarksRenderer />
        <ParticleSimulationView
          forces={forces}
          backend={backend}
          config={particleCount !== undefined ? { count: particleCount } : undefined}
        />
      </ContextBridge>
    </AetherCanvas>
  )
}

export function App() {
  // Created once and never reconstructed: App.tsx is the one place
  // concrete enough to know these six interactions exist and that each
  // owns a particle Force. Neither the generic Interaction/InteractionManager
  // machinery, the gesture-recognition subsystem, nor the simulation/engine
  // layers need to know that mapping.
  const [interactions] = useState(() => ({
    attract: new AttractInteraction(),
    repel: new RepelInteraction(),
    vortex: new VortexInteraction(),
    grab: new GrabInteraction(),
    shockwave: new ShockwaveInteraction(),
    focus: new FocusedForceInteraction(),
  }))
  const [gestureRecognizer] = useState(() => new HandGestureRecognizer())
  // Written by GestureInteractionBinding, read by DebugOverlay's poll —
  // the same "shared ref, one writer, one poller" pattern already used
  // for the interaction target refs inside each Interaction.
  const latestGestureRef = useRef<Gesture>('none')
  // Read once, at load — the runtime backend/count selection surface for
  // this milestone (see runtimeConfig.ts). Not re-read on navigation
  // within the app since there is none; a full page reload with a
  // different ?backend=/?count= is the intended way to change these.
  const [runtimeConfig] = useState(() => parseRuntimeParticleConfig(window.location.search))

  return (
    <SimulationEngineProvider>
      <HumanInputSystem createProvider={() => new MediaPipeHandsProvider()}>
        <InteractionManagerProvider
          createInteractions={() => Object.values(interactions)}
          initialActiveId="attract"
        >
          <InteractionInputBinding />
          <InteractionKeyboardSwitcher keymap={INTERACTION_KEYMAP} />
          <GestureInteractionBinding
            recognizer={gestureRecognizer}
            gestureMap={GESTURE_INTERACTION_MAP}
            latestGestureRef={latestGestureRef}
          />
          <Scene
            forces={[
              new GravityForce(),
              new DragForce(),
              interactions.attract.force,
              interactions.repel.force,
              interactions.vortex.force,
              interactions.grab.force,
              interactions.shockwave.force,
              interactions.focus.force,
            ]}
            backend={runtimeConfig.backend}
            particleCount={runtimeConfig.count}
          />
          <DebugOverlay latestGestureRef={latestGestureRef} />
        </InteractionManagerProvider>
      </HumanInputSystem>
    </SimulationEngineProvider>
  )
}
