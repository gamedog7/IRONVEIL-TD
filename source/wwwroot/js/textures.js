// Procedural cinematic-grade textures. PBR surface maps (albedo / normal / roughness) and the dusk sky are
// synthesized on the GPU with GLSL at boot into up-to-4096px render targets — zero external assets, zero payload.
// Resolution follows the GPU class / quality preset (4K on discrete GPUs & ultra/high, 2K on integrated, 1K low tier).
// Small FX sprites (glow / smoke / fireball / scorch / ring / muzzle / spark) are runtime canvases.
import * as THREE from 'three';

// ============================================================ JS noise helpers (terrain generation etc.)
function hash2(ix, iy, seed = 0) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed + 11, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function smooth(t) { return t * t * (3 - 2 * t); }

export function noiseTile(x, y, period, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = ((xi % period) + period) % period;
  const y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  const u = smooth(xf), v = smooth(yf);
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function fbmTile(u, v, basePeriod, octaves, seed = 0, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0, p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += noiseTile(u * p, v * p, p, seed + o * 19) * amp;
    norm += amp; amp *= gain; p *= 2;
  }
  return sum / norm;
}

export function noise2D(x, y, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = smooth(xf), v = smooth(yf);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function fbm2D(x, y, octaves = 4, seed = 0, gain = 0.5, lac = 2.0) {
  let sum = 0, amp = 1, norm = 0, fx = x, fy = y;
  for (let o = 0; o < octaves; o++) {
    sum += noise2D(fx, fy, seed + o * 31) * amp;
    norm += amp; amp *= gain; fx *= lac; fy *= lac;
  }
  return sum / norm;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function canvasTexture(canvas, { srgb = false, repeat = true, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.RepeatWrapping; }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================ GPU texture baker
let _r = null;          // THREE.WebGLRenderer
let _res = 2048;        // base PBR texture edge (power of two: 512 / 1024 / 2048 / 4096)
let _aniso = 8;
const _baked = [];      // keep render targets alive for the lifetime of the app

/** Decide the baked texture resolution for this machine / quality setting. */
export function resolveTextureResolution(renderer, quality = 'auto', gpuName = '') {
  let maxTex = 4096;
  try { maxTex = renderer.capabilities.maxTextureSize || 4096; } catch (e) { maxTex = 4096; }
  const name = String(gpuName || '');
  const isSoftware = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  const isIntegrated = /intel|uhd|iris|radeon(?!.*(rx|pro|vii))|vega\s*\d|mali|adreno|powervr/i.test(name);
  let want;
  if (isSoftware) want = 512;
  else if (quality === 'auto') want = isIntegrated ? 2048 : 4096;
  else if (quality === 'ultra' || quality === 'high') want = 4096;
  else if (quality === 'balanced') want = 2048;
  else want = 1024; // performance / low
  return Math.max(256, Math.min(want, maxTex));
}

export function initTextureEngine(renderer, { res = 2048, anisotropy = 8 } = {}) {
  _r = renderer; _res = res; _aniso = anisotropy;
  return _res;
}
export function getTextureResolution() { return _res; }

const BAKE_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const GLSL_COMMON = `
precision highp float;
varying vec2 vUv;
uniform vec2 uTexel;
uniform vec2 uNormalK;

vec2 hash22(vec2 p, float seed){
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33 + seed);
  return fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
}
float hash12(vec2 p, float seed){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33 + seed);
  return fract((p3.x + p3.y) * p3.z);
}
float gnoiseP(vec2 x, vec2 per, float seed){
  vec2 i = floor(x), f = fract(x);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = dot(hash22(mod(i, per), seed), f);
  float b = dot(hash22(mod(i + vec2(1.0, 0.0), per), seed), f - vec2(1.0, 0.0));
  float c = dot(hash22(mod(i + vec2(0.0, 1.0), per), seed), f - vec2(0.0, 1.0));
  float d = dot(hash22(mod(i + vec2(1.0, 1.0), per), seed), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbmP(vec2 uv, vec2 per0, float seed, int oct, float gain){
  float s = 0.0, a = 0.5, n = 0.0;
  vec2 per = per0;
  for (int i = 0; i < 8; i++){
    if (i >= oct) break;
    s += a * gnoiseP(uv * per, per, seed + float(i) * 19.7);
    n += a; a *= gain; per *= 2.0;
  }
  return 0.5 + 0.72 * s / n;
}
float fbm(vec2 uv, float per0, float seed, int oct, float gain){
  return fbmP(uv, vec2(per0), seed, oct, gain);
}
vec3 voronoiP(vec2 uv, vec2 per, float seed){
  vec2 p = uv * per;
  vec2 ip = floor(p), fp = p - ip;
  float f1 = 8.0, f2 = 8.0, id = 0.0;
  for (int y = -1; y <= 1; y++){
    for (int x = -1; x <= 1; x++){
      vec2 g = vec2(float(x), float(y));
      vec2 cell = mod(ip + g, per);
      vec2 jit = hash22(cell, seed) * 0.42 + 0.5;
      vec2 dv = g + jit - fp;
      float dist = dot(dv, dv);
      if (dist < f1) { f2 = f1; f1 = dist; id = hash12(cell, seed + 3.7); }
      else if (dist < f2) { f2 = dist; }
    }
  }
  f1 = sqrt(f1); f2 = sqrt(f2);
  return vec3(f1, f2 - f1, id);
}
vec3 voronoi(vec2 uv, float per, float seed){ return voronoiP(uv, vec2(per), seed); }
vec3 srgb(float r, float g, float b){ return pow(vec3(r, g, b), vec3(2.2)); }
// edge-order-agnostic smoothstep (GLSL leaves reversed edges undefined; our inverted falls use the same Hermite curve)
float sstep(float a, float b, float x){ float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
#define smoothstep(a, b, x) sstep(a, b, x)
`;

const MAIN_COLOR = `
void main(){ vec3 a; float h; float r; matSample(vUv, a, h, r); gl_FragColor = vec4(clamp(a, 0.0, 1.0), 1.0); }
`;
const MAIN_HR = `
void main(){ vec3 a; float h; float r; matSample(vUv, a, h, r); gl_FragColor = vec4(h, clamp(r, 0.0, 1.0), 0.0, 1.0); }
`;
const NORMAL_FROM_HR = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uHR;
uniform vec2 uTexel;
uniform vec2 uNormalK;
void main(){
  float h0 = texture2D(uHR, vUv).r;
  float hx = texture2D(uHR, vUv + vec2(uTexel.x, 0.0)).r;
  float hy = texture2D(uHR, vUv + vec2(0.0, uTexel.y)).r;
  vec3 n = normalize(vec3((h0 - hx) * uNormalK.x, (h0 - hy) * uNormalK.y, 1.0));
  gl_FragColor = vec4(n * 0.5 + 0.5, 1.0);
}
`;
const ROUGH_FROM_HR = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uHR;
void main(){
  gl_FragColor = vec4(0.0, clamp(texture2D(uHR, vUv).g, 0.0, 1.0), 0.0, 1.0);
}
`;

let _stage = null;
function ensureStage() {
  if (_stage) return _stage;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const uniforms = {
    uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
    uNormalK: { value: new THREE.Vector2(1, 1) },
    uHR: { value: null },
  };
  const mat = new THREE.ShaderMaterial({
    vertexShader: BAKE_VS, fragmentShader: 'varying vec2 vUv; void main(){ gl_FragColor = vec4(0.0); }',
    uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  _stage = { scene, cam, mat, mesh, uniforms };
  return _stage;
}

/**
 * Render one procedural pass into an off-screen render target and return its texture.
 * kind: 'color' (sRGB RGBA8), 'normal' (linear RGBA8), 'rough' (linear RG8), 'hr' (HalfFloat RGBA height+rough).
 */
function bake(kind, fragSource, { w = _res, h = _res, normalA = 0.05, clampT = false, name = '', rawFrag = false, hrTex = null } = {}) {
  if (!_r) throw new Error('texture engine not initialised');
  const st = ensureStage();
  const isColor = kind === 'color';
  const isRough = kind === 'rough';
  const isHR = kind === 'hr';
  const rt = new THREE.WebGLRenderTarget(w, h, {
    format: isRough ? THREE.RGFormat : THREE.RGBAFormat,
    type: isHR ? THREE.HalfFloatType : THREE.UnsignedByteType,
    depthBuffer: false, stencilBuffer: false,
  });
  const tex = rt.texture;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.generateMipmaps = !isHR;
  tex.minFilter = isHR ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
  tex.magFilter = isHR ? THREE.NearestFilter : THREE.LinearFilter;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.anisotropy = isHR ? 1 : (isColor ? Math.min(_aniso, 8) : Math.min(_aniso, 4));
  tex.name = name;

  st.uniforms.uTexel.value.set(1 / w, 1 / h);
  st.uniforms.uNormalK.value.set(w * normalA, h * normalA);
  st.uniforms.uHR.value = hrTex;
  st.mat.fragmentShader = rawFrag ? fragSource : (GLSL_COMMON + fragSource);
  st.mat.needsUpdate = true;

  const r = _r;
  const prevRT = r.getRenderTarget();
  const prevAutoClear = r.autoClear;
  const prevShadowEnabled = r.shadowMap.enabled;
  const prevShadowAuto = r.shadowMap.autoUpdate;
  r.shadowMap.enabled = false; r.shadowMap.autoUpdate = false;
  r.autoClear = true;
  r.setRenderTarget(rt);
  r.render(st.scene, st.cam);
  r.setRenderTarget(prevRT);
  r.autoClear = prevAutoClear;
  r.shadowMap.enabled = prevShadowEnabled; r.shadowMap.autoUpdate = prevShadowAuto;
  if (isHR) return rt;
  _baked.push(rt);
  tex.userData.rt = rt; // dev handle for inspection tools
  return tex;
}

function bakeNormalAndRough(body, { normalA = 0.05, w = _res, h = _res, name = '' } = {}) {
  const hrRT = bake('hr', body + MAIN_HR, { w, h, name: name + '.hr' });
  const normalMap = bake('normal', NORMAL_FROM_HR, { w, h, normalA, name: name + '.normal', rawFrag: true, hrTex: hrRT.texture });
  const roughnessMap = bake('rough', ROUGH_FROM_HR, { w, h, name: name + '.rough', rawFrag: true, hrTex: hrRT.texture });
  ensureStage().uniforms.uHR.value = null;
  hrRT.dispose();
  return { normalMap, roughnessMap };
}

function materialTextures(body, { normalA = 0.05, w = _res, h = _res, name = '' } = {}) {
  const map = bake('color', body + MAIN_COLOR, { w, h, name: name + '.albedo' });
  const { normalMap, roughnessMap } = bakeNormalAndRough(body, { normalA, w, h, name });
  return { map, normalMap, roughnessMap, size: _res };
}

// ============================================================ material shader bodies
// Legend: albedo colours are authored as sRGB triples via srgb(); output targets store sRGB (albedo) or linear (normal / rough).

const GROUND_BODY = `
void matSample(vec2 uv, out vec3 alb, out float h, out float rough){
  vec2 wv = vec2(fbm(uv, 7.0, 211.0, 3, 0.55), fbm(uv, 7.0, 223.0, 3, 0.55)) - 0.5;
  vec2 uvW = uv + wv * 0.024;
  float clump = fbm(uvW, 18.0, 3.1, 4, 0.56);
  float mid = fbm(uv, 6.0, 7.0, 4, 0.55);
  float fine = fbm(uv, 48.0, 13.0, 3, 0.55);

  // Crisp multi-orientation grass blade fibres (no blurry Voronoi polygon grid)
  float bladeA = gnoiseP(vec2(uvW.x * 420.0, uvW.y * 82.0), vec2(420.0, 82.0), 21.0);
  float bladeB = gnoiseP(vec2(uvW.x * 116.0, uvW.y * 460.0), vec2(116.0, 460.0), 23.0);
  float bladeC = gnoiseP(vec2((uvW.x + uvW.y) * 240.0, (uvW.x - uvW.y) * 90.0), vec2(240.0, 90.0), 29.0);
  float bladeMix = clamp(0.5 + 0.5 * (bladeA * 0.55 + bladeB * 0.45 + bladeC * 0.35), 0.0, 1.0);
  float tuft = smoothstep(0.32, 0.72, clump) * (0.55 + 0.45 * smoothstep(0.30, 0.68, mid));

  float macro = fbm(uv, 3.0, 7.0, 5, 0.52);
  float macro2 = fbm(uv, 2.0, 131.0, 4, 0.55);
  float dryRaw = fbm(uv, 4.0, 77.0, 4, 0.55) + (fine - 0.5) * 0.16;
  float dryM = smoothstep(0.52, 0.68, dryRaw) * smoothstep(0.35, 0.64, macro2);
  float strawRaw = fbm(uv, 14.0, 97.0, 4, 0.55);
  float mossM = smoothstep(0.58, 0.74, fbm(uv, 7.0, 41.0, 4, 0.55)) * smoothstep(0.60, 0.35, macro2);
  float dirtRaw = fbm(uv, 6.0, 131.0, 4, 0.56) + (fine - 0.5) * 0.24;
  float dirtM = smoothstep(0.64, 0.74, dirtRaw) * smoothstep(0.45, 0.70, fbm(uv, 2.0, 177.0, 3, 0.50));
  float grit = fbm(uv, 220.0, 149.0, 3, 0.55);

  // Small crisp angular gravel stones (tight scale, faceted edge, never polka dots)
  vec3 peb = voronoi(uv + wv * 0.008, 48.0, 55.0);
  float pedSel = step(0.89, peb.z);
  float ped = smoothstep(0.20, 0.09, peb.x) * smoothstep(0.02, 0.09, peb.y) * pedSel;
  float pedHalo = smoothstep(0.32, 0.20, peb.x) * (1.0 - ped) * pedSel;

  vec3 cDeep = srgb(0.115, 0.160, 0.080);
  vec3 cMid = srgb(0.235, 0.295, 0.155);
  vec3 cLush = srgb(0.345, 0.405, 0.205);
  vec3 cDry = srgb(0.500, 0.435, 0.255);
  vec3 cStraw = srgb(0.625, 0.535, 0.325);
  vec3 cMoss = srgb(0.175, 0.255, 0.130);
  vec3 cDirt = srgb(0.335, 0.260, 0.175);
  vec3 cStone = srgb(0.43, 0.41, 0.37);

  vec3 col = mix(cDeep, cMid, smoothstep(0.28, 0.68, macro));
  col = mix(col, cLush, tuft * 0.56 * (0.55 + 0.45 * mid));
  col *= 0.78 + 0.46 * bladeMix;
  col = mix(col, mix(cDry, cStraw, smoothstep(0.35, 0.75, strawRaw)), dryM * 0.78);
  col = mix(col, cMoss, mossM * 0.70);
  col = mix(col, cDirt * (0.76 + 0.48 * grit), dirtM * 0.86);

  vec3 pedCol = cStone * (0.68 + 0.55 * fract(peb.z * 7.31));
  pedCol *= 0.80 + 0.28 * smoothstep(0.20, 0.04, peb.x);
  col = mix(col, pedCol, ped);
  col *= 1.0 - 0.26 * pedHalo;

  vec3 flCell = voronoi(uv, 36.0, 91.0);
  float fl = step(0.968, flCell.z) * smoothstep(0.085, 0.035, flCell.x);
  vec3 flCol = mix(srgb(0.90, 0.88, 0.78), srgb(0.92, 0.78, 0.30), step(0.5, fract(flCell.z * 37.0)));
  col = mix(col, flCol, fl * 0.85);

  col *= 0.90 + 0.20 * fbm(uv, 300.0, 9.0, 2, 0.52);
  alb = col;

  h = 0.30 + 0.24 * mid + 0.14 * tuft + 0.12 * fine + 0.14 * bladeMix + 0.06 * grit + ped * 0.22 + pedHalo * 0.02;

  float r = 0.84 + (fine - 0.5) * 0.16 + (bladeMix - 0.5) * 0.10;
  r -= mossM * 0.26;
  r -= smoothstep(0.55, 0.80, macro2) * 0.10;
  r = mix(r, 0.58, ped);
  r = mix(r, 0.94, dirtM * 0.9);
  r = mix(r, 0.80, dryM * 0.5);
  rough = clamp(r, 0.30, 0.98);
}
`;

const ASPHALT_BODY = `
void matSample(vec2 uv, out vec3 alb, out float h, out float rough){
  float u = uv.x;
  float v = uv.y;
  float aaU = uTexel.x * 1.6;
  float aaV = uTexel.y * 1.6;

  float pBase = fbm(uv, 3.0, 51.0, 5, 0.55);
  vec3 ag = voronoiP(uv, vec2(384.0, 532.0), 7.0);       // coarse aggregate (~13 mm)
  vec3 ag2 = voronoiP(uv, vec2(820.0, 1136.0), 19.0);    // fine aggregate (~6 mm)
  vec3 cr1 = voronoiP(uv, vec2(26.0, 36.0), 47.0);       // alligator crack cells
  vec3 cr2 = voronoiP(uv, vec2(11.0, 15.0), 67.0);
  vec3 gr = voronoiP(uv, vec2(430.0, 596.0), 161.0);     // spilled gravel

  float coarseM = smoothstep(0.045, 0.16, ag.y) * smoothstep(0.64, 0.30, ag.x);
  float coarseTone = fract(ag.z * 13.7);
  float fineM = smoothstep(0.05, 0.17, ag2.y);
  float fineTone = fract(ag2.z * 7.9);

  float t1 = (u - 0.285) / 0.058;
  float t2 = (u - 0.715) / 0.058;
  float track = clamp(exp(-t1 * t1) + exp(-t2 * t2), 0.0, 1.0);
  float streak = fbmP(uv, vec2(46.0, 5.0), 83.0, 4, 0.55);

  float zone = smoothstep(0.58, 0.72, fbm(uv, 2.0, 61.0, 4, 0.55));
  zone += 0.40 * (smoothstep(0.17, 0.02, u) + smoothstep(0.83, 0.98, u));
  float crackNet = smoothstep(0.050, 0.006, cr1.y) * smoothstep(0.30, 0.62, zone);
  float crackNet2 = smoothstep(0.042, 0.005, cr2.y) * smoothstep(0.42, 0.70, zone);
  float crack = clamp(crackNet + crackNet2 * 0.8, 0.0, 1.0);

  float w1 = fbmP(uv, vec2(2.0, 2.0), 131.0, 4, 0.55) - 0.5;
  float w2 = fbmP(uv, vec2(7.0, 2.0), 133.0, 3, 0.50) - 0.5;
  float cx = 0.385 + w1 * 0.34 + w2 * 0.07;
  float seg = smoothstep(0.42, 0.60, fbmP(uv, vec2(2.0, 2.0), 137.0, 3, 0.50));
  float dLine = abs(u - cx);
  float lcrack = (1.0 - smoothstep(0.0036 - aaU, 0.0036 + aaU, dLine)) * seg;
  float sealSeg = smoothstep(0.55, 0.68, fbmP(uv, vec2(2.0, 2.0), 139.0, 3, 0.50));
  float tarW = 0.012 + 0.005 * (fbmP(uv, vec2(40.0, 7.0), 141.0, 3, 0.50) - 0.5);
  float tar = (1.0 - smoothstep(tarW - aaU, tarW + aaU, dLine)) * sealSeg;

  float dv = fract(v);
  float dashV = smoothstep(0.065 - aaV, 0.065 + aaV, dv) * (1.0 - smoothstep(0.445 - aaV, 0.445 + aaV, dv));
  float centerW = 1.0 - smoothstep(0.0125 - aaU, 0.0125 + aaU, abs(u - 0.5));
  float edgeW = 1.0 - smoothstep(0.0105 - aaU, 0.0105 + aaU, abs(u - 0.048));
  edgeW += 1.0 - smoothstep(0.0105 - aaU, 0.0105 + aaU, abs(u - 0.952));
  float wear = fbm(uv, 96.0, 43.0, 4, 0.55);
  float wear2 = fbmP(uv, vec2(8.0, 11.0), 49.0, 3, 0.55);
  float wearM = wear * 0.55 + wear2 * 0.55;
  float cPaint = clamp(centerW * dashV * smoothstep(0.28, 0.52, wearM), 0.0, 1.0);
  float ePaint = clamp(edgeW, 0.0, 1.0) * (1.0 - smoothstep(0.44, 0.60, wearM));

  float edge = clamp(smoothstep(0.11, 0.0, u) + smoothstep(0.89, 1.0, u), 0.0, 1.0);
  float dustN = fbmP(uv, vec2(24.0, 30.0), 151.0, 4, 0.60);
  float dustM = smoothstep(0.12, 0.85, edge * (0.50 + 0.95 * dustN));
  float gravel = smoothstep(0.30, 0.13, gr.x) * step(0.80, gr.z) * smoothstep(0.30, 0.85, edge + 0.35 * (dustN - 0.5));

  float oilRaw = fbmP(uv, vec2(4.0, 5.0), 171.0, 4, 0.58);
  float o1 = (u - 0.30) / 0.10;
  float o2 = (u - 0.70) / 0.10;
  float oilLane = clamp(exp(-o1 * o1) + exp(-o2 * o2), 0.0, 1.0);
  float oil = smoothstep(0.64, 0.80, oilRaw) * oilLane;

  vec3 binderDark = srgb(0.105, 0.110, 0.120);
  vec3 binderOx = srgb(0.215, 0.215, 0.222);
  vec3 basalt = srgb(0.115, 0.120, 0.130);
  vec3 granite = srgb(0.365, 0.355, 0.335);
  vec3 col = mix(binderDark, binderOx, smoothstep(0.32, 0.66, pBase));
  vec3 stoneCol = mix(basalt, granite, smoothstep(0.52, 0.92, coarseTone));
  col = mix(col, stoneCol, coarseM * 0.86);
  col *= 0.90 + 0.20 * fineTone * fineM;
  col = mix(col, col * vec3(0.84, 0.86, 0.90), track * 0.60);
  col = mix(col, mix(binderDark, binderOx, 0.45) * 0.92, track * 0.30 * (1.0 - coarseM));

  vec3 crackCol = srgb(0.030, 0.030, 0.035);
  col = mix(col, crackCol, crack * 0.88);
  col = mix(col, crackCol, lcrack * 0.90);
  col = mix(col, srgb(0.74, 0.60, 0.31), cPaint * 0.92);
  col = mix(col, srgb(0.68, 0.67, 0.62), ePaint * 0.82);
  col = mix(col, crackCol, clamp(crackNet * 0.7 + lcrack, 0.0, 1.0) * (cPaint + ePaint) * 0.8);
  col = mix(col, srgb(0.045, 0.045, 0.050), tar * 0.92);
  col = mix(col, srgb(0.055, 0.055, 0.065), oil * 0.55);
  vec3 dustCol = srgb(0.42, 0.37, 0.30) * (0.80 + 0.40 * dustN);
  col = mix(col, dustCol, dustM * 0.72);
  vec3 gravelCol = srgb(0.40, 0.37, 0.32) * (0.72 + 0.55 * fract(gr.z * 9.1));
  col = mix(col, gravelCol, gravel * 0.9);
  col *= 0.93 + 0.14 * fbmP(uv, vec2(300.0, 400.0), 9.0, 2, 0.50);
  alb = col;

  float rut = -0.05 * track;
  h = 0.30 + 0.22 * pBase
    + 0.30 * coarseM * (0.55 + 0.45 * coarseTone)
    + 0.10 * fineM * (fineTone - 0.35)
    + rut - 0.42 * crack - 0.55 * lcrack
    + 0.05 * (cPaint + ePaint)
    - 0.10 * tar + 0.10 * gravel + 0.05 * dustM;

  float r = 0.86 + (pBase - 0.5) * 0.10 + (fract(cr1.z * 3.1) - 0.5) * 0.04;
  r = mix(r, 0.92, coarseM * 0.35);
  r = mix(r, 0.56, track * (0.55 + 0.35 * smoothstep(0.30, 0.68, streak)));
  r = mix(r, 0.95, crack * 0.9);
  r = mix(r, 0.95, lcrack);
  r = mix(r, 0.50, clamp(cPaint + ePaint, 0.0, 1.0) * 0.8);
  r = mix(r, 0.26, tar);
  r = mix(r, 0.36, oil * 0.85);
  r = mix(r, 0.96, dustM * 0.85);
  r = mix(r, 0.72, gravel * 0.7);
  rough = clamp(r, 0.18, 0.98);
}
`;

const CONCRETE_BODY = `
void matSample(vec2 uv, out vec3 alb, out float h, out float rough){
  float u = uv.x;
  float v = uv.y;
  float aaU = uTexel.x * 3.0;
  float aaV = uTexel.y * 3.0;

  // Architectural precast formwork panels: 4 horizontal courses + 2 vertical expansion joints
  float bu = u * 2.0;
  float bv = v * 4.0;
  float uf = fract(bu);
  float bf = fract(bv);
  float seamH = 1.0 - smoothstep(0.0, 0.018 + aaV, min(bf, 1.0 - bf));
  float seamV = 1.0 - smoothstep(0.0, 0.014 + aaU, min(uf, 1.0 - uf));
  float seam = clamp(seamH + seamV * 0.92, 0.0, 1.0);
  float bevelH = smoothstep(0.048, 0.018, min(bf, 1.0 - bf)) * (1.0 - seamH);
  float bevelV = smoothstep(0.036, 0.014, min(uf, 1.0 - uf)) * (1.0 - seamV);
  float bevel = clamp(bevelH + bevelV * 0.85, 0.0, 1.0);
  float boardId = floor(bv) * 3.0 + floor(bu);
  float bHue = hash12(vec2(boardId, 3.0), 11.0);

  float grain = fbmP(uv, vec2(28.0, 240.0), 29.0, 3, 0.55);
  float grain2 = fbmP(uv, vec2(72.0, 440.0), 31.0, 2, 0.50);
  float n1 = fbm(uv, 4.0, 15.0, 5, 0.55);
  float n2 = fbm(uv, 18.0, 39.0, 4, 0.55);
  float fine = fbm(uv, 180.0, 63.0, 3, 0.55);
  float micro = fbm(uv, 360.0, 67.0, 2, 0.52);

  vec3 po = voronoi(uv, 185.0, 71.0);
  float pore = smoothstep(0.18, 0.05, po.x) * step(0.72, po.z);

  vec2 hd = vec2((fract(u * 2.0) - 0.5) * 0.50, (fract(v * 4.0) - 0.5) * 0.25);
  float hr = length(hd);
  float hole = 1.0 - smoothstep(0.0085, 0.0110, hr);
  float holeRim = smoothstep(0.017, 0.0110, hr) * (1.0 - hole);

  float streakN = fbmP(uv, vec2(54.0, 3.0), 83.0, 4, 0.55);
  float streakMask = smoothstep(0.54, 0.68, fbmP(uv, vec2(3.0, 2.0), 87.0, 4, 0.52)) * smoothstep(0.40, 0.72, streakN);
  float chalk = smoothstep(0.58, 0.76, fbm(uv, 5.0, 97.0, 4, 0.55));
  float chip = smoothstep(0.67, 0.75, fbm(uv, 11.0, 111.0, 4, 0.58));

  vec3 col = mix(srgb(0.545, 0.530, 0.495), srgb(0.655, 0.640, 0.600), n1);
  col *= 0.90 + 0.18 * bHue;
  col *= 0.88 + 0.22 * n2 + 0.14 * (fine - 0.5);
  col *= 0.88 + 0.24 * grain * 0.65 + 0.14 * grain2;
  col *= 1.0 + 0.08 * bevel;
  col *= 1.0 - 0.68 * seam * (0.6 + 0.4 * n2);
  col *= 1.0 - 0.28 * pore;
  col = mix(col, srgb(0.14, 0.13, 0.12), hole * 0.88);
  col = mix(col, srgb(0.35, 0.23, 0.16), holeRim * 0.42);
  col = mix(col, srgb(0.76, 0.75, 0.71), chalk * 0.40);
  col = mix(col, col * vec3(0.66, 0.67, 0.69), streakMask * 0.74);
  col = mix(col, col * 0.76, chip * 0.58);
  col *= 0.91 + 0.18 * micro;
  alb = col;

  h = 0.55 + 0.18 * n1 + 0.08 * n2 + 0.07 * grain + 0.04 * grain2 + 0.04 * micro
    - 0.48 * seam - 0.06 * bevel - 0.34 * hole - 0.12 * pore - 0.12 * chip + 0.05 * holeRim;

  float r = 0.86 + (n2 - 0.5) * 0.12 + (micro - 0.5) * 0.06;
  r = mix(r, 0.96, seam * 0.85);
  r = mix(r, 0.94, chalk * 0.6);
  r = mix(r, 0.60, streakMask * 0.7);
  r = mix(r, 0.95, pore * 0.8);
  r = mix(r, 0.56, hole);
  rough = clamp(r, 0.28, 0.98);
}
`;

const METAL_BODY = `
void matSample(vec2 uv, out vec3 alb, out float h, out float rough){
  float brush = fbmP(uv, vec2(22.0, 380.0), 13.0, 3, 0.55);
  float brush2 = fbmP(uv, vec2(56.0, 760.0), 17.0, 2, 0.50);
  float grain = fbm(uv, 240.0, 19.0, 2, 0.52);
  float scH = (1.0 - smoothstep(0.0, 0.042, abs(gnoiseP(uv * vec2(24.0, 640.0), vec2(24.0, 640.0), 31.0)))) * smoothstep(0.42, 0.74, fbm(uv, 6.0, 33.0, 3, 0.55));
  float scH2 = (1.0 - smoothstep(0.0, 0.032, abs(gnoiseP(uv * vec2(10.0, 200.0) + 0.37, vec2(10.0, 200.0), 37.0)))) * smoothstep(0.48, 0.78, fbm(uv, 4.0, 41.0, 3, 0.55));
  float scV = (1.0 - smoothstep(0.0, 0.032, abs(gnoiseP(uv * vec2(170.0, 8.0), vec2(170.0, 8.0), 43.0)))) * smoothstep(0.52, 0.82, fbm(uv, 5.0, 47.0, 3, 0.55)) * 0.65;

  vec3 pit = voronoi(uv, 64.0, 53.0);
  float pM = smoothstep(0.24, 0.07, pit.x) * step(0.80, pit.z);
  float dents = fbm(uv, 8.0, 57.0, 4, 0.55);
  float wearP = fbm(uv, 3.0, 59.0, 4, 0.55);
  float scratch = clamp(scH + scH2 + scV, 0.0, 1.0);

  alb = vec3(0.0);
  h = 0.5 + 0.64 * (brush - 0.5) + 0.24 * (brush2 - 0.5) + 0.14 * (grain - 0.5) + 0.20 * (dents - 0.5)
    - 0.28 * scratch - 0.34 * pM;
  rough = clamp(0.42 + (brush - 0.5) * 0.18 + (brush2 - 0.5) * 0.10 + (wearP - 0.5) * 0.18 - 0.22 * scratch + 0.22 * pM, 0.16, 0.84);
}
`;

const ROCK_BODY = `
void matSample(vec2 uv, out vec3 alb, out float h, out float rough){
  vec2 wv = vec2(fbm(uv, 4.0, 301.0, 3, 0.55), fbm(uv, 4.0, 311.0, 3, 0.55)) - 0.5;
  vec2 q = uv + wv * 0.045;

  // Stratified sedimentary/granite bands + angular Voronoi fracture planes
  float strata = fbmP(q, vec2(3.0, 14.0), 317.0, 5, 0.56);
  float strataFine = fbmP(q, vec2(8.0, 42.0), 331.0, 3, 0.55);
  vec3 cr1 = voronoi(uv + wv * 0.030, 8.0, 347.0);
  vec3 cr2 = voronoi(uv + wv * 0.018, 22.0, 353.0);
  float crack1 = 1.0 - smoothstep(0.012, 0.065, cr1.y);
  float crack2 = 1.0 - smoothstep(0.010, 0.055, cr2.y);
  float crack = clamp(crack1 + crack2 * 0.65, 0.0, 1.0);

  float speck = fbm(uv, 150.0, 367.0, 3, 0.56);
  float grit = fbm(uv, 340.0, 373.0, 2, 0.54);
  float lichen = smoothstep(0.62, 0.78, fbm(uv, 6.0, 383.0, 4, 0.55)) * smoothstep(0.45, 0.75, strata);

  vec3 cDark = srgb(0.26, 0.25, 0.23);
  vec3 cMid = srgb(0.45, 0.43, 0.39);
  vec3 cWarm = srgb(0.60, 0.55, 0.48);
  vec3 cLichen = srgb(0.38, 0.42, 0.28);

  vec3 col = mix(cDark, cMid, smoothstep(0.28, 0.72, strata));
  col = mix(col, cWarm, smoothstep(0.45, 0.78, strataFine) * 0.45);
  col *= 0.84 + 0.30 * fract(cr1.z * 5.7);
  col *= 0.82 + 0.36 * speck;
  col = mix(col, cLichen, lichen * 0.34);
  col = mix(col, srgb(0.085, 0.080, 0.075), crack * 0.62);
  col *= 0.90 + 0.20 * grit;
  alb = col;

  h = 0.50 + 0.20 * strata + 0.12 * strataFine + 0.10 * smoothstep(0.0, 0.35, cr1.y) + 0.06 * speck + 0.03 * grit - 0.38 * crack;
  rough = clamp(0.76 + (speck - 0.5) * 0.20 + (strataFine - 0.5) * 0.12 + crack * 0.20 - lichen * 0.08, 0.46, 0.98);
}
`;

const FOLIAGE_BODY = `
void matSample(vec2 uv, out vec3 alb, out float h, out float rough){
  vec2 wv = vec2(fbm(uv, 8.0, 401.0, 3, 0.55), fbm(uv, 8.0, 409.0, 3, 0.55)) - 0.5;
  vec2 q = uv + wv * 0.025;

  // Overlapping conifer needle sprays & bough cluster depth
  vec3 cl1 = voronoi(q, 10.0, 419.0);
  vec3 cl2 = voronoi(q, 24.0, 431.0);
  float nA = gnoiseP(vec2(q.x * 240.0, q.y * 54.0), vec2(240.0, 54.0), 439.0);
  float nB = gnoiseP(vec2((q.x + q.y * 0.6) * 180.0, (q.y - q.x * 0.6) * 44.0), vec2(180.0, 44.0), 443.0);
  float nC = gnoiseP(vec2((q.x - q.y * 0.6) * 180.0, (q.y + q.x * 0.6) * 44.0), vec2(180.0, 44.0), 449.0);
  float needles = clamp(0.5 + 0.5 * (nA * 0.45 + nB * 0.35 + nC * 0.35), 0.0, 1.0);
  float fineNeedles = fbm(uv, 260.0, 457.0, 2, 0.52);

  float boughTip = smoothstep(0.68, 0.14, cl1.x) * 0.62 + smoothstep(0.65, 0.12, cl2.x) * 0.38;
  float crevice = smoothstep(0.10, 0.01, cl1.y) * 0.7 + smoothstep(0.08, 0.01, cl2.y) * 0.4;
  float twig = smoothstep(0.62, 0.78, fbm(uv, 36.0, 461.0, 3, 0.55)) * smoothstep(0.35, 0.65, crevice);

  vec3 cShadow = srgb(0.165, 0.235, 0.145);
  vec3 cPine = srgb(0.285, 0.405, 0.235);
  vec3 cFresh = srgb(0.430, 0.555, 0.315);
  vec3 cTwig = srgb(0.295, 0.235, 0.165);

  vec3 col = mix(cShadow, cPine, clamp(boughTip * 0.85 + needles * 0.25, 0.0, 1.0));
  col = mix(col, cFresh, smoothstep(0.50, 0.88, needles) * boughTip * 0.78);
  col *= 0.82 + 0.28 * fract(cl2.z * 7.13);
  col *= 1.0 - 0.46 * clamp(crevice, 0.0, 1.0);
  col = mix(col, cTwig, twig * 0.55);
  col *= 0.88 + 0.24 * fineNeedles;
  alb = col;

  h = 0.26 + 0.34 * boughTip + 0.28 * needles + 0.10 * fineNeedles - 0.42 * clamp(crevice, 0.0, 1.0);
  rough = clamp(0.76 - 0.18 * needles * boughTip + 0.16 * clamp(crevice, 0.0, 1.0), 0.44, 0.96);
}
`;

const BARK_BODY = `
void matSample(vec2 uv, out vec3 alb, out float h, out float rough){
  vec2 wv = vec2(fbm(uv, 5.0, 501.0, 3, 0.55), fbm(uv, 5.0, 509.0, 3, 0.55)) - 0.5;
  vec2 q = uv + wv * 0.028;
  vec3 plates = voronoiP(q, vec2(14.0, 4.0), 521.0);
  float fissure = 1.0 - smoothstep(0.015, 0.085, plates.y);
  float fiber = fbmP(q, vec2(140.0, 24.0), 541.0, 4, 0.56);
  float flake = fbmP(uv, vec2(32.0, 10.0), 547.0, 4, 0.55);
  float moss = smoothstep(0.64, 0.80, fbm(uv, 7.0, 557.0, 3, 0.55));

  vec3 cFissure = srgb(0.11, 0.08, 0.06);
  vec3 cBark = srgb(0.29, 0.21, 0.15);
  vec3 cRidge = srgb(0.41, 0.32, 0.24);
  vec3 cMoss = srgb(0.20, 0.27, 0.14);

  vec3 col = mix(cBark, cRidge, smoothstep(0.35, 0.72, flake));
  col *= 0.80 + 0.36 * fiber;
  col *= 0.88 + 0.22 * fract(plates.z * 6.7);
  col = mix(col, cMoss, moss * 0.32);
  col = mix(col, cFissure, fissure * 0.88);
  alb = col;

  h = 0.50 + 0.24 * smoothstep(0.0, 0.45, plates.y) + 0.14 * fiber + 0.08 * flake - 0.55 * fissure;
  rough = clamp(0.88 + (fiber - 0.5) * 0.12 + fissure * 0.08, 0.72, 0.98);
}
`;

// ============================================================ public PBR texture builders
export function createGroundTextures(anisotropy = 8) {
  return materialTextures(GROUND_BODY, { normalA: 0.048, name: 'ground' });
}

export function createAsphaltTextures(anisotropy = 8) {
  // road strip: u across the 4.9 m carriageway, v along the 6.8 m tile
  return materialTextures(ASPHALT_BODY, { w: Math.max(256, _res >> 1), h: _res, normalA: 0.0018, name: 'asphalt' });
}

export function createConcreteTextures(anisotropy = 8) {
  return materialTextures(CONCRETE_BODY, { normalA: 0.042, name: 'concrete' });
}

export function createMetalTextures(anisotropy = 8) {
  const s = Math.min(_res, 2048);
  const { normalMap, roughnessMap } = bakeNormalAndRough(METAL_BODY, { w: s, h: s, normalA: 0.0045, name: 'metal' });
  return { normalMap, roughnessMap, size: s };
}

export function createRockTextures() {
  const s = Math.min(_res, 2048);
  return materialTextures(ROCK_BODY, { w: s, h: s, normalA: 0.055, name: 'rock' });
}

export function createFoliageTextures() {
  const s = Math.min(_res, 2048);
  return materialTextures(FOLIAGE_BODY, { w: s, h: s, normalA: 0.068, name: 'foliage' });
}

export function createBarkTextures() {
  const s = Math.min(_res, 2048);
  return materialTextures(BARK_BODY, { w: s, h: s, normalA: 0.060, name: 'bark' });
}

// ============================================================ sky (equirectangular dusk panorama)
const SKY_BODY = `
void main(){
  float u = vUv.x;
  float v = 1.0 - vUv.y;          // 0 = zenith, 0.5 ≈ horizon, 1 = nadir
  vec3 zenith = srgb(0.094, 0.204, 0.424);
  vec3 midSky = srgb(0.349, 0.522, 0.745);
  vec3 horizon = srgb(0.965, 0.722, 0.502);
  vec3 below = srgb(0.361, 0.322, 0.290);
  vec3 sunCol = vec3(1.0, 0.925, 0.77);

  vec3 col;
  if (v < 0.34) {
    float k = pow(clamp((0.34 - v) / 0.34, 0.0, 1.0), 0.7);
    col = mix(horizon, zenith, k);
  } else if (v < 0.50) {
    col = mix(horizon, midSky, smoothstep(0.34, 0.50, v) * 0.42);
  } else {
    col = mix(horizon, below, smoothstep(0.50, 0.58, v));
  }

  float sunU = 0.652, sunV = 0.445;
  float du = abs(u - sunU); du = min(du, 1.0 - du);
  float dv = v - sunV;
  float dist = length(vec2(du, dv * 0.9));
  float glow = exp(-dist * 13.0) * 0.65 + exp(-dist * 42.0) * 0.8 + exp(-dist * 130.0) * 1.6;
  float azGlow = exp(-du * 7.5) * exp(-abs(v - 0.485) * 16.0) * 0.55;
  col += sunCol * glow + vec3(1.0, 0.66, 0.36) * azGlow;

  if (v > 0.10 && v < 0.50) {
    float band = smoothstep(0.10, 0.27, v) * (1.0 - smoothstep(0.43, 0.50, v) * 0.72);
    vec2 q = vec2(u, v);
    float c1 = fbm(q, 5.0, 301.0, 6, 0.54);
    float c2 = fbm(q + vec2(0.13, 0.07), 13.0, 407.0, 5, 0.52);
    float c3 = fbm(vec2(u + 0.31, v * 0.55 + 0.22), 3.0, 129.0, 4, 0.55);
    float base = c1 * 0.60 + c3 * 0.26 + c2 * 0.14;
    float dens = smoothstep(0.52, 0.70, base) * band;
    float lit = smoothstep(0.52, 0.60, base) - smoothstep(0.60, 0.74, base);
    lit = clamp(lit + exp(-dist * 4.5) * 0.5, 0.0, 1.0);
    // high thin cirrus streaks near the top of the dome
    float cirrus = smoothstep(0.55, 0.72, fbm(vec2(u * 1.0 + 0.4, v * 2.6 + 0.1), 7.0, 511.0, 5, 0.55)) * smoothstep(0.10, 0.20, v) * (1.0 - smoothstep(0.26, 0.36, v));
    float cir = clamp(cirrus * 0.55, 0.0, 1.0);
    vec3 cc = vec3(0.0);
    float a = 0.0;
    if (dens > 0.001) {
      vec3 cShade = vec3(0.41, 0.45, 0.55);
      vec3 cLit = vec3(0.98, 0.90, 0.78);
      cc = mix(cShade, cLit, lit);
      cc += sunCol * exp(-dist * 7.0) * 0.35;
      a = min(0.96, dens * 1.3);
    }
    // compositing: cirrus (cool, sun-tinted) first, then cumulus on top
    vec3 cirCol = mix(vec3(0.62, 0.68, 0.82), vec3(1.0, 0.80, 0.62), clamp(exp(-dist * 3.0) * 0.9 + 0.15, 0.0, 1.0));
    col = mix(col, cirCol, cir * 0.55);
    col = mix(col, cc, a);
  }

  // horizon haze
  col = mix(col, vec3(0.86, 0.74, 0.60), exp(-abs(v - 0.495) * 38.0) * 0.20);

  // sun disc
  float disc = 1.0 - smoothstep(0.017, 0.026, dist);
  col = mix(col, vec3(1.0, 0.97, 0.88), disc);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export function createSkyTexture() {
  const w = _res >= 4096 ? 4096 : (_res >= 2048 ? 2048 : 1024);
  const h = w >> 1;
  return bake('color', SKY_BODY, { w, h, clampT: true, name: 'sky' });
}

// ============================================================ FX sprites (runtime canvases)
export function createGlowTexture(inner = 'rgba(255,255,255,1)', mid = 'rgba(255,170,80,0.75)', outer = 'rgba(255,120,30,0)', size = 256, tail = null) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(0.25, mid); if (tail) g.addColorStop(0.60, tail); g.addColorStop(1, outer);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return canvasTexture(c, { srgb: true, repeat: false });
}

export function createSoftSmokeTexture(size = 512, seed = 5) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x + 0.5) / size, v = (y + 0.5) / size;
    const dx = u * 2 - 1, dy = v * 2 - 1;
    const r = Math.hypot(dx, dy);
    const n = fbmTile(u, v, 4, 5, seed, 0.55);
    const n2 = fbmTile(u, v, 9, 4, seed + 17, 0.55);
    const rr = r * (1.06 + (n - 0.5) * 0.85);
    const a = Math.max(0, 1 - rr * (1.0 + (1 - n2) * 0.35));
    const alpha = Math.pow(a, 1.55) * (0.42 + n * 0.62 + (n2 - 0.5) * 0.35);
    const shade = Math.round(118 + n * 108);
    const i = (y * size + x) * 4;
    d[i] = shade; d[i + 1] = shade; d[i + 2] = shade; d[i + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c, { srgb: true, repeat: false });
}

export function createRingTexture(size = 512) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.30, size / 2, size / 2, size * 0.5);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.58, 'rgba(255,255,255,0.12)');
  g.addColorStop(0.70, 'rgba(255,255,255,0.90)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.35)');
  g.addColorStop(0.86, 'rgba(255,255,255,0.08)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return canvasTexture(c, { srgb: true, repeat: false });
}

export function createMuzzleTexture(size = 256) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  ctx.translate(size / 2, size / 2);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.48);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.18, 'rgba(255,225,150,0.95)');
  g.addColorStop(0.5, 'rgba(255,140,50,0.5)'); g.addColorStop(1, 'rgba(255,90,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const ang = i / 16 * Math.PI * 2;
    const r = size * (i % 2 === 0 ? (i % 4 === 0 ? 0.48 : 0.3) : 0.15);
    ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
  }
  ctx.closePath(); ctx.fill();
  return canvasTexture(c, { srgb: true, repeat: false });
}

export function createSparkTexture(size = 128) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,230,180,0.9)');
  g.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return canvasTexture(c, { srgb: true, repeat: false });
}

export function createFireballTexture(size = 512, seed = 11) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u01 = (x + 0.5) / size, v01 = (y + 0.5) / size;
    const u = u01 * 2 - 1, v = v01 * 2 - 1;
    const r = Math.hypot(u, v);
    const ang = Math.atan2(v, u);
    const n = fbmTile(u01, v01, 5, 5, seed, 0.55);
    const n2 = fbmTile(u01, v01, 11, 4, seed + 23, 0.55);
    const lobes = 0.76 + 0.20 * Math.sin(ang * 5 + n * 7) + 0.08 * Math.sin(ang * 9 + n2 * 12);
    const rr = r / (lobes * (0.80 + n * 0.30));
    const core = Math.max(0, 1 - rr * 1.5);
    const alpha = Math.pow(Math.max(0, 1 - rr), 1.5) * (0.62 + n * 0.5 + (n2 - 0.5) * 0.3);
    const hot = Math.pow(core, 1.5);
    const i = (y * size + x) * 4;
    d[i] = Math.min(255, 255 * (0.88 + hot * 0.30));
    d[i + 1] = Math.min(255, 255 * Math.max(0, 0.30 + hot * 0.62 + n * 0.18 + (n2 - 0.5) * 0.12));
    d[i + 2] = Math.min(255, 255 * Math.max(0, 0.05 + hot * 0.62 + Math.max(0, n2 - 0.60) * 0.5));
    d[i + 3] = Math.round(Math.max(0, Math.min(1, alpha)) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c, { srgb: true, repeat: false });
}

export function createScorchTexture(size = 512) {
  const c = makeCanvas(size, size), ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u01 = (x + 0.5) / size, v01 = (y + 0.5) / size;
    const u = u01 * 2 - 1, v = v01 * 2 - 1;
    const r = Math.hypot(u, v);
    const n = fbmTile(u01, v01, 5, 4, 9, 0.55);
    const n2 = fbmTile(u01, v01, 13, 3, 31, 0.55);
    const a = Math.max(0, 1 - r / (0.62 + n * 0.30));
    const ash = Math.max(0, (n2 - 0.56) * 2.4) * a;
    const i = (y * size + x) * 4;
    d[i] = Math.min(255, 10 + ash * 52); d[i + 1] = Math.min(255, 9 + ash * 46); d[i + 2] = Math.min(255, 8 + ash * 40);
    d[i + 3] = Math.round(Math.pow(a, 1.5) * (0.55 + n2 * 0.45) * 180);
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c, { srgb: true, repeat: false });
}