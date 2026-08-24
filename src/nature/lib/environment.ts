import { Color, Vector2, Vector3 } from 'three'

/**
 * The single source of truth for "what kind of afternoon is this".
 *
 * Sun direction, sky colours and wind live here rather than being sprinkled through
 * the components, because every part of the scene has to agree on them: the light
 * that casts shadows, the sky gradient behind the tree, the fog on the horizon and
 * the translucency in the grass and leaves are all the *same* sun.
 */

/**
 * Direction pointing from the scene toward the sun, ~29 degrees up.
 *
 * Placed deliberately just past the top of the canopy as seen from the opening camera.
 * That one choice buys most of the scene's light: the tree is rimmed rather than lit
 * flat, the sun shines *through* leaves and blades into the translucency terms, the
 * shadow falls toward the viewer instead of hiding behind the trunk, and the disc sits
 * close enough to the foliage for the god rays to break against it.
 */
export const SUN_DIRECTION = new Vector3(-0.37, 0.48, -0.8).normalize()

/** Where the visible sun disc is drawn. Inside the camera's far plane, unlike the sky dome. */
export const SUN_DISC_DISTANCE = 400
export const SUN_DISC_RADIUS = 7.5

/** How far out to park the directional light. Only affects the shadow camera framing. */
export const SUN_DISTANCE = 42

export const COLORS = {
  sun: new Color('#fff4e2'),
  skyZenith: new Color('#2f74c8'),
  skyHorizon: new Color('#c9dced'),
  /** Bounce light coming back up off the ground. */
  groundBounce: new Color('#6b7a45'),
  fog: new Color('#c9dced'),
  grassRoot: new Color('#2c4020'),
  grassTip: new Color('#9ccc5e'),
  /** Sun-bleached blades mixed in so the field is not one flat green. */
  grassDry: new Color('#c3c765'),
  /** Warm green that light takes on after passing through a blade or a leaf. */
  translucency: new Color('#a8d95f'),
  bark: new Color('#8a6f52'),
  leaf: new Color('#79b04e'),
  leafYoung: new Color('#b2d468'),
  soil: new Color('#4a3d2c'),
  /** Ground seen through the gaps between blades — always darker than the grass itself. */
  turfDark: new Color('#31431f'),
  turfLight: new Color('#55702f'),
  /** What a grass field reads as from far enough away that blades stop resolving. */
  field: new Color('#4e6a33'),
  /** The tree line on the horizon. Darker and bluer than the foreground: distance
   *  drains saturation long before it drains contrast. */
  distantTree: new Color('#5d8a42'),
  distantTreeLit: new Color('#93bd63'),
  /** Mountain ridges, near to far. Distance turns rock blue long before it hides it. */
  ridgeNear: new Color('#67839a'),
  ridgeMid: new Color('#8aa2b7'),
  ridgeFar: new Color('#a7bccd'),
  cloudBright: new Color('#ffffff'),
  cloudDark: new Color('#9fb2c6'),
} as const

export const WIND = {
  /** Prevailing direction across the ground plane. */
  direction: new Vector2(0.86, 0.51).normalize(),
  /** Baseline gust strength. Scaled down when the visitor prefers reduced motion. */
  strength: 1.0,
  /** Peak lean of a grass blade, in radians, at full gust. */
  grassBend: 0.85,
}

export const FOG = {
  color: COLORS.fog,
  density: 0.004,
}
