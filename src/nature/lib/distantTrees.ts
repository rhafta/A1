import {
  CanvasTexture,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MeshStandardMaterial,
  SRGBColorSpace,
  Sphere,
  Vector3,
  type Texture,
} from 'three'
import { fbm2D, makeRng, range, type Rng } from './rng'
import { TRANSLUCENCY_PARS_GLSL, translucencyGlsl } from './glsl'
import { terrainHeight } from './terrain'
import { COLORS } from './environment'
import { sharedUniforms } from './uniforms'

/**
 * The tree line on the horizon.
 *
 * A single tree in an endless empty field reads as a diorama, not a place. What fixes
 * it is not more geometry — at this distance nobody can resolve a branch — but a
 * horizon that has *something* on it, breaking the line the ground otherwise cuts
 * against the sky.
 *
 * So these are impostors: one quad each, turned to face the camera about its vertical
 * axis, carrying a painted silhouette. Nine hundred of them cost less than a hundredth
 * of the real tree and do the entire job, because the only thing distance leaves of a
 * tree is its outline and its tone.
 */

const INNER_RADIUS = 72
const OUTER_RADIUS = 380
/** Tiles per side in the silhouette atlas. Four variants is enough to break repetition. */
const ATLAS = 2

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/**
 * Four tree silhouettes, painted in greyscale so the material can tint them.
 *
 * Each crown is a scatter of overlapping discs inside an ellipse, shaded lighter
 * toward the top. That vertical gradient is doing real work: it is the only lighting
 * cue a flat card gets, and without it the tree line reads as cut paper.
 */
