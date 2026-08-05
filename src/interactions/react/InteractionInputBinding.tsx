import { useEffect } from 'react'
import { useHumanInputProvider } from '../../input/react/useHumanInputProvider'
import { useInteractionManager } from './useInteractionManager'

/**
 * Forwards every incoming hand frame to the InteractionManager, which
 * routes it to whichever interaction is currently active. This replaces
 * the old `HandAttractorBinding`, which both subscribed to input *and*
 * knew attraction-specific details (confidence gating, writing a target
 * ref). Those details now live inside each `Interaction` implementation
 * (see `interactions/particles/`) — this component is deliberately thin,
 * knowing neither which interactions exist nor what they do with a frame.
 */
export function InteractionInputBinding() {
  const provider = useHumanInputProvider()
  const manager = useInteractionManager()

  useEffect(() => {
    return provider.onFrame((frame) => {
      manager.onInputFrame(frame)
    })
  }, [provider, manager])

  return null
}
