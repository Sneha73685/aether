import { createContext } from 'react'
import type { HumanInputProvider } from '../HumanInputProvider'
import type { HandFrame } from '../hand/HandFrame'

// Typed to HandFrame today since hand tracking is the only input domain
// implemented. If a second domain (face/pose/eye) needs its own context
// tree, it gets its own Context + hook — this one isn't meant to become
// a generic "any input" context threaded with unions.
export const HumanInputContext = createContext<HumanInputProvider<HandFrame> | null>(null)
