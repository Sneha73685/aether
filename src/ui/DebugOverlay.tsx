import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useSimulationEngine } from '../engine/react/useSimulationEngine'
import type { SimulationEngine } from '../engine/SimulationEngine'
import { useHumanInputProvider } from '../input/react/useHumanInputProvider'
import { EMPTY_HAND_FRAME, type HandFrame } from '../input/hand/HandFrame'
import type { HumanInputProvider, HumanInputStatus } from '../input/HumanInputProvider'
import { useInteractionManager } from '../interactions/react/useInteractionManager'
import type { InteractionManager } from '../interactions/InteractionManager'
import type { Gesture } from '../gestures/Gesture'

const POLL_INTERVAL_MS = 250

interface DebugOverlayProps {
  /** Written by GestureInteractionBinding, polled here — see App.tsx.
   * Optional so this component stays usable/testable without a gesture
   * subsystem wired up at all. */
  latestGestureRef?: RefObject<Gesture>
}

interface DebugOverlayStats {
  fps: number
  elapsedSeconds: number
  particleCount: number
  handStatus: HumanInputStatus
  handVisible: boolean
  handConfidence: number
  activeInteractionId: string | null
  gesture: Gesture
}

function readStats(
  engine: SimulationEngine,
  provider: HumanInputProvider<HandFrame>,
  handFrame: HandFrame,
  interactionManager: InteractionManager<HandFrame>,
  gesture: Gesture,
): DebugOverlayStats {
  const engineStats = engine.getStats()
  // Summed rather than looked up by a hardcoded simulation id — stays
  // correct if more than one particle-like module is registered someday.
  // debugSummary is an optional, module-defined introspection surface
  // (see Simulation.getDebugSummary); the engine itself has no idea what
  // "particleCount" means.
  const particleCount = engineStats.simulations.reduce((total, sim) => {
    const value = sim.debugSummary?.particleCount
    return total + (typeof value === 'number' ? value : 0)
  }, 0)

  return {
    fps: engineStats.fps,
    elapsedSeconds: engineStats.elapsedSeconds,
    particleCount,
    handStatus: provider.status,
    handVisible: handFrame.isVisible,
    handConfidence: handFrame.confidence,
    activeInteractionId: interactionManager.getState().activeId,
    gesture,
  }
}

const OVERLAY_STYLE: CSSProperties = {
  position: 'fixed',
  top: 12,
  left: 12,
  padding: '8px 12px',
  background: 'rgba(0, 0, 0, 0.65)',
  color: '#e2e8f0',
  fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace',
  fontSize: 12,
  lineHeight: 1.6,
  borderRadius: 6,
  pointerEvents: 'none',
  zIndex: 10,
  whiteSpace: 'pre',
}

const HINT_STYLE: CSSProperties = {
  marginTop: 4,
  color: '#64748b',
}

/**
 * Lightweight HTML HUD: FPS, simulation elapsed time, particle count,
 * hand-tracking status, the currently active interaction mode, and (as
 * of Phase 5) the currently recognized gesture. Deliberately a plain
 * `<div>`, not a 3D scene element — it's rendered as a sibling of the
 * Canvas (see App.tsx), which is why it reads SimulationEngine/
 * HumanInputProvider/InteractionManager through the normal (non-bridged)
 * context — the bridge exists for the opposite direction, getting
 * SimulationEngine/HumanInputProvider values *into* the Canvas tree.
 * InteractionManager was never bridged in the first place, since nothing
 * inside the Canvas needs it (see App.tsx's `Scene`).
 *
 * Polls all sources on a 250ms interval rather than on every engine step
 * or every hand frame — a debug readout needs to be legible to a human,
 * not updated 60 times a second, and this avoids re-rendering an HTML
 * tree at simulation/tracking frame rate for no visible benefit. Toggle
 * with the "d" key; switch interactions with 1-6
 * (see InteractionKeyboardSwitcher) or by making a recognized gesture
 * (see GestureInteractionBinding).
 */
export function DebugOverlay({ latestGestureRef }: DebugOverlayProps = {}) {
  const engine = useSimulationEngine()
  const inputProvider = useHumanInputProvider()
  const interactionManager = useInteractionManager()
  const latestHandFrame = useRef<HandFrame>(EMPTY_HAND_FRAME)
  const [visible, setVisible] = useState(true)
  // Seeded with EMPTY_HAND_FRAME/'none' directly (not the refs' .current)
  // — reading a ref during render is flagged by eslint-plugin-react-hooks,
  // and at first render that's exactly what both refs hold anyway, since
  // no frame subscription has fired yet.
  const [stats, setStats] = useState<DebugOverlayStats>(() =>
    readStats(engine, inputProvider, EMPTY_HAND_FRAME, interactionManager, 'none'),
  )

  useEffect(() => {
    return inputProvider.onFrame((frame) => {
      latestHandFrame.current = frame
    })
  }, [inputProvider])

  useEffect(() => {
    const interval = setInterval(() => {
      setStats(
        readStats(
          engine,
          inputProvider,
          latestHandFrame.current,
          interactionManager,
          latestGestureRef?.current ?? 'none',
        ),
      )
    }, POLL_INTERVAL_MS)
    return () => {
      clearInterval(interval)
    }
  }, [engine, inputProvider, interactionManager, latestGestureRef])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'd') {
        setVisible((current) => !current)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  if (!visible) return null

  const handLine = stats.handVisible
    ? `hand: ${stats.handStatus.phase} (visible, ${(stats.handConfidence * 100).toFixed(0)}%)`
    : `hand: ${stats.handStatus.phase} (not visible)`

  return (
    <div style={OVERLAY_STYLE}>
      <div>{stats.fps.toFixed(0)} fps</div>
      <div>sim time: {stats.elapsedSeconds.toFixed(1)}s</div>
      <div>particles: {stats.particleCount}</div>
      <div>{handLine}</div>
      <div>gesture: {stats.gesture}</div>
      <div>interaction: {stats.activeInteractionId ?? 'none'} [1-6]</div>
      <div style={HINT_STYLE}>[d] toggle</div>
    </div>
  )
}
