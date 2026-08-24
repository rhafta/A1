import { useLayoutEffect, useMemo, useRef } from 'react'
import { Object3D, Vector3, type DirectionalLight } from 'three'
import { COLORS, FOG, SUN_DIRECTION, SUN_DISTANCE } from '../lib/environment'
import type { QualitySettings } from '../lib/quality'

/**
 * One sun, one sky.
 *
 * The shadow frustum is centred on the tree *and the shadow it throws*, not on the
 * tree alone. With the sun this low the shadow runs about twice the tree's height
 * across the field, so a box centred on the trunk would have to be half again as wide
 * to contain it — and every unit of width is resolution taken away from the dappled
 * shade under the canopy, which is the shadow anyone actually looks at.
 */
const SHADOW_CENTER = new Vector3(5, 4, 11)
const SHADOW_EXTENT = 26

export function Lighting({ quality }: { quality: QualitySettings }) {
  const sun = useRef<DirectionalLight>(null)
  const target = useMemo(() => new Object3D(), [])
  const position = useMemo(
    () => SHADOW_CENTER.clone().addScaledVector(SUN_DIRECTION, SUN_DISTANCE),
    [],
  )

  useLayoutEffect(() => {
    // three only rebuilds the shadow projection when it is asked to.
    sun.current?.shadow.camera.updateProjectionMatrix()
  }, [quality])

  return (
    <>
      <fogExp2 attach="fog" args={[FOG.color.getHex(), FOG.density]} />

      {/* Blue from the sky above, warm green bounced back off the field below. */}
      <hemisphereLight args={[COLORS.skyZenith, COLORS.groundBounce, 0.75]} />

      {/* A flat lift so the shaded side of the trunk and canopy keeps some colour.
          Small on purpose: any more and the sun stops being the reason it is bright. */}
      <ambientLight intensity={0.35} color={COLORS.skyHorizon} />

      {/* In the scene graph so its world matrix updates; it only aims the light. */}
      <primitive object={target} position={SHADOW_CENTER} />

      <directionalLight
        ref={sun}
        target={target}
        position={position}
        color={COLORS.sun}
        intensity={4.0}
        castShadow={quality.shadows}
        shadow-mapSize-width={quality.shadowMapSize}
        shadow-mapSize-height={quality.shadowMapSize}
        shadow-camera-near={1}
        shadow-camera-far={110}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-bias={-0.0006}
        // Grass blades are thin and nearly edge-on to the sun; without this they
        // shadow-acne badly.
        shadow-normalBias={0.022}
      />
    </>
  )
}
