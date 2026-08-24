import { Vector3 } from 'three'
import { makeRng, range, type Rng } from './rng'

/**
 * Procedural skeleton for a single spreading shade tree.
 *
 * The shape is governed by four forces acting on every branch as it grows, and getting
 * their balance right is the whole difference between a tree and a fractal:
 *
 *   sweep   - a steady curve fixed at birth. Wood bends one way over its length; a
 *             branch with only random noise on it reads as wire, however much noise.
 *   wander  - small per-step deviation, so no two limbs are the same curve
 *   light   - a pull toward vertical, strongest early
 *   gravity - a sag that grows with distance from the trunk
 *
 * Two structural rules matter as much as the forces. Limbs leave the trunk near
 * horizontal and are swept upright by the light term, which is what produces the
 * vase-shaped crown of an old shade tree instead of an umbrella of spokes. And a
 * branch always spawns one child from its very tip, so the parent flows into a child
 * rather than ending in a bare spike.
 */

export interface BranchNode {
  pos: Vector3
  radius: number
}

export interface TreeBranch {
  nodes: BranchNode[]
  depth: number
  /** Height of this node above the trunk's base, used for the root flare. */
  baseHeights: number[]
}

/**
 * A puff of foliage hanging at a twig's end.
 *
 * Leaves are grouped into these rather than scattered evenly over the branches,
 * because an even shell is exactly what a real crown is not. A crown is a handful of
 * distinct masses with air and bare wood between them — that separation is what gives
 * a tree its depth and its readable silhouette against the sky.
 */
export interface FoliageCluster {
  pos: Vector3
  radius: number
}

export interface TreeSkeleton {
  branches: TreeBranch[]
  clusters: FoliageCluster[]
  height: number
  /** Centre and extent of the foliage mass, used to shade the inside of the crown. */
  canopyCenter: Vector3
  canopyRadius: number
}

const UP = new Vector3(0, 1, 0)
const MAX_DEPTH = 5
const TRUNK_BASE_Y = -0.5

interface GrowthProfile {
  steps: number
  wander: number
  sweep: number
  light: number
  gravity: number
  taper: number
  children: number
  /** Where along the parent the children leave it. */
  spawnFrom: number
  /** Angle from the parent's direction, radians. */
  spreadMin: number
  spreadMax: number
  lengthMin: number
  lengthMax: number
}

const PROFILES: GrowthProfile[] = [
  // Trunk: short, thick, barely curved, and tapering hard so it narrows into the crown
  // instead of running through it as a pole.
  { steps: 10, wander: 0.07, sweep: 0.03, light: 0.16, gravity: 0.01, taper: 0.52,
    children: 4, spawnFrom: 0.58, spreadMin: 0.85, spreadMax: 1.25, lengthMin: 0.78, lengthMax: 0.94 },
  // Major limbs: leave almost horizontal, sweep up hard, carry the whole crown.
  { steps: 8, wander: 0.13, sweep: 0.075, light: 0.14, gravity: 0.03, taper: 0.5,
    children: 3, spawnFrom: 0.4, spreadMin: 0.5, spreadMax: 0.95, lengthMin: 0.66, lengthMax: 0.84 },
  { steps: 6, wander: 0.19, sweep: 0.088, light: 0.09, gravity: 0.05, taper: 0.5,
    children: 3, spawnFrom: 0.38, spreadMin: 0.5, spreadMax: 1.0, lengthMin: 0.64, lengthMax: 0.82 },
  { steps: 5, wander: 0.25, sweep: 0.1, light: 0.06, gravity: 0.07, taper: 0.5,
    children: 3, spawnFrom: 0.36, spreadMin: 0.5, spreadMax: 1.05, lengthMin: 0.62, lengthMax: 0.8 },
  { steps: 4, wander: 0.3, sweep: 0.11, light: 0.04, gravity: 0.085, taper: 0.5,
    children: 2, spawnFrom: 0.35, spreadMin: 0.5, spreadMax: 1.05, lengthMin: 0.6, lengthMax: 0.78 },
  { steps: 3, wander: 0.34, sweep: 0.12, light: 0.03, gravity: 0.1, taper: 0.5,
    children: 2, spawnFrom: 0.35, spreadMin: 0.5, spreadMax: 1.05, lengthMin: 0.58, lengthMax: 0.76 },
]

const randomUnit = (rng: Rng) => {
  // Rejection-free spherical sampling.
  const z = rng() * 2 - 1
  const a = rng() * Math.PI * 2
  const r = Math.sqrt(1 - z * z)
  return new Vector3(Math.cos(a) * r, z, Math.sin(a) * r)
}

/**
 * A unit vector `angle` away from `dir`, turned to a chosen `azimuth` around it.
 *
 * The azimuth is a parameter rather than another random draw: picking it randomly lets
 * several children of one limb set off in nearly the same direction, and a crown built
 * that way comes out lopsided with holes on one side. Callers space them deliberately.
 */
