import { useEffect } from 'react'
import { useInteractionManager } from './useInteractionManager'

interface InteractionKeyboardSwitcherProps {
  /** Maps a KeyboardEvent.key value to a registered interaction id — kept
   * as a prop rather than hardcoded here so the specific keybinding
   * choice stays an App-level composition decision, not baked into this
   * component. */
  keymap: Readonly<Record<string, string>>
}

/**
 * The runtime interaction switch: listens for keydown globally and calls
 * `manager.activate(id)` for whatever key was pressed, per `keymap`. Keys
 * outside the map are ignored — most keypresses aren't for us.
 */
export function InteractionKeyboardSwitcher({ keymap }: InteractionKeyboardSwitcherProps) {
  const manager = useInteractionManager()

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const id = keymap[event.key]
      if (id) {
        manager.activate(id)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [manager, keymap])

  return null
}
