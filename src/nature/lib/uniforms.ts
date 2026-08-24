import { SUN_DIRECTION, WIND } from './environment'

/**
 * Uniforms shared by every material that has to move in the wind or catch the sun.
 *
 * These objects are handed to each material by reference, so advancing `uTime` in one
 * place drives the grass, the leaves and the branches together. If each material kept
 * its own clock they would drift apart and the scene would stop reading as one place.
 */
export const sharedUniforms = {
  uTime: { value: 0 },
  uWindDir: { value: WIND.direction.clone() },
  uWindStrength: { value: WIND.strength },
  uSunDir: { value: SUN_DIRECTION.clone() },
}
