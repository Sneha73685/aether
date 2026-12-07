import { useRef, useState, type ReactNode } from 'react'
import { useContextBridge } from '@react-three/drei'
import { AetherCanvas } from '../scene/AetherCanvas'
import { SimulationEngineProvider } from '../engine/react/SimulationEngineProvider'
import { SimulationEngineContext } from '../engine/react/SimulationEngineContext'
import { EngineStepper } from '../engine/react/EngineStepper'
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
import { GalacticRotationForce } from '../simulations/galaxy/forces/GalacticRotationForce'
import { PredatorInteraction } from '../interactions/boids/PredatorInteraction'
import { LeaderInteraction } from '../interactions/boids/LeaderInteraction'
import { ScatterInteraction } from '../interactions/boids/ScatterInteraction'
import { FlockingForce } from '../simulations/boids/forces/FlockingForce'
import { BoundsForce } from '../simulations/boids/forces/BoundsForce'
import { HandGestureRecognizer } from '../gestures/hand/HandGestureRecognizer'
import type { Gesture } from '../gestures/Gesture'
import { DebugOverlay } from '../ui/DebugOverlay'
import { InteractionPanel } from '../ui/InteractionPanel'
import type { Force } from '../engine/forces/Force'
import type { ParticleBuffers } from '../simulations/particles/ParticleBuffers'
import type { GalaxyBuffers } from '../simulations/galaxy/GalaxyBuffers'
import type { BoidsBuffers } from '../simulations/boids/BoidsBuffers'
import type { ParticleSimulationBackend } from '../simulations/particles/gpu/createParticleSimulation'
import { ParticleSimulationView } from '../simulations/particles/ParticleSimulationView'
import { GalaxySimulationView } from '../simulations/galaxy/GalaxySimulationView'
import { BoidsSimulationView } from '../simulations/boids/BoidsSimulationView'
import type { RuntimeSimulationConfig, SimulationKind } from './runtimeConfig'

/*
 * Everything a running simulation needs — Three.js, React Three Fiber,
 * drei, postprocessing, the engine, hand tracking, interactions — lives
 * behind this one module, which `App.tsx` loads with `React.lazy`. Before
 * this split, `App.tsx` imported all of it statically (directly and via
 * `useContextBridge`/`AetherCanvas`), so the Studio landing page shipped
 * the entire 3D stack in its entry chunk (~1.2 MB minified / ~328 KB
 * gzip) despite rendering nothing but HTML cards. Now the Studio entry
 * chunk is React plus the launcher, and this chunk is fetched only once a
 * simulation is actually opened (or prefetched on card hover/focus — see
 * `App.tsx`).
 *
 * The three simulation views are imported statically *within* this
 * chunk rather than each being lazy on its own: once the 3D stack has
 * moved out of the entry chunk, a second, nested lazy boundary would only
 * save the other two views' code (~10 KB gzip together) at the cost of
 * a serial request waterfall (this chunk, then the view chunk) on every
 * launch.
 */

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

/** The boids module's own keymap — three interactions, the same
 * "sequential 1-3, not particles' key positions" reasoning
 * `GALAXY_INTERACTION_KEYMAP` already documents. */
const BOIDS_INTERACTION_KEYMAP = {
  '1': 'predator',
  '2': 'leader',
  '3': 'scatter',
}

/** Open Hand -> flee (a predator appeared), Point -> follow a leader,
 * Swipe -> scatter (break formation) — the boids module's gesture
 * mapping, chosen to fit flocking behavior rather than reusing particles'
 * or galaxy's gesture-to-interaction pairing. Closed Fist and Pinch have
 * no boids interaction to map to and are simply absent, the same
 * "unmapped gesture leaves the active interaction untouched" behavior
 * `GESTURE_INTERACTION_MAP`/`GALAXY_GESTURE_INTERACTION_MAP` already rely
 * on. */
