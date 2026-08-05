import type { Interaction } from './Interaction'

export interface InteractionManagerState {
  readonly activeId: string | null
  readonly registeredIds: readonly string[]
  /** Set when the most recent lifecycle call (activate/deactivate/
   * onInputFrame) on an interaction threw; cleared on the next call that
   * succeeds. Surfaced as readable state rather than an event stream —
   * there's no consumer needing to react to individual failures yet, and
   * this mirrors how `HumanInputStatus` surfaces failure as state rather
   * than introducing a second error-reporting mechanism alongside it. */
  readonly lastError: unknown
}

/**
 * Orchestrates interaction modes: registration, mutually-exclusive
 * activation, and routing input frames to whichever one is active.
 *
 * Deliberately not a singleton — instantiated explicitly per app/test
 * (see `interactions/react/InteractionManagerProvider`), the same reason
 * `SimulationEngine` and `HumanInputProvider` instances aren't singletons
 * either: isolated state per React tree or test, no shared global to
 * accidentally leak between them.
 *
 * Exactly one interaction is active at a time — the brief's "runtime
 * interaction switch" (keyboard 1/2/3) is inherently exclusive-choice,
 * not "run several at once." Each interaction is otherwise completely
 * independent: the manager holds no interaction-specific logic, just a
 * registry and whichever id is currently active.
 */
export class InteractionManager<TFrame> {
  private readonly interactions = new Map<string, Interaction<TFrame>>()
  private activeId: string | null = null
  private lastError: unknown = null

  register(interaction: Interaction<TFrame>): void {
    if (this.interactions.has(interaction.id)) {
      throw new Error(`Interaction "${interaction.id}" is already registered`)
    }
    interaction.init()
    this.interactions.set(interaction.id, interaction)
  }

  unregister(id: string): void {
    const interaction = this.interactions.get(id)
    if (!interaction) return
    if (this.activeId === id) {
      this.deactivateActive()
    }
    interaction.dispose()
    this.interactions.delete(id)
  }

  getInteraction(id: string): Interaction<TFrame> | undefined {
    return this.interactions.get(id)
  }

  /** Deactivates whatever is currently active (if anything) and activates
   * `id`. Throws if `id` isn't registered — driven by a fixed keymap under
   * the app's own control, so an unknown id here is a programmer error,
   * not bad runtime input, the same convention `SimulationEngine.register`
   * uses for duplicate ids. */
  activate(id: string): void {
    if (this.activeId === id) return
    const next = this.interactions.get(id)
    if (!next) {
      throw new Error(`Cannot activate unknown interaction "${id}"`)
    }

    this.deactivateActive()

    try {
      next.activate()
      this.activeId = id
      this.lastError = null
    } catch (error) {
      // Left with nothing active rather than a half-activated interaction.
      this.lastError = error
      this.activeId = null
    }
  }

  /** Only ever *sets* `lastError` (on failure) — never clears it on
   * success. This is called both as a public "turn off whatever's
   * active" action and internally as a cleanup step after `onInputFrame`
   * or `activate` already caught an error; clearing on success here
   * would erase the very error that cleanup step was trying to report. */
  deactivateActive(): void {
    if (!this.activeId) return
    const current = this.interactions.get(this.activeId)
    this.activeId = null
    try {
      current?.deactivate()
    } catch (error) {
      this.lastError = error
    }
  }

  /** Routes a frame to the active interaction only. A no-op if nothing is
   * active. If the active interaction throws, it's deactivated rather
   * than left running in a possibly-broken state, and the frame delivery
   * pipeline (shared with every other `onFrame` listener on the same
   * provider) is protected from one interaction's bug propagating up
   * into it. */
  onInputFrame(frame: TFrame): void {
    if (!this.activeId) return
    const interaction = this.interactions.get(this.activeId)
    if (!interaction) return
    try {
      interaction.onInputFrame(frame)
      this.lastError = null
    } catch (error) {
      this.lastError = error
      this.deactivateActive()
    }
  }

  getState(): InteractionManagerState {
    return {
      activeId: this.activeId,
      registeredIds: Array.from(this.interactions.keys()),
      lastError: this.lastError,
    }
  }

  dispose(): void {
    for (const id of Array.from(this.interactions.keys())) {
      this.unregister(id)
    }
  }
}
