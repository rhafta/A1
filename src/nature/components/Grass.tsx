import { useEffect, useMemo } from 'react'
import { createGrassRingGeometry } from '../lib/grassGeometry'
import { createGrassMaterial } from '../lib/grassMaterial'
import type { QualitySettings } from '../lib/quality'

/**
 * The grass field: one instanced draw call per distance ring, all sharing one material.
 *
 * Blades never cast shadows. Self-shadowing a field this dense costs a second pass over
 * every blade and shimmers as they move; the root-to-tip darkening in the material buys
 * the same read for free. They do *receive* the tree's shadow, which is the one that
 * matters.
 */
export function Grass({ quality }: { quality: QualitySettings }) {
  const material = useMemo(() => createGrassMaterial(), [])

  const geometries = useMemo(
    () => quality.rings.map((ring, i) => createGrassRingGeometry(ring, 8100 + i * 977)),
    [quality],
  )

  useEffect(() => () => geometries.forEach((geometry) => geometry.dispose()), [geometries])
  useEffect(() => () => material.dispose(), [material])

  return (
    <>
      {geometries.map((geometry, i) => (
        <mesh key={i} geometry={geometry} material={material} receiveShadow />
      ))}
    </>
  )
}
