/**
 * The ground surface.
 *
 * A perfectly flat plane is the single fastest way to make an outdoor scene look
 * synthetic, so the ground undulates. The height function is a sum of sines — cheap,
 * and trivially expressible in both TypeScript (to plant grass and trees on the
 * surface) and GLSL (to displace the ground mesh) with *identical* results. If these
 * two ever drift apart, whatever was planted floats or sinks.
 *
 * Two scales, doing different jobs:
 *
 *   ripples — centimetres to a metre, close in, so the field the viewer stands in is
 *             never flat under the grass
 *   hills   — metres, and only far away, so the horizon is a soft ridgeline instead
 *             of the dead-straight edge a plane always cuts against the sky
 *
 * The hills fade in past the last blade of grass. That is deliberate: relief under the
 * grass field would either make blades float or force the scatterer to sample the
 * slope, and it buys nothing the ripples do not already give.
 */

/** Value of the raw ripple sum at the origin, subtracted so the tree sits at y = 0. */
const ORIGIN_BIAS =
  0.55 * Math.sin(0.7) * Math.cos(-0.35) +
  0.28 * Math.sin(-1.2) * Math.cos(0.9) +
  0.12 * Math.sin(2.1)

/** Radius inside which the ground is perfectly level, giving the trunk a flat pad. */
const FLAT_INNER = 1.6
const FLAT_OUTER = 12.0

/** Where the distant relief starts and reaches full height. Past the grass, by design. */
const HILL_INNER = 48
const HILL_OUTER = 155

const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

export function terrainHeight(x: number, z: number): number {
  const ripples =
    0.55 * Math.sin(x * 0.09 + 0.7) * Math.cos(z * 0.077 - 0.35) +
    0.28 * Math.sin(x * 0.171 - 1.2) * Math.cos(z * 0.144 + 0.9) +
    0.12 * Math.sin((x + z) * 0.31 + 2.1)

  const hills =
    3.6 * Math.sin(x * 0.0165 + 1.3) * Math.cos(z * 0.0128 - 0.6) +
    2.1 * Math.sin((x - z) * 0.0092 + 2.4)

  const distance = Math.hypot(x, z)
  const flat = smoothstep(FLAT_INNER, FLAT_OUTER, distance)
  const far = smoothstep(HILL_INNER, HILL_OUTER, distance)

  return (ripples - ORIGIN_BIAS) * flat + hills * far
}

/** GLSL twin of `terrainHeight`. Kept adjacent so edits stay in lockstep. */
export const TERRAIN_GLSL = /* glsl */ `
  float terrainHeight(vec2 p) {
    float ripples =
        0.55 * sin(p.x * 0.09 + 0.7) * cos(p.y * 0.077 - 0.35)
      + 0.28 * sin(p.x * 0.171 - 1.2) * cos(p.y * 0.144 + 0.9)
      + 0.12 * sin((p.x + p.y) * 0.31 + 2.1);

    float originBias =
        0.55 * sin(0.7) * cos(-0.35)
      + 0.28 * sin(-1.2) * cos(0.9)
      + 0.12 * sin(2.1);

    float hills =
        3.6 * sin(p.x * 0.0165 + 1.3) * cos(p.y * 0.0128 - 0.6)
      + 2.1 * sin((p.x - p.y) * 0.0092 + 2.4);

    float d = length(p);
    float flat_ = smoothstep(${FLAT_INNER.toFixed(1)}, ${FLAT_OUTER.toFixed(1)}, d);
    float far_ = smoothstep(${HILL_INNER.toFixed(1)}, ${HILL_OUTER.toFixed(1)}, d);

    return (ripples - originBias) * flat_ + hills * far_;
  }
`
