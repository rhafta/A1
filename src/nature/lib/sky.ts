import { BackSide, ShaderMaterial, SphereGeometry } from 'three'
import { NOISE_GLSL } from './glsl'
import { COLORS } from './environment'
import { sharedUniforms } from './uniforms'

/**
 * The sky.
 *
 * Written by hand rather than using a physical atmosphere model, for one reason: the
 * horizon. Preetham-style skies go near-white at the horizon, which is truthful but
 * blows out exactly where the ground meets it, and leaves nothing for the fog to blend
 * into. Here the horizon colour is a knob, so the ground can fade into the same value
 * the sky already is, and the seam disappears.
 *
 * Clouds are projected onto a virtual plane overhead: dividing the view ray by its own
 * height gives the perspective for free, so they spread out above and crowd together
 * toward the horizon the way real cloud decks do.
 */

const SKY_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;

  void main() {
    vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    // Pin to the far plane so the dome is never clipped, whatever the camera's range.
    gl_Position.z = gl_Position.w;
  }
`

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uCloudBright;
  uniform vec3 uRidgeNear;
  uniform vec3 uRidgeMid;
  uniform vec3 uRidgeFar;
  uniform vec3 uCloudDark;
  uniform vec2 uWindDir;
  uniform float uTime;
  uniform float uCoverage;

  varying vec3 vWorldPos;

  ${NOISE_GLSL}

  float cloudFbm(vec2 p) {
    // Rotating between octaves keeps the lattice from showing as a grid in big shapes.
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      sum += valueNoise(p) * amp;
      p = rot * p * 2.02;
      amp *= 0.5;
    }
    return sum / 0.9375;
  }

  /**
   * Ridged noise: folding the field at its midpoint turns rounded hills into the
   * sharp crests and long shoulders a mountain skyline actually has.
   */
  float ridgeProfile(float x) {
    float sum = 0.0;
    float amp = 0.5;
    float freq = 1.0;
    for (int i = 0; i < 5; i++) {
      float n = valueNoise(vec2(x * freq, 3.7));
      sum += amp * (1.0 - abs(n * 2.0 - 1.0));
      freq *= 2.03;
      amp *= 0.5;
    }
    return sum / 0.96875;
  }

  /**
   * Lays one ridge band over the sky.
   *
   * The haze parameter is the whole trick. Nothing says "far away" like losing
   * contrast to the air in front of it, so each band further back sits closer to the
   * horizon's own colour, and every band fades toward it again at its feet, where the
   * air between viewer and rock is deepest.
   */
  vec3 layRidge(vec3 sky, float rdY, float azimuth, float scale, float phase,
                float height, float baseline, vec3 tint, float haze) {
    float crest = baseline + height * ridgeProfile(azimuth * scale + phase);
    // A narrow ramp rather than a hard test, or the skyline crawls with aliasing.
    float cover = smoothstep(crest + 0.003, crest - 0.003, rdY);
    if (cover <= 0.0) return sky;

    float below = clamp((crest - rdY) * 7.0, 0.0, 0.7);
    vec3 rock = mix(mix(tint, uHorizon, haze), uHorizon, below);
    return mix(sky, rock, cover);
  }

  void main() {
    vec3 rd = normalize(vWorldPos - cameraPosition);
    float h = clamp(rd.y, 0.0, 1.0);

    vec3 sky = mix(uHorizon, uZenith, pow(h, 0.42));

    float sunDot = max(dot(rd, uSunDir), 0.0);
    sky += uSunColor * pow(sunDot, 6.0) * 0.14;    // broad haze around the sun
    sky += uSunColor * pow(sunDot, 380.0) * 13.0;  // the disc itself

    if (rd.y > 0.012) {
      // Ray against a plane overhead. Near the horizon this blows up, which is exactly
      // how a cloud deck foreshortens.
      vec2 cp = rd.xz / max(rd.y, 0.055) * 0.34 + uWindDir * uTime * 0.0055;

      float base = cloudFbm(cp);

      // Most of the sky is open on a day like this, and a pixel that is plainly clear
      // needs neither the detail layer nor the lighting sample. Skipping them there
      // cuts the noise work on this shader by roughly two thirds.
      if (base > uCoverage - 0.22) {
        // Big shapes from the base layer, billowed edges from a finer one. Without the
        // second term the outlines come out smooth and read as fog, not cumulus.
        float detail = cloudFbm(cp * 3.1 + 7.7);
        float density = base + (detail - 0.5) * 0.2;

        // A high threshold with a narrow ramp leaves open sky between well-defined
        // clouds, rather than covering everything in a grey wash.
        float cover = smoothstep(uCoverage, uCoverage + 0.13, density);

        // Sampling again a step toward the sun approximates how much cloud the light
        // had to push through: more cloud that way means this part is in its own shade.
        float towardSun = cloudFbm(cp + uSunDir.xz * 0.3);
        float lit = clamp((density - towardSun) * 3.2 + 0.5, 0.0, 1.0);
        vec3 cloud = mix(uCloudDark, uCloudBright, lit);

        // Thin edges near the sun burn through — the bright rim that makes a cloud
        // read as lit from behind rather than painted on.
        float rim = smoothstep(0.62, 0.0, cover) * pow(max(dot(rd, uSunDir), 0.0), 3.0);
        cloud += uSunColor * rim * 1.4;

        // Cumulus thin out into haze as they approach the horizon.
        float fade = smoothstep(0.012, 0.15, rd.y);
        sky = mix(sky, cloud, cover * fade * 0.95);
      }
    }

    // Ridges last, and back to front: they stand in front of the cloud deck, and each
    // band has to be able to cut into the one behind it. Their feet sit just below the
    // horizon so the ground always buries them rather than leaving them afloat.
    float azimuth = atan(rd.z, rd.x);
    sky = layRidge(sky, rd.y, azimuth, 3.4, 11.0, 0.09, -0.012, uRidgeFar, 0.55);
    sky = layRidge(sky, rd.y, azimuth, 2.2, 4.0, 0.13, -0.014, uRidgeMid, 0.36);
    sky = layRidge(sky, rd.y, azimuth, 1.4, 0.5, 0.19, -0.016, uRidgeNear, 0.2);

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

export const createSkyGeometry = () => new SphereGeometry(1000, 32, 16)

export function createSkyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: SKY_VERTEX,
    fragmentShader: SKY_FRAGMENT,
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: sharedUniforms.uTime,
      uWindDir: sharedUniforms.uWindDir,
      uSunDir: sharedUniforms.uSunDir,
      uZenith: { value: COLORS.skyZenith.clone() },
      uHorizon: { value: COLORS.skyHorizon.clone() },
      uSunColor: { value: COLORS.sun.clone() },
      uCloudBright: { value: COLORS.cloudBright.clone() },
      uCloudDark: { value: COLORS.cloudDark.clone() },
      uRidgeNear: { value: COLORS.ridgeNear.clone() },
      uRidgeMid: { value: COLORS.ridgeMid.clone() },
      uRidgeFar: { value: COLORS.ridgeFar.clone() },
      // Higher means less sky covered — scattered fair-weather cumulus, not overcast.
      uCoverage: { value: 0.6 },
    },
  })
}
