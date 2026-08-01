import { useEffect, useRef } from 'react'
import type { BufferAttribute } from 'three'
import { useSimulationEngine } from '../../engine/react/useSimulationEngine'
import type { ParticleBuffers } from './ParticleBuffers'

interface ParticleRendererProps {
  buffers: ParticleBuffers
  size?: number
  color?: string
}

/**
 * Renders particle positions with zero per-frame copying: the
 * BufferAttribute wraps `buffers.positions` directly, and
 * ParticleSimulation mutates that same array in place each step. Syncing
 * is just flagging `needsUpdate` — no data ever moves between simulation
 * and renderer because they already share the same memory. This is the
 * cheap path today and the pattern worth preserving as particle counts
 * grow toward Phase 5's targets.
 *
 * Depends only on the `ParticleBuffers` data contract, not on
 * ParticleSimulation itself — this is the seam a Phase 5 GPU backend
 * swaps behind without the renderer changing.
 */
export function ParticleRenderer({
  buffers,
  size = 0.06,
  color = '#5eead4',
}: ParticleRendererProps) {
  const engine = useSimulationEngine()
  const positionAttributeRef = useRef<BufferAttribute>(null)

  useEffect(() => {
    return engine.on('stepped', () => {
      const attribute = positionAttributeRef.current
      if (!attribute) return
      attribute.needsUpdate = true
    })
  }, [engine, buffers])

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute
          ref={positionAttributeRef}
          attach="attributes-position"
          args={[buffers.positions, 3]}
          count={buffers.count}
        />
      </bufferGeometry>
      <pointsMaterial color={color} size={size} sizeAttenuation />
    </points>
  )
}
