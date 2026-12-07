import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { MediaPipeHandsProvider } from './MediaPipeHandsProvider'
import type { HandFrame } from '../HandFrame'

vi.mock('@mediapipe/tasks-vision', () => ({
  FilesetResolver: { forVisionTasks: vi.fn() },
  HandLandmarker: { createFromOptions: vi.fn() },
}))

/** A promise plus its resolver, for pausing start() at a chosen await.
 * (Promise.withResolvers would do, but CI runs Node 20 / ES2023 lib.) */
function deferred() {
  let resolve!: (value: unknown) => void
  const promise = new Promise<unknown>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

const EMPTY_RESULT = { landmarks: [], worldLandmarks: [], handednesses: [], handedness: [] }

function makeHandResult(overrides: { x?: number; y?: number; z?: number; score?: number } = {}) {
  const landmark = {
    x: overrides.x ?? 0.5,
    y: overrides.y ?? 0.5,
    z: overrides.z ?? 0,
    visibility: 1,
  }
  return {
    landmarks: [Array.from({ length: 21 }, () => landmark)],
    worldLandmarks: [[]],
    handednesses: [
      [{ score: overrides.score ?? 0.9, index: 0, categoryName: 'Right', displayName: '' }],
    ],
    handedness: [
      [{ score: overrides.score ?? 0.9, index: 0, categoryName: 'Right', displayName: '' }],
    ],
  }
}

describe('MediaPipeHandsProvider', () => {
  let trackStop: ReturnType<typeof vi.fn>
  let detectForVideo: ReturnType<typeof vi.fn>
  let close: ReturnType<typeof vi.fn>
  let rafCallback: FrameRequestCallback | null

  beforeEach(() => {
    vi.clearAllMocks()
    trackStop = vi.fn()
    detectForVideo = vi.fn().mockReturnValue(EMPTY_RESULT)
    close = vi.fn()
    rafCallback = null

    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb: FrameRequestCallback) => {
        rafCallback = cb
        return 1
      }),
    )
    vi.stubGlobal('cancelAnimationFrame', vi.fn())

    vi.stubGlobal('navigator', {
      mediaDevices: {
        getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: trackStop }] }),
      },
    })

    vi.spyOn(HTMLVideoElement.prototype, 'play').mockResolvedValue(undefined)

    vi.mocked(FilesetResolver.forVisionTasks).mockResolvedValue({} as never)
    vi.mocked(HandLandmarker.createFromOptions).mockResolvedValue({
      detectForVideo,
      close,
    } as never)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.querySelectorAll('video').forEach((el) => {
      el.remove()
    })
  })

  it('transitions idle -> starting -> running and resolves', async () => {
    const provider = new MediaPipeHandsProvider()
    expect(provider.status).toEqual({ phase: 'idle' })

    const startPromise = provider.start()
    expect(provider.status).toEqual({ phase: 'starting' })

    await startPromise
    expect(provider.status).toEqual({ phase: 'running' })
  })

  it('requests camera permission with getUserMedia', async () => {
    const provider = new MediaPipeHandsProvider()
    await provider.start()
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce()
  })

  it('is a no-op to call start() again while already running', async () => {
    const provider = new MediaPipeHandsProvider()
    await provider.start()
    await provider.start()
    expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce()
  })

  it('transitions to an error status and rejects when getUserMedia is denied', async () => {
    const deniedError = new Error('Permission denied')
    vi.mocked(navigator.mediaDevices.getUserMedia).mockRejectedValue(deniedError)

    const provider = new MediaPipeHandsProvider()
    await expect(provider.start()).rejects.toThrow('Permission denied')
    expect(provider.status).toEqual({ phase: 'error', error: deniedError })
  })

  it('stops the already-acquired camera stream if HandLandmarker setup fails', async () => {
    vi.mocked(HandLandmarker.createFromOptions).mockRejectedValue(new Error('model load failed'))

    const provider = new MediaPipeHandsProvider()
    await expect(provider.start()).rejects.toThrow('model load failed')

    expect(trackStop).toHaveBeenCalledOnce()
  })

  it('stop() releases the camera and the HandLandmarker, and cancels the detection loop', async () => {
    const provider = new MediaPipeHandsProvider()
    await provider.start()

    await provider.stop()

    expect(trackStop).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
    expect(cancelAnimationFrame).toHaveBeenCalledOnce()
    expect(provider.status).toEqual({ phase: 'stopped' })
  })

  it('releases a camera stream granted after stop() was already called (user left mid-prompt)', async () => {
    const permission = deferred()
    vi.mocked(navigator.mediaDevices.getUserMedia).mockReturnValue(permission.promise as never)
    const provider = new MediaPipeHandsProvider()
    const startPromise = provider.start()

    await provider.stop()
    permission.resolve({ getTracks: () => [{ stop: trackStop }] })
    await startPromise

    expect(trackStop).toHaveBeenCalledOnce()
    expect(HandLandmarker.createFromOptions).not.toHaveBeenCalled()
    expect(provider.status).toEqual({ phase: 'stopped' })
    expect(document.querySelectorAll('video')).toHaveLength(0)
  })

  it('closes a HandLandmarker that finishes loading after stop()', async () => {
    const loading = deferred()
    vi.mocked(HandLandmarker.createFromOptions).mockReturnValue(loading.promise as never)
    const provider = new MediaPipeHandsProvider()
    const startPromise = provider.start()
    await vi.waitFor(() => {
      expect(HandLandmarker.createFromOptions).toHaveBeenCalled()
    })

    await provider.stop()
    loading.resolve({ detectForVideo, close })
    await startPromise

    expect(trackStop).toHaveBeenCalledOnce()
    expect(close).toHaveBeenCalledOnce()
    expect(provider.status).toEqual({ phase: 'stopped' })
  })

  it('survives a StrictMode-style start -> stop -> start with exactly one live stream', async () => {
    const streams: { stop: ReturnType<typeof vi.fn> }[] = []
    vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementation(() => {
      const track = { stop: vi.fn() }
      streams.push(track)
      return Promise.resolve({ getTracks: () => [track] } as never)
    })
    const provider = new MediaPipeHandsProvider()

    const first = provider.start()
    await provider.stop()
    const second = provider.start()
    await Promise.all([first, second])

    expect(streams).toHaveLength(2)
    expect(streams[0].stop).toHaveBeenCalledOnce()
    expect(streams[1].stop).not.toHaveBeenCalled()
    expect(provider.status).toEqual({ phase: 'running' })

    await provider.stop()
    expect(streams[1].stop).toHaveBeenCalledOnce()
  })

  it('stop() before start() is a safe no-op', async () => {
    const provider = new MediaPipeHandsProvider()
    await expect(provider.stop()).resolves.toBeUndefined()
    expect(provider.status).toEqual({ phase: 'idle' })
  })

  it('delivers an empty, not-visible frame when no hand is detected', async () => {
    const provider = new MediaPipeHandsProvider()
    await provider.start()

    const listener = vi.fn()
    provider.onFrame(listener)
    rafCallback?.(0)

    expect(listener).toHaveBeenCalledWith(
      expect.objectContaining({ isVisible: false, landmarks: [] }),
    )
  })

  it('delivers a visible frame with 21 landmarks and confidence from handedness score', async () => {
    detectForVideo.mockReturnValue(makeHandResult({ score: 0.87 }))
    const provider = new MediaPipeHandsProvider()
    await provider.start()

    const listener = vi.fn<(frame: HandFrame) => void>()
    provider.onFrame(listener)
    rafCallback?.(0)

    expect(listener).toHaveBeenCalledOnce()
    const frame = listener.mock.calls[0][0]
    expect(frame.isVisible).toBe(true)
    expect(frame.landmarks).toHaveLength(21)
    expect(frame.confidence).toBeCloseTo(0.87)
  })

  it('transitions to error status if a detection frame throws', async () => {
    const provider = new MediaPipeHandsProvider()
    await provider.start()
    detectForVideo.mockImplementation(() => {
      throw new Error('inference crashed')
    })

    rafCallback?.(0)

    expect(provider.status.phase).toBe('error')
  })

  it('unsubscribing via the returned function stops delivering frames', async () => {
    const provider = new MediaPipeHandsProvider()
    await provider.start()

    const listener = vi.fn()
    const unsubscribe = provider.onFrame(listener)
    unsubscribe()
    rafCallback?.(0)

    expect(listener).not.toHaveBeenCalled()
  })

  it('smooths every landmark rather than passing raw positions straight through', async () => {
    // With defaults (mirrorX: true, worldHalfExtent: 4), x=0.5 converts to
    // world x=0, and x=0.1 converts to world x=+3.2 (mirrored, then
    // remapped). A jump from 0.5 to 0.1 across two frames should land
    // somewhere between 0 and 3.2, not exactly at 3.2 — that's what
    // smoothing means.
    const provider = new MediaPipeHandsProvider()
    await provider.start()

    const listener = vi.fn<(frame: HandFrame) => void>()
    provider.onFrame(listener)

    detectForVideo.mockReturnValue(makeHandResult({ x: 0.5 }))
    rafCallback?.(0)
    const firstX = listener.mock.calls[0][0].landmarks[0].position[0]
    expect(firstX).toBeCloseTo(0)

    detectForVideo.mockReturnValue(makeHandResult({ x: 0.1 }))
    rafCallback?.(0)
    const secondX = listener.mock.calls[1][0].landmarks[0].position[0]

    expect(secondX).toBeGreaterThan(0)
    expect(secondX).toBeLessThan(3.2)
  })

  describe('GPU/CPU delegate fallback', () => {
    it('tries the GPU delegate first', async () => {
      const provider = new MediaPipeHandsProvider()
      await provider.start()

      const calls = vi.mocked(HandLandmarker.createFromOptions).mock.calls
      expect(calls[0][1].baseOptions?.delegate).toBe('GPU')
    })

    it('falls back to the CPU delegate if GPU delegate creation fails', async () => {
      vi.mocked(HandLandmarker.createFromOptions)
        .mockRejectedValueOnce(new Error('GPU delegate unavailable'))
        .mockResolvedValueOnce({ detectForVideo, close } as never)

      const provider = new MediaPipeHandsProvider()
      await provider.start()

      expect(provider.status).toEqual({ phase: 'running' })
      const calls = vi.mocked(HandLandmarker.createFromOptions).mock.calls
      expect(calls).toHaveLength(2)
      expect(calls[1][1].baseOptions?.delegate).toBe('CPU')
    })

    it('errors out only if both GPU and CPU delegate creation fail', async () => {
      vi.mocked(HandLandmarker.createFromOptions).mockRejectedValue(new Error('no delegate works'))

      const provider = new MediaPipeHandsProvider()
      await expect(provider.start()).rejects.toThrow('no delegate works')
      expect(provider.status.phase).toBe('error')
    })
  })

  describe('detection scheduling', () => {
    afterEach(() => {
      Reflect.deleteProperty(HTMLVideoElement.prototype, 'requestVideoFrameCallback')
      Reflect.deleteProperty(HTMLVideoElement.prototype, 'cancelVideoFrameCallback')
    })

    it('uses requestVideoFrameCallback instead of requestAnimationFrame when available', async () => {
      const requestVideoFrameCallback = vi.fn().mockReturnValue(42)
      const cancelVideoFrameCallback = vi.fn()
      HTMLVideoElement.prototype.requestVideoFrameCallback = requestVideoFrameCallback
      HTMLVideoElement.prototype.cancelVideoFrameCallback = cancelVideoFrameCallback

      const provider = new MediaPipeHandsProvider()
      await provider.start()

      expect(requestVideoFrameCallback).toHaveBeenCalledOnce()
      expect(requestAnimationFrame).not.toHaveBeenCalled()

      await provider.stop()
      expect(cancelVideoFrameCallback).toHaveBeenCalledWith(42)
    })
  })
})
