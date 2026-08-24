import { DoubleSide, MeshStandardMaterial, type Texture } from 'three'
import { CANOPY_SWAY_GLSL, NOISE_GLSL, TRANSLUCENCY_PARS_GLSL, translucencyGlsl, WIND_GLSL } from './glsl'
import { COLORS } from './environment'
import { sharedUniforms } from './uniforms'

/**
 * Bark.
 *
 * No texture: the trunk is mostly seen in its own shade, and two noise lookups buy
 * more than a texture fetch would. Ridges run *along* the trunk, so the noise is
 * sampled at high frequency around it and low frequency along its length.
 *
 * Both this and the leaves assume the tree sits at the origin without rotation or
 * scale, so local coordinates are already world coordinates.
 */
export function createBarkMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.92, metalness: 0 })

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, {
      uBarkColor: { value: COLORS.bark.clone() },
    })

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>

        attribute float aSway;
        varying vec3 vWorldPos;

        ${NOISE_GLSL}
        ${WIND_GLSL}
        ${CANOPY_SWAY_GLSL}
      `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        vec3 transformed = vec3(position);
        vWorldPos = transformed;
        transformed += canopySway(position.xz, aSway);
      `,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>

        uniform vec3 uBarkColor;
        varying vec3 vWorldPos;

        ${NOISE_GLSL}
      `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        float ridge = fbm(vec2((vWorldPos.x + vWorldPos.z) * 11.0, vWorldPos.y * 1.3));
        float grain = fbm(vWorldPos.xz * 26.0 + vWorldPos.y * 4.0);
        vec3 bark = uBarkColor * (0.72 + 0.5 * ridge);
        bark = mix(bark, uBarkColor * 0.42, smoothstep(0.5, 0.85, ridge)); // crevices
        bark *= 0.9 + 0.2 * grain;
        diffuseColor.rgb = bark;
      `,
      )
  }

  return material
}

/**
 * Leaf cluster cards.
 *
 * Two motions are layered: the whole canopy leans on the same gust the grass does, and
 * each card twists a little about its own centre on top of that. The lean has to be
 * applied *after* the instance matrix, since it is a world-space offset — hence the
 * patch to `mvPosition` rather than to `transformed`.
 */
export function createLeafMaterial(map: Texture): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    map,
    // Cut-out foliage rather than blended: no sorting, no transparency cost, and it
    // casts a properly dappled shadow.
    alphaTest: 0.33,
    side: DoubleSide,
    roughness: 0.62,
    metalness: 0,
  })

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, {
      uLeafColor: { value: COLORS.leaf.clone() },
      uLeafYoungColor: { value: COLORS.leafYoung.clone() },
      uSSSColor: { value: COLORS.translucency.clone() },
      uSSSStrength: { value: 2.6 },
      uSSSPower: { value: 1.8 },
    })

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>

        attribute vec4 aLeafVar; // wind phase, tint, flex, canopy occlusion

        varying float vLeafTint;
        varying float vLeafAo;
        vec2 gAnchorXZ;
        float gFlex;

        ${NOISE_GLSL}
        ${WIND_GLSL}
        ${CANOPY_SWAY_GLSL}
      `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        vec3 transformed = vec3(position);

        gAnchorXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        gFlex = aLeafVar.z;
        vLeafTint = aLeafVar.y;
        vLeafAo = aLeafVar.w;

        // Each card twists about its own centre — the shiver inside the lean.
        float flutter = sin(uTime * 3.6 + aLeafVar.x * 6.2831) * 0.09 * (0.35 + windGust(gAnchorXZ));
        transformed.xy += vec2(-transformed.y, transformed.x) * flutter;
      `,
      )
      // The canopy lean is a world-space vector, so it goes on after the instance
      // matrix has already placed this card. w = 0 keeps it a direction.
      .replace(
        '#include <project_vertex>',
        /* glsl */ `
        #include <project_vertex>
        mvPosition.xyz += (viewMatrix * vec4(canopySway(gAnchorXZ, gFlex), 0.0)).xyz;
        gl_Position = projectionMatrix * mvPosition;
      `,
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <clipping_planes_pars_fragment>',
        /* glsl */ `
        #include <clipping_planes_pars_fragment>

        ${TRANSLUCENCY_PARS_GLSL}

        uniform vec3 uLeafColor;
        uniform vec3 uLeafYoungColor;
        varying float vLeafTint;
        varying float vLeafAo;
      `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        // The map is greyscale, so it carries shape and shading while the colour and
        // its per-leaf variation come from here.
        diffuseColor.rgb *= mix(uLeafColor, uLeafYoungColor, vLeafTint) * vLeafAo;
      `,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        // Young leaves are thinner, so more light comes through them.
        ${translucencyGlsl('mix(0.6, 1.0, vLeafTint)')}
        #include <opaque_fragment>
      `,
      )
  }

  return material
}
