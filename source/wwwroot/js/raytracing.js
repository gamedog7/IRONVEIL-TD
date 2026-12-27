// Screen-Space Ray Tracing Pass:
// Fused half-resolution ray-marched SSR reflections, SSGI indirect color bounce, horizon AO,
// sun contact shadows, and volumetric god-rays, followed by a full-resolution depth-aware
// bilateral upsample & geometric-edge-only antialiasing (zero texture blur, zero X3595 warnings).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const VERT = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG_RAYTRACE = /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform vec4 uProjInfo;     // (1/P00, 1/P11, P22, P32) for scalar view-space reconstruction
uniform vec2 uProjFwd;      // (P00, P11) for scalar view-to-uv projection
uniform mat4 uCamWorld;
uniform vec2 uTexel;
uniform vec3 uSunViewDir;
uniform vec3 uSunWorldDir;
uniform vec2 uSunUv;
uniform float uQuality;     // 1.0 = high, 2.0 = ultra
varying vec2 vUv;

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

float getViewZ(float d) {
  float ndcZ = d * 2.0 - 1.0;
  return -uProjInfo.w / (ndcZ + uProjInfo.z);
}

vec3 getViewPos(vec2 uv, float d) {
  float z = getViewZ(d);
  vec2 ndc = uv * 2.0 - 1.0;
  return vec3(ndc * (-z) * uProjInfo.xy, z);
}

vec2 projectUv(vec3 vp) {
  return (vp.xy * uProjFwd) / max(0.05, -vp.z) * 0.5 + 0.5;
}

// Discontinuity-safe view-space normal from depth taps (zero mip gradient stalls)
vec3 reconstructNormal(vec2 uv, vec3 p0, float d0) {
  vec2 uvL = uv - vec2(uTexel.x, 0.0);
  vec2 uvR = uv + vec2(uTexel.x, 0.0);
  vec2 uvD = uv - vec2(0.0, uTexel.y);
  vec2 uvU = uv + vec2(0.0, uTexel.y);

  float dL = textureLod(tDepth, uvL, 0.0).x;
  float dR = textureLod(tDepth, uvR, 0.0).x;
  float dD = textureLod(tDepth, uvD, 0.0).x;
  float dU = textureLod(tDepth, uvU, 0.0).x;

  vec3 pL = getViewPos(uvL, dL);
  vec3 pR = getViewPos(uvR, dR);
  vec3 pD = getViewPos(uvD, dD);
  vec3 pU = getViewPos(uvU, dU);

  vec3 dX = (abs(dR - d0) < abs(d0 - dL)) ? (pR - p0) : (p0 - pL);
  vec3 dY = (abs(dU - d0) < abs(d0 - dD)) ? (pU - p0) : (p0 - pD);
  return normalize(cross(dX, dY));
}

vec3 sampleSkyFallback(vec3 worldDir) {
  float h = clamp(worldDir.y * 1.4 + 0.15, 0.0, 1.0);
  vec3 horizon = vec3(0.75, 0.48, 0.30);
  vec3 zenith = vec3(0.14, 0.24, 0.44);
  vec3 sky = mix(horizon, zenith, pow(h, 0.65));
  float sunAmt = pow(max(dot(worldDir, uSunWorldDir), 0.0), 40.0);
  sky += vec3(1.25, 0.88, 0.58) * sunAmt;
  return sky;
}

