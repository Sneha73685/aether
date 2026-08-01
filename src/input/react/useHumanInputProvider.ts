import { useContext } from 'react'
import { HumanInputContext } from './HumanInputContext'
import type { HumanInputProvider } from '../HumanInputProvider'
import type { HandFrame } from '../hand/HandFrame'

export function useHumanInputProvider(): HumanInputProvider<HandFrame> {
  const provider = useContext(HumanInputContext)
  if (!provider) {
    throw new Error('useHumanInputProvider must be used within a <HumanInputSystem>')
  }
  return provider
}
