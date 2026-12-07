import type { HandLandmarker, HandLandmarkerResult } from '@mediapipe/tasks-vision'
import type { Vector3Tuple } from '../../../core/math/Vector3'
import type { HumanInputProvider, HumanInputStatus } from '../../HumanInputProvider'
import { ExponentialMovingAverageVector3 } from '../../smoothing/ExponentialMovingAverageVector3'
import { EMPTY_HAND_FRAME, type HandFrame, type Handedness } from '../HandFrame'
import {
  convertLandmarkToWorld,
  DEFAULT_COORDINATE_CONVERSION_CONFIG,
  type CoordinateConversionConfig,
} from '../coordinateConversion'
import { computePalmCenter } from '../palmCenter'

// Pinned to the installed @mediapipe/tasks-vision version so the WASM
// runtime fetched at startup always matches the JS API this code calls
// against — an unpinned "@latest" CDN URL could drift out of sync with a
// version bump of the npm package and fail at runtime in a confusing way.
const WASM_FILESET_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.0.1/wasm'
// Google's officially hosted model asset. Not vendored into the repo —
// it's a multi-megabyte binary with no reason to live in git history.
const HAND_LANDMARKER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task'

const LANDMARK_COUNT = 21

/** Moderate smoothing: enough to visibly calm per-frame landmark jitter
 * without making the tracked hand feel laggy. Applied uniformly to every
 * landmark (not just the derived palm position) so the visualized
 * skeleton is exactly as smooth as the attraction target it drives. */
const DEFAULT_LANDMARK_SMOOTHING_FACTOR = 0.35

export interface MediaPipeHandsProviderConfig {
  /** Defaults to 1 — Phase 3's interaction model tracks a single hand. */
  maxHands?: number
  minHandDetectionConfidence?: number
  minTrackingConfidence?: number
  coordinateConversion?: Partial<CoordinateConversionConfig>
  /** 0..1, passed to each landmark's smoother. See
   * ExponentialMovingAverageVector3 for what this trades off. */
  landmarkSmoothing?: number
}

function createHiddenVideoElement(): HTMLVideoElement {
  const video = document.createElement('video')
  video.playsInline = true
  video.muted = true
  // Positioned off-screen rather than `display: none` — some browsers
  // pause playback (and therefore MediaPipe's frame source) for video
  // elements that aren't actually rendered.
  video.style.position = 'fixed'
  video.style.top = '-9999px'
  video.style.left = '-9999px'
  document.body.appendChild(video)
  return video
}

function stopStream(stream: MediaStream): void {
  stream.getTracks().forEach((track) => {
    track.stop()
  })
}

function toHandedness(categoryName: string | undefined, mirrored: boolean): Handedness {
  if (categoryName !== 'Left' && categoryName !== 'Right') return 'unknown'
  const isLeft = categoryName === 'Left'
  // MediaPipe reports handedness from the camera's (unmirrored)
  // perspective. When the feed is displayed mirrored, what the user
  // perceives as their left hand is MediaPipe's "Right" — flip the label
  // so it matches what's on screen.
  const isLeftOnScreen = mirrored ? !isLeft : isLeft
  return isLeftOnScreen ? 'left' : 'right'
}

/**
 * First concrete `HumanInputProvider`. Owns the full camera + ML
 * lifecycle: permission request, video element, HandLandmarker WASM
 * runtime, a self-driven detection loop, and teardown of all of it.
 *
 * This loop is intentionally separate from R3F's render loop (the one
 * `EngineStepper` drives) — camera capture and ML inference are an
 * independent subsystem with their own natural cadence, not a rendering
 * concern, so owning a dedicated frame-driven loop here isn't the same
 * mistake the simulation engine avoided (a *second* loop competing with
 * the render loop for the same job).
 */
export class MediaPipeHandsProvider implements HumanInputProvider<HandFrame> {
  readonly id = 'mediapipe-hands'

  private readonly maxHands: number
  private readonly minHandDetectionConfidence: number
  private readonly minTrackingConfidence: number
  private readonly coordinateConfig: CoordinateConversionConfig
  private readonly landmarkSmoothers: ExponentialMovingAverageVector3[]

  private videoElement: HTMLVideoElement | null = null
  private mediaStream: MediaStream | null = null
  private handLandmarker: HandLandmarker | null = null
  private rafId: number | null = null
  private videoFrameCallbackId: number | null = null
  private previousFrame: HandFrame = EMPTY_HAND_FRAME
  /** Incremented by every start() and stop(). start() awaits several
   * slow, user-gated steps (camera permission, WASM + model download); if
   * stop() runs in the middle — the user leaves the simulation before
   * granting permission, or React StrictMode's mount -> unmount -> mount
   * — the in-flight start() sees a newer session after its next await and
   * releases what it acquired instead of resurrecting a camera nobody is
   * listening to anymore. */
  private session = 0

