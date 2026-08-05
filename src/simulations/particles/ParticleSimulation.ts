import type { Simulation, SimulationConfig, SimulationContext } from '../../engine/Simulation'
import type { Force } from '../../engine/forces/Force'
import { integrateSemiImplicitEuler } from '../../engine/forces/integrate'
import { createParticleBuffers, scatterInBox, type ParticleBuffers } from './ParticleBuffers'
import { GravityForce } from './forces/GravityForce'
import { DragForce } from './forces/DragForce'

export interface ParticleBounds {
  halfExtent: number
  floorY: number
}

export interface ParticleSimulationConfig extends SimulationConfig {
  count: number
  bounds: ParticleBounds
}

export const DEFAULT_PARTICLE_SIMULATION_CONFIG: ParticleSimulationConfig = {
  id: 'particles',
  count: 500,
  bounds: { halfExtent: 4, floorY: -3 },
}

export interface ParticleSimulationOptions {
  config?: Partial<ParticleSimulationConfig>
  /** Defaults to a small gravity + drag pair, just enough to prove the
   * modular force system works. Phase 4's interaction forces (attract,
   * repel, vortex) and Phase 7's behavior presets plug in the same way. */
  forces?: Force<ParticleBuffers>[]
}

/** Structural fields only — `id` isn't reconfigurable, and forces are
 * managed through addForce/removeForce, not this method. */
type ReconfigurablePatch = Partial<Pick<ParticleSimulationConfig, 'count' | 'bounds'>>

export class ParticleSimulation implements Simulation {
  readonly id: string
  private config: ParticleSimulationConfig
  private forces: Force<ParticleBuffers>[]
  private particleBuffers: ParticleBuffers

  constructor(options: ParticleSimulationOptions = {}) {
    this.config = { ...DEFAULT_PARTICLE_SIMULATION_CONFIG, ...options.config }
    this.id = this.config.id
    this.forces = options.forces ?? [new GravityForce(), new DragForce()]
    this.particleBuffers = createParticleBuffers(this.config.count)
  }

  /** Read-only data contract the renderer depends on. Deliberately just
   * this — not the simulation instance itself — so a future GPU backend
   * only has to produce a same-shaped ParticleBuffers to be a drop-in
   * replacement for this class, with no renderer changes required. */
  get buffers(): ParticleBuffers {
    return this.particleBuffers
  }

  init(): void {
    scatterInBox(this.particleBuffers, this.config.bounds.halfExtent)
  }

  step(dt: number, _context: SimulationContext): void {
    for (const force of this.forces) {
      if (force.enabled) {
        force.apply(this.particleBuffers, dt)
      }
    }
    integrateSemiImplicitEuler(this.particleBuffers, dt)
    this.respawnParticlesBelowFloor()
  }

  reset(): void {
    scatterInBox(this.particleBuffers, this.config.bounds.halfExtent)
  }

  dispose(): void {
    // No resources to release for CPU typed arrays. A GPU backend
    // implementing this same interface would free textures/buffers here —
    // this is the seam Phase 5 uses.
  }

  getDebugSummary(): Readonly<Record<string, string | number>> {
    return { particleCount: this.particleBuffers.count, backend: 'cpu' }
  }

  updateConfig(patch: ReconfigurablePatch): void {
    const countChanged = patch.count !== undefined && patch.count !== this.config.count
    this.config = { ...this.config, ...patch }
    if (countChanged) {
      this.particleBuffers = createParticleBuffers(this.config.count)
      scatterInBox(this.particleBuffers, this.config.bounds.halfExtent)
    }
  }

  addForce(force: Force<ParticleBuffers>): void {
    this.forces.push(force)
  }

  removeForce(id: string): void {
    this.forces = this.forces.filter((force) => force.id !== id)
  }

  getForce(id: string): Force<ParticleBuffers> | undefined {
    return this.forces.find((force) => force.id === id)
  }

  /** Recycles particles that fall past the floor back to the top of the
   * bounds, so the demo runs indefinitely instead of every particle
   * eventually falling out of view. This is a boundary condition owned by
   * the module itself, not a generic engine or Force concept — a proper
   * collision/constraint abstraction is future work if a module needs one. */
  private respawnParticlesBelowFloor(): void {
    const { positions, velocities, count } = this.particleBuffers
    const { floorY, halfExtent } = this.config.bounds
    for (let i = 0; i < count; i++) {
      const offset = i * 3
      if (positions[offset + 1] < floorY) {
        positions[offset] = (Math.random() * 2 - 1) * halfExtent
        positions[offset + 1] = halfExtent * 2
        positions[offset + 2] = (Math.random() * 2 - 1) * halfExtent
        velocities[offset] = 0
        velocities[offset + 1] = 0
        velocities[offset + 2] = 0
      }
    }
  }
}
