import { Vector3 } from 'three'
import { makeRng, range, type Rng } from './rng'

/**
 * Procedural branch skeleton for a single broad-canopy tree.
 *
 * Three forces shape every branch as it grows, and they are what separate a tree from
 * a fractal: it reaches for the light (upward bias), it sags under its own weight the
 * further it gets from the trunk, and it wanders a little at every step. Child branches
 * take their radius from da Vinci's rule — the cross-section of a limb equals the sum
 * of the limbs it splits into — which is why real trees taper the way they do.
 */

export interface BranchNode {
  pos: Vector3
  radius: number
}

export interface TreeBranch {
  nodes: BranchNode[]
  depth: number
}

/** A spot where foliage can hang, with the direction the branch was heading. */
export interface LeafAnchor {
  pos: Vector3
  dir: Vector3
}

export interface TreeSkeleton {
  branches: TreeBranch[]
  anchors: LeafAnchor[]
  height: number
  /** Centre and extent of the foliage mass, used to shade the inside of the canopy. */
  canopyCenter: Vector3
  canopyRadius: number
}

const UP = new Vector3(0, 1, 0)
const MAX_DEPTH = 5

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
 * The azimuth is a parameter rather than another random draw for a reason: picking it
 * randomly lets several children of the same limb set off in nearly the same direction,
 * and a canopy built that way comes out visibly lopsided with holes on one side. Real
 * branches leave the parent spaced around it, so callers space them deliberately.
 */
function splayFrom(dir: Vector3, angle: number, azimuth: number): Vector3 {
  const reference = Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : UP
  const side = new Vector3().crossVectors(dir, reference).normalize()
  const up = new Vector3().crossVectors(side, dir).normalize()

  const radial = side.multiplyScalar(Math.cos(azimuth)).addScaledVector(up, Math.sin(azimuth))
  return dir.clone().multiplyScalar(Math.cos(angle)).addScaledVector(radial, Math.sin(angle)).normalize()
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
  const steps = depth === 0 ? 9 : 5
  const stepLength = length / steps
  const dir = direction.clone().normalize()
  const nodes: BranchNode[] = [{ pos: start.clone(), radius }]

  let pos = start.clone()
  for (let i = 1; i <= steps; i++) {
    const t = i / steps

    dir.addScaledVector(randomUnit(rng), depth === 0 ? 0.1 : 0.3)
    // Reach for the light, strongest in the trunk and early in each branch.
    dir.lerp(UP, depth === 0 ? 0.14 : 0.07 * (1 - t))
    // ...and sag, more the thinner and further out the wood gets.
    dir.y -= (0.02 + Math.min(depth, 3) * 0.035) * t
    dir.normalize()

    pos = pos.clone().addScaledVector(dir, stepLength)

    // Taper along the branch, with a flare where the trunk meets the ground.
    // The trunk holds its width far better than a limb does.
    let r = radius * (1 - (depth === 0 ? 0.3 : 0.45) * t)
    if (depth === 0) r *= 1 + 0.45 * Math.exp(-t * 11) // root flare
    nodes.push({ pos: pos.clone(), radius: Math.max(r, 0.004) })

    out.height = Math.max(out.height, pos.y)
  }

  out.branches.push({ nodes, depth })

  // Foliage hangs off the thinner limbs, along their outer length. Midpoints are
  // included too: sampling only at nodes leaves visible bare gaps between them.
  // Second-order limbs are included so the middle of the crown fills in — without them
  // the canopy is a hollow shell with the trunk showing straight through it.
  if (depth >= 2) {
    const first = Math.floor(nodes.length * (depth === 2 ? 0.55 : 0.2))
    for (let i = first; i < nodes.length; i++) {
      out.anchors.push({ pos: nodes[i].pos.clone(), dir: dir.clone() })
      if (i + 1 < nodes.length) {
        out.anchors.push({
          pos: nodes[i].pos.clone().lerp(nodes[i + 1].pos, 0.5),
          dir: dir.clone(),
        })
      }
    }
  }

  if (depth >= MAX_DEPTH) return

  const childCount = depth === 0 ? 4 : depth <= 3 ? 3 : 2
  // Splitting into n limbs of equal area means each keeps 1/sqrt(n) of the radius.
  const radiusShare = 1 / Math.sqrt(childCount)
  const azimuthStart = rng() * Math.PI * 2

  for (let c = 0; c < childCount; c++) {
    // Children climb the parent as they go round it, the way real branches spiral.
    const t = 0.4 + (c / childCount) * 0.55 + range(rng, -0.05, 0.05)
    const idx = Math.min(nodes.length - 1, Math.max(1, Math.round(t * (nodes.length - 1))))
    const node = nodes[idx]
    const parentDir = node.pos.clone().sub(nodes[idx - 1].pos)
    if (parentDir.lengthSq() < 1e-10) parentDir.copy(UP)
    parentDir.normalize()

    const azimuth = azimuthStart + (c / childCount) * Math.PI * 2 + range(rng, -0.45, 0.45)
    // Wider than tall: a broad canopy is what makes a tree feel like shelter.
    const spread = depth === 0 ? range(rng, 0.55, 0.95) : range(rng, 0.5, 1.0)
    const childDir = splayFrom(parentDir, spread, azimuth)

    growBranch(
      rng,
      out,
      node.pos,
      childDir,
      node.radius * radiusShare * range(rng, 0.86, 1.0),
      length * range(rng, 0.62, 0.82),
      depth + 1,
    )
  }
}

export function createTreeSkeleton(seed: number): TreeSkeleton {
  const rng = makeRng(seed)
  const out: TreeSkeleton = {
    branches: [],
    anchors: [],
    height: 0,
    canopyCenter: new Vector3(),
    canopyRadius: 1,
  }

  // A trunk that leans a couple of degrees reads as grown rather than placed.
  const lean = new Vector3(range(rng, -0.08, 0.08), 1, range(rng, -0.08, 0.08)).normalize()
  growBranch(rng, out, new Vector3(0, -0.45, 0), lean, 0.5, 4.4, 0)

  for (const anchor of out.anchors) out.canopyCenter.add(anchor.pos)
  out.canopyCenter.divideScalar(Math.max(1, out.anchors.length))
  for (const anchor of out.anchors) {
    out.canopyRadius = Math.max(out.canopyRadius, anchor.pos.distanceTo(out.canopyCenter))
  }

  return out
}
