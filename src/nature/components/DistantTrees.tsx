import { useEffect, useMemo } from 'react'
import {
  createDistantTreeGeometry,
  createDistantTreeMaterial,
  createTreeSilhouetteTexture,
} from '../lib/distantTrees'
import type { QualitySettings } from '../lib/quality'

/**
 * The horizon's tree line. One instanced draw call.
 *
 * Neither casts nor receives shadows: at this range the shadow map has no resolution
 * to spare on them, and haze has already flattened their contrast to nothing.
 */
export function DistantTrees({ quality }: { quality: QualitySettings }) {
  const texture = useMemo(() => createTreeSilhouetteTexture(), [])
  const material = useMemo(() => createDistantTreeMaterial(texture), [texture])
  const geometry = useMemo(() => createDistantTreeGeometry(quality.distantTreeCount, 60321), [quality])

  useEffect(() => () => texture.dispose(), [texture])
  useEffect(() => () => material.dispose(), [material])
  useEffect(() => () => geometry.dispose(), [geometry])

  return <mesh geometry={geometry} material={material} />
}
