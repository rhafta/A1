import { useEffect, useMemo } from 'react'
import { createSkyGeometry, createSkyMaterial } from '../lib/sky'

export function SkyDome() {
  const geometry = useMemo(() => createSkyGeometry(), [])
  const material = useMemo(() => createSkyMaterial(), [])

  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])

  // Drawn first so the sky never overwrites anything, and never culled — the dome
  // surrounds the camera, so its bounds are meaningless to the frustum test.
  return <mesh geometry={geometry} material={material} renderOrder={-1} frustumCulled={false} />
}