void main() {
  float depth = textureLod(tDepth, vUv, 0.0).x;
  if (depth >= 0.9994) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
    return;
  }

  vec3 P = getViewPos(vUv, depth);
  vec3 V = normalize(P);
  vec3 N = reconstructNormal(vUv, P, depth);
  if (dot(N, -V) < 0.0) N = -N;

  vec3 worldPos = (uCamWorld * vec4(P, 1.0)).xyz;
  vec3 worldN = normalize(mat3(uCamWorld) * N);
  vec3 baseCol = textureLod(tDiffuse, vUv, 0.0).rgb;
  float maxC = max(baseCol.r, max(baseCol.g, baseCol.b));
  float minC = min(baseCol.r, min(baseCol.g, baseCol.b));
  float sat = (maxC - minC) / (maxC + 1e-4);
  float luma = dot(baseCol, vec3(0.2126, 0.7152, 0.0722));

  float jitter = ign(gl_FragCoord.xy);
  float distCam = -P.z;

  // ---------------- 1. Screen-Space Ray-Marched Contact Shadows (SSCS) ----------------
  float contactShadow = 1.0;
  float sunDot = dot(N, uSunViewDir);
  if (sunDot > 0.02) {
    float maxLen = clamp(distCam * 0.022, 0.85, 2.0);
    float steps = (uQuality > 1.5) ? 4.0 : 3.0;
    float stepLen = maxLen / steps;
    float thick = 0.28 + distCam * 0.003;
    float hitAccum = 0.0;
    for (int i = 0; i < 4; i++) {
      if (float(i) >= steps) break;
      float t = (float(i) + 0.35 + 0.65 * jitter) * stepLen;
      vec3 rp = P + N * 0.035 + uSunViewDir * t;
      vec2 ruv = projectUv(rp);
      if (ruv.x <= 0.0 || ruv.x >= 1.0 || ruv.y <= 0.0 || ruv.y >= 1.0) break;
      float sd = textureLod(tDepth, ruv, 0.0).x;
      if (sd < 0.9994) {
        float sz = getViewZ(sd);
        float diff = sz - rp.z;
        if (diff > 0.02 && diff < thick) {
          hitAccum = max(hitAccum, 1.0 - (float(i) / steps) * 0.50);
        }
      }
    }
    contactShadow = 1.0 - hitAccum * 0.65 * smoothstep(0.02, 0.22, sunDot);
  }

  // ---------------- 2. Ray-Marched SSGI Bounce & Horizon AO ----------------
  float aoSum = 0.0;
  vec3 giSum = vec3(0.0);
  float giRadius = clamp(distCam * 0.044, 1.7, 4.0);
  const int DIRS = 3;
  const int STEPS = 2;
  float angBase = jitter * 6.2831853;
  vec3 upVec = (abs(N.z) < 0.9) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 T = normalize(cross(upVec, N));
  vec3 B = cross(N, T);

  for (int d = 0; d < DIRS; d++) {
    float phi = angBase + float(d) * 2.0943951; // 120 deg equidistant rays
    vec3 rayDir = normalize(T * cos(phi) + B * sin(phi) + N * 0.45);
    float maxOcc = 0.0;
    vec3 dirBounce = vec3(0.0);
    for (int s = 0; s < STEPS; s++) {
      if (uQuality < 1.5 && s > 0) break;
      float frac = (float(s) + 0.35 + 0.6 * jitter) / ((uQuality > 1.5) ? 2.0 : 1.0);
      vec3 sp = P + rayDir * (frac * giRadius);
      vec2 suv = projectUv(sp);
      if (suv.x <= 0.002 || suv.x >= 0.998 || suv.y <= 0.002 || suv.y >= 0.998) continue;
      float sd = textureLod(tDepth, suv, 0.0).x;
      if (sd >= 0.9994) continue;
      vec3 sPos = getViewPos(suv, sd);
      vec3 delta = sPos - P;
      float dist2 = dot(delta, delta);
      if (dist2 < 0.002 || dist2 > giRadius * giRadius * 2.5) continue;
      float invD = inversesqrt(dist2);
      float nDot = max(dot(N, delta * invD), 0.0);
      float rangeFall = 1.0 - smoothstep(giRadius * 0.35, giRadius * 1.45, 1.0 / invD);
      float occ = nDot * rangeFall;
      if (occ > maxOcc) maxOcc = occ;
      // Branch before reading color so zero-contribution rays don't stall texture bandwidth
      if (occ > 0.03) {
        vec3 hitCol = textureLod(tDiffuse, suv, 0.0).rgb;
        float hMax = max(hitCol.r, max(hitCol.g, hitCol.b));
        float hMin = min(hitCol.r, min(hitCol.g, hitCol.b));
        float hSat = (hMax - hMin) / (hMax + 1e-4);
        float hitEnergy = dot(hitCol, vec3(0.28, 0.56, 0.16));
        if (hitEnergy > 0.18 || hMax > 0.85) {
          float emissiveBoost = 1.0 + smoothstep(0.25, 0.75, hSat) * 0.75 + smoothstep(0.85, 2.5, hMax) * 0.85;
          vec3 clampedBounce = hitCol / (1.0 + hitEnergy * 0.30);
          dirBounce += clampedBounce * (occ * 0.72 * emissiveBoost);
        }
      }
    }
    aoSum += maxOcc;
    giSum += dirBounce;
  }
  float ao = 1.0 - clamp((aoSum / float(DIRS)) * 0.74, 0.0, 0.70);
  vec3 giLight = (giSum / float(DIRS)) * (baseCol * 0.82 + vec3(0.08));

  // ---------------- 3. Ray-Marched Screen-Space Reflections (SSR) ----------------
  // Mask matte green foliage out while giving clear-coat / metallic reflections to asphalt road & armor/structures
  float isGreenFoliage = smoothstep(0.04, 0.22, baseCol.g - max(baseCol.r, baseCol.b));
  float isAsphalt = smoothstep(0.92, 0.985, worldN.y)
                  * smoothstep(0.50, 0.64, worldPos.y) * smoothstep(0.82, 0.68, worldPos.y)
                  * (1.0 - smoothstep(0.18, 0.36, sat)) * (1.0 - smoothstep(0.14, 0.30, luma));
  float isStructure = smoothstep(0.84, 1.22, worldPos.y) * (1.0 - isGreenFoliage) * (1.0 - smoothstep(0.32, 0.62, sat));
  float gloss = clamp(isAsphalt * 0.56 + isStructure * 0.72, 0.0, 0.74);
  float ndv = max(dot(N, -V), 0.0);
  float fresnel = 0.06 + 0.94 * pow(1.0 - ndv, 2.4);
  float ssrWeight = gloss * fresnel;

  vec3 ssrLight = vec3(0.0);
  if (ssrWeight > 0.024 && maxC < 1.9) {
    vec3 R = normalize(reflect(V, N));
    float maxSteps = (uQuality > 1.5) ? 8.0 : 6.0;
    float stride = clamp(distCam * 0.011, 0.34, 0.82);
    vec3 rp = P + N * 0.05;
    bool hit = false;
    vec2 hitUv = vec2(0.0);
    vec3 prevP = rp;
    for (int i = 0; i < 8; i++) {
      if (float(i) >= maxSteps) break;
      prevP = rp;
      rp += R * (stride * (0.65 + 0.7 * jitter));
      stride *= 1.38;
      if (rp.z > -0.25) break;
      vec2 ruv = projectUv(rp);
      if (ruv.x <= 0.0 || ruv.x >= 1.0 || ruv.y <= 0.0 || ruv.y >= 1.0) break;
      float sd = textureLod(tDepth, ruv, 0.0).x;
      if (sd >= 0.9994) continue;
      float sz = getViewZ(sd);
      float diff = sz - rp.z;
      float thick = max(0.36, stride * 0.90);
      if (diff > 0.01 && diff < thick) {
        // 2-step binary refinement
        vec3 lo = prevP, hi = rp;
        for (int b = 0; b < 2; b++) {
          vec3 mid = 0.5 * (lo + hi);
          vec2 muv = clamp(projectUv(mid), 0.001, 0.999);
          float msd = textureLod(tDepth, muv, 0.0).x;
          float msz = getViewZ(msd);
          if (msz - mid.z > 0.0) { hi = mid; hitUv = muv; }
          else { lo = mid; }
        }
        hit = true;
        break;
      }
    }
    vec3 worldR = normalize(mat3(uCamWorld) * R);
    vec3 skyRefl = sampleSkyFallback(worldR);
    if (hit && hitUv.x > 0.0 && hitUv.x < 1.0 && hitUv.y > 0.0 && hitUv.y < 1.0) {
      vec2 border = min(hitUv, 1.0 - hitUv);
      float edgeFade = smoothstep(0.0, 0.14, min(border.x, border.y));
      vec3 hitSample = textureLod(tDiffuse, hitUv, 0.0).rgb;
      float hL = dot(hitSample, vec3(0.2126, 0.7152, 0.0722));
      hitSample = hitSample / (1.0 + hL * 0.25);
      ssrLight = mix(skyRefl * 0.6, hitSample, edgeFade) * ssrWeight;
    } else if (worldR.y > -0.05) {
      ssrLight = skyRefl * (ssrWeight * 0.45);
    }
  }

  // ---------------- 4. Screen-Space Volumetric Sun Shafts (God-Rays) ----------------
  float sunForward = pow(max(dot(V, -uSunViewDir), 0.0), 4.0) * smoothstep(0.30, -0.20, uSunViewDir.z);
  vec3 godRays = vec3(0.0);
  if (sunForward > 0.015) {
    vec2 toSun = uSunUv - vUv;
    float rayLen = length(toSun);
    vec2 stepUv = (toSun / max(rayLen, 1e-4)) * min(rayLen, 0.36) * 0.2;
    float skyAccum = 0.0;
    for (int g = 0; g < 5; g++) {
      vec2 suv = vUv + stepUv * (float(g) + jitter);
      if (suv.x <= 0.002 || suv.x >= 0.998 || suv.y <= 0.002 || suv.y >= 0.998) continue;
      float sd = textureLod(tDepth, suv, 0.0).x;
      skyAccum += step(0.997, sd);
    }
    godRays = vec3(1.0, 0.72, 0.42) * (skyAccum * 0.2) * sunForward * 0.24;
  }

  float totalMul = clamp(ao * contactShadow, 0.22, 1.0);
  vec3 totalAdd = giLight + ssrLight + godRays;
  gl_FragColor = vec4(totalAdd, totalMul);
}`;

const FRAG_COMPOSITE = /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform sampler2D tRay;
uniform vec2 uFullTexel;
uniform vec2 uRayTexel;
uniform float uRtStrength;
uniform float uEdgeAA;
varying vec2 vUv;

void main() {
  vec3 center = textureLod(tDiffuse, vUv, 0.0).rgb;
  float d0 = textureLod(tDepth, vUv, 0.0).x;
  if (d0 >= 0.9994) {
    gl_FragColor = vec4(center, 1.0);
    return;
  }

  // Distance-invariant depth-aware 5-tap cross-bilateral upsample
  float invDepth = 1.0 / max(1e-4, 1.0 - d0);
  float dScale = 18.0 * invDepth;
  vec4 sum = textureLod(tRay, vUv, 0.0);
  float wSum = 1.0;

  vec2 uvL = vec2(max(0.001, vUv.x - uRayTexel.x), vUv.y);
  vec2 uvR = vec2(min(0.999, vUv.x + uRayTexel.x), vUv.y);
  vec2 uvD = vec2(vUv.x, max(0.001, vUv.y - uRayTexel.y));
  vec2 uvU = vec2(vUv.x, min(0.999, vUv.y + uRayTexel.y));

  float wL = exp(-abs(textureLod(tDepth, uvL, 0.0).x - d0) * dScale);
  float wR = exp(-abs(textureLod(tDepth, uvR, 0.0).x - d0) * dScale);
  float wD = exp(-abs(textureLod(tDepth, uvD, 0.0).x - d0) * dScale);
  float wU = exp(-abs(textureLod(tDepth, uvU, 0.0).x - d0) * dScale);

  sum += textureLod(tRay, uvL, 0.0) * wL + textureLod(tRay, uvR, 0.0) * wR
       + textureLod(tRay, uvD, 0.0) * wD + textureLod(tRay, uvU, 0.0) * wU;
  wSum += wL + wR + wD + wU;
  vec4 ray = sum / wSum;

  float mul = mix(1.0, ray.a, uRtStrength);
  vec3 add = ray.rgb * uRtStrength;
  vec3 lit = center * mul + add;

  // Distance-invariant depth-guided geometric-edge AA: zero blur on textured interiors
  if (uEdgeAA > 0.5) {
    vec2 fL = vUv - vec2(uFullTexel.x, 0.0);
    vec2 fR = vUv + vec2(uFullTexel.x, 0.0);
    vec2 fD = vUv - vec2(0.0, uFullTexel.y);
    vec2 fU = vUv + vec2(0.0, uFullTexel.y);
    float edgeH = abs(textureLod(tDepth, fL, 0.0).x - textureLod(tDepth, fR, 0.0).x) * invDepth;
    float edgeV = abs(textureLod(tDepth, fD, 0.0).x - textureLod(tDepth, fU, 0.0).x) * invDepth;
    float edge = max(edgeH, edgeV);
    if (edge > 0.032) {
      vec3 blendDir = (edgeH > edgeV)
        ? 0.5 * (textureLod(tDiffuse, fD, 0.0).rgb + textureLod(tDiffuse, fU, 0.0).rgb)
        : 0.5 * (textureLod(tDiffuse, fL, 0.0).rgb + textureLod(tDiffuse, fR, 0.0).rgb);
      float amt = smoothstep(0.032, 0.16, edge) * 0.56;
      lit = mix(lit, blendDir * mul + add, amt);
    }
  }

  gl_FragColor = vec4(lit, 1.0);
}`;

