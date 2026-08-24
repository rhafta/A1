import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { MathUtils, Vector3 } from 'three'

interface LookControlsProps {
  /** Point the view starts out aimed at. The camera itself never leaves its position. */
  lookAt: Vector3
  minPitch?: number
  maxPitch?: number
}

const DRAG_SPEED = 0.0024
/** Frame-rate independent smoothing: the fraction covered per second, not per frame. */
const SMOOTHING = 9

/**
 * Look around from a fixed spot.
 *
 * Orbiting would let you back away until the tree fits on screen, and the moment you
 * can do that it stops feeling like a tree you are standing under. Here the camera is
 * planted and only turns, so the tree's size is something you discover by raising your
 * eyes — which is the whole reason it is that tall.
 *
 * Drag moves the world with the pointer, the way a panorama does, rather than moving a
 * cursor across it.
 */
export function LookControls({ lookAt, minPitch = -0.45, maxPitch = 1.3 }: LookControlsProps) {
  const camera = useThree((state) => state.camera)
  const element = useThree((state) => state.gl.domElement)

  const target = useRef({ yaw: 0, pitch: 0 })
  const current = useRef({ yaw: 0, pitch: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const forward = new Vector3().subVectors(lookAt, camera.position).normalize()
    const yaw = Math.atan2(-forward.x, -forward.z)
    const pitch = Math.asin(MathUtils.clamp(forward.y, -1, 1))
    target.current = { yaw, pitch }
    current.current = { yaw, pitch }
  }, [camera, lookAt])

  useEffect(() => {
    const onDown = (event: PointerEvent) => {
      drag.current = { x: event.clientX, y: event.clientY }
      element.setPointerCapture(event.pointerId)
    }

    const onMove = (event: PointerEvent) => {
      const from = drag.current
      if (!from) return
      target.current.yaw += (event.clientX - from.x) * DRAG_SPEED
      target.current.pitch = MathUtils.clamp(
        target.current.pitch + (event.clientY - from.y) * DRAG_SPEED,
        minPitch,
        maxPitch,
      )
      from.x = event.clientX
      from.y = event.clientY
    }

    const onUp = (event: PointerEvent) => {
      drag.current = null
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId)
    }

    element.addEventListener('pointerdown', onDown)
    element.addEventListener('pointermove', onMove)
    element.addEventListener('pointerup', onUp)
    element.addEventListener('pointercancel', onUp)
    return () => {
      element.removeEventListener('pointerdown', onDown)
      element.removeEventListener('pointermove', onMove)
      element.removeEventListener('pointerup', onUp)
      element.removeEventListener('pointercancel', onUp)
    }
  }, [element, minPitch, maxPitch])

  useFrame((_, delta) => {
    const blend = 1 - Math.exp(-delta * SMOOTHING)
    current.current.yaw = MathUtils.lerp(current.current.yaw, target.current.yaw, blend)
    current.current.pitch = MathUtils.lerp(current.current.pitch, target.current.pitch, blend)

    // YXZ keeps yaw about world up and pitch about the camera's own right axis, so the
    // horizon never rolls.
    camera.rotation.order = 'YXZ'
    camera.rotation.set(current.current.pitch, current.current.yaw, 0)
  })

  return null
}
