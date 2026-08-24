/**
 * Deterministic pseudo-randomness.
 *
 * Every piece of scene content (blade placement, branch angles, leaf scatter) is
 * generated from a seed so that a reload produces the exact same landscape.
 * A scene that reshuffles itself on every visit never feels like a *place*.
 */

/** mulberry32 — small, fast, good enough distribution for scattering geometry. */
export function makeRng(seed: number) {
  let a = seed >>> 0
  return function rng(): number {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Rng = ReturnType<typeof makeRng>

export const range = (rng: Rng, min: number, max: number) => min + rng() * (max - min)

/** Bell-ish distribution — averaging uniforms pulls values toward the centre. */
export const bell = (rng: Rng, min: number, max: number) => {
  const t = (rng() + rng() + rng()) / 3
  return min + t * (max - min)
}

/** 2D value noise. Used on the CPU for scattering decisions (density, tint zones). */
export function valueNoise2D(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi

  const h = (ix: number, iy: number) => {
    let n = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0
    n = Math.imul(n ^ (n >>> 13), 1274126177)
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296
  }

  // Quintic fade — C2 continuous, so derived slopes never show grid seams.
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
  const u = fade(xf)
  const v = fade(yf)

  const a = h(xi, yi)
  const b = h(xi + 1, yi)
  const c = h(xi, yi + 1)
  const d = h(xi + 1, yi + 1)

  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v
}

/** Layered value noise. Used for grass patchiness and colour drift. */
export function fbm2D(x: number, y: number, octaves = 3): number {
  let sum = 0
  let amp = 0.5
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x, y) * amp
    norm += amp
    x *= 2.03
    y *= 2.03
    amp *= 0.5
  }
  return sum / norm
}
