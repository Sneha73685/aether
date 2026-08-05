import type { Simulation, SimulationConfig, SimulationContext } from '../../engine/Simulation'
import type { Force } from '../../engine/forces/Force'
import { integrateSemiImplicitEuler } from '../../engine/forces/integrate'
import {
  createGalaxyBuffers,
  generateSpiralGalaxy,
  writeSpiralStar,
  DEFAULT_GALAXY_SHAPE,
  type GalaxyBuffers,
  type GalaxyShapeConfig,
} from './GalaxyBuffers'
import { GalacticRotationForce } from './forces/GalacticRotationForce'

export interface GalaxySimulationConfig extends SimulationConfig {
  count: number
  shape: GalaxyShapeConfig
  /** Stars whose radius exceeds this are respawned back into the spiral
   * distribution — the same "keep the demo running indefinitely instead
   * of visibly losing particles" reasoning
   * `ParticleSimulation.respawnParticlesBelowFloor` already uses. A
   * strong enough gesture force can, in principle, fling a star well
   * past the visible disk; without this it would just drift forever,
   * reading as a bug rather than an edge case. */
  escapeRadius: number
}

export const DEFAULT_GALAXY_SIMULATION_CONFIG: GalaxySimulationConfig = {
  id: 'galaxy',
  count: 20000,
  shape: DEFAULT_GALAXY_SHAPE,
  escapeRadius: DEFAULT_GALAXY_SHAPE.maxRadius * 3,
}

export interface GalaxySimulationOptions {
  config?: Partial<GalaxySimulationConfig>
  /** Defaults to just the always-on rotation force. Gesture-driven forces
   * (GravityWell, Compression, DensityWave) are added the same way
   * particles' interaction forces are: each `Interaction` constructs its
   * own force and `App.tsx` passes the full list in here, registered for
   * the app's whole lifetime and only ever toggled via `.enabled`. */
  forces?: Force<GalaxyBuffers>[]
}

type ReconfigurablePatch = Partial<Pick<GalaxySimulationConfig, 'count' | 'shape' | 'escapeRadius'>>

/**
 * CPU galaxy `Simulation` — the engine's second real module, after
 * particles. Deliberately written the same shape `ParticleSimulation`
 * originally was, before particles had a GPU backend: a direct
 * `Simulation` implementation, no backend factory, no dead `backend`
 * parameter selecting something that doesn't exist yet. See
 * `docs/galaxy/README.md` for why a GPU backend isn't built this
 * milestone, and `docs/decisions/0007-galaxy-simulation-module.md` for
 * the full rationale behind this module's design.
 */
export class GalaxySimulation implements Simulation {
  readonly id: string
  private config: GalaxySimulationConfig
  private forces: Force<GalaxyBuffers>[]
  private starBuffers: GalaxyBuffers

  constructor(options: GalaxySimulationOptions = {}) {
    this.config = { ...DEFAULT_GALAXY_SIMULATION_CONFIG, ...options.config }
    this.id = this.config.id
    this.forces = options.forces ?? [new GalacticRotationForce()]
    this.starBuffers = createGalaxyBuffers(this.config.count)
  }

  /** Read-only data contract the renderer depends on — deliberately just
   * this, not the simulation instance itself, the same seam
   * `ParticleSimulation.buffers` establishes. */
  get buffers(): GalaxyBuffers {
    return this.starBuffers
  }

  init(): void {
    generateSpiralGalaxy(this.starBuffers, this.config.shape)
  }

  step(dt: number, _context: SimulationContext): void {
    for (const force of this.forces) {
      if (force.enabled) {
        force.apply(this.starBuffers, dt)
      }
    }
    integrateSemiImplicitEuler(this.starBuffers, dt)
    this.respawnEscapedStars()
  }

  reset(): void {
    generateSpiralGalaxy(this.starBuffers, this.config.shape)
  }

  dispose(): void {
    // No resources to release for CPU typed arrays.
  }

  getDebugSummary(): Readonly<Record<string, string | number>> {
    return { particleCount: this.starBuffers.count, backend: 'cpu' }
  }

  updateConfig(patch: ReconfigurablePatch): void {
    const countChanged = patch.count !== undefined && patch.count !== this.config.count
    this.config = { ...this.config, ...patch }
    if (countChanged) {
      this.starBuffers = createGalaxyBuffers(this.config.count)
      generateSpiralGalaxy(this.starBuffers, this.config.shape)
    }
  }

  addForce(force: Force<GalaxyBuffers>): void {
    this.forces.push(force)
  }

  removeForce(id: string): void {
    this.forces = this.forces.filter((force) => force.id !== id)
  }

  getForce(id: string): Force<GalaxyBuffers> | undefined {
    return this.forces.find((force) => force.id === id)
  }

  /** Recycles a star that's drifted beyond `escapeRadius` back into the
   * spiral distribution via `writeSpiralStar` — a boundary condition
   * owned by this module, not a generic engine/Force concept, mirroring
   * `ParticleSimulation.respawnParticlesBelowFloor`. */
  private respawnEscapedStars(): void {
    const { positions, count } = this.starBuffers
    const escapeRadiusSquared = this.config.escapeRadius * this.config.escapeRadius

    for (let i = 0; i < count; i++) {
      const offset = i * 3
      const x = positions[offset]
      const y = positions[offset + 1]
      if (x * x + y * y <= escapeRadiusSquared) continue
      writeSpiralStar(this.starBuffers, i, this.config.shape)
    }
  }
}
