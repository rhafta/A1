/**
 * The ground surface.
 *
 * A perfectly flat plane is the single fastest way to make an outdoor scene look
 * synthetic, so the ground undulates very gently. The height function is a sum of
 * sines — cheap, and trivially expressible in both TypeScript (to plant grass on
 * the surface) and GLSL (to displace the ground mesh) with *identical* results.
 * If these two ever drift apart, grass floats or sinks.
 */

/** Value of the raw sine sum at the origin, subtracted so the tree sits at y = 0. */
const ORIGIN_BIAS =
  0.55 * Math.sin(0.7) * Math.cos(-0.35) +
  0.28 * Math.sin(-1.2) * Math.cos(0.9) +
  0.12 * Math.sin(2.1)

/** Radius inside which the ground is perfectly level, giving the trunk a flat pad. */
const FLAT_INNER = 1.6
const FLAT_OUTER = 12.0

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

export function terrainHeight(x: number, z: number): number {
  const raw =
    0.55 * Math.sin(x * 0.09 + 0.7) * Math.cos(z * 0.077 - 0.35) +
    0.28 * Math.sin(x * 0.171 - 1.2) * Math.cos(z * 0.144 + 0.9) +
    0.12 * Math.sin((x + z) * 0.31 + 2.1)

  const flat = smoothstep(FLAT_INNER, FLAT_OUTER, Math.hypot(x, z))
  return (raw - ORIGIN_BIAS) * flat
}

/** GLSL twin of `terrainHeight`. Kept adjacent so edits stay in lockstep. */
export const TERRAIN_GLSL = /* glsl */ `
  float terrainHeight(vec2 p) {
    float raw =
        0.55 * sin(p.x * 0.09 + 0.7) * cos(p.y * 0.077 - 0.35)
      + 0.28 * sin(p.x * 0.171 - 1.2) * cos(p.y * 0.144 + 0.9)
      + 0.12 * sin((p.x + p.y) * 0.31 + 2.1);

    float originBias =
        0.55 * sin(0.7) * cos(-0.35)
      + 0.28 * sin(-1.2) * cos(0.9)
      + 0.12 * sin(2.1);

    float flat_ = smoothstep(${FLAT_INNER.toFixed(1)}, ${FLAT_OUTER.toFixed(1)}, length(p));
    return (raw - originBias) * flat_;
  }
`
