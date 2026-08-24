import {
  BufferGeometry,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Sphere,
  Vector3,
} from 'three'
import { bell, fbm2D, makeRng, range } from './rng'
import { terrainHeight } from './terrain'
import { isUnderBlanket } from './picnic'
import type { GrassRing } from './quality'

/**
 * One blade, standing at the origin, one unit tall.
 *
 * `position.y` doubles as the height parameter (0 at the root, 1 at the tip) so the
 * shader never needs a separate uv attribute for it.
 *
 * The normals are the interesting part: a blade is modelled as a flat strip, but a
 * real blade is curved in cross-section. Fanning the normals sideways makes the flat
 * strip catch light like a curved surface, which is most of the difference between
 * "green triangles" and "grass".
 */
function createBladeGeometry(segments: number): BufferGeometry {
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []

  const CURVE = 0.55 // how far the normals splay away from the blade's flat plane

  const pushVertex = (side: -1 | 0 | 1, t: number, halfWidth: number) => {
    positions.push(side * halfWidth, t, 0)
    const n = new Vector3(side * CURVE, 0, 1).normalize()
    normals.push(n.x, n.y, n.z)
  }

  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    // Near-constant width for most of the blade, then a quick taper to a point.
    const halfWidth = Math.pow(1 - t, 0.45) * 0.5
    if (i === segments) {
      pushVertex(0, t, 0)
    } else {
      pushVertex(-1, t, halfWidth)
      pushVertex(1, t, halfWidth)
    }
  }

  for (let i = 0; i < segments - 1; i++) {
    const a = i * 2
    const b = a + 1
    const c = a + 2
    const d = a + 3
    indices.push(a, c, b, b, c, d)
  }
  const last = (segments - 1) * 2
  indices.push(last, segments * 2, last + 1)

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geo.setIndex(indices)
  return geo
}

/**
 * Where the field thins out and hands over to the painted ground.
 *
 * Grass that simply stops at its last ring draws a hard circle across the landscape —
 * the one seam in the scene the eye finds every time. Fading the density out over
 * twenty metres, onto ground that is already the right colour and already has a
 * vegetal break-up in it, leaves nothing to catch on.
 */
const FADE_START = 44
const FADE_END = 64

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/**
 * How much grass wants to grow at a point.
 *
 * Uniform scattering is the tell-tale sign of procedural grass, so density follows a
 * low-frequency noise field: lush patches next to thin ones. Two hand-placed rules on
 * top of that — bare soil where the trunk meets the ground, and a slight thinning in
 * the tree's shade — are what make the tree look like it has been standing there.
 */
function densityAt(x: number, z: number, lush: number): number {
  if (isUnderBlanket(x, z)) return 0

  // Wobbling the radius keeps the worn patch at the trunk from reading as a drawn circle.
  const wobble = (fbm2D(x * 0.9 + 33, z * 0.9 - 12, 2) - 0.5) * 1.1
  const r = Math.hypot(x, z) + wobble

  let d = 0.3 + 0.7 * lush
  d *= smoothstep(0.5, 1.9, r)
  d *= 1 - 0.3 * (1 - smoothstep(1.9, 7.0, r))
  d *= 1 - smoothstep(FADE_START, FADE_END, r)
  return d
}

/**
 * Builds one annulus of grass as a single instanced draw call.
 *
 * Rings exist so blade complexity can drop with distance: the near ring gets curved,
 * five-segment blades, the far ring gets single triangles that are wider to keep the
 * field looking dense. Splitting by distance rather than using a screen-space LOD keeps
 * the whole thing static — no per-frame CPU work at all.
 */
export function createGrassRingGeometry(ring: GrassRing, seed: number): InstancedBufferGeometry {
  const rng = makeRng(seed)
  const base = createBladeGeometry(ring.segments)

  const max = ring.count
  const offsets = new Float32Array(max * 4) // xyz = root position, w = facing
  const shapes = new Float32Array(max * 4) // height, width, natural bend, wind phase
  const tints = new Float32Array(max * 2) // dryness, brightness

  const inner2 = ring.inner * ring.inner
  const outer2 = ring.outer * ring.outer

  let n = 0
  // Rejection sampling against the density field; the cap stops a pathological
  // density function from spinning here forever.
  for (let attempt = 0; attempt < max * 6 && n < max; attempt++) {
    const r = Math.sqrt(inner2 + rng() * (outer2 - inner2))
    const a = rng() * Math.PI * 2
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r

    const lush = fbm2D(x * 0.055 + 11.3, z * 0.055 - 4.7, 3)
    if (rng() > densityAt(x, z, lush)) continue

    offsets[n * 4 + 0] = x
    offsets[n * 4 + 1] = terrainHeight(x, z) - 0.02 // sink slightly so no gap shows
    offsets[n * 4 + 2] = z
    offsets[n * 4 + 3] = rng() * Math.PI * 2

    shapes[n * 4 + 0] = bell(rng, 0.22, 0.52) * (0.75 + 0.45 * lush)
    shapes[n * 4 + 1] = range(rng, 0.018, 0.034) * ring.widthScale
    shapes[n * 4 + 2] = bell(rng, 0.15, 0.8) // blades never stand perfectly straight
    shapes[n * 4 + 3] = rng()

    // Broad colour zones drift across the field, with per-blade jitter on top.
    const drift = fbm2D(x * 0.028 - 5.1, z * 0.028 + 9.4, 2)
    const spread = Math.min(1, Math.max(0, (drift - 0.36) * 2.4))
    tints[n * 2 + 0] = Math.min(1, Math.max(0, spread * 0.8 + rng() * 0.2))
    tints[n * 2 + 1] = 0.5 + (rng() - 0.5) * 0.7
    n++
  }

  const geo = new InstancedBufferGeometry()
  geo.index = base.index
  geo.setAttribute('position', base.getAttribute('position'))
  geo.setAttribute('normal', base.getAttribute('normal'))
  geo.instanceCount = n
  geo.setAttribute('aOffset', new InstancedBufferAttribute(offsets.subarray(0, n * 4), 4))
  geo.setAttribute('aShape', new InstancedBufferAttribute(shapes.subarray(0, n * 4), 4))
  geo.setAttribute('aTint', new InstancedBufferAttribute(tints.subarray(0, n * 2), 2))

  // Every instance sits at the origin as far as three.js can tell, so the automatic
  // bounds would be a speck and the whole ring would pop out of view. Set them by hand.
  geo.boundingSphere = new Sphere(new Vector3(0, 1, 0), ring.outer + 3)

  base.dispose()
  return geo
}