export function createTreeSilhouetteTexture(): CanvasTexture {
  const cell = 256
  const size = cell * ATLAS

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  const rng = makeRng(94117)

  /** `index` picks the crown's proportions, so the four tiles are not four of the same tree. */
  const drawTree = (originX: number, originY: number, index: number) => {
    const baseY = originY + cell
    const centreX = originX + cell / 2

    // Broad and spreading, or narrow and upright. A tree line of one silhouette
    // repeated reads as wallpaper however well each copy is drawn.
    const broad = index % 2 === 0
    const trunkHeight = cell * (broad ? range(rng, 0.14, 0.24) : range(rng, 0.2, 0.3))
    const crownHeight = cell * (broad ? range(rng, 0.54, 0.66) : range(rng, 0.62, 0.76))
    const crownWidth = cell * (broad ? range(rng, 0.66, 0.84) : range(rng, 0.38, 0.54))
    const crownBottom = baseY - trunkHeight * 0.7
    const crownCentreY = crownBottom - crownHeight / 2

    ctx.fillStyle = 'rgb(96, 96, 96)'
    ctx.beginPath()
    ctx.moveTo(centreX - cell * 0.032, baseY)
    ctx.lineTo(centreX + cell * 0.032, baseY)
    ctx.lineTo(centreX + cell * 0.015, baseY - trunkHeight)
    ctx.lineTo(centreX - cell * 0.015, baseY - trunkHeight)
    ctx.closePath()
    ctx.fill()

    const blob = (bx: number, by: number, radius: number) => {
      const fromTop = (by - (crownCentreY - crownHeight / 2)) / crownHeight
      const shade = Math.round(246 - 152 * Math.min(1, Math.max(0, fromTop)))
      ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`
      ctx.beginPath()
      ctx.arc(bx, by, radius, 0, Math.PI * 2)
      ctx.fill()
    }

    for (let i = 0; i < 34; i++) {
      const angle = rng() * Math.PI * 2
      // sqrt keeps the scatter even across the disc instead of piling up at the centre
      const radius = Math.sqrt(rng())
      blob(
        centreX + Math.cos(angle) * radius * crownWidth * 0.41,
        crownCentreY + Math.sin(angle) * radius * crownHeight * 0.41,
        cell * range(rng, 0.075, 0.14),
      )
    }

    // Small clumps pushed out past the crown, so the outline breaks up instead of
    // closing into the smooth oval a disc scatter naturally forms.
    for (let i = 0; i < 16; i++) {
      const angle = rng() * Math.PI * 2
      blob(
        centreX + Math.cos(angle) * crownWidth * range(rng, 0.42, 0.54),
        crownCentreY + Math.sin(angle) * crownHeight * range(rng, 0.42, 0.54),
        cell * range(rng, 0.035, 0.075),
      )
    }
  }

  for (let row = 0; row < ATLAS; row++) {
    for (let col = 0; col < ATLAS; col++) drawTree(col * cell, row * cell, row * ATLAS + col)
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/**
 * Scatters the tree line, in groves rather than evenly.
 *
 * An even ring of trees reads as a fence. Sampling a low-frequency noise field for
 * density gives stands of woodland with open gaps between them, which is what a
 * horizon actually looks like.
 */
export function createDistantTreeGeometry(count: number, seed: number): InstancedBufferGeometry {
  const rng: Rng = makeRng(seed)

  const anchors = new Float32Array(count * 3)
  const sizes = new Float32Array(count * 2) // width (signed, to flip), height
  const variants = new Float32Array(count)
  const tints = new Float32Array(count)

  const inner2 = INNER_RADIUS * INNER_RADIUS
  const outer2 = OUTER_RADIUS * OUTER_RADIUS

  let n = 0
  for (let attempt = 0; attempt < count * 8 && n < count; attempt++) {
    const r = Math.sqrt(inner2 + rng() * (outer2 - inner2))
    const a = rng() * Math.PI * 2
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r

    const grove = fbm2D(x * 0.012 + 7.7, z * 0.012 - 3.3, 3)
    if (rng() > smoothstep(0.4, 0.72, grove)) continue

    anchors[n * 3 + 0] = x
    anchors[n * 3 + 1] = terrainHeight(x, z) - 0.2 // sunk a little so no gap shows at the foot
    anchors[n * 3 + 2] = z

    const height = range(rng, 5, 17)
    sizes[n * 2 + 0] = height * range(rng, 0.45, 0.72) * (rng() < 0.5 ? -1 : 1) // sign flips the card
    sizes[n * 2 + 1] = height

    variants[n] = Math.floor(rng() * ATLAS * ATLAS)
    tints[n] = rng()
    n++
  }

  const geometry = new InstancedBufferGeometry()
  // A unit quad standing on its bottom edge, built inline so it needs no uv attribute:
  // the shader derives texture coordinates from position.
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3),
  )
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  geometry.instanceCount = n
  geometry.setAttribute('aAnchor', new InstancedBufferAttribute(anchors.subarray(0, n * 3), 3))
  geometry.setAttribute('aSize', new InstancedBufferAttribute(sizes.subarray(0, n * 2), 2))
  geometry.setAttribute('aVariant', new InstancedBufferAttribute(variants.subarray(0, n), 1))
  geometry.setAttribute('aTint', new InstancedBufferAttribute(tints.subarray(0, n), 1))

  // Every instance sits at the origin as far as three.js can tell, so bounds by hand.
  geometry.boundingSphere = new Sphere(new Vector3(0, 8, 0), OUTER_RADIUS + 20)
  return geometry
}

export function createDistantTreeMaterial(map: Texture): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    map,
    alphaTest: 0.45,
    roughness: 0.9,
    metalness: 0,
  })

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, {
      uTreeColor: { value: COLORS.distantTree.clone() },
      uTreeLitColor: { value: COLORS.distantTreeLit.clone() },
      uSSSColor: { value: COLORS.translucency.clone() },
      uSSSStrength: { value: 1.6 },
      uSSSPower: { value: 2.2 },
    })

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>

        attribute vec3 aAnchor;
        attribute vec2 aSize;   // width (signed: negative mirrors the card), height
        attribute float aVariant;
        attribute float aTint;

        varying vec2 vTreeUv;
        varying float vTreeTint;

        vec3 gBillboard;
      `,
      )
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        vec2 toCamera = normalize(cameraPosition.xz - aAnchor.xz + vec2(1e-5));
        vec3 right = vec3(toCamera.y, 0.0, -toCamera.x);

        gBillboard = aAnchor + right * (position.x * aSize.x) + vec3(0.0, position.y * aSize.y, 0.0);

        // Bowing the normal across the card's width makes a flat quad shade like a
        // rounded crown, so the tree line catches the sun on one side the way the real
        // tree does instead of reading as a uniform cut-out.
        vec3 faceDir = vec3(toCamera.x, 0.0, toCamera.y);
        vec3 objectNormal = normalize(faceDir * 0.7 + right * (position.x * 1.7) + vec3(0.0, 0.3, 0.0));

        // The quad spans 0..1 vertically and -0.5..0.5 across, so it doubles as the
        // texture coordinate and no uv attribute is needed.
        vec2 tile = vec2(mod(aVariant, 2.0), floor(aVariant * 0.5));
        vTreeUv = (vec2(position.x + 0.5, position.y) + tile) * 0.5;
        vTreeTint = aTint;
      `,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = gBillboard;')

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>

        uniform vec3 uTreeColor;
        uniform vec3 uTreeLitColor;
        varying vec2 vTreeUv;
        varying float vTreeTint;
      `,
      )
      .replace(
        '#include <clipping_planes_pars_fragment>',
        /* glsl */ `
        #include <clipping_planes_pars_fragment>

        ${TRANSLUCENCY_PARS_GLSL}
      `,
      )
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vTreeUv);')
      .replace(
        '#include <color_fragment>',
        'diffuseColor.rgb *= mix(uTreeColor, uTreeLitColor, vTreeTint);',
      )
      // Every card turns to face the camera, so with the sun behind them the whole
      // tree line lands on the same shaded side and goes flat and dark. They are
      // foliage: light gets through them, and letting it does more for the horizon
      // than any amount of extra silhouette detail would.
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        ${translucencyGlsl('0.85')}
        #include <opaque_fragment>
      `,
      )
  }

  return material
}
