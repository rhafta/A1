import { CanvasTexture, SRGBColorSpace } from 'three'
import { makeRng, range } from './rng'

/**
 * A small cluster of leaves, drawn to a canvas at load time.
 *
 * Painting a *cluster* rather than a single leaf is the reason the canopy can be dense
 * at a few thousand instances instead of a few hundred thousand. It is drawn in
 * greyscale — colour comes from the material, so one texture serves every tint.
 */
export function createLeafClusterTexture(): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  const rng = makeRng(1770)

  const drawLeaf = (cx: number, cy: number, len: number, width: number, angle: number, shade: number) => {
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(angle)

    ctx.beginPath()
    ctx.moveTo(0, -len)
    ctx.bezierCurveTo(width, -len * 0.45, width * 0.72, len * 0.55, 0, len)
    ctx.bezierCurveTo(-width * 0.72, len * 0.55, -width, -len * 0.45, 0, -len)
    ctx.closePath()
    ctx.fillStyle = `rgb(${shade}, ${shade}, ${shade})`
    ctx.fill()

    // A midrib and a couple of side veins keep the silhouette from reading as a blob.
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.16)'
    ctx.lineWidth = Math.max(1, len * 0.05)
    ctx.beginPath()
    ctx.moveTo(0, -len * 0.9)
    ctx.lineTo(0, len * 0.9)
    ctx.stroke()

    ctx.lineWidth = Math.max(1, len * 0.028)
    for (let v = -2; v <= 2; v++) {
      const t = v * 0.28
      ctx.beginPath()
      ctx.moveTo(0, len * t)
      ctx.lineTo(width * 0.55 * (v % 2 === 0 ? 1 : -1), len * (t + 0.22))
      ctx.stroke()
    }

    ctx.restore()
  }

  // More, rounder, overlapping leaves. Too few and each card reads as one spiky
  // silhouette instead of dissolving into a mass of foliage.
  const centre = size / 2
  const LEAVES = 26
  for (let i = 0; i < LEAVES; i++) {
    const angle = (i / LEAVES) * Math.PI * 2 * 1.6 + range(rng, -0.35, 0.35)
    const dist = range(rng, 0, size * 0.31)
    drawLeaf(
      centre + Math.cos(angle) * dist,
      centre + Math.sin(angle) * dist,
      range(rng, size * 0.1, size * 0.165),
      range(rng, size * 0.062, size * 0.095),
      angle + Math.PI / 2 + range(rng, -0.6, 0.6),
      Math.round(range(rng, 214, 252)),
    )
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}
