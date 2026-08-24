import { BufferGeometry, CanvasTexture, PlaneGeometry, RepeatWrapping, SRGBColorSpace } from 'three'
import { terrainHeight } from './terrain'

/**
 * A picnic laid out in the tree's shade.
 *
 * The blanket's footprint lives here rather than in the component, because the grass
 * scatterer needs it too: blades have to stop *before* the blanket, or they grow
 * straight through it. One rectangle, two consumers.
 */
export const BLANKET = {
  centerX: 2.6,
  centerZ: 3.4,
  /** Rotation about Y, radians. */
  rotation: -0.5,
  halfWidth: 1.3,
  halfDepth: 1.05,
}

export const blanketY = () => terrainHeight(BLANKET.centerX, BLANKET.centerZ) + 0.015

/** True where the blanket covers the ground, with a margin so no blade pokes out at the edge. */
export function isUnderBlanket(x: number, z: number): boolean {
  const dx = x - BLANKET.centerX
  const dz = z - BLANKET.centerZ
  const cos = Math.cos(-BLANKET.rotation)
  const sin = Math.sin(-BLANKET.rotation)
  const localX = dx * cos - dz * sin
  const localZ = dx * sin + dz * cos
  return Math.abs(localX) < BLANKET.halfWidth + 0.06 && Math.abs(localZ) < BLANKET.halfDepth + 0.06
}

/**
 * The blanket itself: a plane laid flat and rumpled a little.
 *
 * The ripple matters more than it sounds. A cloth on grass is never flat, and a
 * perfectly flat quad next to a field of individually bent blades is the one thing in
 * the scene that would look stamped on.
 */
export function createBlanketGeometry(): BufferGeometry {
  const geometry = new PlaneGeometry(BLANKET.halfWidth * 2, BLANKET.halfDepth * 2, 24, 20)
  geometry.rotateX(-Math.PI / 2)

  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const z = position.getZ(i)
    const rumple =
      Math.sin(x * 3.1 + 0.6) * Math.cos(z * 2.7 - 0.4) * 0.018 + Math.sin((x + z) * 5.3) * 0.008
    // Corners lift slightly, the way a cloth thrown down never quite settles.
    const lift = (Math.abs(x) / BLANKET.halfWidth) * (Math.abs(z) / BLANKET.halfDepth) * 0.035
    position.setY(i, rumple + lift)
  }
  geometry.computeVertexNormals()
  return geometry
}

/** Gingham: two half-opaque stripe passes crossing, which gives the three classic tones. */
export function createBlanketTexture(): CanvasTexture {
  const size = 256
  const cells = 8
  const cell = size / cells

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#f6efe0'
  ctx.fillRect(0, 0, size, size)

  ctx.fillStyle = 'rgba(196, 82, 72, 0.55)'
  for (let i = 0; i < cells; i += 2) {
    ctx.fillRect(i * cell, 0, cell, size)
    ctx.fillRect(0, i * cell, size, cell)
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping
  texture.repeat.set(3, 2.4)
  return texture
}
