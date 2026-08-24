import { DoubleSide, MeshStandardMaterial } from 'three'
import { BEND_GLSL, NOISE_GLSL, TRANSLUCENCY_PARS_GLSL, translucencyGlsl, WIND_GLSL } from './glsl'
import { COLORS, WIND } from './environment'
import { sharedUniforms } from './uniforms'

/**
 * The grass material.
 *
 * Built by patching `MeshStandardMaterial` rather than writing a `ShaderMaterial` from
 * scratch: that keeps three.js' real lighting, shadow receiving, fog and tone mapping —
 * which is most of what makes the grass sit in the scene — and leaves only the parts
 * that are actually specific to grass to be written by hand:
 *
 *   vertex   - place and bend each blade entirely on the GPU (no per-frame CPU cost)
 *   fragment - colour from a root-to-tip gradient, plus light shining *through* blades
 */
export function createGrassMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    roughness: 0.88,
    metalness: 0,
    // A blade is a flat strip; it has to be lit from whichever side you happen to see.
    side: DoubleSide,
  })

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, {
      uWindBend: { value: WIND.grassBend },
      uRootColor: { value: COLORS.grassRoot.clone() },
      uTipColor: { value: COLORS.grassTip.clone() },
      uDryColor: { value: COLORS.grassDry.clone() },
      uSSSColor: { value: COLORS.translucency.clone() },
      uSSSStrength: { value: 2.0 },
      uSSSPower: { value: 2.0 },
    })

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>

        attribute vec4 aOffset; // xyz = root position, w = facing angle
        attribute vec4 aShape;  // height, width, natural bend, wind phase
        attribute vec2 aTint;   // dryness, brightness

        uniform float uWindBend;

        varying float vHeight;
        varying vec2 vTint;

        vec3 gPos;

        ${NOISE_GLSL}
        ${WIND_GLSL}
        ${BEND_GLSL}
      `,
      )
      // Position and normal are built together here, before three.js transforms the
      // normal, so both go through exactly the same bend.
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `
        float bladeT = position.y; // the base geometry is one unit tall, so y is 0..1

        float facing = aOffset.w;
        float cf = cos(facing);
        float sf = sin(facing);
        mat2 rotY = mat2(cf, sf, -sf, cf);

        vec3 p = vec3(position.x * aShape.y, bladeT * aShape.x, position.z * aShape.y);
        vec3 nrm = normal;
        p.xz = rotY * p.xz;
        nrm.xz = rotY * nrm.xz;

        // A blade folds along its own facing while the air is still, and swings round
        // to line up with the gust as the wind takes over.
        float wind = windAmount(aOffset.xz, aShape.w);
        vec2 leanDir = normalize(mix(vec2(-sf, cf), uWindDir, clamp(wind * 1.3, 0.0, 0.9)) + vec2(1e-5));
        float angle = (aShape.z + wind * uWindBend) * bladeT * bladeT;

        p = bendAroundBase(p, leanDir, angle);
        nrm = bendAroundBase(nrm, leanDir, angle);

        gPos = p + aOffset.xyz;
        vHeight = bladeT;
        vTint = aTint;

        // A blade is a thin strip, so most of the field is seen almost edge-on and its
        // true normals produce a hard Fresnel rim on every blade. Leaning them toward
        // vertical makes the field shade like the soft surface it reads as from a
        // distance, which is the whole reason grass looks calm rather than glittery.
        vec3 objectNormal = normalize(mix(normalize(nrm), vec3(0.0, 1.0, 0.0), 0.55));
      `,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = gPos;')

    shader.fragmentShader = shader.fragmentShader
      // Injected here rather than at <common> because getShadowMask() needs the shadow
      // uniforms, which three.js only declares further down the file.
      .replace(
        '#include <clipping_planes_pars_fragment>',
        /* glsl */ `
        #include <clipping_planes_pars_fragment>

        ${TRANSLUCENCY_PARS_GLSL}

        uniform vec3 uRootColor;
        uniform vec3 uTipColor;
        uniform vec3 uDryColor;

        varying float vHeight;
        varying vec2 vTint;
      `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        vec3 lush = mix(uRootColor, uTipColor, vHeight);
        vec3 dry = mix(uRootColor, uDryColor, vHeight);
        vec3 blade = mix(lush, dry, vTint.x);
        blade *= 0.84 + 0.32 * vTint.y;
        // Blades are packed tight down at the roots. The geometry is far too sparse to
        // shadow itself there, so the darkening is painted in.
        blade *= mix(0.55, 1.0, smoothstep(0.0, 0.35, vHeight));
        diffuseColor.rgb = blade;
      `,
      )
      // A field of thin, near edge-on strips catches a hard specular rim on every
      // blade. Grass is not glossy; most of that highlight has to go.
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        #include <aomap_fragment>
        reflectedLight.directSpecular *= 0.28;
        reflectedLight.indirectSpecular *= 0.28;
      `,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        // Tips are thinner than roots, so more light gets through them.
        ${translucencyGlsl('smoothstep(0.1, 1.0, vHeight)')}
        #include <opaque_fragment>
      `,
      )
  }

  return material
}
