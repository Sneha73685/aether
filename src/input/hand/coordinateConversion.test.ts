import { describe, expect, it } from 'vitest'
import { convertLandmarkToWorld, type CoordinateConversionConfig } from './coordinateConversion'

const config: CoordinateConversionConfig = {
  mirrorX: false,
  worldHalfExtent: 4,
  worldCenterY: 1,
  worldCenterZ: 0,
  depthScale: 6,
}

describe('convertLandmarkToWorld', () => {
  it('maps the center of the normalized frame to the center of the interaction volume', () => {
    const [x, y, z] = convertLandmarkToWorld({ x: 0.5, y: 0.5, z: 0 }, config)
    expect(x).toBeCloseTo(0)
    expect(y).toBeCloseTo(config.worldCenterY)
    expect(z).toBeCloseTo(config.worldCenterZ)
  })

  it('maps normalized x=0 (left edge) to -worldHalfExtent without mirroring', () => {
    const [x] = convertLandmarkToWorld({ x: 0, y: 0.5, z: 0 }, config)
    expect(x).toBeCloseTo(-config.worldHalfExtent)
  })

  it('maps normalized x=1 (right edge) to +worldHalfExtent without mirroring', () => {
    const [x] = convertLandmarkToWorld({ x: 1, y: 0.5, z: 0 }, config)
    expect(x).toBeCloseTo(config.worldHalfExtent)
  })

  it('flips the mapping when mirrorX is set', () => {
    const mirrored = { ...config, mirrorX: true }
    const [xLeft] = convertLandmarkToWorld({ x: 0, y: 0.5, z: 0 }, mirrored)
    const [xRight] = convertLandmarkToWorld({ x: 1, y: 0.5, z: 0 }, mirrored)
    expect(xLeft).toBeCloseTo(config.worldHalfExtent)
    expect(xRight).toBeCloseTo(-config.worldHalfExtent)
  })

  it('flips y so normalized y=0 (top of frame) maps to the top of the world volume', () => {
    const [, yTop] = convertLandmarkToWorld({ x: 0.5, y: 0, z: 0 }, config)
    const [, yBottom] = convertLandmarkToWorld({ x: 0.5, y: 1, z: 0 }, config)
    expect(yTop).toBeGreaterThan(yBottom)
    expect(yTop).toBeCloseTo(config.worldCenterY + config.worldHalfExtent)
    expect(yBottom).toBeCloseTo(config.worldCenterY - config.worldHalfExtent)
  })

  it('maps negative MediaPipe z (closer to camera) to a positive offset from worldCenterZ', () => {
    const [, , z] = convertLandmarkToWorld({ x: 0.5, y: 0.5, z: -1 }, config)
    expect(z).toBeCloseTo(config.worldCenterZ + config.depthScale)
  })
})
