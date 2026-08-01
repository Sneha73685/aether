import { useEffect, useRef, useState } from 'react'
import type { BufferAttribute, LineSegments, Points } from 'three'
import { useHumanInputProvider } from '../react/useHumanInputProvider'
import { HAND_CONNECTIONS } from './mediapipe/handConnections'

const LANDMARK_COUNT = 21

/**
 * Renders the currently tracked hand's landmarks as points plus a
 * skeleton of connecting lines. Depends only on `HandFrame` (via
 * `useHumanInputProvider`), never on MediaPipe specifically — swapping
 * the active provider doesn't touch this component.
 *
 * Same zero-copy pattern as ParticleRenderer: typed arrays are allocated
 * once and mutated in place on each incoming frame, with only
 * `needsUpdate`/`visible` toggled — no new allocations or React state
 * changes on the hot path.
 */
export function HandLandmarksRenderer() {
  const provider = useHumanInputProvider()
  const pointsRef = useRef<Points>(null)
  const linesRef = useRef<LineSegments>(null)
  // useState, not useRef: these need to be read during render (as
  // <bufferAttribute> args) as well as mutated later in the frame
  // handler below. A ref's whole point is avoiding that first part —
  // reading `.current` during render is an anti-pattern React's own
  // lint rules flag — so a stable, once-created useState value (never
  // reassigned via its setter) is the correct primitive here, not a ref.
  const [positions] = useState(() => new Float32Array(LANDMARK_COUNT * 3))
  const [linePositions] = useState(() => new Float32Array(HAND_CONNECTIONS.length * 2 * 3))

  useEffect(() => {
    return provider.onFrame((frame) => {
      const points = pointsRef.current
      const lines = linesRef.current
      if (!points || !lines) return

      points.visible = frame.isVisible
      lines.visible = frame.isVisible
      if (!frame.isVisible) return

      frame.landmarks.forEach((landmark, i) => {
        positions[i * 3] = landmark.position[0]
        positions[i * 3 + 1] = landmark.position[1]
        positions[i * 3 + 2] = landmark.position[2]
      })
      ;(points.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true

      HAND_CONNECTIONS.forEach(([a, b], i) => {
        const pointA = frame.landmarks[a].position
        const pointB = frame.landmarks[b].position
        const offset = i * 6
        linePositions[offset] = pointA[0]
        linePositions[offset + 1] = pointA[1]
        linePositions[offset + 2] = pointA[2]
        linePositions[offset + 3] = pointB[0]
        linePositions[offset + 4] = pointB[1]
        linePositions[offset + 5] = pointB[2]
      })
      ;(lines.geometry.getAttribute('position') as BufferAttribute).needsUpdate = true
    })
  }, [provider, positions, linePositions])

  return (
    <>
      <points ref={pointsRef} visible={false}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[positions, 3]}
            count={LANDMARK_COUNT}
          />
        </bufferGeometry>
        <pointsMaterial color="#facc15" size={0.08} sizeAttenuation />
      </points>
      <lineSegments ref={linesRef} visible={false}>
        <bufferGeometry>
          <bufferAttribute
            attach="attributes-position"
            args={[linePositions, 3]}
            count={HAND_CONNECTIONS.length * 2}
          />
        </bufferGeometry>
        <lineBasicMaterial color="#facc15" />
      </lineSegments>
    </>
  )
}
