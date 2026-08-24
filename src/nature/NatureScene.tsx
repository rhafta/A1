import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import { MathUtils, PCFShadowMap, Vector3, type Mesh } from 'three'
import { Grass } from './components/Grass'
import { Ground } from './components/Ground'
import { Lighting } from './components/Lighting'
import { Tree } from './components/Tree'
import { DistantTrees } from './components/DistantTrees'
import { Picnic } from './components/Picnic'
import { Effects } from './components/Effects'
import { SkyDome } from './components/SkyDome'
import { SunDisc } from './components/SunDisc'
import { LookControls } from './components/LookControls'
import { Overlay } from './ui/Overlay'
import { WIND } from './lib/environment'
import { sharedUniforms } from './lib/uniforms'
import { detectTier, getTier, prefersReducedMotion, type TierName } from './lib/quality'

/** Standing in the grass, a little way out from the trunk. The camera never leaves this spot. */
const EYE = new Vector3(12, 1.7, 14)
/** Aimed partway up the trunk: enough of the tree to read its size, not all of it. */
const FIRST_LOOK = new Vector3(0, 4.2, 0)

/**
 * Per-frame scene bookkeeping.
 *
 * The shadow map is rebuilt on every other frame rather than every frame. The only
 * thing moving in it is the canopy drifting in the wind, and at these amplitudes a
 * shadow that updates at half rate is indistinguishable — while a second full pass
 * over 27,000 alpha-tested leaf cards is one of the most expensive things here.
 */
/** Frames after a (re)mount during which shadows must refresh unconditionally. */
const SHADOW_WARMUP_FRAMES = 6

function SceneTicker() {
  const gl = useThree((state) => state.gl)
  const frame = useRef(0)

  useFrame((_, delta) => {
    // Accumulated rather than absolute, so a backgrounded tab resumes where it left
    // off instead of snapping the whole field to a new gust.
    sharedUniforms.uTime.value += Math.min(delta, 0.05)

    frame.current += 1
    // Skipping a frame is only safe once three has actually allocated the shadow map.
    // Before that, every material that samples it is drawing against an unallocated
    // texture, so the opening frames always refresh. This component is keyed on the
    // quality tier, so switching tiers — which rebuilds the light — warms up again.
    gl.shadowMap.needsUpdate = frame.current <= SHADOW_WARMUP_FRAMES || frame.current % 2 === 1
  })

  return null
}

interface SceneContentProps {
  quality: ReturnType<typeof getTier>
  sunRef: React.RefObject<Mesh | null>
  onReady: () => void
}

function SceneContent({ quality, sunRef, onReady }: SceneContentProps) {
  useEffect(onReady, [onReady])

  return (
    <>
      <Lighting quality={quality} />
      <SkyDome />
      <SunDisc ref={sunRef} />
      <Ground quality={quality} />
      <DistantTrees quality={quality} />
      <Grass quality={quality} />
      <Tree quality={quality} />
      <Picnic />
    </>
  )
}

export function NatureScene() {
  const [tier, setTier] = useState<TierName>(detectTier)
  const [building, setBuilding] = useState(true)
  const [ready, setReady] = useState(false)
  const [visible, setVisible] = useState(true)
  const sunRef = useRef<Mesh | null>(null)

  const quality = useMemo(() => getTier(tier), [tier])
  const [dpr, setDpr] = useState(() => getTier(tier).dpr[1])

  // Building a quarter of a million blades blocks the main thread for a moment. Waiting
  // a frame lets the loading screen actually paint before that happens.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setBuilding(false))
    return () => cancelAnimationFrame(frame)
  }, [])

  useEffect(() => {
    sharedUniforms.uWindStrength.value = prefersReducedMotion() ? 0.3 : WIND.strength
  }, [])

  // Nothing to render for a tab nobody is looking at.
  useEffect(() => {
    const onVisibility = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  const handleReady = useCallback(() => setReady(true), [])

  // Resolution is the cheap dial — it costs nothing to turn and takes effect the next
  // frame, so it absorbs the ordinary ups and downs before the tier is ever touched.
  const handlePerformance = useCallback(
    ({ factor }: { factor: number }) => {
      const [min, max] = getTier(tier).dpr
      setDpr(Number(MathUtils.lerp(min, max, factor).toFixed(2)))
    },
    [tier],
  )

  // Only ever step down. Rebuilding the field costs a visible hitch, so promoting a
  // device that just barely recovered would cost more than it gains.
  const handleDecline = useCallback(() => {
    setTier((current) => (current === 'high' ? 'medium' : current === 'medium' ? 'low' : current))
  }, [])

  const handleTierChange = useCallback((next: TierName) => {
    setReady(false)
    setTier(next)
    setDpr(getTier(next).dpr[1])
  }, [])

  return (
    <div className="scene">
      <Canvas
        shadows={quality.shadows ? { type: PCFShadowMap } : false}
        dpr={dpr}
        frameloop={visible ? 'always' : 'never'}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ position: EYE.toArray(), fov: 48, near: 0.1, far: 600 }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.15
          // Shadow refreshes are driven by SceneTicker instead of every frame.
          gl.shadowMap.autoUpdate = false
        }}
      >
        <SceneTicker key={tier} />
        <PerformanceMonitor onChange={handlePerformance} onDecline={handleDecline} />

        {!building && <SceneContent key={tier} quality={quality} sunRef={sunRef} onReady={handleReady} />}

        <LookControls lookAt={FIRST_LOOK} />

        {/* Held back until the scene has mounted, so the god-ray pass finds the sun
            mesh already in place. */}
        {ready && <Effects quality={quality} sun={sunRef.current} />}
      </Canvas>

      <Overlay ready={ready} tier={tier} onTierChange={handleTierChange} />
    </div>
  )
}
