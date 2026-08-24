import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, Uint32BufferAttribute } from 'three'
import { NOISE_GLSL } from './glsl'
import { TERRAIN_GLSL } from './terrain'
import { COLORS } from './environment'

/**
 * A ground disc with rings that spread out as they go.
 *
 * Ring radius grows as a power of the ring index, so triangles are small where the
 * camera is and enormous out at the horizon. That is what lets the ground reach far
 * enough to disappear into haze rather than ending in a visible edge, without spending
 * the vertices a uniform grid would need.
 */
export function createGroundGeometry(rings: number, sectors: number, maxRadius: number): BufferGeometry {
  const vertexCount = (rings + 1) * sectors
  const positions = new Float32Array(vertexCount * 3)
  const normals = new Float32Array(vertexCount * 3)
  const indices = new Uint32Array(rings * sectors * 6)

  let v = 0
  for (let i = 0; i <= rings; i++) {
    const radius = maxRadius * Math.pow(i / rings, 2.6)
    for (let s = 0; s < sectors; s++) {
      const a = (s / sectors) * Math.PI * 2
      positions[v + 0] = Math.cos(a) * radius
      positions[v + 1] = 0 // the shader lifts this onto the terrain
      positions[v + 2] = Math.sin(a) * radius
      normals[v + 1] = 1
      v += 3
    }
  }

  let idx = 0
  for (let i = 0; i < rings; i++) {
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors
      const a = i * sectors + s
      const b = i * sectors + next
      const c = (i + 1) * sectors + s
      const d = (i + 1) * sectors + next
      // Wound so the surface normal comes out facing up; the other order leaves the
      // whole disc back-facing and invisible from above.
      indices[idx++] = a
      indices[idx++] = b
      indices[idx++] = c
      indices[idx++] = b
      indices[idx++] = d
      indices[idx++] = c
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  geometry.setIndex(new Uint32BufferAttribute(indices, 1))
  geometry.computeBoundingSphere()
  return geometry
}

/**
 * What shows through the gaps between blades.
 *
 * Kept deliberately darker than the grass: the gaps are where the field gets its
 * depth, and a ground that is as bright as the blades flattens the whole thing. Bare
 * soil is painted in only at the foot of the trunk, where the grass gives up.
 */
export function createGroundMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.95, metalness: 0 })

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uTurfDark: { value: COLORS.turfDark.clone() },
      uTurfLight: { value: COLORS.turfLight.clone() },
      uSoilColor: { value: COLORS.soil.clone() },
      uFieldColor: { value: COLORS.field.clone() },
    })

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>

        varying vec2 vGroundXZ;
        vec3 gGroundPos;

        ${TERRAIN_GLSL}

        vec3 terrainNormal(vec2 p) {
          float e = 0.35;
          float hL = terrainHeight(p - vec2(e, 0.0));
          float hR = terrainHeight(p + vec2(e, 0.0));
          float hD = terrainHeight(p - vec2(0.0, e));
          float hU = terrainHeight(p + vec2(0.0, e));
          return normalize(vec3(hL - hR, 2.0 * e, hD - hU));
        }
      `,
      )
      // The disc is built flat in the XZ plane and the mesh is never transformed, so
      // position.xz is already world space.
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        gGroundPos = vec3(position.x, terrainHeight(position.xz), position.z);
        vGroundXZ = position.xz;
        vec3 objectNormal = terrainNormal(position.xz);
      `,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = gGroundPos;')

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>

        uniform vec3 uTurfDark;
        uniform vec3 uTurfLight;
        uniform vec3 uSoilColor;
        uniform vec3 uFieldColor;
        varying vec2 vGroundXZ;

        ${NOISE_GLSL}
      `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        // Same low-frequency field the blades are scattered against, so lush ground
        // shows up under lush grass.
        float lush = fbm(vGroundXZ * 0.055 + vec2(11.3, -4.7));
        vec3 turf = mix(uTurfDark, uTurfLight, lush);
        turf *= 0.85 + 0.3 * fbm(vGroundXZ * 1.9);

        vec3 soil = uSoilColor * (0.8 + 0.45 * fbm(vGroundXZ * 3.1));
        // Same wobbled radius the grass thins out along, so soil and sparse blades agree.
        float edge = length(vGroundXZ) + (fbm(vGroundXZ * 0.9 + vec2(33.0, -12.0)) - 0.5) * 1.1;
        float bare = 1.0 - smoothstep(0.5, 2.1, edge);

        // Past the last blade the ground has to stand in for the grass itself, so it
        // drifts toward what a field looks like once blades stop resolving.
        // Out where blades stop resolving the ground stands in for the grass, but a
        // single flat colour there reads as painted card. Broad drifts of lighter and
        // darker pasture keep it alive all the way to the ridgeline.
        float meadow = fbm(vGroundXZ * 0.011 + vec2(4.2, -7.1));
        vec3 field = uFieldColor * (0.8 + 0.45 * meadow);
        // Metre-scale break-up so the pasture keeps a vegetal texture where individual
        // blades no longer resolve — without it the field goes glassy smooth exactly
        // where the grass stops, and the seam between the two is what the eye catches.
        field *= 0.88 + 0.24 * fbm(vGroundXZ * 0.85);

        float distant = smoothstep(48.0, 125.0, length(vGroundXZ));
        diffuseColor.rgb = mix(mix(turf, soil, bare), field, distant);
      `,
      )
  }

  return material
}