export class RayTracingPass extends Pass {
  constructor(camera, world, width, height, { quality = 2, edgeAA = true } = {}) {
    super();
    this.camera = camera;
    this.world = world;
    this.rtQuality = quality;
    this.edgeAA = edgeAA;
    this.strength = 1.0;
    this.needsSwap = true;

    this._sunWorldDir = new THREE.Vector3();
    this._sunViewDir = new THREE.Vector3();
    this._sunProj = new THREE.Vector3();

    const common = { depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false };
    this.matRay = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        uProjInfo: { value: new THREE.Vector4(1, 1, -1, -2) },
        uProjFwd: { value: new THREE.Vector2(1, 1) },
        uCamWorld: { value: new THREE.Matrix4() },
        uTexel: { value: new THREE.Vector2(1 / 720, 1 / 450) },
        uSunViewDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunWorldDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunUv: { value: new THREE.Vector2(0.5, 0.5) },
        uQuality: { value: quality },
      },
      vertexShader: VERT,
      fragmentShader: FRAG_RAYTRACE,
      ...common,
    });

    this.matComposite = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        tRay: { value: null },
        uFullTexel: { value: new THREE.Vector2(1 / 1440, 1 / 900) },
        uRayTexel: { value: new THREE.Vector2(1 / 720, 1 / 450) },
        uRtStrength: { value: 1.0 },
        uEdgeAA: { value: edgeAA ? 1.0 : 0.0 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG_COMPOSITE,
      ...common,
    });

    this.fsq = new FullScreenQuad(this.matRay);
    this._w = 0; this._h = 0;
    this.rtRay = null;
    this.setSize(width, height);
  }

  setSize(width, height) {
    width = Math.max(2, Math.floor(width));
    height = Math.max(2, Math.floor(height));
    if (width === this._w && height === this._h) return;
    this._w = width; this._h = height;
    if (this.rtRay) { this.rtRay.dispose(); this.rtRay = null; }
    const hw = Math.max(2, Math.round(width * 0.5));
    const hh = Math.max(2, Math.round(height * 0.5));
    this._hw = hw; this._hh = hh;
    this.rtRay = new THREE.WebGLRenderTarget(hw, hh, {
      type: THREE.HalfFloatType,
      depthBuffer: false, stencilBuffer: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false,
    });
  }

  render(renderer, writeBuffer, readBuffer) {
    const w = Math.max(2, readBuffer.width), h = Math.max(2, readBuffer.height);
    if (w !== this._w || h !== this._h) this.setSize(w, h);
    if (!readBuffer.depthTexture) return;

    const cam = this.camera;
    const sun = this.world.sun;
    if (sun) {
      this._sunWorldDir.subVectors(sun.position, sun.target.position).normalize();
      this._sunViewDir.copy(this._sunWorldDir).transformDirection(cam.matrixWorldInverse).normalize();
      this._sunProj.copy(cam.position).addScaledVector(this._sunWorldDir, 500).project(cam);
    }

    const pe = cam.projectionMatrix.elements;
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;

    // 1) Half-resolution fused ray-tracing pass
    const mr = this.matRay;
    this.fsq.material = mr;
    mr.uniforms.tDiffuse.value = readBuffer.texture;
    mr.uniforms.tDepth.value = readBuffer.depthTexture;
    mr.uniforms.uProjInfo.value.set(1 / pe[0], 1 / pe[5], pe[10], pe[14]);
    mr.uniforms.uProjFwd.value.set(pe[0], pe[5]);
    mr.uniforms.uCamWorld.value.copy(cam.matrixWorld);
    mr.uniforms.uTexel.value.set(1 / this._hw, 1 / this._hh);
    mr.uniforms.uSunViewDir.value.copy(this._sunViewDir);
    mr.uniforms.uSunWorldDir.value.copy(this._sunWorldDir);
    mr.uniforms.uSunUv.value.set(this._sunProj.x * 0.5 + 0.5, this._sunProj.y * 0.5 + 0.5);
    mr.uniforms.uQuality.value = this.rtQuality;
    renderer.setRenderTarget(this.rtRay);
    this.fsq.render(renderer);

    // 2) Full-resolution depth-aware bilateral composite + geometric-edge AA
    const mc = this.matComposite;
    this.fsq.material = mc;
    mc.uniforms.tDiffuse.value = readBuffer.texture;
    mc.uniforms.tDepth.value = readBuffer.depthTexture;
    mc.uniforms.tRay.value = this.rtRay.texture;
    mc.uniforms.uFullTexel.value.set(1 / w, 1 / h);
    mc.uniforms.uRayTexel.value.set(1 / this._hw, 1 / this._hh);
    mc.uniforms.uRtStrength.value = this.strength;
    mc.uniforms.uEdgeAA.value = this.edgeAA ? 1.0 : 0.0;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.fsq.render(renderer);

    renderer.autoClear = oldAutoClear;
  }

  dispose() {
    if (this.rtRay) { this.rtRay.dispose(); this.rtRay = null; }
    this.matRay.dispose();
    this.matComposite.dispose();
    if (this.fsq) this.fsq.dispose();
  }
}
