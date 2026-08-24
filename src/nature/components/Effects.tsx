import { Bloom, EffectComposer, GodRays, HueSaturation, Vignette } from '@react-three/postprocessing'
import type { Mesh } from 'three'
import type { QualitySettings } from '../lib/quality'

interface EffectsProps {
  quality: QualitySettings
  sun: Mesh | null
}

/**
 * Light shafts, a bloom on what the sun blows out, and a vignette to settle the edges.
 *
 * The god rays are the reason the sun sits just past the top of the canopy: the pass
 * radially smears whatever is unoccluded around the sun's position on screen, so the
 * leaves in front of it are what turn a bright spot into shafts. Skipped entirely on
 * the low tier, which also hands antialiasing back to the canvas's own MSAA.
 */
export function Effects({ quality, sun }: EffectsProps) {
  if (!quality.bloom) return null

  return (
    // autoClear must stay off: the god-ray pass renders the occluding scene into its
    // own buffer, and clearing between passes throws that mask away — the shafts then
    // ignore the canopy and wash over the whole frame.
    <EffectComposer autoClear={false} multisampling={quality.multisampling}>
      {quality.godRays && sun ? (
        <GodRays
          sun={sun}
          density={0.94}
          decay={0.92}
          weight={0.5}
          exposure={0.5}
          samples={quality.name === 'high' ? 60 : 36}
          blur
        />
      ) : null}
      <Bloom intensity={0.85} luminanceThreshold={0.62} luminanceSmoothing={0.35} mipmapBlur />
      {/* ACES trades a little saturation for its highlight roll-off; this puts back
          just enough for the greens to read as sunlit rather than washed. */}
      <HueSaturation saturation={0.14} />
      <Vignette offset={0.32} darkness={0.3} />
    </EffectComposer>
  )
}
