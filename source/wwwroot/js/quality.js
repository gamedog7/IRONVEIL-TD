// Rendering pipeline & adaptive quality governor: HDR bloom, MSAA/FXAA tiers, dynamic resolution, telemetry.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { FastBloomPass } from './fast-bloom.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { RayTracingPass } from './raytracing.js';

// Screen-space ray tracing (SSR, SSGI, AO, contact shadows, volumetric god-rays) pairs with
// depth-guided geometric-edge AA at msaa:0 to avoid HalfFloat MSAA resolve bottlenecks on GPUs.
// shadowEvery throttles the sun's shadow-map pass (static sun): 2-3 = update every 2nd/3rd frame.
export const QUALITY_PRESETS = {
  ultra: {
    label: '极致', scale: 1.0, shadow: 4096, shadowEvery: 2, bloom: true, msaa: 0,
    rayTrace: 2, edgeAA: true,
    bloomStrength: 0.48, bloomRadius: 0.85, bloomThreshold: 1.24, bloomDownscale: 0.35,
    shadowRadius: 1.15, vfxScale: 1.25, dust: true,
  },
  high: {
    label: '高', scale: 1.0, shadow: 2048, shadowEvery: 2, bloom: true, msaa: 0,
    rayTrace: 1, edgeAA: true,
    bloomStrength: 0.54, bloomRadius: 0.90, bloomThreshold: 1.20, bloomDownscale: 0.30,
    shadowRadius: 1.35, vfxScale: 1.05, dust: true,
  },
  balanced: {
    label: '均衡', scale: 0.86, shadow: 2048, shadowEvery: 2, bloom: true, msaa: 0,
    rayTrace: 0, edgeAA: false,
    bloomStrength: 0.60, bloomRadius: 0.95, bloomThreshold: 1.15, bloomDownscale: 0.25,
    shadowRadius: 1.8, vfxScale: 0.95, dust: true,
  },
  performance: { label: '性能', scale: 0.70, shadow: 1024, shadowEvery: 3, bloom: false, msaa: 0, rayTrace: 0, edgeAA: false, shadowRadius: 2.0, vfxScale: 0.8, dust: true },
  low: { label: '流畅', scale: 0.56, shadow: 0, shadowEvery: 1, bloom: false, msaa: 0, rayTrace: 0, edgeAA: false, shadowRadius: 2.0, vfxScale: 0.62, dust: false },
};
export const TIER_ORDER = ['ultra', 'high', 'balanced', 'performance', 'low'];
const RING = 240;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class QualityManager {
  constructor(app) {
    this.app = app;
    this.renderer = app.renderer;
    this.scene = app.scene;
    this.camera = app.camera;
    this.world = app.world;
    this.vfx = app.vfx;
    this.settings = app.settings;
    this.perf = app.perf;
    this.composer = null;
    this.passes = [];
    this.rtPass = null;
    this.bloomPass = null;
    this.currentPreset = QUALITY_PRESETS.ultra;
    this.qualityKey = 'ultra';
    this.autoTier = 'ultra';
    this.autoDyn = 1;
    this.currentDpr = 1;
    this.isSoftware = /swiftshader|llvmpipe|software|basic render/i.test(app.gpuName || '');
    // Integrated GPUs start on the 'balanced' tier (60fps class); discrete GPUs start higher.
    this.isIntegrated = /intel|uhd|iris|radeon(?!.*(rx|pro|vii))|vega\s*\d|mali|adreno|powervr/i.test(app.gpuName || '');
    this.shadowEvery = 1;
    this._shadowTick = 0;
    this.renderer.shadowMap.autoUpdate = false;
    this.frames = new Float32Array(RING);
    this.frameIdx = 0; this.frameCount = 0; this.skipFrames = 0;
    this.initialDeltas = []; this.displayHz = 60; this.hzDetected = false;
    this.lastPerfCalc = 0; this.lastGovernor = 0;
    this.governorCooldownUntil = performance.now() + 2600;
    this.stableWindows = 0; this.overWindows = 0; this.lastDowngradeAt = -1e9; this.lastGovernorAction = '';
    this.perf.auto = this.settings.quality === 'auto';
    this.perf.gpu = app.gpuName || 'WebGL2';
    this.perf.heapMB = null;

    if (this.settings.quality === 'auto') {
      this.autoTier = this.isSoftware ? 'performance' : (this.isIntegrated ? 'balanced' : 'high');
      this.autoDyn = 1;
      this.apply(this.autoTier, true);
    } else {
      const key = QUALITY_PRESETS[this.settings.quality] ? this.settings.quality : 'high';
      this.autoTier = key;
      this.apply(key, true);
    }
  }

  effectiveTarget() {
    const t = Number(this.settings.targetFps) || 0;
    if (t <= 0) return 0;
    return Math.min(t, this.displayHz || 60);
  }

  _computeDpr() {
    const rawDpr = window.devicePixelRatio || 1;
    const baseCap = (this.qualityKey === 'ultra' || this.qualityKey === 'high')
      ? (this.isIntegrated ? 1.5 : 2.0)
      : 1.35;
    const base = Math.min(rawDpr, baseCap);
    const dyn = this.settings.quality === 'auto' ? this.autoDyn : 1;
    let dpr = clamp(base * this.currentPreset.scale * dyn, 0.36, 2.5);
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const maxDim = Math.min(4096, this.renderer.capabilities.maxRenderbufferSize || 4096);
    if (w * dpr > maxDim || h * dpr > maxDim) dpr = Math.min(dpr, maxDim / Math.max(w, h));
    return dpr;
  }

  apply(key, silent = false) {
    const preset = QUALITY_PRESETS[key];
    if (!preset) return;
    this.qualityKey = key;
    this.currentPreset = preset;
    if (this.app.vfxQuality) {
      this.app.vfxQuality.vfxScale = preset.vfxScale;
      this.app.vfxQuality.scorch = true;
    }
    if (this.world.dust) this.world.dust.visible = preset.dust;
    this._applyShadow(preset.shadow);
    this._applyDprAndSize(false);
    this.rebuildComposer();
    this._refreshMeta();
    this._resetMeasurements(18);
    this.stableWindows = 0; this.overWindows = 0;
    this.governorCooldownUntil = performance.now() + 1800;
    if (!silent) {
      this.perf.qualityKey = key; this.perf.qualityLabel = preset.label;
    }
  }

  _applyShadow(size) {
    const sun = this.world.sun;
    if (!sun) return;
    this.shadowEvery = Math.max(1, this.currentPreset.shadowEvery || 1);
    this._shadowTick = 0;
    if (size <= 0) { sun.castShadow = false; this.renderer.shadowMap.needsUpdate = false; return; }
    if (this.isSoftware) size = Math.min(size, 1024);
    else if (this.isIntegrated) size = Math.min(size, 2048);
    const maxTex = this.renderer.capabilities.maxTextureSize || 4096;
    size = Math.min(size, maxTex);
    if (!sun.castShadow) sun.castShadow = true;
    sun.shadow.radius = this.currentPreset.shadowRadius ?? 1.4;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.mapSize.set(size, size);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    this.renderer.shadowMap.needsUpdate = true;
  }

  _applyDprAndSize(allowRebuild = true) {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    this.app.viewW = w; this.app.viewH = h;
    if (this.app.rig) { this.app.rig.viewW = w; this.app.rig.viewH = h; }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const dpr = this._computeDpr();
    this.currentDpr = dpr;
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    if (this.composer) {
      const rtW = Math.max(2, Math.floor(w * dpr));
      const rtH = Math.max(2, Math.floor(h * dpr));
      if (allowRebuild && this.rtPass && (this.composer.renderTarget1.width !== rtW || this.composer.renderTarget1.height !== rtH)) {
        // EffectComposer.setSize does not resize attached DepthTexture dimensions.
        this.rebuildComposer();
      } else {
        this.composer.setPixelRatio(dpr);
        this.composer.setSize(w, h);
      }
    }
    this.perf.dpr = dpr;
    this.perf.resW = this.renderer.domElement.width;
    this.perf.resH = this.renderer.domElement.height;
    this.perf.effectiveTarget = this.effectiveTarget();
  }

  rebuildComposer() {
    this._disposeComposer();
    const preset = this.currentPreset;
    const bloomOn = !!this.settings.bloom && preset.bloom;
    const rtQuality = (!this.isSoftware && this.settings.rayTrace !== false) ? (preset.rayTrace || 0) : 0;
    const rtOn = rtQuality > 0;
    const maxSamples = this.isSoftware ? 0 : (this.renderer.capabilities.maxSamples || 0);
    // Screen-space ray tracing requires non-multisampled DepthTexture; geometric edgeAA handles silhouettes.
    const samples = (!rtOn && preset.msaa > 0 && maxSamples > 0) ? Math.min(preset.msaa, maxSamples) : 0;
    this.perf.bloomOn = bloomOn;
    this.perf.rtOn = rtOn;
    this.perf.msaa = (bloomOn || rtOn) ? samples : 0;
    if (!bloomOn && !rtOn) return;
    const w = Math.max(1, this.app.viewW), h = Math.max(1, this.app.viewH);
    const dpr = this.currentDpr;
    const rtW = Math.max(2, Math.floor(w * dpr));
    const rtH = Math.max(2, Math.floor(h * dpr));
    const rtOpts = {
      type: THREE.HalfFloatType, samples, depthBuffer: true, stencilBuffer: false,
    };
    if (rtOn) {
      const dt = new THREE.DepthTexture(rtW, rtH);
      dt.type = THREE.UnsignedIntType;
      dt.format = THREE.DepthFormat;
      rtOpts.depthTexture = dt;
    }
    const rt = new THREE.WebGLRenderTarget(rtW, rtH, rtOpts);
    const composer = new EffectComposer(this.renderer, rt);
    composer.setPixelRatio(dpr);
    composer.setSize(w, h);
    const renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(renderPass);
    const passes = [renderPass];
    if (rtOn) {
      const rtPass = new RayTracingPass(this.camera, this.world, rtW, rtH, {
        quality: rtQuality,
        edgeAA: !!preset.edgeAA,
      });
      composer.addPass(rtPass);
      passes.push(rtPass);
      this.rtPass = rtPass;
    }
    if (bloomOn) {
      const bloom = new FastBloomPass(
        w * dpr, h * dpr,
        preset.bloomStrength ?? 0.56,
        preset.bloomRadius ?? 0.90,
        preset.bloomThreshold ?? 1.18,
        preset.bloomDownscale ?? 0.25,
      );
      composer.addPass(bloom);
      passes.push(bloom);
      this.bloomPass = bloom;
    }
    const output = new OutputPass();
    composer.addPass(output);
    passes.push(output);
    if (samples === 0 && !(rtOn && preset.edgeAA)) {
      const fxaa = new FXAAPass();
      composer.addPass(fxaa);
      passes.push(fxaa);
    }
    this.composer = composer;
    this.passes = passes;
  }

  _disposeComposer() {
    if (this.composer) {
      try {
        this.composer.renderTarget1?.depthTexture?.dispose();
        this.composer.renderTarget2?.depthTexture?.dispose();
      } catch (e) { /* ignore */ }
      for (const p of this.passes) {
        try { if (p && typeof p.dispose === 'function') p.dispose(); } catch (e) { /* ignore */ }
      }
      try { this.composer.dispose(); } catch (e) { /* ignore */ }
    }
    this.composer = null; this.passes = []; this.rtPass = null; this.bloomPass = null;
  }

  resize() {
    this._applyDprAndSize();
    this._resetMeasurements(8);
    this.governorCooldownUntil = performance.now() + 900;
  }

  _resetMeasurements(skip = 12) {
    this.frameIdx = 0; this.frameCount = 0; this.skipFrames = skip;
  }

  recordFrame(ms) {
    if (!(ms > 0) || ms > 400) return;
    // refresh-rate discovery from the fastest frames during the first seconds
    if (!this.hzDetected) {
      if (ms >= 3 && ms <= 42 && this.initialDeltas.length < 140) this.initialDeltas.push(ms);
      if (this.initialDeltas.length >= 110) {
        const s = this.initialDeltas.slice().sort((a, b) => a - b);
        const delta = s[8];
        const hz = 1000 / delta;
        let snapped = 60;
        if (hz >= 72) {
          const candidates = [75, 90, 120, 144, 165, 240];
          let best = candidates[0], bd = Infinity;
          for (const c of candidates) { const d = Math.abs(c - hz); if (d < bd) { bd = d; best = c; } }
          snapped = best;
        }
        this.displayHz = snapped;
        this.hzDetected = true;
        this.perf.effectiveTarget = this.effectiveTarget();
      }
    }
    if (this.skipFrames > 0) { this.skipFrames--; return; }
    this.frames[this.frameIdx] = ms;
    this.frameIdx = (this.frameIdx + 1) % RING;
    if (this.frameCount < RING) this.frameCount++;
  }

  _windowStats(n) {
    n = Math.min(n, this.frameCount, RING);
    if (n < 3) return { n, avg: 16.67, p95: 16.67, p99: 16.67, fps: 60, low1: 60 };
    const arr = new Array(n);
    let idx = this.frameIdx;
    for (let i = 0; i < n; i++) {
      idx = (idx - 1 + RING) % RING;
      arr[i] = this.frames[idx];
    }
    arr.sort((a, b) => a - b);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += arr[i];
    const avg = sum / n;
    // Steady mean: ignore the slowest 10% of frames (shader-compile hitches, GC, alt-tab) so the
    // governor reacts to sustained load, not to one-off spikes.
    const core = Math.max(3, Math.ceil(n * 0.9));
    let coreSum = 0;
    for (let i = 0; i < core; i++) coreSum += arr[i];
    const steadyAvg = coreSum / core;
    const p95 = arr[Math.min(n - 1, Math.floor((n - 1) * 0.95))];
    const p99 = arr[Math.min(n - 1, Math.floor((n - 1) * 0.99))];
    return { n, avg, steadyAvg, p95, p99, fps: 1000 / avg, low1: 1000 / Math.max(1, p99) };
  }

  _refreshMeta() {
    const target = this.effectiveTarget();
    this.perf.auto = this.settings.quality === 'auto';
    this.perf.qualityKey = this.qualityKey;
    this.perf.qualityLabel = this.currentPreset.label;
    this.perf.effectiveTarget = target;
    this.perf.dpr = this.currentDpr;
    this.perf.resW = this.renderer.domElement.width;
    this.perf.resH = this.renderer.domElement.height;
    this.perf.displayHz = this.displayHz;
    this.perf.targetSetting = Number(this.settings.targetFps) || 0;
  }

  // called every 240ms from the main loop
  samplePerf(now) {
    const st = this._windowStats(150);
    const p = this.perf;
    p.fps = st.fps; p.frameMs = st.avg; p.low1 = st.low1;
    p.calls = this.renderer.info.render.calls;
    p.tris = this.renderer.info.render.triangles;
    const mem = this.renderer.info.memory;
    p.geos = mem.geometries; p.texs = mem.textures;
    try {
      if (performance.memory && performance.memory.usedJSHeapSize) p.heapMB = performance.memory.usedJSHeapSize / 1048576;
    } catch (e) { p.heapMB = null; }
    this._refreshMeta();
    return st;
  }

  // adaptive quality governor (auto mode only)
  updateGovernor(now) {
    if (this.settings.quality !== 'auto') return;
    const target = this.effectiveTarget();
    if (target <= 0) return; // uncapped target: keep current quality
    if (now < this.governorCooldownUntil) return;
    if (now - this.lastGovernor < 1000) return;
    this.lastGovernor = now;
    if (this.frameCount < 90) return;
    const st = this._windowStats(Math.min(this.frameCount, 150));
    const budget = 1000 / target;
    const ratio = st.steadyAvg / budget;
    const avgUnder = st.steadyAvg < budget * 0.86;
    const p95Under = st.p95 < budget * 1.3;
    if (ratio > 1.14) {
      this.stableWindows = 0;
      const severe = ratio > 1.45;
      this.overWindows = severe ? 2 : (this.overWindows || 0) + 1;
      if (this.overWindows < 2) return; // require two consecutive overloaded windows
      this.overWindows = 0;
      const idx = TIER_ORDER.indexOf(this.autoTier);
      if (idx < TIER_ORDER.length - 1) {
        this.autoTier = TIER_ORDER[idx + 1];
        this.autoDyn = 1;
        this.lastDowngradeAt = now;
        this.lastGovernorAction = `down:${this.autoTier}`;
        this.apply(this.autoTier);
        this.governorCooldownUntil = now + 1700;
        this.app.onAutoQuality?.(this.autoTier, 'down');
      } else if (this.autoDyn > 0.66) {
        // lowest tier still overloaded: drop dynamic resolution in ~9% steps
        this.autoDyn = Math.max(0.66, this.autoDyn - 0.09);
        this._applyDprAndSize();
        this.lastDowngradeAt = now;
        this.lastGovernorAction = 'down:dyn';
        this._resetMeasurements(14);
        this.governorCooldownUntil = now + 1700;
        this.app.onAutoQuality?.(this.autoTier, 'dyn');
      }
    } else if (avgUnder && p95Under) {
      this.overWindows = 0;
      this.stableWindows++;
      const idx = TIER_ORDER.indexOf(this.autoTier);
      const canUpgrade = idx > 0 && this.autoDyn >= 0.999;
      if (canUpgrade) {
        if (this.stableWindows >= 12 && now - this.lastDowngradeAt > 14000) {
          this.autoTier = TIER_ORDER[idx - 1];
          this.lastDowngradeAt = now;
          this.lastGovernorAction = `up:${this.autoTier}`;
          this.apply(this.autoTier);
          this.governorCooldownUntil = now + 1700;
          this.app.onAutoQuality?.(this.autoTier, 'up');
        }
      } else if (this.autoDyn < 1 && this.stableWindows >= 8 && now - this.lastDowngradeAt > 12000) {
        this.autoDyn = Math.min(1, this.autoDyn + 0.05);
        this._applyDprAndSize();
        this.lastDowngradeAt = now;
        this.lastGovernorAction = 'up:dyn';
        this._resetMeasurements(12);
        this.governorCooldownUntil = now + 1500;
      }
    } else {
      this.stableWindows = Math.max(0, this.stableWindows - 1);
    }
  }

  render(dt) {
    this.renderer.info.reset();
    const sun = this.world.sun;
    if (sun && sun.castShadow) {
      const idle = this.app.state === 'menu' || this.app.paused;
      const every = idle ? Math.max(this.shadowEvery, 4) : this.shadowEvery;
      if (every <= 1) {
        this.renderer.shadowMap.needsUpdate = true;
      } else {
        const doShadow = (this._shadowTick % every) === 0;
        this._shadowTick = (this._shadowTick + 1) % every;
        this.renderer.shadowMap.needsUpdate = doShadow;
      }
    }
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }
}