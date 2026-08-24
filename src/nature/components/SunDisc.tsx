import type { RefObject } from 'react'
import type { Mesh } from 'three'
import { COLORS, SUN_DIRECTION, SUN_DISC_DISTANCE, SUN_DISC_RADIUS } from '../lib/environment'

const POSITION = SUN_DIRECTION.clone().multiplyScalar(SUN_DISC_DISTANCE)

/**
 * The sun as actual geometry.
 *
 * It exists so the light shafts have something to break against: the god-ray pass masks
 * the scene against this mesh, and whatever stands in front of it — the canopy, mostly —
 * is what carves the shafts. Unlike the sky dome it sits inside the camera's far plane,
 * and it opts out of fog and tone mapping so it stays the brightest thing on screen.
 */
export function SunDisc({ ref }: { ref: RefObject<Mesh | null> }) {
  return (
    <mesh ref={ref} position={POSITION} frustumCulled={false}>
      <sphereGeometry args={[SUN_DISC_RADIUS, 16, 12]} />
      <meshBasicMaterial color={COLORS.sun} toneMapped={false} fog={false} />
    </mesh>
  )
}
