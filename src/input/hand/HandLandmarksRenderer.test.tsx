import { describe, expect, it, vi } from 'vitest'
import ReactThreeTestRenderer from '@react-three/test-renderer'
import type { LineSegments, Points } from 'three'
import { HandLandmarksRenderer } from './HandLandmarksRenderer'
import { HumanInputContext } from '../react/HumanInputContext'
import type { HumanInputProvider } from '../HumanInputProvider'
import { EMPTY_HAND_FRAME, type HandFrame } from './HandFrame'
import type { Vector3Tuple } from '../../core/math/Vector3'

function createFakeProvider(): HumanInputProvider<HandFrame> & {
  emit: (frame: HandFrame) => void
} {
  const listeners = new Set<(frame: HandFrame) => void>()
  return {
    id: 'fake',
    status: { phase: 'running' },
    start: vi.fn().mockResolvedValue(undefined),
    stop: vi.fn().mockResolvedValue(undefined),
    onFrame: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    onStatusChange: vi.fn().mockReturnValue(() => undefined),
    emit: (frame) => {
      listeners.forEach((listener) => {
        listener(frame)
      })
    },
  }
}

function landmarksAt(positions: readonly Vector3Tuple[]): HandFrame['landmarks'] {
  return positions.map((position) => ({ position }))
}

describe('HandLandmarksRenderer', () => {
  it('starts hidden with no hand tracked yet', async () => {
    const provider = createFakeProvider()
    const renderer = await ReactThreeTestRenderer.create(
      <HumanInputContext.Provider value={provider}>
        <HandLandmarksRenderer />
      </HumanInputContext.Provider>,
    )

    const points = renderer.scene.children.find((child) => child.instance.type === 'Points')
      ?.instance as Points
    expect(points.visible).toBe(false)
  })

  it('becomes visible and populates landmark positions when a hand frame arrives', async () => {
    const provider = createFakeProvider()
    const renderer = await ReactThreeTestRenderer.create(
      <HumanInputContext.Provider value={provider}>
        <HandLandmarksRenderer />
      </HumanInputContext.Provider>,
    )

    const landmarks = landmarksAt(Array.from({ length: 21 }, (_, i) => [i, i, i] as Vector3Tuple))
    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: true, landmarks })

    const points = renderer.scene.children.find((child) => child.instance.type === 'Points')
      ?.instance as Points
    const lines = renderer.scene.children.find((child) => child.instance.type === 'LineSegments')
      ?.instance as LineSegments

    expect(points.visible).toBe(true)
    expect(lines.visible).toBe(true)

    const positionAttr = points.geometry.getAttribute('position')
    expect(positionAttr.getX(5)).toBe(5)
    expect(positionAttr.getY(5)).toBe(5)
    expect(positionAttr.getZ(5)).toBe(5)
  })

  it('goes back to invisible when the hand leaves frame', async () => {
    const provider = createFakeProvider()
    const renderer = await ReactThreeTestRenderer.create(
      <HumanInputContext.Provider value={provider}>
        <HandLandmarksRenderer />
      </HumanInputContext.Provider>,
    )

    provider.emit({
      ...EMPTY_HAND_FRAME,
      isVisible: true,
      landmarks: landmarksAt(Array.from({ length: 21 }, () => [1, 1, 1] as Vector3Tuple)),
    })
    provider.emit({ ...EMPTY_HAND_FRAME, isVisible: false })

    const points = renderer.scene.children.find((child) => child.instance.type === 'Points')
      ?.instance as Points
    expect(points.visible).toBe(false)
  })
})