function splayFrom(dir: Vector3, angle: number, azimuth: number): Vector3 {
  const reference = Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : UP
  const side = new Vector3().crossVectors(dir, reference).normalize()
  const up = new Vector3().crossVectors(side, dir).normalize()

  const radial = side.multiplyScalar(Math.cos(azimuth)).addScaledVector(up, Math.sin(azimuth))
  return dir.clone().multiplyScalar(Math.cos(angle)).addScaledVector(radial, Math.sin(angle)).normalize()
}

/**
 * Radius shares for `n` children, unequal but conserving cross-section.
 *
 * Da Vinci's rule says the limbs a branch splits into together match its own
 * cross-section. Splitting that evenly is the obvious reading and the wrong one —
 * real forks have a dominant limb and a lesser one, and equal siblings are a large
 * part of why procedural trees look machine-made.
 */
function radiusShares(rng: Rng, n: number): number[] {
  const weights = Array.from({ length: n }, () => range(rng, 0.62, 1.0))
  const norm = Math.sqrt(weights.reduce((sum, w) => sum + w * w, 0))
  return weights.map((w) => w / norm)
}

function growBranch(
  rng: Rng,
  out: TreeSkeleton,
  start: Vector3,
  direction: Vector3,
  radius: number,
  length: number,
  depth: number,
): void {
  const profile = PROFILES[Math.min(depth, PROFILES.length - 1)]
  const stepLength = length / profile.steps
  const dir = direction.clone().normalize()

  // The steady curve, fixed now and applied every step.
  const sweepAxis = new Vector3().crossVectors(dir, randomUnit(rng))
  if (sweepAxis.lengthSq() < 1e-6) sweepAxis.crossVectors(dir, UP)
  sweepAxis.normalize()
  const sweepPerStep = range(rng, -profile.sweep, profile.sweep)

  const nodes: BranchNode[] = []
  const baseHeights: number[] = []

  const push = (pos: Vector3, r: number) => {
    nodes.push({ pos: pos.clone(), radius: Math.max(r, 0.004) })
    baseHeights.push(pos.y - TRUNK_BASE_Y)
  }

  let pos = start.clone()
  // The swelling where a branch joins its parent. Without it, limbs look glued on.
  push(pos, radius * 1.5)

  for (let i = 1; i <= profile.steps; i++) {
    const t = i / profile.steps

    dir.applyAxisAngle(sweepAxis, sweepPerStep)
    dir.addScaledVector(randomUnit(rng), profile.wander)
    dir.lerp(UP, profile.light * (1 - t * 0.5))
    dir.y -= profile.gravity * t
    dir.normalize()

    pos = pos.clone().addScaledVector(dir, stepLength)

    let r = radius * (1 - profile.taper * t)
    r *= 1 + 0.5 * Math.exp(-i * 1.2) // collar, fading over the first couple of nodes
    push(pos, r)

    out.height = Math.max(out.height, pos.y)
  }

  out.branches.push({ nodes, depth, baseHeights })

  // Foliage hangs at the ends of the finest twigs only, one puff each.
  if (depth >= 4) {
    out.clusters.push({
      pos: nodes[nodes.length - 1].pos.clone(),
      radius: range(rng, 0.6, 1.2),
    })
  }

  if (depth >= MAX_DEPTH) return

  const shares = radiusShares(rng, profile.children)
  const azimuthStart = rng() * Math.PI * 2

  for (let c = 0; c < profile.children; c++) {
    // Spaced along the parent, the last one leaving from its very tip so the parent
    // flows onward instead of stopping at a bare stub.
    const t =
      profile.children > 1
        ? profile.spawnFrom + (c / (profile.children - 1)) * (1 - profile.spawnFrom)
        : 1
    const idx = Math.min(nodes.length - 1, Math.max(1, Math.round(t * (nodes.length - 1))))
    const node = nodes[idx]

    const parentDir = node.pos.clone().sub(nodes[idx - 1].pos)
    if (parentDir.lengthSq() < 1e-10) parentDir.copy(UP)
    parentDir.normalize()

    const azimuth = azimuthStart + (c / profile.children) * Math.PI * 2 + range(rng, -0.4, 0.4)
    const spread = range(rng, profile.spreadMin, profile.spreadMax)

    growBranch(
      rng,
      out,
      node.pos,
      splayFrom(parentDir, spread, azimuth),
      node.radius * shares[c],
      length * range(rng, profile.lengthMin, profile.lengthMax),
      depth + 1,
    )
  }
}

export function createTreeSkeleton(seed: number): TreeSkeleton {
  const rng = makeRng(seed)
  const out: TreeSkeleton = {
    branches: [],
    clusters: [],
    height: 0,
    canopyCenter: new Vector3(),
    canopyRadius: 1,
  }

  // A trunk that leans a couple of degrees reads as grown rather than placed.
  const lean = new Vector3(range(rng, -0.07, 0.07), 1, range(rng, -0.07, 0.07)).normalize()
  growBranch(rng, out, new Vector3(0, TRUNK_BASE_Y, 0), lean, 0.58, 4.1, 0)

  for (const cluster of out.clusters) out.canopyCenter.add(cluster.pos)
  out.canopyCenter.divideScalar(Math.max(1, out.clusters.length))
  for (const cluster of out.clusters) {
    out.canopyRadius = Math.max(out.canopyRadius, cluster.pos.distanceTo(out.canopyCenter))
  }

  return out
}