  private readonly frameListeners = new Set<(frame: HandFrame) => void>()
  private readonly statusListeners = new Set<(status: HumanInputStatus) => void>()
  private _status: HumanInputStatus = { phase: 'idle' }

  constructor(config: MediaPipeHandsProviderConfig = {}) {
    this.maxHands = config.maxHands ?? 1
    this.minHandDetectionConfidence = config.minHandDetectionConfidence ?? 0.5
    this.minTrackingConfidence = config.minTrackingConfidence ?? 0.5
    this.coordinateConfig = {
      ...DEFAULT_COORDINATE_CONVERSION_CONFIG,
      ...config.coordinateConversion,
    }
    const smoothingFactor = config.landmarkSmoothing ?? DEFAULT_LANDMARK_SMOOTHING_FACTOR
    this.landmarkSmoothers = Array.from(
      { length: LANDMARK_COUNT },
      () => new ExponentialMovingAverageVector3(smoothingFactor),
    )
  }

  get status(): HumanInputStatus {
    return this._status
  }

  async start(): Promise<void> {
    if (this._status.phase === 'starting' || this._status.phase === 'running') return
    const session = ++this.session
    const isCurrent = () => session === this.session
    this.setStatus({ phase: 'starting' })

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user' },
      })
      if (!isCurrent()) {
        stopStream(stream)
        return
      }
      this.mediaStream = stream
      this.videoElement = createHiddenVideoElement()
      this.videoElement.srcObject = stream
      await this.videoElement.play()
      if (!isCurrent()) return

      // Dynamically imported so @mediapipe/tasks-vision's JS (and the
      // WASM/model it then fetches) isn't part of the app's initial
      // bundle — only downloaded once a user actually reaches this point
      // (camera permission granted), not on every page load.
      const { FilesetResolver, HandLandmarker: HandLandmarkerClass } =
        await import('@mediapipe/tasks-vision')
      const fileset = await FilesetResolver.forVisionTasks(WASM_FILESET_URL)
      if (!isCurrent()) return
      const handLandmarkerOptions = {
        runningMode: 'VIDEO' as const,
        numHands: this.maxHands,
        minHandDetectionConfidence: this.minHandDetectionConfidence,
        minTrackingConfidence: this.minTrackingConfidence,
      }
      let landmarker: HandLandmarker
      try {
        landmarker = await HandLandmarkerClass.createFromOptions(fileset, {
          ...handLandmarkerOptions,
          baseOptions: { modelAssetPath: HAND_LANDMARKER_MODEL_URL, delegate: 'GPU' },
        })
      } catch {
        if (!isCurrent()) return
        // The GPU delegate fails to initialize on a non-trivial slice of
        // real-world browser/GPU combinations. Falling back to CPU means
        // those users get working (if somewhat slower) hand tracking
        // instead of a permanently broken one.
        landmarker = await HandLandmarkerClass.createFromOptions(fileset, {
          ...handLandmarkerOptions,
          baseOptions: { modelAssetPath: HAND_LANDMARKER_MODEL_URL, delegate: 'CPU' },
        })
      }
      if (!isCurrent()) {
        landmarker.close()
        return
      }
      this.handLandmarker = landmarker

      this.setStatus({ phase: 'running' })
      this.scheduleNextDetection()
    } catch (error) {
      // A superseded start() has nothing left to report: stop() already
      // released this session's resources and set the status.
      if (!isCurrent()) return
      this.releaseResources()
      this.setStatus({ phase: 'error', error })
      throw error
    }
  }

  stop(): Promise<void> {
    this.session++
    if (this._status.phase !== 'idle' && this._status.phase !== 'stopped') {
      this.releaseResources()
      this.setStatus({ phase: 'stopped' })
    }
    return Promise.resolve()
  }

  onFrame(listener: (frame: HandFrame) => void): () => void {
    this.frameListeners.add(listener)
    return () => {
      this.frameListeners.delete(listener)
    }
  }

  onStatusChange(listener: (status: HumanInputStatus) => void): () => void {
    this.statusListeners.add(listener)
    return () => {
      this.statusListeners.delete(listener)
    }
  }

  /** Prefers requestVideoFrameCallback, which fires once per actual new
   * camera frame, over requestAnimationFrame, which fires once per
   * display refresh regardless of whether a new frame arrived — running
   * full ML inference again on an unchanged frame wastes CPU/GPU/battery
   * for no benefit. Falls back to requestAnimationFrame in browsers that
   * don't support it (e.g. older Firefox/Safari). */
  private scheduleNextDetection(): void {
    const video = this.videoElement
    if (video && 'requestVideoFrameCallback' in video) {
      this.videoFrameCallbackId = video.requestVideoFrameCallback(this.detectFrame)
    } else {
      this.rafId = requestAnimationFrame(this.detectFrame)
    }
  }

  private readonly detectFrame = (): void => {
    if (this._status.phase !== 'running' || !this.handLandmarker || !this.videoElement) return
    try {
      const now = performance.now()
      const result = this.handLandmarker.detectForVideo(this.videoElement, now)
      const frame = this.buildHandFrame(result, now)
      this.previousFrame = frame
      this.frameListeners.forEach((listener) => {
        listener(frame)
      })
      this.scheduleNextDetection()
    } catch (error) {
      // A malformed detection result or an inference-time failure stops
      // the loop rather than being retried indefinitely — surfaced via
      // status like any other failure, not silently swallowed.
      this.releaseResources()
      this.setStatus({ phase: 'error', error })
    }
  }

  private buildHandFrame(result: HandLandmarkerResult, timestampMs: number): HandFrame {
    if (result.landmarks.length === 0) {
      this.landmarkSmoothers.forEach((smoother) => {
        smoother.reset()
      })
      return { ...EMPTY_HAND_FRAME, timestampMs }
    }

    const rawLandmarks = result.landmarks[0].map((landmark) =>
      convertLandmarkToWorld(landmark, this.coordinateConfig),
    )
    // Smoothing happens here, once, on every landmark — the palm center
    // and the visualized skeleton are both derived from the same smoothed
    // points, so neither is more or less jittery than the other.
    const smoothedLandmarks = rawLandmarks.map((point, i) => this.landmarkSmoothers[i].next(point))
    const position = computePalmCenter(smoothedLandmarks)

    const previous = this.previousFrame
    const dt = (timestampMs - previous.timestampMs) / 1000
    const velocity: Vector3Tuple =
      previous.isVisible && dt > 0
        ? [
            (position[0] - previous.position[0]) / dt,
            (position[1] - previous.position[1]) / dt,
            (position[2] - previous.position[2]) / dt,
          ]
        : [0, 0, 0]

    // MediaPipe documents `handedness` as parallel to `landmarks` (one
    // ranked classification list per detected hand) — a violation of that
    // contract throws here and is caught by detectFrame's try/catch,
    // rather than being masked with per-field optional chaining.
    const handednessCategory = result.handedness[0][0]

    return {
      isVisible: true,
      // NOTE: MediaPipe's HandLandmarkerResult doesn't expose a general
      // "how confident are we a hand is even here" score per hand — only
      // the handedness (Left/Right) classifier's score. That score is
      // used as a practical proxy: a poorly-visible or ambiguous hand
      // tends to produce unstable handedness classification too, but this
      // is not literally hand-presence confidence and shouldn't be read
      // as one if you're calibrating thresholds.
      confidence: handednessCategory.score,
      handedness: toHandedness(handednessCategory.categoryName, this.coordinateConfig.mirrorX),
      position,
      velocity,
      landmarks: smoothedLandmarks.map((landmarkPosition) => ({ position: landmarkPosition })),
      timestampMs,
    }
  }

  private releaseResources(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId)
      this.rafId = null
    }
    if (
      this.videoFrameCallbackId !== null &&
      this.videoElement &&
      'cancelVideoFrameCallback' in this.videoElement
    ) {
      this.videoElement.cancelVideoFrameCallback(this.videoFrameCallbackId)
      this.videoFrameCallbackId = null
    }
    if (this.mediaStream) stopStream(this.mediaStream)
    this.mediaStream = null
    if (this.videoElement) {
      this.videoElement.srcObject = null
      this.videoElement.remove()
      this.videoElement = null
    }
    this.handLandmarker?.close()
    this.handLandmarker = null
    this.landmarkSmoothers.forEach((smoother) => {
      smoother.reset()
    })
    this.previousFrame = EMPTY_HAND_FRAME
  }

  private setStatus(status: HumanInputStatus): void {
    this._status = status
    this.statusListeners.forEach((listener) => {
      listener(status)
    })
  }
}
