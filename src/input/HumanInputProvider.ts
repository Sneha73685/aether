export type HumanInputStatus =
  | { readonly phase: 'idle' }
  | { readonly phase: 'starting' }
  | { readonly phase: 'running' }
  | { readonly phase: 'stopped' }
  | { readonly phase: 'error'; readonly error: unknown }

/**
 * The contract every human input source (hand tracking, face tracking,
 * pose tracking, eye tracking, a future XR device) implements.
 *
 * Deliberately generic over `TFrame` and silent on what tracking data
 * looks like — MediaPipe Hands is the first implementation, not the only
 * one this is designed for. Simulation code never touches this interface
 * directly; it depends on whatever domain-specific frame shape a provider
 * produces (see `input/hand/HandFrame`), via the interaction layer, not
 * on the provider itself.
 *
 * Frame delivery is a plain subscription (`onFrame`), not React state —
 * tracking data can arrive at high frequency and shouldn't force a React
 * re-render on every frame. This mirrors how `SimulationEngine` exposes
 * per-frame data through a `stepped` event rather than reactive state.
 */
export interface HumanInputProvider<TFrame> {
  readonly id: string
  readonly status: HumanInputStatus

  /** Requests any necessary permissions (e.g. camera) and starts
   * producing frames. Resolves once running, or rejects with the same
   * error also reflected in `status` — callers may await it directly or
   * observe `onStatusChange`, whichever fits. Safe to call again while
   * already starting/running (no-op). */
  start(): Promise<void>

  /** Releases all resources acquired in `start()` (camera stream, ML
   * runtime, ...). Safe to call when not running (no-op). */
  stop(): Promise<void>

  onFrame(listener: (frame: TFrame) => void): () => void
  onStatusChange(listener: (status: HumanInputStatus) => void): () => void
}
