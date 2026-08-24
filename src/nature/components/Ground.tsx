import { useEffect, useMemo } from 'react'
import { createGroundGeometry, createGroundMaterial } from '../lib/ground'
import type { QualitySettings } from '../lib/quality'

/** Reaches far enough past the grass to fade into haze instead of ending at an edge. */
const GROUND_RADIUS = 420

export function Ground({ quality }: { quality: QualitySettings }) {
  const geometry = useMemo(
    () => createGroundGeometry(Math.round(quality.groundSegments * 0.4), quality.groundSegments, GROUND_RADIUS),
    [quality],
  )
  const material = useMemo(() => createGroundMaterial(), [])

  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])

  return <mesh geometry={geometry} material={material} receiveShadow />
}
