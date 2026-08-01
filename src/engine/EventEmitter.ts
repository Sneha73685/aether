type Listener<T> = (payload: T) => void

/**
 * Minimal typed pub/sub used only for low-frequency coordination signals
 * (lifecycle events, the once-per-frame "stepped" notification, errors) —
 * never for per-particle or other high-volume data. Per-frame emission is
 * cheap because the payload is a small plain object, not bulk simulation
 * state; listeners pull whatever data they need from a shared reference
 * instead of it being copied through the event.
 */
export class EventEmitter<TEvents extends object> {
  private readonly listeners = new Map<keyof TEvents, Set<Listener<TEvents[keyof TEvents]>>>()

  on<K extends keyof TEvents>(event: K, listener: Listener<TEvents[K]>): () => void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    // The Map is keyed heterogeneously across TEvents, so the Set's value
    // type is erased to the union — safe because `on`/`off`/`emit` always
    // operate on a single, matching `K` at the call site.
    set.add(listener as Listener<TEvents[keyof TEvents]>)
    return () => {
      this.off(event, listener)
    }
  }

  off<K extends keyof TEvents>(event: K, listener: Listener<TEvents[K]>): void {
    this.listeners.get(event)?.delete(listener as Listener<TEvents[keyof TEvents]>)
  }

  emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void {
    this.listeners.get(event)?.forEach((listener) => {
      listener(payload)
    })
  }

  clear(): void {
    this.listeners.clear()
  }
}
