import { useEffect, useMemo } from 'react'
import { InstancedBufferAttribute, InstancedMesh, PlaneGeometry } from 'three'
import { createTreeSkeleton } from '../lib/treeSkeleton'
import { createBranchGeometry, createLeafInstances } from '../lib/treeGeometry'
import { createBarkMaterial, createLeafMaterial } from '../lib/treeMaterials'
import { createLeafClusterTexture } from '../lib/leafTexture'
import type { QualitySettings } from '../lib/quality'

/** Fixed so the tree is the same tree on every visit. */
const TREE_SEED = 20260824

export function Tree({ quality }: { quality: QualitySettings }) {
  const skeleton = useMemo(() => createTreeSkeleton(TREE_SEED), [])

  const branchGeometry = useMemo(
    () => createBranchGeometry(skeleton, quality.branchRadialSegments),
    [skeleton, quality],
  )
  const barkMaterial = useMemo(() => createBarkMaterial(), [])

  const leafTexture = useMemo(() => createLeafClusterTexture(), [])
  const leafMaterial = useMemo(() => createLeafMaterial(leafTexture), [leafTexture])

  const leafMesh = useMemo(() => {
    const leaves = createLeafInstances(skeleton, quality.leafCount, TREE_SEED + 1)

    const geometry = new PlaneGeometry(1, 1)
    geometry.setAttribute('aLeafVar', new InstancedBufferAttribute(leaves.variance, 4))

    const mesh = new InstancedMesh(geometry, leafMaterial, leaves.count)
    mesh.instanceMatrix = new InstancedBufferAttribute(leaves.matrices, 16)
    mesh.castShadow = true // the dappled shade under the tree is the whole point
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    return mesh
  }, [skeleton, quality, leafMaterial])

  useEffect(() => () => branchGeometry.dispose(), [branchGeometry])
  useEffect(() => () => barkMaterial.dispose(), [barkMaterial])
  useEffect(() => () => leafTexture.dispose(), [leafTexture])
  useEffect(() => () => leafMaterial.dispose(), [leafMaterial])
  useEffect(() => () => leafMesh.geometry.dispose(), [leafMesh])

  return (
    <>
      <mesh geometry={branchGeometry} material={barkMaterial} castShadow receiveShadow />
      <primitive object={leafMesh} />
    </>
  )
}
