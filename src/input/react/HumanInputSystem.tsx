import { useEffect, useState, type ReactNode } from 'react'
import { HumanInputContext } from './HumanInputContext'
import type { HumanInputProvider } from '../HumanInputProvider'
import type { HandFrame } from '../hand/HandFrame'

interface HumanInputSystemProps {
  children: ReactNode
  /** A factory, not a provider instance — this component's whole job is
   * managing lifecycle around *some* provider without knowing which one.
   * Swapping MediaPipe for a different hand-tracking source (or a future
   * XR device producing the same HandFrame shape) is a one-line change
   * at the call site, with no change here, in the interaction layer, or
   * in the simulation. */
  createProvider: () => HumanInputProvider<HandFrame>
  /** Defaults to true. Set false to defer start() to a manual trigger
   * (e.g. a future "enable camera" button) instead of prompting for
   * camera permission immediately on mount. */
  autoStart?: boolean
}

/**
 * Owns one HumanInputProvider's lifecycle for its subtree: starts it on
 * mount (unless `autoStart` is false), stops it on unmount, and provides
 * the stable provider instance via context.
 *
 * Provides the *provider instance*, not per-frame data — hand tracking
 * can produce frames as fast as the camera and model allow, and pushing
 * that through React state/context value changes would force a
 * re-render on every frame. Consumers subscribe to `provider.onFrame`
 * directly (see HandLandmarksRenderer, InteractionInputBinding), the same
 * pattern SimulationEngine's `stepped` event uses for particle data.
 */
export function HumanInputSystem({
  children,
  createProvider,
  autoStart = true,
}: HumanInputSystemProps) {
  const [provider] = useState(createProvider)

  useEffect(() => {
    if (autoStart) {
      provider.start().catch(() => {
        // Intentionally swallowed here: provider.status already reflects
        // the failure for anything observing onStatusChange. Nothing in
        // this effect needs to react to the rejection itself.
      })
    }
    return () => {
      void provider.stop()
    }
  }, [provider, autoStart])

  return <HumanInputContext.Provider value={provider}>{children}</HumanInputContext.Provider>
}
