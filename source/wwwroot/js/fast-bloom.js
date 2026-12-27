// FastBloomPass — a lightweight HDR bloom designed for integrated GPUs and flat frame times.
// UnrealBloomPass runs ~11 full/multi-mip blur passes (~12-15 ms on an Iris Xe at 1440x900).
// This pass does 3 quarter-resolution draw calls in total:
//   1) soft-knee bright extraction + 4-tap downsample
//   2) single-pass 13-tap 2D Gaussian blur (tight + wide lobe)
//   3) composite: scene + (bloom * 0.75 + bright * 0.25) * strength
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG_THRESHOLD = /* glsl */`
uniform sampler2D tDiffuse;
uniform vec2 texel;
uniform float threshold;
uniform float knee;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tDiffuse, vUv + texel * vec2(-1.0, -1.0)).rgb;
  c += texture2D(tDiffuse, vUv + texel * vec2(1.0, -1.0)).rgb;
  c += texture2D(tDiffuse, vUv + texel * vec2(-1.0, 1.0)).rgb;
  c += texture2D(tDiffuse, vUv + texel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-5);
  float contrib = max(soft, br - threshold) / max(br, 1e-4);
  c = min(c, vec3(24.0)) * max(contrib, 0.0);
  gl_FragColor = vec4(c, 1.0);
}`;

const FRAG_BLUR2D = /* glsl */`
uniform sampler2D tDiffuse;
uniform vec2 px;      // 1 / quarter-res size
uniform float spread;
varying vec2 vUv;
void main() {
  vec2 a = px * (1.5 * spread);
  vec2 b = px * (3.5 * spread);
  vec3 c = texture2D(tDiffuse, vUv).rgb * 0.16;
  c += (texture2D(tDiffuse, vUv + vec2(a.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(a.x, 0.0)).rgb
      + texture2D(tDiffuse, vUv + vec2(0.0, a.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, a.y)).rgb) * 0.10;
  vec2 d = vec2(a.x, a.y);
  c += (texture2D(tDiffuse, vUv + d).rgb + texture2D(tDiffuse, vUv - d).rgb
      + texture2D(tDiffuse, vUv + vec2(d.x, -d.y)).rgb + texture2D(tDiffuse, vUv + vec2(-d.x, d.y)).rgb) * 0.06;
  c += (texture2D(tDiffuse, vUv + vec2(b.x, 0.0)).rgb + texture2D(tDiffuse, vUv - vec2(b.x, 0.0)).rgb
      + texture2D(tDiffuse, vUv + vec2(0.0, b.y)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, b.y)).rgb) * 0.045;
  gl_FragColor = vec4(c, 1.0);
}`;

const FRAG_COMPOSITE = /* glsl */`
uniform sampler2D tDiffuse;
uniform sampler2D tBloom;
uniform sampler2D tBright;
uniform float strength;
varying vec2 vUv;
void main() {
  vec3 base = texture2D(tDiffuse, vUv).rgb;
  vec3 glow = texture2D(tBloom, vUv).rgb * 1.35 + texture2D(tBright, vUv).rgb * 0.20;
  gl_FragColor = vec4(base + glow * strength, 1.0);
}`;

function makeRT(w, h) {
  return new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), {
    type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
  });
}

export class FastBloomPass extends Pass {
  constructor(width, height, strength = 0.56, radius = 0.90, threshold = 1.18, downscale = 0.25) {
    super();
    this.strength = strength;
    this.radius = radius;
    this.threshold = threshold;
    this.downscale = Math.max(0.25, Math.min(0.5, downscale || 0.25));
    this.knee = 0.22;
    this.needsSwap = true;

    const common = { depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false };
    this.matThreshold = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null }, texel: { value: new THREE.Vector2() },
        threshold: { value: threshold }, knee: { value: this.knee },
      },
      vertexShader: VERT, fragmentShader: FRAG_THRESHOLD, ...common,
    });
    this.matBlur = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, px: { value: new THREE.Vector2() }, spread: { value: radius } },
      vertexShader: VERT, fragmentShader: FRAG_BLUR2D, ...common,
    });
    this.matComposite = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, tBloom: { value: null }, tBright: { value: null }, strength: { value: strength } },
      vertexShader: VERT, fragmentShader: FRAG_COMPOSITE, ...common,
    });
    this.fsq = new FullScreenQuad(this.matThreshold);
    this._oldColor = new THREE.Color();
    this._w = 0; this._h = 0;
    this.setSize(width, height);
  }

  setSize(width, height) {
    width = Math.max(2, Math.floor(width)); height = Math.max(2, Math.floor(height));
    if (width === this._w && height === this._h) return;
    this._w = width; this._h = height;
    this._disposeRT();
    const scale = this.downscale || 0.25;
    const qw = Math.max(2, Math.round(width * scale)), qh = Math.max(2, Math.round(height * scale));
    this._qw = qw; this._qh = qh;
    this.rtBright = makeRT(qw, qh);
    this.rtBloom = makeRT(qw, qh);
  }

  _disposeRT() {
    for (const k of ['rtBright', 'rtBloom']) {
      if (this[k]) { this[k].dispose(); this[k] = null; }
    }
  }

  render(renderer, writeBuffer, readBuffer) {
    const w = Math.max(2, readBuffer.width), h = Math.max(2, readBuffer.height);
    if (w !== this._w || h !== this._h) this.setSize(w, h);
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.getClearColor(this._oldColor);
    const oldAlpha = renderer.getClearAlpha();

    // 1) bright extraction + downsample -> quarter-res
    let m = this.matThreshold; this.fsq.material = m;
    m.uniforms.tDiffuse.value = readBuffer.texture;
    m.uniforms.texel.value.set(0.5 / w, 0.5 / h);
    m.uniforms.threshold.value = this.threshold;
    m.uniforms.knee.value = this.knee;
    renderer.setRenderTarget(this.rtBright); this.fsq.render(renderer);

    // 2) single-pass 13-tap 2D Gaussian blur
    m = this.matBlur; this.fsq.material = m;
    m.uniforms.tDiffuse.value = this.rtBright.texture;
    m.uniforms.px.value.set(1 / this._qw, 1 / this._qh);
    m.uniforms.spread.value = this.radius;
    renderer.setRenderTarget(this.rtBloom); this.fsq.render(renderer);

    // 3) composite scene + bloom
    m = this.matComposite; this.fsq.material = m;
    m.uniforms.tDiffuse.value = readBuffer.texture;
    m.uniforms.tBloom.value = this.rtBloom.texture;
    m.uniforms.tBright.value = this.rtBright.texture;
    m.uniforms.strength.value = this.strength;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsq.render(renderer);

    renderer.autoClear = oldAutoClear;
    renderer.setClearColor(this._oldColor, oldAlpha);
  }

  dispose() {
    this._disposeRT();
    this.matThreshold.dispose(); this.matBlur.dispose(); this.matComposite.dispose();
    if (this.fsq) this.fsq.dispose();
  }
}