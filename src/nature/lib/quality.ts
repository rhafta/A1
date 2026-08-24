/**
 * Quality tiers.
 *
 * The scene is heavy by design — a quarter of a million grass blades is the whole
 * point — so every expensive knob is gathered here and driven by a tier that is
 * guessed from the device and then adjusted at runtime by the frame-rate monitor.
 * Nothing below changes *how* the scene looks, only how much of it there is.
 */

export type TierName = 'low' | 'medium' | 'high'

export interface GrassRing {
  /** Inner and outer radius of the annulus this ring fills, in world units. */
  inner: number
  outer: number
  /** Blade count for the ring. */
  count: number
  /** Height segments per blade — the silhouette's curve resolution. */
  segments: number
  /** Blades further out are taller and wider so the field stays visually dense. */
  widthScale: number
}

export interface QualitySettings {
  name: TierName
  rings: GrassRing[]
  /** Leaf cluster cards on the tree. */
  leafCount: number
  /** Billboard trees making up the horizon's tree line. */
  distantTreeCount: number
  /** Radial/vertical resolution of the branch tubes. */
  branchRadialSegments: number
  shadows: boolean
  shadowMapSize: number
  /** Ground mesh subdivisions per side. */
  groundSegments: number
  bloom: boolean
  /** Light shafts breaking against the canopy. The most expensive effect here. */
  godRays: boolean
  /** Screen-space AA samples inside the post pipeline. 0 disables MSAA. */
  multisampling: number
  dpr: [number, number]
}

const TIERS: Record<TierName, QualitySettings> = {
  low: {
    name: 'low',
    rings: [
      { inner: 0.0, outer: 9.0, count: 26000, segments: 3, widthScale: 1.0 },
      { inner: 9.0, outer: 22.0, count: 20000, segments: 2, widthScale: 1.5 },
      { inner: 22.0, outer: 64.0, count: 26000, segments: 1, widthScale: 3.0 },
    ],
    leafCount: 14000,
    distantTreeCount: 420,
    branchRadialSegments: 5,
    shadows: true,
    shadowMapSize: 1024,
    groundSegments: 96,
    bloom: false,
    godRays: false,
    multisampling: 0,
    dpr: [0.7, 1.0],
  },
  medium: {
    name: 'medium',
    rings: [
      { inner: 0.0, outer: 10.0, count: 62000, segments: 4, widthScale: 1.0 },
      { inner: 10.0, outer: 24.0, count: 44000, segments: 3, widthScale: 1.4 },
      { inner: 24.0, outer: 64.0, count: 48000, segments: 2, widthScale: 2.8 },
    ],
    leafCount: 32000,
    distantTreeCount: 900,
    branchRadialSegments: 6,
    shadows: true,
    shadowMapSize: 2048,
    groundSegments: 160,
    bloom: true,
    godRays: true,
    multisampling: 2,
    dpr: [0.8, 1.5],
  },
  high: {
    name: 'high',
    rings: [
      { inner: 0.0, outer: 11.0, count: 128000, segments: 5, widthScale: 1.0 },
      { inner: 11.0, outer: 26.0, count: 82000, segments: 4, widthScale: 1.35 },
      { inner: 26.0, outer: 64.0, count: 76000, segments: 2, widthScale: 2.6 },
    ],
    leafCount: 52000,
    distantTreeCount: 1500,
    branchRadialSegments: 8,
    shadows: true,
    shadowMapSize: 2048,
    groundSegments: 220,
    bloom: true,
    godRays: true,
    multisampling: 4,
    dpr: [1.0, 1.75],
  },
}

export const getTier = (name: TierName): QualitySettings => TIERS[name]

/**
 * Best-effort opening guess. Deliberately conservative: it is far nicer to start
 * at medium and get promoted a second later than to open at high and stutter.
 */
export function detectTier(): TierName {
  if (typeof navigator === 'undefined') return 'medium'

  const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false
  const cores = navigator.hardwareConcurrency ?? 4
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4

  if (coarsePointer) return cores >= 8 && memory >= 6 ? 'medium' : 'low'
  if (cores >= 8 && memory >= 8) return 'high'
  if (cores >= 4) return 'medium'
  return 'low'
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
