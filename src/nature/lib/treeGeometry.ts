import {
  BufferGeometry,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Quaternion,
  Uint32BufferAttribute,
  Vector3,
} from 'three'
import { makeRng, range, type Rng } from './rng'
import type { TreeSkeleton } from './treeSkeleton'

/** How much a point on the tree moves in the wind: 0 at the trunk base, 1 out at the twigs. */
function flexAt(distanceFromBase: number, radius: number, maxRadius: number, height: number): number {
  const reach = Math.min(1, distanceFromBase / Math.max(height, 0.001))
  const thinness = 1 - Math.min(1, radius / maxRadius)
  return Math.pow(reach, 1.3) * (0.2 + 0.8 * thinness)
}

const randomUnit = (rng: Rng) => {
  const z = rng() * 2 - 1
  const a = rng() * Math.PI * 2
  const r = Math.sqrt(1 - z * z)
  return new Vector3(Math.cos(a) * r, z, Math.sin(a) * r)
}

/**
 * Turns the skeleton into one merged mesh of tapered tubes.
 *
 * Rings are oriented with parallel-transport frames — each ring's frame is the previous
 * one rotated by the change in direction, rather than being rebuilt from a fixed up
 * vector. Rebuilding it is the usual shortcut and makes branches visibly twist as they
 * pass through vertical.
 */
export function createBranchGeometry(skeleton: TreeSkeleton, radialSegments: number): BufferGeometry {
  let vertexCount = 0
  let indexCount = 0
  let maxRadius = 0
  for (const branch of skeleton.branches) {
    vertexCount += branch.nodes.length * radialSegments
    indexCount += (branch.nodes.length - 1) * radialSegments * 6
    maxRadius = Math.max(maxRadius, branch.nodes[0].radius)
  }

  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const sway = new Float32Array(vertexCount)
  const indices = new Uint32Array(indexCount)

  let v = 0
  let idx = 0

  const tangent = new Vector3()
  const normal = new Vector3()
  const binormal = new Vector3()
  const rotation = new Quaternion()
  const previousTangent = new Vector3()

  for (const branch of skeleton.branches) {
    const nodes = branch.nodes
    const ringStart = v / 3 // vertex index of this branch's first ring

    for (let i = 0; i < nodes.length; i++) {
      const before = nodes[Math.max(0, i - 1)].pos
      const after = nodes[Math.min(nodes.length - 1, i + 1)].pos
      tangent.subVectors(after, before)
      if (tangent.lengthSq() < 1e-10) tangent.set(0, 1, 0)
      tangent.normalize()

      if (i === 0) {
        // Any vector off the tangent will do to start the frame.
        normal.set(Math.abs(tangent.x) > 0.9 ? 0 : 1, 0, Math.abs(tangent.x) > 0.9 ? 1 : 0)
      } else {
        rotation.setFromUnitVectors(previousTangent, tangent)
        normal.applyQuaternion(rotation)
      }
      // Re-orthogonalise; the transported normal drifts off the plane over many rings.
      normal.addScaledVector(tangent, -normal.dot(tangent)).normalize()
      binormal.crossVectors(tangent, normal)
      previousTangent.copy(tangent)

      const node = nodes[i]
      const flex = flexAt(node.pos.length(), node.radius, maxRadius, skeleton.height)

      for (let s = 0; s < radialSegments; s++) {
        const a = (s / radialSegments) * Math.PI * 2
        const cos = Math.cos(a)
        const sin = Math.sin(a)
        // Bark is not a cylinder. Rippling the radius gives the silhouette some bite.
        const r = node.radius * (1 + 0.07 * Math.sin(a * 3 + i * 2.1) + 0.04 * Math.sin(a * 7 - i * 1.3))

        positions[v + 0] = node.pos.x + (normal.x * cos + binormal.x * sin) * r
        positions[v + 1] = node.pos.y + (normal.y * cos + binormal.y * sin) * r
        positions[v + 2] = node.pos.z + (normal.z * cos + binormal.z * sin) * r

        normals[v + 0] = normal.x * cos + binormal.x * sin
        normals[v + 1] = normal.y * cos + binormal.y * sin
        normals[v + 2] = normal.z * cos + binormal.z * sin

        sway[v / 3] = flex
        v += 3
      }
    }

    for (let i = 0; i < nodes.length - 1; i++) {
      for (let s = 0; s < radialSegments; s++) {
        const next = (s + 1) % radialSegments
        const a = ringStart + i * radialSegments + s
        const b = ringStart + i * radialSegments + next
        const c = ringStart + (i + 1) * radialSegments + s
        const d = ringStart + (i + 1) * radialSegments + next
        // Wound so the faces point out of the tube, not into it.
        indices[idx++] = a
        indices[idx++] = b
        indices[idx++] = c
        indices[idx++] = b
        indices[idx++] = d
        indices[idx++] = c
      }
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setAttribute('aSway', new Float32BufferAttribute(sway, 1))
  geometry.setIndex(new Uint32BufferAttribute(indices, 1))
  geometry.computeBoundingSphere()
  return geometry
}

export interface LeafInstanceData {
  count: number
  /** Packed 4x4 instance matrices, ready for `InstancedMesh.instanceMatrix`. */
  matrices: Float32Array
  /** Per-leaf wind phase, colour tint, flex and canopy occlusion. */
  variance: Float32Array
}

/**
 * Scatters leaf cluster cards over the skeleton's twigs.
 *
 * Two things decide whether this reads as a tree or as confetti stuck to a skeleton.
 * First, leaves are spread *along* each twig rather than clustered at picked points —
 * otherwise stretches of bare wood show through the canopy. Second, every leaf knows
 * how deep in the foliage mass it sits, and the ones buried inside are darkened:
 * the shaded interior is what gives a canopy volume instead of a flat green outline.
 */
export function createLeafInstances(skeleton: TreeSkeleton, count: number, seed: number): LeafInstanceData {
  const rng = makeRng(seed)
  const matrices = new Float32Array(count * 16)
  const variance = new Float32Array(count * 4)

  const matrix = new Matrix4()
  const quaternion = new Quaternion()
  const euler = new Euler()
  const position = new Vector3()
  const scale = new Vector3()

  for (let i = 0; i < count; i++) {
    const anchor = skeleton.anchors[Math.floor(rng() * skeleton.anchors.length)]

    position
      .copy(anchor.pos)
      .addScaledVector(anchor.dir, range(rng, -0.18, 0.34))
      .addScaledVector(randomUnit(rng), range(rng, 0, 0.26))

    euler.set(range(rng, -1.5, 1.5), rng() * Math.PI * 2, range(rng, -0.6, 0.6))
    quaternion.setFromEuler(euler)

    const size = range(rng, 0.22, 0.38)
    scale.set(size, size, size)

    matrix.compose(position, quaternion, scale)
    matrix.toArray(matrices, i * 16)

    const outward = Math.min(1, position.distanceTo(skeleton.canopyCenter) / skeleton.canopyRadius)

    variance[i * 4 + 0] = rng() // wind phase
    variance[i * 4 + 1] = Math.min(1, outward * 0.7 + rng() * 0.35) // outer leaves are younger
    variance[i * 4 + 2] = Math.pow(Math.min(1, position.length() / skeleton.height), 1.2) // flex
    variance[i * 4 + 3] = 0.4 + 0.6 * Math.pow(outward, 0.75) // canopy occlusion
  }

  return { count, matrices, variance }
}
