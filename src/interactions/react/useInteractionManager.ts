import { useContext } from 'react'
import { InteractionManagerContext } from './InteractionManagerContext'
import type { InteractionManager } from '../InteractionManager'
import type { HandFrame } from '../../input/hand/HandFrame'

export function useInteractionManager(): InteractionManager<HandFrame> {
  const manager = useContext(InteractionManagerContext)
  if (!manager) {
    throw new Error('useInteractionManager must be used within an <InteractionManagerProvider>')
  }
  return manager
}
