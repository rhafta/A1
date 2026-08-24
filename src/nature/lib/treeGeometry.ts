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

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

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
      const heightAboveBase = branch.baseHeights[i]

      for (let s = 0; s < radialSegments; s++) {
        const a = (s / radialSegments) * Math.PI * 2
        const cos = Math.cos(a)
        const sin = Math.sin(a)

        // Bark is not a cylinder. Rippling the radius gives the silhouette some bite.
        let r = node.radius * (1 + 0.07 * Math.sin(a * 3 + i * 2.1) + 0.04 * Math.sin(a * 7 - i * 1.3))

        if (branch.depth === 0) {
          // Root buttresses: three lobes swelling at the foot of the trunk and gone
          // within the first metre. A trunk that meets the ground as a plain cylinder
          // is the last thing that gives an otherwise good tree away.
          const lobe = Math.max(0, Math.sin(a * 3 + 0.7))
          r *= 1 + 0.36 * lobe * lobe * Math.exp(-Math.max(0, heightAboveBase) * 1.4)
        }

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
 * Fills the skeleton's foliage clusters with leaf cards.
 *
 * Leaves go into puffs rather than over the branches evenly, because that is what a
 * crown is: distinct masses with air between them. The gaps are not missing foliage,
 * they are the reason you can read the tree's depth at all.
 *
 * Each leaf also records how buried it is — deep inside a puff, and deep inside the
 * crown — and that darkening is what turns a green outline into something with volume.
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
    const cluster = skeleton.clusters[Math.floor(rng() * skeleton.clusters.length)]

    // A power below the 1/3 that would fill the sphere evenly, so cards crowd toward
    // the middle of each puff and thin out at its edge.
    const radial = cluster.radius * Math.pow(rng(), 0.45)
    position.copy(cluster.pos).addScaledVector(randomUnit(rng), radial)
    // Foliage layers horizontally; a spherical puff reads as a bauble.
    position.y = cluster.pos.y + (position.y - cluster.pos.y) * 0.72

    euler.set(range(rng, -1.5, 1.5), rng() * Math.PI * 2, range(rng, -0.6, 0.6))
    quaternion.setFromEuler(euler)

    const size = range(rng, 0.24, 0.42)
    scale.set(size, size, size)

    matrix.compose(position, quaternion, scale)
    matrix.toArray(matrices, i * 16)

    const inClump = radial / cluster.radius
    const outward = Math.min(1, position.distanceTo(skeleton.canopyCenter) / skeleton.canopyRadius)

    variance[i * 4 + 0] = rng() // wind phase
    variance[i * 4 + 1] = Math.min(1, outward * 0.7 + rng() * 0.35) // outer leaves are younger
    variance[i * 4 + 2] = Math.pow(Math.min(1, position.length() / skeleton.height), 1.2) // flex
    variance[i * 4 + 3] = clamp01(0.3 + 0.35 * inClump + 0.42 * outward) // canopy occlusion
  }

  return { count, matrices, variance }
}
