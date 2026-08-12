import { lazy, Suspense, useRef, useState, type ReactNode } from 'react'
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
import type { Force } from '../engine/forces/Force'
import type { ParticleBuffers } from '../simulations/particles/ParticleBuffers'
import type { GalaxyBuffers } from '../simulations/galaxy/GalaxyBuffers'
import type { BoidsBuffers } from '../simulations/boids/BoidsBuffers'
import { parseRuntimeSimulationConfig, type SimulationKind } from './runtimeConfig'
import type { ParticleSimulationBackend } from '../simulations/particles/gpu/createParticleSimulation'
import { StudioPage } from '../studio/StudioPage'
import { HomeButton } from '../studio/HomeButton'

/** Each simulation module's view — GPU particle compute, galaxy N-body,
 * and boids flocking are each nontrivial in their own right, and Studio
 * only ever needs the one the user actually picked (or deep-linked to).
 * Lazy-loading them keeps that code out of the bundle Studio itself
 * needs to become interactive, mirroring the existing pattern of
 * deferring @mediapipe/tasks-vision until HumanInputSystem actually
 * starts (see MediaPipeHandsProvider). `.then` adapts each module's
 * named export to the default export React.lazy requires. */
const ParticleSimulationView = lazy(() =>
  import('../simulations/particles/ParticleSimulationView').then((m) => ({
    default: m.ParticleSimulationView,
  })),
)
const GalaxySimulationView = lazy(() =>
  import('../simulations/galaxy/GalaxySimulationView').then((m) => ({
    default: m.GalaxySimulationView,
  })),
)
const BoidsSimulationView = lazy(() =>
  import('../simulations/boids/BoidsSimulationView').then((m) => ({
    default: m.BoidsSimulationView,
  })),
)

/** What `App` is currently showing: the Studio launcher, or one of the
 * three simulation modules. A superset of `SimulationKind` rather than a
 * separate enum, since every simulation-kind value already means exactly
 * "show that module" here too. */
type StudioView = SimulationKind | 'studio'

/** Whether the page URL named a simulation explicitly (`?simulation=...`,
 * any value — even an invalid one, matching `parseRuntimeSimulationConfig`'s
 * own "fall back to particles, don't throw" behavior). Read once, at
 * load: this is what lets a direct link like
 * `?simulation=galaxy&count=500000` keep skipping Studio and launching
 * straight into the requested module with its overrides applied, exactly
 * as it did before Studio existed — see `runtimeConfig.ts`. Deliberately
 * *not* derived from `runtimeConfig.simulation` alone, since that field
 * always has a value (defaults to `'particles'`) whether or not the URL
 * actually asked for one. */
function hasExplicitSimulationParam(search: string): boolean {
  return new URLSearchParams(search).has('simulation')
}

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
  // Same reasoning again, for the boids module's three interactions (see
  // interactions/boids/ and docs/boids/README.md).
  const [boidsInteractions] = useState(() => ({
    predator: new PredatorInteraction(),
    leader: new LeaderInteraction(),
    scatter: new ScatterInteraction(),
  }))
  // Shared between all three modules — HandGestureRecognizer only ever
  // produces a Gesture value, with no idea which module's interactions
  // exist at all.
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
  // The Studio launcher this milestone adds: which module (if any) is on
  // screen. Starts on whatever a `?simulation=` URL param named — the
  // pre-Studio deep-link behavior, preserved exactly — or on `'studio'`
  // otherwise, so anyone arriving without URL params lands on the
  // launcher instead of silently getting the particle module.
  const [view, setView] = useState<StudioView>(() =>
    hasExplicitSimulationParam(window.location.search) ? runtimeConfig.simulation : 'studio',
  )
  // Whether `runtimeConfig.backend`/`.count` still apply. True only for
  // an initial direct URL launch (see `view`'s initializer above); false
  // from the moment the user picks a card or hits Home, so a stale
  // `?count=` from the original deep link can't silently carry over to a
  // module reached by navigating rather than linking directly to it.
  const [isDirectLaunch, setIsDirectLaunch] = useState(
    () => view !== 'studio' && hasExplicitSimulationParam(window.location.search),
  )

  const handleSelectSimulation = (kind: SimulationKind) => {
    setIsDirectLaunch(false)
    setView(kind)
  }
  const handleGoHome = () => {
    setIsDirectLaunch(false)
    setView('studio')
  }

  // A 3-way if/else, not a nested ternary, now that there are three
  // modules to choose between — each branch renders exactly one
  // Scene/GalaxyScene/BoidsScene paired with exactly one
  // InteractionManagerProvider/HandGestureRecognizer pairing, the existing
  // invariant every module has always respected.
  let content: ReactNode
  if (view === 'galaxy') {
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
          starCount={isDirectLaunch ? runtimeConfig.count : undefined}
        />
        <DebugOverlay latestGestureRef={latestGestureRef} />
      </InteractionManagerProvider>
    )
  } else if (view === 'boids') {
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
          boidCount={isDirectLaunch ? runtimeConfig.count : undefined}
        />
        <DebugOverlay latestGestureRef={latestGestureRef} />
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
          backend={isDirectLaunch ? runtimeConfig.backend : 'auto'}
          particleCount={isDirectLaunch ? runtimeConfig.count : undefined}
        />
        <DebugOverlay latestGestureRef={latestGestureRef} />
      </InteractionManagerProvider>
    )
  }

  // Studio itself mounts neither SimulationEngineProvider nor
  // HumanInputSystem: the latter requests camera permission on mount
  // (see HumanInputSystem's autoStart), which the launcher — a page
  // nobody has chosen a simulation from yet — has no business triggering.
  // Both mount only once `view` names an actual module, and unmount
  // again (stopping the engine loop and the camera) when the user
  // returns to Studio via HomeButton.
  if (view === 'studio') {
    return <StudioPage onSelect={handleSelectSimulation} />
  }

  return (
    <SimulationEngineProvider>
      <HumanInputSystem createProvider={() => new MediaPipeHandsProvider()}>
        <Suspense fallback={null}>{content}</Suspense>
        <HomeButton onClick={handleGoHome} />
      </HumanInputSystem>
    </SimulationEngineProvider>
  )
}
