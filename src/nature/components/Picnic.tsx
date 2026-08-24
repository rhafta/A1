import { useEffect, useMemo } from 'react'
import { BLANKET, blanketY, createBlanketGeometry, createBlanketTexture } from '../lib/picnic'

/**
 * A blanket, a basket and a few small things, in the tree's shade.
 *
 * Deliberately made of plain primitives: the scene's detail budget belongs to the grass
 * and the canopy, and a picnic that tried to match their fidelity would pull attention
 * away from both. Simple, warm shapes read as "someone is here" from across the field,
 * which is all this needs to do.
 */
export function Picnic() {
  const geometry = useMemo(() => createBlanketGeometry(), [])
  const texture = useMemo(() => createBlanketTexture(), [])

  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => texture.dispose(), [texture])

  return (
    <group position={[BLANKET.centerX, blanketY(), BLANKET.centerZ]} rotation={[0, BLANKET.rotation, 0]}>
      <mesh geometry={geometry} receiveShadow castShadow>
        <meshStandardMaterial map={texture} roughness={0.94} metalness={0} />
      </mesh>

      {/* basket */}
      <group position={[0.72, 0, -0.5]}>
        <mesh castShadow receiveShadow position={[0, 0.13, 0]}>
          <cylinderGeometry args={[0.23, 0.19, 0.26, 16]} />
          <meshStandardMaterial color="#c79a5d" roughness={0.88} />
        </mesh>
        <mesh castShadow position={[0, 0.26, 0]}>
          <cylinderGeometry args={[0.245, 0.245, 0.04, 16]} />
          <meshStandardMaterial color="#b6873f" roughness={0.88} />
        </mesh>
        <mesh castShadow position={[0, 0.28, 0]}>
          <torusGeometry args={[0.185, 0.018, 8, 20, Math.PI]} />
          <meshStandardMaterial color="#b6873f" roughness={0.88} />
        </mesh>
      </group>

      {/* bottle */}
      <group position={[-0.62, 0, -0.34]}>
        <mesh castShadow receiveShadow position={[0, 0.13, 0]}>
          <cylinderGeometry args={[0.058, 0.062, 0.26, 14]} />
          <meshStandardMaterial color="#8fb8c9" roughness={0.42} />
        </mesh>
        <mesh castShadow position={[0, 0.28, 0]}>
          <cylinderGeometry args={[0.032, 0.032, 0.05, 12]} />
          <meshStandardMaterial color="#e2ded1" roughness={0.6} />
        </mesh>
      </group>

      {/* a plate with two apples on it */}
      <mesh receiveShadow position={[-0.2, 0.012, 0.42]}>
        <cylinderGeometry args={[0.19, 0.19, 0.02, 20]} />
        <meshStandardMaterial color="#f2ece0" roughness={0.55} />
      </mesh>
      <mesh castShadow position={[-0.27, 0.075, 0.4]}>
        <sphereGeometry args={[0.06, 14, 12]} />
        <meshStandardMaterial color="#c0453c" roughness={0.5} />
      </mesh>
      <mesh castShadow position={[-0.13, 0.07, 0.46]}>
        <sphereGeometry args={[0.055, 14, 12]} />
        <meshStandardMaterial color="#d1663a" roughness={0.5} />
      </mesh>

      {/* a book, left open face-down */}
      <mesh castShadow receiveShadow position={[0.3, 0.02, 0.5]} rotation={[0, 0.7, 0]}>
        <boxGeometry args={[0.3, 0.035, 0.22]} />
        <meshStandardMaterial color="#7d9b6a" roughness={0.8} />
      </mesh>
    </group>
  )
}
