/**
 * Shader chunks shared by the grass, the leaves and the branches.
 *
 * Grass, leaves and canopy all have to move in the *same* wind, otherwise the eye
 * immediately reads the scene as a collection of separate props. Keeping one wind
 * field in one place is what makes them feel like one afternoon.
 */

export const NOISE_GLSL = /* glsl */ `
  float n2hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    // Quintic fade - C2 continuous, so the grid never shows through as seams.
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

    float a = n2hash(i);
    float b = n2hash(i + vec2(1.0, 0.0));
    float c = n2hash(i + vec2(0.0, 1.0));
    float d = n2hash(i + vec2(1.0, 1.0));

    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float s = 0.0;
    s += valueNoise(p) * 0.5;
    s += valueNoise(p * 2.03) * 0.25;
    s += valueNoise(p * 4.11) * 0.125;
    return s / 0.875;
  }
`

/**
 * Wind.
 *
 * Two things separate convincing wind from a sine wave: gusts have to *travel*
 * across the field rather than pulse in place, and the field has to be lumpy so
 * one patch leans while its neighbour is still recovering. Both come out of
 * sampling noise along a direction that scrolls with time.
 */
export const WIND_GLSL = /* glsl */ `
  uniform float uTime;
  uniform vec2  uWindDir;
  uniform float uWindStrength;

  // Broad, slow-travelling gust front. Returns roughly 0..1.
  float windGust(vec2 worldXZ) {
    vec2 p = worldXZ * 0.045 - uWindDir * uTime * 0.42;
    float g = fbm(p);
    // Bias toward calm with occasional strong pushes, rather than an even wobble.
    return smoothstep(0.15, 0.95, g);
  }

  // Faster ripple riding on top of the gust, so blades shiver inside a lean.
  float windRipple(vec2 worldXZ, float phase) {
    vec2 p = worldXZ * 0.35 - uWindDir * uTime * 1.7;
    return sin(p.x + p.y + phase * 6.2831) * 0.5 + 0.5;
  }

  // Combined bend amount for a point standing at worldXZ.
  float windAmount(vec2 worldXZ, float phase) {
    float gust = windGust(worldXZ);
    float ripple = windRipple(worldXZ, phase);
    return uWindStrength * (gust * 0.78 + ripple * 0.22 * (0.35 + gust));
  }
`

/**
 * Rotate `p` around the axis through the origin perpendicular to the lean
 * direction, by `angle`. Bending a blade this way sweeps it along an arc, which
 * keeps its length; shearing it (the usual shortcut) stretches the blade the
 * harder the wind blows and reads as rubber.
 */
export const BEND_GLSL = /* glsl */ `
  vec3 bendAroundBase(vec3 p, vec2 dir, float angle) {
    // Axis lies in the ground plane, 90 degrees from the lean direction.
    vec3 axis = normalize(vec3(-dir.y, 0.0, dir.x));
    float c = cos(angle);
    float s = sin(angle);
    // Rodrigues' rotation.
    return p * c + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - c);
  }
`

/**
 * Canopy movement.
 *
 * Branches and leaves are separate draw calls, so they need to agree on how the tree
 * moves or the foliage visibly slides off the wood. Both call this with the same
 * anchor, and differ only in `flex` — near zero at the trunk, one out at the twigs.
 *
 * This displaces rather than rotates: a rotation about the trunk base would be more
 * correct, but it cannot be expressed per-instance for the leaves, and at these
 * amplitudes the difference is not visible. The small downward component keeps the
 * motion feeling hinged instead of sliding.
 */
export const CANOPY_SWAY_GLSL = /* glsl */ `
  vec3 canopySway(vec2 anchorXZ, float flex) {
    float gust = windGust(anchorXZ);
    float ripple = sin(uTime * 0.9 + anchorXZ.x * 0.22 + anchorXZ.y * 0.17);
    float amp = flex * uWindStrength * (0.10 + 0.30 * gust) * (0.65 + 0.35 * ripple);
    return vec3(uWindDir.x * amp, -0.18 * amp, uWindDir.y * amp);
  }
`

/**
 * Fragment-side declarations for light transmitted through thin foliage.
 * Must be injected after three.js' shadow uniforms, i.e. not at `<common>`.
 */
export const TRANSLUCENCY_PARS_GLSL = /* glsl */ `
  #include <shadowmask_pars_fragment>

  uniform vec3 uSunDir;
  uniform vec3 uSSSColor;
  uniform float uSSSStrength;
  uniform float uSSSPower;
`

/**
 * Adds light that has passed *through* the surface to `outgoingLight`.
 *
 * Foliage lit only from the front reads as plastic; this is the term that makes a
 * backlit blade or leaf glow. `thin` is an expression in 0..1, 1 being thinnest.
 */
export const translucencyGlsl = (thin: string) => /* glsl */ `
  {
    vec3 sunView = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
    float back = pow(clamp(dot(normalize(vViewPosition), -sunView), 0.0, 1.0), uSSSPower);
    outgoingLight += uSSSColor * diffuseColor.rgb * (uSSSStrength * back * (${thin}) * getShadowMask());
  }
`
