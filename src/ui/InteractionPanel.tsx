import { useEffect, useState } from 'react'
import { useInteractionManager } from '../interactions/react/useInteractionManager'
import { useHumanInputProvider } from '../input/react/useHumanInputProvider'
import type { HumanInputStatus } from '../input/HumanInputProvider'
import './InteractionPanel.css'

const POLL_INTERVAL_MS = 200

interface InteractionPanelProps {
  /** The same key -> interaction id map handed to
   * `InteractionKeyboardSwitcher`, so the panel shows exactly the
   * shortcuts that actually work, in the same order. */
  keymap: Readonly<Record<string, string>>
}

/** `'gravity-well'` -> `'Gravity Well'`. Interaction ids are already
 * human-readable kebab-case, so no separate label table to keep in sync. */
function formatInteractionLabel(id: string): string {
  return id
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

function describeCamera(status: HumanInputStatus): string {
  switch (status.phase) {
    case 'idle':
    case 'starting':
      return 'Starting camera…'
    case 'running':
      return 'Hand tracking on — show your hand to the camera'
    case 'stopped':
      return 'Hand tracking off'
    case 'error':
      return 'Camera unavailable — hand tracking off. Drag to orbit the scene.'
  }
}

/**
 * The on-screen counterpart of `InteractionKeyboardSwitcher`: one button
 * per interaction, highlighting the active one, plus a one-line camera
 * status. Exists so touch devices (no number keys) can switch modes and
 * so a denied/missing camera is visible without the debug overlay.
 *
 * The active id is polled rather than subscribed to — `InteractionManager`
 * has no change events, and keyboard and gesture switching both mutate
 * it directly. The same polling pattern `DebugOverlay` uses.
 */
export function InteractionPanel({ keymap }: InteractionPanelProps) {
  const manager = useInteractionManager()
  const provider = useHumanInputProvider()
  const [activeId, setActiveId] = useState<string | null>(() => manager.getState().activeId)
  const [cameraStatus, setCameraStatus] = useState<HumanInputStatus>(() => provider.status)

  useEffect(() => {
    const interval = setInterval(() => {
      setActiveId(manager.getState().activeId)
    }, POLL_INTERVAL_MS)
    return () => {
      clearInterval(interval)
    }
  }, [manager])

  useEffect(() => provider.onStatusChange(setCameraStatus), [provider])

  const entries = Object.entries(keymap)

  return (
    <div className="interaction-panel">
      <div className="interaction-panel__modes" role="toolbar" aria-label="Interaction mode">
        {entries.map(([key, id]) => {
          const isActive = id === activeId
          return (
            <button
              key={id}
              type="button"
              className="interaction-panel__mode"
              aria-pressed={isActive}
              onClick={() => {
                manager.activate(id)
                setActiveId(manager.getState().activeId)
              }}
            >
              <kbd className="interaction-panel__key">{key}</kbd>
              {formatInteractionLabel(id)}
            </button>
          )
        })}
      </div>
      <p
        className={`interaction-panel__camera interaction-panel__camera--${cameraStatus.phase}`}
        role="status"
      >
        {describeCamera(cameraStatus)}
      </p>
    </div>
  )
}
