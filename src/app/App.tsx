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
import { GravityWellInteraction } from '../interactions/galaxy/GravityWellInteraction'
import { CompressionInteraction } from '../interactions/galaxy/CompressionInteraction'
import { DensityWaveInteraction } from '../interactions/galaxy/DensityWaveInteraction'
import { GalaxySimulationView } from '../simulations/galaxy/GalaxySimulationView'
import { GalacticRotationForce } from '../simulations/galaxy/forces/GalacticRotationForce'
import { HandGestureRecognizer } from '../gestures/hand/HandGestureRecognizer'
import type { Gesture } from '../gestures/Gesture'
import { DebugOverlay } from '../ui/DebugOverlay'
import type { Force } from '../engine/forces/Force'
import type { ParticleBuffers } from '../simulations/particles/ParticleBuffers'
import type { GalaxyBuffers } from '../simulations/galaxy/GalaxyBuffers'
import { parseRuntimeSimulationConfig } from './runtimeConfig'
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

/** The galaxy module's own, smaller keymap — three interactions, not six
 * (see `docs/galaxy/README.md`), so a plain sequential 1-3 rather than
 * reusing particles' key positions (which would leave gaps at 4/5/6 and
 * read as broken, not just "fewer options"). */
const GALAXY_INTERACTION_KEYMAP = {
  '1': 'gravity-well',
  '2': 'compression',
  '3': 'density-wave',
}

/** Open Hand -> distort the local field, Pinch -> compress, Swipe -> a
 * traveling density wave — the brief's galaxy interaction examples,
 * mapped literally. Closed Fist and Point have no galaxy interaction to
 * map to and are simply absent, same "unmapped gesture leaves the active
 * interaction untouched" behavior `GESTURE_INTERACTION_MAP` already
 * relies on for Vortex. */
const GALAXY_GESTURE_INTERACTION_MAP: Partial<Record<Gesture, string>> = {
  'open-hand': 'gravity-well',
  pinch: 'compression',
  swipe: 'density-wave',
}

interface SceneProps {
  forces: Force<ParticleBuffers>[]
  backend: ParticleSimulationBackend
  particleCount: number | undefined
}

/**
 * The R3F Canvas and everything inside it, for the particle module.
 * SimulationEngineProvider, HumanInputSystem, and InteractionManagerProvider
 * all live *above* this component (see App below), not inside it, so
 * DebugOverlay and the keyboard/gesture switchers — plain HTML/global-listener
 * concerns, not Canvas children — can read/use them with the ordinary
 * (non-bridged) hooks. `<Canvas>` mounts a separate React reconciler, so
 * context from an ancestor outside it doesn't automatically reach
 * descendants inside it; `useContextBridge` (called here, above the
 * Canvas, where both contexts are available) re-provides the same values
 * to everything rendered inside <ContextBridge>.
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

interface GalaxySceneProps {
  forces: Force<GalaxyBuffers>[]
  starCount: number | undefined
}

/**
 * The galaxy module's sibling of `Scene` — same
 * AetherCanvas/ContextBridge/EngineStepper/HandLandmarksRenderer shape
 * (about five lines), kept as a genuinely separate component rather than
 * genericizing `Scene` itself: `Scene`'s props are concretely typed to
 * `Force<ParticleBuffers>[]`, and genericizing otherwise-stable, working
 * code for the sake of one new caller is exactly the kind of change
 * Project Atlas's "don't redesign without a real limitation" guidance
 * warns against — this codebase's own established "wait for a third real
 * need before sharing" convention, applied here. `App()` renders exactly
 * one of `Scene`/`GalaxyScene`, never both.
 */
function GalaxyScene({ forces, starCount }: GalaxySceneProps) {
  const ContextBridge = useContextBridge(SimulationEngineContext, HumanInputContext)

  return (
    <AetherCanvas>
      {/* eslint-disable-next-line react-hooks/static-components -- see Scene's
        identical comment above; the same useContextBridge memoization applies. */}
      <ContextBridge>
        <EngineStepper />
        <HandLandmarksRenderer />
        <GalaxySimulationView
          forces={forces}
          config={starCount !== undefined ? { count: starCount } : undefined}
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
  // layers need to know that mapping. Constructed unconditionally
  // (regardless of which simulation is actually selected below) since
  // Interaction constructors are cheap and side-effect-free — keeps every
  // hook call unconditional rather than branching on a runtime value.
  const [particleInteractions] = useState(() => ({
    attract: new AttractInteraction(),
    repel: new RepelInteraction(),
    vortex: new VortexInteraction(),
    grab: new GrabInteraction(),
    shockwave: new ShockwaveInteraction(),
    focus: new FocusedForceInteraction(),
  }))
  // Same reasoning, for the galaxy module's three interactions (see
  // interactions/galaxy/ and docs/galaxy/README.md).
  const [galaxyInteractions] = useState(() => ({
    gravityWell: new GravityWellInteraction(),
    compression: new CompressionInteraction(),
    densityWave: new DensityWaveInteraction(),
  }))
  // Shared between both modules — HandGestureRecognizer only ever
  // produces a Gesture value, with no idea interactions (particle or
  // galaxy) exist at all.
  const [gestureRecognizer] = useState(() => new HandGestureRecognizer())
  // Written by GestureInteractionBinding, read by DebugOverlay's poll —
  // the same "shared ref, one writer, one poller" pattern already used
  // for the interaction target refs inside each Interaction.
  const latestGestureRef = useRef<Gesture>('none')
  // Read once, at load — the runtime module/backend/count selection
  // surface this app exposes (see runtimeConfig.ts). Not re-read on
  // navigation within the app since there is none; a full page reload
  // with a different ?simulation=/?backend=/?count= is the intended way
  // to change these.
  const [runtimeConfig] = useState(() => parseRuntimeSimulationConfig(window.location.search))

  return (
    <SimulationEngineProvider>
      <HumanInputSystem createProvider={() => new MediaPipeHandsProvider()}>
        {runtimeConfig.simulation === 'galaxy' ? (
          <InteractionManagerProvider
            createInteractions={() => Object.values(galaxyInteractions)}
            initialActiveId="gravity-well"
          >
            <InteractionInputBinding />
            <InteractionKeyboardSwitcher keymap={GALAXY_INTERACTION_KEYMAP} />
            <GestureInteractionBinding
              recognizer={gestureRecognizer}
              gestureMap={GALAXY_GESTURE_INTERACTION_MAP}
              latestGestureRef={latestGestureRef}
            />
            <GalaxyScene
              forces={[
                new GalacticRotationForce(),
                galaxyInteractions.gravityWell.force,
                galaxyInteractions.compression.force,
                galaxyInteractions.densityWave.force,
              ]}
              starCount={runtimeConfig.count}
            />
            <DebugOverlay latestGestureRef={latestGestureRef} />
          </InteractionManagerProvider>
        ) : (
          <InteractionManagerProvider
            createInteractions={() => Object.values(particleInteractions)}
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
                particleInteractions.attract.force,
                particleInteractions.repel.force,
                particleInteractions.vortex.force,
                particleInteractions.grab.force,
                particleInteractions.shockwave.force,
                particleInteractions.focus.force,
              ]}
              backend={runtimeConfig.backend}
              particleCount={runtimeConfig.count}
            />
            <DebugOverlay latestGestureRef={latestGestureRef} />
          </InteractionManagerProvider>
        )}
      </HumanInputSystem>
    </SimulationEngineProvider>
  )
}
