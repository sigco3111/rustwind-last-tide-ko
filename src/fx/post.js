// Post-processing chain: scene → MSAA HDR target → dual-filter bloom → one final pass
// (radial blur, chromatic aberration, vignette, tone mapping, grade, grain) → screen.
//
// Hand-rolled instead of EffectComposer so the scene target is the only multisampled buffer and
// tone mapping + sRGB encoding share the final pass (no separate OutputPass blit).
import {
  ACESFilmicToneMapping,
  AddEquation,
  AgXToneMapping,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NoBlending,
  OneFactor,
  OrthographicCamera,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';

const MAX_MIPS = 7;
const BLUR_TAPS = 8;

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

// 13-tap downsample (Jimenez, "Next Generation Post Processing in Call of Duty: AW").
// With PREFILTER defined each 4-tap group is thresholded separately so small bright
// features (sparks, lamps) survive instead of being averaged away.
const DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
#ifdef PREFILTER
uniform vec3 uCurve;      // threshold, knee, max brightness
uniform float uExposure;
vec3 bright(vec3 c) {
  if (any(isnan(c)) || any(isinf(c))) return vec3(0.0);
  c = clamp(c, vec3(0.0), vec3(uCurve.z));
  float br = max(c.r, max(c.g, c.b)) * uExposure;
  float soft = clamp(br - uCurve.x + uCurve.y, 0.0, 2.0 * uCurve.y);
  soft = soft * soft / (4.0 * uCurve.y + 1e-4);
  return c * (max(soft, br - uCurve.x) / max(br, 1e-4));
}
#else
#define bright(c) (c)
#endif
varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 a = texture2D(tSrc, vUv + t * vec2(-2.0, -2.0)).rgb;
  vec3 b = texture2D(tSrc, vUv + t * vec2( 0.0, -2.0)).rgb;
  vec3 c = texture2D(tSrc, vUv + t * vec2( 2.0, -2.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + t * vec2(-2.0,  0.0)).rgb;
  vec3 e = texture2D(tSrc, vUv).rgb;
  vec3 f = texture2D(tSrc, vUv + t * vec2( 2.0,  0.0)).rgb;
  vec3 g = texture2D(tSrc, vUv + t * vec2(-2.0,  2.0)).rgb;
  vec3 h = texture2D(tSrc, vUv + t * vec2( 0.0,  2.0)).rgb;
  vec3 i = texture2D(tSrc, vUv + t * vec2( 2.0,  2.0)).rgb;
  vec3 j = texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb;
  vec3 k = texture2D(tSrc, vUv + t * vec2( 1.0, -1.0)).rgb;
  vec3 l = texture2D(tSrc, vUv + t * vec2(-1.0,  1.0)).rgb;
  vec3 m = texture2D(tSrc, vUv + t * vec2( 1.0,  1.0)).rgb;
  vec3 col = bright((j + k + l + m) * 0.25) * 0.5;
  col += bright((a + b + d + e) * 0.25) * 0.125;
  col += bright((b + c + e + f) * 0.25) * 0.125;
  col += bright((d + e + g + h) * 0.25) * 0.125;
  col += bright((e + f + h + i) * 0.25) * 0.125;
  gl_FragColor = vec4(col, 1.0);
}`;

// 3x3 tent upsample, blended additively onto the next larger mip.
const UP_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uWeight;
varying vec2 vUv;
void main() {
  vec2 d = uTexel;
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
  s += texture2D(tSrc, vUv + vec2( d.x, 0.0)).rgb * 2.0;
  s += texture2D(tSrc, vUv + vec2(-d.x, 0.0)).rgb * 2.0;
  s += texture2D(tSrc, vUv + vec2(0.0,  d.y)).rgb * 2.0;
  s += texture2D(tSrc, vUv + vec2(0.0, -d.y)).rgb * 2.0;
  s += texture2D(tSrc, vUv + vec2( d.x,  d.y)).rgb;
  s += texture2D(tSrc, vUv + vec2(-d.x,  d.y)).rgb;
  s += texture2D(tSrc, vUv + vec2( d.x, -d.y)).rgb;
  s += texture2D(tSrc, vUv + vec2(-d.x, -d.y)).rgb;
  gl_FragColor = vec4(s * (uWeight / 16.0), 1.0);
}`;

// Light shafts: the bright parts of the picture smeared away from the sun; dark shapes in front of it cut the beams.
const RAY_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uSun;
varying vec2 vUv;
void main() {
  vec2 d = (uSun - vUv) / 22.0; vec2 q = vUv + d * 0.5; vec3 a = vec3(0.0); float w = 1.0, k = 0.0;
  for (int i = 0; i < 22; i++) { vec2 e = smoothstep(vec2(0.0), vec2(0.03), q) * smoothstep(vec2(1.0), vec2(0.97), q); a += min(texture2D(tSrc, q).rgb, vec3(4.0)) * w * e.x * e.y; k += w; w *= 0.945; q += d; }
  gl_FragColor = vec4(a / k, 1.0);
}`;

const FINAL_FRAG = /* glsl */ `
uniform sampler2D tRays; uniform float uRays; uniform vec3 uHurt;
#include <tonemapping_pars_fragment>
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform vec2 uCenter;
uniform float uAspect; uniform vec2 uRes;
uniform float uTime;
uniform float uSpeed;
uniform float uBoost;
uniform float uBloom;
uniform vec4 uLens;        // radial blur max, CA base, CA boost, vignette
uniform vec4 uGrade;       // contrast, split-tone amount, saturation, grain
uniform vec3 uShadowTint;
uniform vec3 uHighTint;
uniform float uStreaks;
varying vec2 vUv;

float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec2 c = vUv - uCenter;
  vec2 ca = vec2(c.x * uAspect, c.y);
  float r = length(ca) / length(vec2(uAspect, 1.0) * 0.5); // 0 at the focus, ~1 in the corners
  float r2 = r * r;

  // Radial (zoom) blur with a spectral split: red is gathered from the near taps and blue from the
  // far ones, which gives chromatic aberration for free and scales it with the blur.
  float edge = smoothstep(0.06, 0.95, r);
  float extent = uSpeed * uLens.x * edge * edge + (uLens.y + uLens.z * uBoost) * r2;
  float jitter = ign(gl_FragCoord.xy + fract(uTime * 0.37) * 97.0);
  vec3 acc = vec3(0.0);
  vec3 wsum = vec3(0.0);
  float len = extent * length(c * uRes); int taps = len < 0.6 ? 1 : len < 3.0 ? 4 : ${BLUR_TAPS}; // a smear shorter than a pixel needs one read
  for (int i = 0; i < taps; i++) {
    float t = (float(i) + jitter) / float(taps);
    vec3 w = vec3(2.0 - 2.0 * t, 1.0, 2.0 * t);
    acc += texture2D(tScene, vUv - c * (extent * t)).rgb * w;
    wsum += w;
  }
  vec3 col = acc / wsum;

  col += texture2D(tBloom, vUv).rgb * uBloom;
  if (uRays > 0.001) col += texture2D(tRays, vUv).rgb * uRays;

  // Thin streaks racing outwards near the screen edge at very high speed.
  if (uStreaks > 0.002) {
    float cells = 110.0;
    float a = (atan(ca.y, ca.x) / 6.2831853 + 0.5) * cells;
    float id = floor(a);
    float f = abs(fract(a) - 0.5);
    float rnd = hash11(id + 1.0);
    float rnd2 = hash11(id + 71.0);
    float head = mix(0.35, 1.35, fract(rnd2 + uTime * (1.4 + rnd * 2.2)));
    float len = 0.1 + 0.16 * rnd;
    float seg = smoothstep(head - len, head, r) * smoothstep(head + 0.03, head, r);
    float line = smoothstep(0.5, 0.0, f * (5.0 + 12.0 * rnd2));
    float on = step(0.7, rnd);
    col += vec3(1.0, 0.93, 0.84) * (on * seg * line * uStreaks * smoothstep(0.42, 1.0, r));
  }

  col *= 1.0 - uLens.w * (1.0 + 0.3 * uBoost) * smoothstep(0.28, 1.12, r);

  #if TONE_MAPPER == 1
    col = ACESFilmicToneMapping(col);
  #elif TONE_MAPPER == 2
    col = AgXToneMapping(col);
  #else
    col = clamp(col * toneMappingExposure, 0.0, 1.0);
  #endif

  // Grade in display space: soft S-curve, cool shadows / warm highlights, a touch of saturation.
  vec3 g = sRGBTransferOETF(vec4(clamp(col, 0.0, 1.0), 1.0)).rgb;
  float l = dot(g, vec3(0.299, 0.587, 0.114));
  g = mix(g, g * g * (3.0 - 2.0 * g), uGrade.x);
  float sh = (1.0 - l) * (1.0 - l);
  g += (uShadowTint - 0.5) * (sh * uGrade.y);
  g *= mix(vec3(1.0), uHighTint * 2.0, l * l * uGrade.y);
  l = dot(g, vec3(0.299, 0.587, 0.114));
  g = mix(vec3(l), g, uGrade.z);
  g = mix(g, vec3(l) * vec3(1.05, 0.55, 0.42), uHurt.x * smoothstep(0.25, 1.05, r)); // badly hurt
  g = mix(g, vec3(l * 0.34, l * 1.04 + 0.03, l * 1.02 + 0.06), uHurt.y * 0.50 * (0.35 + 0.65 * smoothstep(0.1, 0.9, r))); // fury

  // Animated grain (stronger in the shadows) plus triangular dither against sky banding.
  vec2 gp = gl_FragCoord.xy + vec2(fract(uTime * 7.13) * 911.0, fract(uTime * 3.71) * 577.0);
  float n1 = hash12(gp);
  float n2 = hash12(gp + 19.19);
  g += (n1 - 0.5) * uGrade.w * (1.0 - 0.55 * l);
  g += (n1 + n2 - 1.0) / 255.0;

  gl_FragColor = vec4(clamp(g, 0.0, 1.0), 1.0);
}`;

function makeTarget(samples, depth) {
  const rt = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
    depthBuffer: depth,
    stencilBuffer: false,
    resolveDepthBuffer: false,
    samples,
  });
  return rt;
}

function passMaterial(fragmentShader, uniforms, extra) {
  return new ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    toneMapped: false,
    fog: false,
    ...extra,
  });
}

export class PostChain {
  /**
   * @param {import('three').WebGLRenderer} renderer
   * @param {{ samples?: number, toneMapping?: number }} [opts]
   */
  constructor(renderer, opts = {}) {
    this.renderer = renderer;

    // Look tunables (all safe to change at runtime).
    this.bloomStrength = 0.62;
    this.bloomThreshold = 1.0; // in exposed scene-linear units: 1.0 ≈ display white before tone mapping
    this.bloomKnee = 0.45;
    this.bloomSpread = 0.82; // weight of each wider mip relative to the previous one
    this.bloomClamp = 80; // fire-fly guard
    this.radialBlur = 0.085; // max zoom-blur extent as a fraction of the radius, at speed 1
    this.chroma = 0.0035; // edge chromatic aberration at rest
    this.chromaBoost = 0.02; // extra while boosting
    this.vignette = 0.26;
    this.contrast = 0.16;
    this.splitTone = 0.085;
    this.saturation = 1.07;
    this.grain = 0.035;
    this.streaks = 0.3;
    this.shadowTint = new Color(0.44, 0.47, 0.62);
    this.highTint = new Color(0.535, 0.5, 0.455);
    /** Focus of the radial blur in UV space (0..1). */
    this.center = new Vector2(0.5, 0.52);

    const maxSamples = renderer.capabilities.maxSamples || 0;
    this.samples = Math.max(0, Math.min(opts.samples ?? 4, maxSamples));
    this.sceneTarget = makeTarget(this.samples, true);
    this.sceneTarget.texture.name = 'fx.scene';
    this.mips = [];
    for (let i = 0; i < MAX_MIPS; i++) {
      const rt = makeTarget(0, false);
      rt.texture.name = 'fx.bloom' + i;
      this.mips.push(rt);
    }
    this.mipCount = 1; this.rays = 0; this.hurt = 0; this.fury = 0; this.sun = new Vector2(0.5, 0.5); this.rayT = makeTarget(0, false);
    this._rays = passMaterial(RAY_FRAG, { tSrc: { value: null }, uSun: { value: this.sun } });

    this._width = 1;
    this._height = 1;
    this._size = new Vector2();

    const tri = new BufferGeometry();
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    tri.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this._quad = new Mesh(tri, null);
    this._quad.frustumCulled = false;
    this._camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this._prefilter = passMaterial(
      DOWN_FRAG,
      {
        tSrc: { value: null },
        uTexel: { value: new Vector2() },
        uCurve: { value: new Vector3() },
        uExposure: { value: 1 },
      },
      { defines: { PREFILTER: 1 } },
    );
    this._down = passMaterial(DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new Vector2() } });
    this._up = passMaterial(
      UP_FRAG,
      { tSrc: { value: null }, uTexel: { value: new Vector2() }, uWeight: { value: 1 } },
      {
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        blendSrcAlpha: OneFactor,
        blendDstAlpha: OneFactor,
        transparent: true,
      },
    );
    this._final = passMaterial(
      FINAL_FRAG,
      {
        tScene: { value: this.sceneTarget.texture },
        tBloom: { value: this.mips[0].texture },
        toneMappingExposure: { value: 1 },
        uCenter: { value: this.center },
        uAspect: { value: 1 }, uRes: { value: new Vector2(1, 1) },
        uTime: { value: 0 },
        uSpeed: { value: 0 },
        uBoost: { value: 0 },
        uBloom: { value: 0 },
        uLens: { value: new Float32Array(4) },
        uGrade: { value: new Float32Array(4) },
        uShadowTint: { value: this.shadowTint },
        uHighTint: { value: this.highTint },
        uStreaks: { value: 0 }, tRays: { value: this.rayT.texture }, uRays: { value: 0 }, uHurt: { value: new Vector3() },
      },
      { defines: { TONE_MAPPER: 1 } },
    );

    renderer.outputColorSpace = SRGBColorSpace;
    this.setToneMapping(opts.toneMapping ?? ACESFilmicToneMapping);
  }

  /** ACESFilmicToneMapping or AgXToneMapping (anything else = plain exposure clamp). */
  setToneMapping(mode) {
    this.renderer.toneMapping = mode;
    const id = mode === ACESFilmicToneMapping ? 1 : mode === AgXToneMapping ? 2 : 0;
    if (this._final.defines.TONE_MAPPER !== id) {
      this._final.defines.TONE_MAPPER = id;
      this._final.needsUpdate = true;
    }
  }

  /** MSAA sample count of the scene target (0 = off). Clamped to what the GPU supports. */
  setSamples(samples) {
    const max = this.renderer.capabilities.maxSamples || 0;
    samples = Math.max(0, Math.min(samples | 0, max));
    if (samples === this.samples) return;
    this.samples = samples;
    this.sceneTarget.samples = samples;
    this.sceneTarget.dispose(); // re-allocated with the new sample count on next use
  }

  /** Sizes are in device pixels (drawing-buffer size). */
  setSize(width, height) {
    width = Math.max(1, Math.floor(width));
    height = Math.max(1, Math.floor(height));
    if (width === this._width && height === this._height) return;
    this._width = width;
    this._height = height;
    this.sceneTarget.setSize(width, height);
    let w = Math.max(1, width >> 1);
    let h = Math.max(1, height >> 1);
    this.mipCount = 0; this.rayT.setSize(Math.max(1, width >> 2), Math.max(1, height >> 2));
    for (let i = 0; i < MAX_MIPS; i++) {
      this.mips[i].setSize(w, h);
      this.mipCount++;
      if (Math.min(w, h) <= 10) break;
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
    }
  }

  _pass(material, target) {
    this._quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this._quad, this._camera);
  }

  /**
   * @param {import('three').Scene} scene
   * @param {import('three').Camera} camera
   * @param {number} time seconds, drives grain / streak animation
   * @param {number} speed 0..1
   * @param {number} boost 0..1
   */
  render(scene, camera, time, speed, boost) {
    const renderer = this.renderer;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const exposure = renderer.toneMappingExposure;

    // 1. Scene into the multisampled HDR target (materials write scene-linear, untonemapped).
    renderer.autoClear = true;
    renderer.setRenderTarget(this.sceneTarget);
    renderer.render(scene, camera);

    // 2. Bloom: thresholded downsample chain, then additive tent upsamples back to mip 0.
    renderer.autoClear = false;
    const mips = this.mips;
    const n = this.mipCount;
    const bloomOn = this.bloomStrength > 0;
    let u;
    let norm = 1;
    if (bloomOn) {
      u = this._prefilter.uniforms;
      u.tSrc.value = this.sceneTarget.texture;
      u.uTexel.value.set(1 / this._width, 1 / this._height);
      u.uCurve.value.set(this.bloomThreshold, this.bloomKnee, this.bloomClamp);
      u.uExposure.value = exposure;
      this._pass(this._prefilter, mips[0]);

      u = this._down.uniforms;
      for (let i = 1; i < n; i++) {
        u.tSrc.value = mips[i - 1].texture;
        u.uTexel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height);
        this._pass(this._down, mips[i]);
      }
      if (this.rays > 0.001) { this._rays.uniforms.tSrc.value = mips[2].texture; this._pass(this._rays, this.rayT); }
      u = this._up.uniforms;
      u.uWeight.value = this.bloomSpread;
      for (let i = n - 1; i > 0; i--) {
        u.tSrc.value = mips[i].texture;
        u.uTexel.value.set(1 / mips[i].width, 1 / mips[i].height);
        this._pass(this._up, mips[i - 1]);
        norm = 1 + norm * this.bloomSpread;
      }
    }

    // 3. Final composite to the screen.
    u = this._final.uniforms;
    u.toneMappingExposure.value = exposure;
    u.uAspect.value = this._width / this._height; u.uRes.value.set(this._width, this._height);
    u.uTime.value = time % 3600;
    u.uSpeed.value = speed;
    u.uBoost.value = boost;
    u.uBloom.value = bloomOn ? this.bloomStrength / norm : 0;
    u.uRays.value = bloomOn ? this.rays : 0; u.uHurt.value.set(this.hurt, this.fury, 0);
    const lens = u.uLens.value;
    lens[0] = this.radialBlur;
    lens[1] = this.chroma;
    lens[2] = this.chromaBoost;
    lens[3] = this.vignette;
    const grade = u.uGrade.value;
    grade[0] = this.contrast;
    grade[1] = this.splitTone;
    grade[2] = this.saturation;
    grade[3] = this.grain;
    const s = speed > 0.62 ? (speed - 0.62) / 0.38 : 0;
    u.uStreaks.value = this.streaks * (s * s + 0.5 * boost * speed);
    this._pass(this._final, null);

    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
  }

  dispose() {
    this.sceneTarget.dispose();
    for (const rt of this.mips) rt.dispose();
    this._prefilter.dispose();
    this._down.dispose();
    this._up.dispose();
    this._final.dispose();
    this._quad.geometry.dispose();
  }
}