const BOIDS_GESTURE_INTERACTION_MAP: Partial<Record<Gesture, string>> = {
  'open-hand': 'predator',
  point: 'leader',
  swipe: 'scatter',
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

interface BoidsSceneProps {
  forces: Force<BoidsBuffers>[]
  boidCount: number | undefined
}

/**
 * The boids module's sibling of `Scene`/`GalaxyScene` — same
 * AetherCanvas/ContextBridge/EngineStepper/HandLandmarksRenderer shape,
 * kept as a genuinely separate component for the same "wait for a real
 * limitation before genericizing" reasoning `GalaxyScene`'s doc comment
 * already gives for not sharing this shape with `Scene`. `App()` renders
 * exactly one of `Scene`/`GalaxyScene`/`BoidsScene`, never more than one.
 */
function BoidsScene({ forces, boidCount }: BoidsSceneProps) {
  const ContextBridge = useContextBridge(SimulationEngineContext, HumanInputContext)

  return (
    <AetherCanvas>
      {/* eslint-disable-next-line react-hooks/static-components -- see Scene's
        identical comment above; the same useContextBridge memoization applies. */}
      <ContextBridge>
        <EngineStepper />
        <HandLandmarksRenderer />
        <BoidsSimulationView
          forces={forces}
          config={boidCount !== undefined ? { count: boidCount } : undefined}
        />
      </ContextBridge>
    </AetherCanvas>
  )
}

/** Three.js r163+ renders only through WebGL 2. Probed up front because
 * React Three Fiber creates its renderer asynchronously: a context
 * creation failure there surfaces as an unhandled promise rejection, not
 * a render error, so `SimulationErrorBoundary` would never see it and the
 * user would get a silent black screen (and a camera prompt for a scene
 * that can't run). Probed once per page load; the probe context is
 * released immediately. */
let webGL2Available: boolean | undefined

function isWebGL2Available(): boolean {
  webGL2Available ??= probeWebGL2()
  return webGL2Available
}

function probeWebGL2(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    if (!gl) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

export interface SimulationHostProps {
  simulation: SimulationKind
  /** `backend`/`count` overrides from the URL (see `runtimeConfig.ts`).
   * `undefined` count means "the module's own default". */
  backend: RuntimeSimulationConfig['backend']
  count: RuntimeSimulationConfig['count']
}

/**
 * Mounts exactly one simulation module, with its own SimulationEngine,
 * HumanInputSystem (camera + MediaPipe) and InteractionManager. `App`
 * keys this component by URL, so switching modules is always a full
 * unmount — engine disposed, camera tracks stopped, WebGL context
 * released — followed by a fresh mount, never a partial in-place swap.
 */
export function SimulationHost({ simulation, backend, count }: SimulationHostProps) {
  const [hasWebGL2] = useState(isWebGL2Available)
  if (!hasWebGL2) {
    // Caught by SimulationErrorBoundary, which recognizes the wording.
    throw new Error('WebGL 2 is not available in this browser')
  }

  // Constructed once per mount; Interaction constructors are cheap and
  // side-effect-free, so building all three sets keeps every hook call
  // unconditional rather than branching on `simulation`.
  const [particleInteractions] = useState(() => ({
    attract: new AttractInteraction(),
    repel: new RepelInteraction(),
    vortex: new VortexInteraction(),
    grab: new GrabInteraction(),
    shockwave: new ShockwaveInteraction(),
    focus: new FocusedForceInteraction(),
  }))
  const [galaxyInteractions] = useState(() => ({
    gravityWell: new GravityWellInteraction(),
    compression: new CompressionInteraction(),
    densityWave: new DensityWaveInteraction(),
  }))
  const [boidsInteractions] = useState(() => ({
    predator: new PredatorInteraction(),
    leader: new LeaderInteraction(),
    scatter: new ScatterInteraction(),
  }))
  // Shared between all three modules — HandGestureRecognizer only ever
  // produces a Gesture value, with no idea which module's interactions
  // exist at all.
  const [gestureRecognizer] = useState(() => new HandGestureRecognizer())
  // Written by GestureInteractionBinding, read by DebugOverlay's poll.
  const latestGestureRef = useRef<Gesture>('none')

  // A 3-way if/else, not a nested ternary, now that there are three
  // modules to choose between — each branch renders exactly one
  // Scene/GalaxyScene/BoidsScene paired with exactly one
  // InteractionManagerProvider/HandGestureRecognizer pairing, the existing
  // invariant every module has always respected.
  let content: ReactNode
  if (simulation === 'galaxy') {
    content = (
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
          starCount={count}
        />
        <DebugOverlay latestGestureRef={latestGestureRef} />
        <InteractionPanel keymap={GALAXY_INTERACTION_KEYMAP} />
      </InteractionManagerProvider>
    )
  } else if (simulation === 'boids') {
    content = (
      <InteractionManagerProvider
        createInteractions={() => Object.values(boidsInteractions)}
        initialActiveId="predator"
      >
        <InteractionInputBinding />
        <InteractionKeyboardSwitcher keymap={BOIDS_INTERACTION_KEYMAP} />
        <GestureInteractionBinding
          recognizer={gestureRecognizer}
          gestureMap={BOIDS_GESTURE_INTERACTION_MAP}
          latestGestureRef={latestGestureRef}
        />
        <BoidsScene
          forces={[
            new FlockingForce(),
            new BoundsForce(),
            boidsInteractions.predator.force,
            boidsInteractions.leader.force,
            boidsInteractions.scatter.force,
          ]}
          boidCount={count}
        />
        <DebugOverlay latestGestureRef={latestGestureRef} />
        <InteractionPanel keymap={BOIDS_INTERACTION_KEYMAP} />
      </InteractionManagerProvider>
    )
  } else {
    content = (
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
          backend={backend}
          particleCount={count}
        />
        <DebugOverlay latestGestureRef={latestGestureRef} />
        <InteractionPanel keymap={INTERACTION_KEYMAP} />
      </InteractionManagerProvider>
    )
  }

  // Camera permission is requested here (HumanInputSystem's autoStart),
  // never on Studio — this component only mounts once a module is open.
  return (
    <SimulationEngineProvider>
      <HumanInputSystem createProvider={() => new MediaPipeHandsProvider()}>
        {content}
      </HumanInputSystem>
    </SimulationEngineProvider>
  )
}
