// IRONVEIL // 钢铁防线 — application entry: boot, main loop, input, placement preview, dev verification.
import * as THREE from 'three';
import { createWorld } from './world.js';
import { VfxSystem } from './vfx.js';
import { AudioEngine } from './audio.js';
import { Game } from './game.js';
import { UI } from './ui.js';
import { CameraRig } from './camera.js';
import { QualityManager, QUALITY_PRESETS } from './quality.js';
import { SECURITY_CONFIG } from './security.js';
import { TOWERS, TOWER_ORDER, ENEMIES, PATH_POINTS } from './config.js';
import { getTowerTemplate, getCommonBase, getBaseAccent } from './towers.js';
import { LANManager, LAN, LAN_UNITS, LAN_UNIT_MAP } from './lan.js';

const SETTINGS_KEY = 'ironveil-settings-v1';
const ROMAN = ['I', 'II', 'III'];
const DEFAULT_SETTINGS = Object.freeze({
  quality: 'ultra', targetFps: 0, rayTrace: true, bloom: true, showPerfHud: true, shake: true, sound: true, volume: 0.55,
});

function loadSettings() {
  const s = { ...DEFAULT_SETTINGS };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        if (typeof p.quality === 'string' && (p.quality === 'auto' || QUALITY_PRESETS[p.quality])) s.quality = p.quality;
        if ([0, 60, 120, 144].includes(Number(p.targetFps))) s.targetFps = Number(p.targetFps);
        for (const k of ['rayTrace', 'bloom', 'showPerfHud', 'shake', 'sound']) if (typeof p[k] === 'boolean') s[k] = p[k];
        if (typeof p.volume === 'number' && isFinite(p.volume)) s.volume = Math.max(0, Math.min(1, p.volume));
      }
    }
  } catch (e) { /* ignore corrupted settings */ }
  return s;
}
function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ ...DEFAULT_SETTINGS, ...s })); } catch (e) { /* ignore */ }
}
function b64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const KEY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

function showBootError(err) {
  try {
    const boot = document.getElementById('boot-screen');
    if (boot) boot.classList.add('done');
    const el = document.getElementById('boot-error');
    if (!el) return;
    el.classList.remove('hidden');
    el.innerHTML = '';
    const card = document.createElement('div'); card.className = 'be-card';
    const h = document.createElement('h2'); h.textContent = '无法启动 3D 渲染';
    const p1 = document.createElement('p'); p1.textContent = 'IRONVEIL 需要支持 WebGL2 的图形环境。请确认已安装显卡驱动（或在设置中开启硬件加速），然后重新启动应用。';
    const p2 = document.createElement('p'); p2.textContent = '错误详情：';
    const code = document.createElement('code'); code.textContent = String((err && (err.stack || err.message)) || err);
    card.append(h, p1, p2, code); el.appendChild(card);
  } catch (e) { /* ignore */ }
}

class IronveilApp {
  constructor(canvas) {
    this.canvas = canvas;
    this.state = 'menu';
    this.paused = false;
    this.settings = loadSettings();
    this.keys = new Set();
    this.wireframeOn = false;
    this.viewW = window.innerWidth; this.viewH = window.innerHeight;
    this.gpuName = 'WebGL2';
    this.time = 0; this.lastRawDt = 0.016;
    this.lastFrameTime = 0; this._perfCalcAt = 0; this._booted = false; this._fatal = false;
    this._lastAutoToast = 0; this._lastAutoKind = '';
    this._tmpGP = { x: 0, y: 0, z: 0 };
    this._ndc = new THREE.Vector2();
    this._raycaster = new THREE.Raycaster();
    this._pv = new THREE.Vector3();
    this._barPoint = new THREE.Vector3();
    this._proj = { x: 0, y: 0, visible: false };
    this.pointer = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.5, inside: false };
    this.drag = null;
    this.hover = { valid: false, reason: '' };
    this.vfxQuality = { vfxScale: 1.0, scorch: true };
    this.perf = {
      fps: 60, frameMs: 16.7, low1: 60, dpr: 1, resW: 0, resH: 0, calls: 0, tris: 0, geos: 0, texs: 0,
      heapMB: null, qualityKey: 'ultra', qualityLabel: '极致', auto: false, effectiveTarget: 0, displayHz: 60,
      targetSetting: 0, gpu: 'WebGL2', rtOn: true, bloomOn: true, msaa: 0,
    };
    this._frameBound = this._frame.bind(this);
  }

  // ============================================================ boot
  boot() {
    const canvas = this.canvas;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas, antialias: true, alpha: false, stencil: false, depth: true,
        powerPreference: 'high-performance', preserveDrawingBuffer: false,
      });
    } catch (err) {
      showBootError(err);
      return false;
    }
    this.renderer = renderer;
    renderer.setClearColor(0x0a0d11, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.info.autoReset = false;
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      this.gpuName = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : (gl.getParameter(gl.RENDERER) || 'WebGL2'));
    } catch (e) { this.gpuName = 'WebGL2'; }
    this.perf.gpu = this.gpuName;

    this.world = createWorld(renderer, { quality: this.settings.quality, gpuName: this.gpuName });
    this.perf.texRes = this.world.texRes;
    this.scene = this.world.scene;
    this.camera = new THREE.PerspectiveCamera(42, this.viewW / this.viewH, 0.5, 900);
    this.rig = new CameraRig(this.camera);
    this.vfx = new VfxSystem(this.scene, this.world.env, this.vfxQuality);
    this.audio = new AudioEngine();
    this.audio.enabled = !!this.settings.sound;
    this.audio.volume = this.settings.volume;
    this.game = new Game({
      scene: this.scene, world: this.world, vfx: this.vfx, audio: this.audio,
      mats: this.world.mats, env: this.world.env,
    });
    this.lan = new LANManager(this);
    this.game.onLanCoreDamage = (dmg, hp) => { if (this.lan) this.lan.onLocalCoreDamaged(dmg, hp); };
    this.game.onLocalTowerChange = (act, tower) => this.onLocalTowerChange(act, tower);
    this.quality = new QualityManager(this);
    this.ui = new UI(this);
    this.game.ui = this.ui;
    this._createIndicators();
    this._bind();
    this.quality._applyDprAndSize();
    this.quality._refreshMeta();
    this.lastFrameTime = performance.now();
    requestAnimationFrame(this._frameBound);
    return true;
  }

  _createIndicators() {
    // placement ghost
    this.ghostMat = new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.66, depthWrite: false, toneMapped: false, color: 0x9dffc0,
    });
    this.ghostGroup = new THREE.Group();
    this.ghostGroup.visible = false;
    this.scene.add(this.ghostGroup);
    this.ghostType = null;

    const ringGeo = new THREE.RingGeometry(0.955, 1.0, 96, 1); ringGeo.rotateX(-Math.PI / 2);
    const innerGeo = new THREE.RingGeometry(0.486, 0.5, 72, 1); innerGeo.rotateX(-Math.PI / 2);
    const mkMat = (op) => new THREE.MeshBasicMaterial({
      color: 0x8dffb8, transparent: true, opacity: op, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
    });
    this.rangeMat = mkMat(0.6); this.rangeInnerMat = mkMat(0.25);
    this.rangeRing = new THREE.Mesh(ringGeo, this.rangeMat);
    this.rangeInner = new THREE.Mesh(innerGeo, this.rangeInnerMat);
    for (const m of [this.rangeRing, this.rangeInner]) {
      m.visible = false; m.frustumCulled = false; m.renderOrder = 40;
      this.scene.add(m);
    }
  }

  _buildGhost(type) {
    this.ghostType = type;
    this.ghostGroup.clear();
    const add = (geo, parent = this.ghostGroup) => {
      if (!geo) return;
      const mesh = new THREE.Mesh(geo, this.ghostMat);
      mesh.castShadow = false; mesh.receiveShadow = false; mesh.renderOrder = 6;
      parent.add(mesh);
    };
    const base = getCommonBase();
    add(base.concreteGeo); add(base.metalGeo); add(getBaseAccent(type));
    const head = new THREE.Group(); head.position.y = 0.84; head.rotation.y = 0.6; this.ghostGroup.add(head);
    const pitch = new THREE.Group(); head.add(pitch);
    const spin = new THREE.Group(); pitch.add(spin);
    const tpl = getTowerTemplate(type, 1);
    add(tpl.metal, head); add(tpl.glow, head); add(tpl.barrelMetal, spin);
    if (type === 'vulcan') { pitch.position.set(0, 0.28, 0.55); pitch.rotation.x = -0.05; spin.position.z = 0.06; }
    else if (type === 'mortar') { pitch.position.set(0, 0.78, 0.12); pitch.rotation.x = -0.98; }
    else if (type === 'railgun') { pitch.position.set(0, 0.4, 0.72); pitch.rotation.x = 0.02; }
    else if (type === 'missile') { pitch.position.set(0, 1.28, 0.02); pitch.rotation.x = -0.28; spin.position.z = 0.16; }
  }

  _setRangeRing(x, y, z, radius, color, opacity, t = performance.now() * 0.0032) {
    const pulse = 0.84 + 0.16 * Math.sin(t);
    this.rangeRing.visible = true; this.rangeInner.visible = true;
    this.rangeRing.position.set(x, y, z);
    this.rangeRing.scale.set(radius, 1, radius);
    this.rangeInner.position.set(x, y, z);
    this.rangeInner.scale.set(radius * 0.5, 1, radius * 0.5);
    this.rangeMat.color.setHex(color); this.rangeInnerMat.color.setHex(color);
    this.rangeMat.opacity = opacity * pulse;
    this.rangeInnerMat.opacity = opacity * 0.38 * pulse;
  }

  // ============================================================ event wiring
  _bind() {
    const c = this.canvas;
    window.addEventListener('resize', () => {
      if (!this.quality) return;
      this.rig && (this.rig.viewW = window.innerWidth, this.rig.viewH = window.innerHeight);
      this.quality.resize();
    });
    window.addEventListener('blur', () => { this.keys.clear(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.game && this.game.state === 'playing' && !this.paused && !this.ui.modalOpen()) this.setPaused(true);
    });

    // blur buttons after clicks so Space/Enter never re-trigger them during play
    window.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('button');
      if (b) setTimeout(() => { try { b.blur(); } catch (err) { /* ignore */ } }, 0);
    }, true);

    // pointer
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('dragstart', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      this.ensureAudio();
      this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.inside = true;
      if (this.state === 'menu') return;
      try { c.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (e.button === 0) {
        this.drag = { mode: 'left', x: e.clientX, y: e.clientY, moved: 0, pointerId: e.pointerId };
      } else if (e.button === 2) {
        this.drag = { mode: 'rotate', x: e.clientX, y: e.clientY, moved: 0, pointerId: e.pointerId };
        e.preventDefault();
      } else if (e.button === 1) {
        this.drag = { mode: 'pan', x: e.clientX, y: e.clientY, moved: 0, pointerId: e.pointerId };
        e.preventDefault();
      }
    });
    c.addEventListener('pointermove', (e) => {
      this.pointer.x = e.clientX; this.pointer.y = e.clientY; this.pointer.inside = true;
      const d = this.drag;
      if (!d) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
      if (d.mode === 'rotate') {
        if (this.state !== 'menu' && !this.paused && !this.ui.modalOpen()) this.rig.rotateBy(dx, dy);
      } else if (d.mode === 'pan') {
        if (this.state !== 'menu' && !this.paused && !this.ui.modalOpen()) this.rig.panBy(dx, dy);
      }
    });
    const endDrag = (e) => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      try { c.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (e.type === 'pointercancel') return;
      if (d.mode === 'left' && d.moved < 7 && e.button === 0) {
        this._handleLeftClick(e);
      } else if (d.mode === 'rotate' && d.moved < 7 && e.button === 2) {
        if (this.state === 'playing' && (this.game.buildType || this.game.selectedTower)) {
          this.clearSelectionAndBuild();
          this.audio.play('ui');
        }
      }
    };
    c.addEventListener('pointerup', endDrag);
    c.addEventListener('pointercancel', endDrag);
    c.addEventListener('pointerleave', () => { if (!this.drag) this.pointer.inside = false; });
    c.addEventListener('wheel', (e) => {
      if (this.state === 'menu' || this.ui.modalOpen()) return;
      e.preventDefault();
      if (this.paused) return;
      this.rig.zoomBy(e.deltaY);
    }, { passive: false });

    // keyboard
    window.addEventListener('keydown', (e) => this._onKeyDown(e));
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); });
    window.addEventListener('pointerdown', () => this.ensureAudio(), true);
  }

  _onKeyDown(e) {
    if (e.code === 'F11') { e.preventDefault(); this.toggleFullscreen(); return; }
    if (e.defaultPrevented) return;
    if (e.key === 'Escape' && this.ui.isLanModalOpen()) { e.preventDefault(); this.ui.closeLanModal(); return; }
    if (this.ui.modalOpen() || this.ui.isSettingsOpen()) return;
    const t = e.target, tag = t && t.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const code = e.code;

    if (this.game.state === 'playing' && !this.paused && !this.ui.isDevModalOpen()) {
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
        this.keys.add(code);
        if (code.startsWith('Arrow')) e.preventDefault();
      }
    }

    if (e.key === 'Escape') {
      if (this.ui.isPausedShown()) { this.setPaused(false); return; }
      if (this.game.dev.unlocked && this.ui.devPanelOpen) { this.ui.toggleDevPanel(false); return; }
      if (this.state === 'playing' && (this.game.buildType || this.game.selectedTower)) {
        this.clearSelectionAndBuild(); return;
      }
      if (this.state === 'playing') { this.setPaused(true); return; }
      return;
    }
    if (code === 'Backquote') {
      if (this.game.dev.unlocked) { e.preventDefault(); this.ui.toggleDevPanel(); }
      return;
    }
    if (this.state === 'menu') {
      if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); this.startFromMenu(); }
      return;
    }
    if (this.game.state !== 'playing') return;
    if (code === 'Space') { e.preventDefault(); if (!e.repeat) this.togglePause(); return; }
    if (this.paused) return;
    if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) this.callNextWave(); return; }
    if (e.key >= '1' && e.key <= '9') { if (!e.repeat) this.toggleBuildType(TOWER_ORDER[Number(e.key) - 1]); return; }
    if (this.game.mode === 'lan' && /^F[1-5]$/.test(e.key)) {
      e.preventDefault();
      if (!e.repeat) this.deployAttackCar(LAN_UNITS[Number(e.key.slice(1)) - 1].id);
      return;
    }
    switch (code) {
      case 'KeyU': if (!e.repeat) this.attemptUpgradeSelected(); break;
      case 'KeyX': case 'Delete': if (!e.repeat) this.attemptSellSelected(); break;
      case 'KeyR': case 'KeyC': if (!e.repeat) this.resetCamera(); break;
      case 'KeyT': case 'Tab': e.preventDefault(); if (!e.repeat) this._cycleSpeed(); break;
      case 'KeyP': if (!e.repeat) this.togglePause(); break;
      default: break;
    }
  }

  toggleFullscreen() {
    try {
      if (window.chrome && window.chrome.webview && typeof window.chrome.webview.postMessage === 'function') {
        window.chrome.webview.postMessage({ type: 'toggleFullscreen' });
        return;
      }
      if (!document.fullscreenElement) document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
      else document.exitFullscreen && document.exitFullscreen();
    } catch (e) { /* ignore */ }
  }

  ensureAudio() {
    if (!this.audio) return;
    if (!this.audio.ctx) {
      if (!this.settings.sound) return;
      this.audio.init();
    } else if (this.audio.ctx.state === 'suspended') {
      try { this.audio.ctx.resume(); } catch (e) { /* ignore */ }
    }
    this.audio.setEnabled(!!this.settings.sound);
    this.audio.setVolume(this.settings.volume);
  }

  _blur() {
    const el = document.activeElement;
    if (el && typeof el.blur === 'function') { try { el.blur(); } catch (e) { /* ignore */ } }
  }

  // ============================================================ game flow
  startFromMenu(mode = 'campaign') {
    if (this.state !== 'menu') return;
    this.ensureAudio();
    this.ui.hideStart();
    this.ui.resetForNewRun();
    this.ui.showHud();
    this.rig.startPlay(false);
    this.game.startGame(mode);
    this.state = this.game.state;
    this.paused = false; this.keys.clear(); this.drag = null;
    this.quality._resetMeasurements(12);
    this.quality.governorCooldownUntil = performance.now() + 1400;
    this.ui.syncHud();
    this.ui.updateDevUI();
    this._blur();
  }

  // ============================================================ LAN 1V1 对战
  startLanMatch(isGuest = false) {
    if (!this.lan) return;
    const peer = this.lan.peerName || '对手';
    this.ensureAudio();
    this.ui.closeLanModal(true);
    this.ui.hideStart();
    this.ui.resetForNewRun();
    this.ui.showHud();
    this.rig.startPlay(false);
    this.game.lan.peerName = peer;
    this.game.startGame('lan');
    this.state = this.game.state;
    this.paused = false; this.keys.clear(); this.drag = null;
    this.lan.inMatch = true;
    this.lan.resetMatchStats();
    this.lan.iWantRematch = false;
    this.lan.peerWantsRematch = false;
    this.lan.peerLeft = false;
    this.lan.error = '';
    this.lan.startPing();
    this.quality._resetMeasurements(12);
    this.quality.governorCooldownUntil = performance.now() + 1400;
    this.ui.syncHud();
    this.ui.updateDevUI();
    this.ui.refreshLanLobby();
    this._blur();
  }

  // 派出攻击车：扣除信用点，通过局域网通知对手生成
  deployAttackCar(unitId) {
    const unit = LAN_UNIT_MAP[unitId];
    if (!unit) return;
    const g = this.game, lan = this.lan;
    if (!g || g.mode !== 'lan' || g.state !== 'playing') return;
    if (this.paused) { this.ui.toast('暂停中无法派出攻击车', 'warn'); return; }
    if (this.ui.modalOpen()) return;
    if (!lan || !lan.connected || lan.peerLeft) { this.ui.toast('与对手的连接已断开，无法派出攻击车', 'bad'); return; }
    if (!g.dev.infiniteCredits && g.credits < unit.cost) {
      this.ui.toast(`信用点不足：${unit.name} 需要 ${unit.cost}，还差 ${unit.cost - Math.floor(g.credits)}`, 'warn');
      this.audio.play('error');
      return;
    }
    if (!g.spend(unit.cost)) { this.ui.toast('信用点不足', 'warn'); return; }
    g.stats.creditsSpent += unit.cost;
    const aid = lan.sendAttack(unit.id);
    if (!aid) {
      // 发送失败时退还信用点，避免白白损失
      g.addCredits(unit.cost); g.stats.creditsSpent = Math.max(0, g.stats.creditsSpent - unit.cost);
      this.ui.toast('发送失败：与对手的连接已断开', 'bad');
      return;
    }
    g.lan.attacksSent = lan.attacksSent;
    const sx = PATH_POINTS[0][0], sz = PATH_POINTS[0][1];
    this.vfx.spawnRing(new THREE.Vector3(sx, 1.4, sz), 5.5, { color: [0.6, 1.8, 2.6], opacity: 0.8, life: 0.7 });
    this.audio.play('missile', 0.6);
    this.ui.toast(`已派出 ${unit.name}（−${unit.cost}）→ 正在突袭 ${lan.peerName || '对手'} 基地`, 'info');
    this.ui.syncHud();
  }

  // 对手派出的攻击车抵达本方公路入口：生成敌方单位冲向本方核心。返回是否成功生成（用于回执）
  onLanIncomingAttack(unit, n = 1) {
    const g = this.game, lan = this.lan;
    if (!g || g.mode !== 'lan' || g.state !== 'playing' || !lan) return false;
    const def = ENEMIES[unit];
    if (!def) { console.warn('[LAN] 未知攻击车类型:', unit); return false; }
    const count = Math.max(1, Math.min(4, Number(n) || 1));
    const hpScale = 1 + g.lan.elapsed * LAN.hpGrowthPerSec;
    lan.incomingCount += count;
    for (let i = 0; i < count; i++) {
      const lane = count === 1 ? 0 : (i - (count - 1) / 2) * 0.9;
      g.spawnEnemy(unit, { wave: 1, hpScale, lane });
    }
    if (unit === 'boss') {
      this.ui.showBanner('敌方要塞来袭', `${lan.peerName || '对手'} 派出了利维坦要塞 —— 集中所有火力！`, 'boss');
      this.audio.play('boss');
    } else if (count >= 2) {
      this.ui.showBanner(`敌方 ${def.name} ×${count} 来袭`, '攻击车已进入公路，尽快拦截', 'wave');
      this.audio.play('waveStart', 0.7);
    } else {
      this.ui.toast(`敌方攻击车来袭：${def.name}`, 'warn');
      this.audio.play('waveStart', 0.55);
    }
    this.ui.syncHud();
    return true;
  }

  // 对手确认：我方派出的攻击车已经出现在他的公路上
  onLanAttackAcked(aid) {
    const g = this.game, lan = this.lan;
    if (g) g.lan.attacksSent = lan ? lan.attacksSent : g.lan.attacksSent;
    this.ui.updateLanHud();
  }

  // 己方防御车建造 / 升级 / 出售 → 同步给对手，让他能看到我的防御车布局
  onLocalTowerChange(act, tower) {
    const lan = this.lan, g = this.game;
    if (!g || !lan) return;
    if (g.mode !== 'lan' || g.state !== 'playing' || !lan.inMatch || !lan.connected) return;
    if (act === 'clear') { lan.send({ op: 'tower', act: 'clear' }); return; }
    if (!tower) return;
    if (act === 'build') {
      const tid = ++lan.towerSeq;
      tower._netId = tid;
      lan.send({ op: 'tower', act: 'build', tid, type: tower.type, gx: Math.round(tower.x * 100) / 100, gz: Math.round(tower.z * 100) / 100, level: tower.level || 1 });
    } else if (act === 'upgrade') {
      if (tower._netId) lan.send({ op: 'tower', act: 'upgrade', tid: tower._netId, level: tower.level || 1 });
    } else if (act === 'sell') {
      if (tower._netId) { lan.send({ op: 'tower', act: 'sell', tid: tower._netId }); tower._netId = 0; }
    }
  }

  // 对手的防御车变化 → 在本方地图上生成 / 升级 / 移除红色镜像（仅展示，不参与战斗）
  onLanPeerTower(m) {
    const g = this.game;
    if (!g || !m || g.mode !== 'lan') return;
    if (m.act === 'build') {
      const ok = g.addGhostTower({ id: m.tid, type: m.type, x: m.gx, z: m.gz, level: m.level });
      if (ok) {
        const def = TOWERS[m.type];
        this.ui.toast(`对手部署了防御车：${def ? def.name : m.type}`, 'info');
        this.ui.updateLanHud();
      }
    } else if (m.act === 'upgrade') {
      g.upgradeGhostTower(m.tid, m.level);
    } else if (m.act === 'sell') {
      g.removeGhostTower(m.tid);
    } else if (m.act === 'clear') {
      g.clearGhostTowers();
    }
  }

  // 对手核心被击毁（或对手离开被判负）
  onLanOpponentDead(byLeave = false) {
    const g = this.game;
    if (!g || g.mode !== 'lan' || g.state !== 'playing') return;
    g.lan.byLeave = !!byLeave;
    g.endGame(true);
    if (!byLeave) this.ui.toast(`${this.lan ? this.lan.peerName : '对手'} 的基地核心已被摧毁 · 胜利！`, 'good');
  }

  restartGame() {
    if (this.state === 'menu') { this.startFromMenu(); return; }
    if (this.game.mode === 'lan') {
      if (this.lan && this.lan.inMatch && this.lan.connected) { this.lan.requestRematch(); return; }
      this.ui.toast(this.lan && this.lan.peerLeft ? '对手已离开，无法再战 · 返回主菜单' : '与对手的连接已断开 · 返回主菜单', 'warn');
      this.returnToMenu();
      return;
    }
    this.ensureAudio();
    this.paused = false; this.keys.clear(); this.drag = null;
    this.ui.resetForNewRun();
    this.ui.hideStart();
    this.ui.showHud();
    this.rig.startPlay(true);
    this.game.restart();
    this.state = this.game.state;
    this.quality._resetMeasurements(10);
    this.quality.governorCooldownUntil = performance.now() + 1000;
    this.ui.syncHud();
    this.ui.updateDevUI();
    this._blur();
  }

  returnToMenu() {
    if (this.lan) this.lan.onLocalExit();
    this.paused = false; this.keys.clear(); this.drag = null;
    this.game.toMenu();
    this.state = 'menu';
    this.ui.resetForNewRun();
    this.ui.devPanelOpen = false;
    this.ui.updateDevUI();
    this.ui.showStart();
    this.ui.syncHud();
    this._blur();
  }

  setPaused(v) {
    if (this.game.state !== 'playing') return;
    v = !!v;
    if (v === this.paused) return;
    this.paused = v;
    if (v) { this.keys.clear(); this.drag = null; }
    this.ui.setPauseVisible(v);
    this.ui.syncHud();
    this._blur();
  }

  togglePause() {
    if (this.game.state !== 'playing' || this.ui.modalOpen()) return;
    this.setPaused(!this.paused);
  }

  callNextWave() {
    if (this.state !== 'playing' || this.paused || this.ui.modalOpen()) return;
    if (this.game.phase === 'prep') {
      if (this.game.startWave()) this.ui.syncHud();
    }
  }

  setSpeed(v) {
    if (this.state !== 'playing') return;
    if (v === 0) v = 1;
    this.game.setSpeed(v);
    this.ui.syncHud();
    this.ui.updateDevUI();
  }

  _cycleSpeed() {
    const opts = [1, 2, 3];
    const idx = opts.indexOf(this.game.speed);
    this.setSpeed(opts[(idx + 1) % opts.length]);
  }

  resetCamera() {
    if (this.state === 'menu') return;
    this.rig.resetPlay();
    this.audio.play('ui');
  }

  // ============================================================ selection & placement
  toggleBuildType(type) {
    if (this.state !== 'playing') return;
    if (this.paused) { this.ui.toast('暂停中无法部署防御塔', 'warn'); return; }
    if (!TOWERS[type]) return;
    if (this.game.buildType === type) {
      this.game.buildType = null;
      this.ui.syncSelection(null, null, null);
      this.audio.play('ui');
      return;
    }
    this.game.buildType = type; this.game.selectedTower = null;
    this.ui.syncSelection(null, type, null);
    this.audio.play('ui');
    const def = TOWERS[type];
    if (!this.game.dev.infiniteCredits && this.game.credits < def.cost) {
      this.ui.toast(`信用点不足：${def.name} 需要 ${def.cost}，还差 ${def.cost - Math.floor(this.game.credits)}`, 'warn');
    }
  }

  selectTower(tower) {
    if (!tower || !this.game.towers.includes(tower)) return;
    this.game.buildType = null; this.game.selectedTower = tower;
    this.ui.syncSelection(tower, null, null);
  }

  clearSelectionAndBuild() {
    if (!this.game) return;
    const had = this.game.buildType || this.game.selectedTower;
    this.game.buildType = null; this.game.selectedTower = null;
    this.ui.syncSelection(null, null, null);
    return had;
  }

  attemptUpgradeSelected() {
    const t = this.game.selectedTower;
    if (!t) { this.ui.toast('请先选择一座防御塔', 'info'); return; }
    if (t.level >= 3) { this.ui.toast('该防御塔已达最高等级', 'warn'); return; }
    const r = this.game.upgradeTower(t);
    if (!r.ok) {
      this.ui.toast(r.reason || '无法升级', 'bad');
      this.audio.play('error');
      return;
    }
    this.ui.syncSelection(t, null, null);
    this.ui.toast(`${t.def.name} 已升级至 Mk ${ROMAN[r.level - 1]}`, 'good');
  }

  attemptSellSelected() {
    const t = this.game.selectedTower;
    if (!t) { this.ui.toast('请先选择一座防御塔', 'info'); return; }
    const name = t.def.name;
    const refund = this.game.sellTower(t);
    this.ui.toast(`已出售 ${name} · 返还 ${refund} 信用点`, 'info');
  }

  _handleLeftClick(e) {
    if (this.state !== 'playing' || this.paused || this.ui.modalOpen()) return;
    const hit = this._pickTower(e.clientX, e.clientY);
    if (hit) { this.selectTower(hit); this.audio.play('ui'); return; }
    const type = this.game.buildType;
    if (type) {
      const gp = this._groundAtClient(e.clientX, e.clientY, this._tmpGP);
      if (!gp) { this.ui.toast('请选择战场内的可部署地面', 'warn'); return; }
      const r = this.game.tryBuild(type, gp.x, gp.z);
      if (!r.ok) {
        this.ui.toast(r.reason || '无法在此部署', 'bad');
        this.audio.play('error');
      } else {
        this.ui.syncHud();
      }
      return;
    }
    if (this.game.selectedTower) this.clearSelectionAndBuild();
  }

  _pickTower(cx, cy) {
    this._ndc.set((cx / this.viewW) * 2 - 1, -(cy / this.viewH) * 2 + 1);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const ray = this._raycaster.ray;
    let best = null, bestD = 2.4 * 2.4;
    for (const t of this.game.towers) {
      this._pv.set(t.x, t.y + 1.6, t.z);
      const d = ray.distanceSqToPoint(this._pv);
      if (d < bestD) { bestD = d; best = t; }
    }
    return best;
  }

  _groundAtClient(cx, cy, out) {
    this._ndc.set((cx / this.viewW) * 2 - 1, -(cy / this.viewH) * 2 + 1);
    this._raycaster.setFromCamera(this._ndc, this.camera);
    const o = this._raycaster.ray.origin, d = this._raycaster.ray.direction;
    if (Math.abs(d.y) < 1e-4) return null;
    let planeY = 0.5, t = 0, x = 0, z = 0, y = 0;
    for (let i = 0; i < 2; i++) {
      t = (planeY - o.y) / d.y;
      if (!(t > 0) || !isFinite(t) || t > 500) return null;
      x = o.x + d.x * t; z = o.z + d.z * t;
      if (Math.abs(x) > 140 || Math.abs(z) > 140) return null;
      y = this.world.terrainHeight(x, z);
      planeY = y;
    }
    out.x = x; out.y = y; out.z = z;
    return out;
  }

  _updateHoverAndPreview() {
    const g = this.game;
    const active = g.state === 'playing' && !this.paused && !this.ui.modalOpen();
    if (!active) {
      this.ghostGroup.visible = false; this.rangeRing.visible = false; this.rangeInner.visible = false;
      this.hover.valid = false; return;
    }
    if (g.buildType) {
      const type = g.buildType;
      if (this.ghostType !== type) this._buildGhost(type);
      if (!this.pointer.inside) {
        this.ghostGroup.visible = false; this.rangeRing.visible = false; this.rangeInner.visible = false; return;
      }
      const gp = this._groundAtClient(this.pointer.x, this.pointer.y, this._tmpGP);
      if (!gp) {
        this.ghostGroup.visible = false; this.rangeRing.visible = false; this.rangeInner.visible = false; return;
      }
      const def = TOWERS[type];
      const res = g.canPlace(type, gp.x, gp.z);
      const afford = g.dev.infiniteCredits || g.credits >= def.cost;
      const valid = res.ok && afford;
      this.ghostGroup.position.set(gp.x, gp.y - 0.08, gp.z);
      this.ghostGroup.visible = true;
      this.ghostMat.color.setHex(valid ? 0x9dffc0 : 0xff6a5a);
      this.ghostMat.opacity = valid ? 0.66 : 0.46;
      this._setRangeRing(gp.x, gp.y + 0.36, gp.z, def.levels[0].range, valid ? 0x8dffb8 : 0xff6350, 0.62);
      this.hover.valid = valid;
      this.hover.reason = !res.ok ? res.reason : (!afford ? '信用点不足' : '');
    } else if (g.selectedTower && g.towers.includes(g.selectedTower)) {
      const t = g.selectedTower;
      const lvl = t.def.levels[t.level - 1];
      this.ghostGroup.visible = false;
      this._setRangeRing(t.x, this.world.terrainHeight(t.x, t.z) + 0.38, t.z, lvl.range, t.def.accentHex ?? 0xffaa55, 0.44);
    } else {
      this.ghostGroup.visible = false; this.rangeRing.visible = false; this.rangeInner.visible = false;
    }
  }

  // ============================================================ settings & quality callbacks
  updateSetting(key, val) {
    const s = this.settings, q = this.quality;
    switch (key) {
      case 'quality': {
        const cur = q.qualityKey;
        s.quality = (val === 'auto' || QUALITY_PRESETS[val]) ? val : 'auto';
        if (s.quality === 'auto') {
          q.autoDyn = 1;
          // software -> performance; integrated GPU -> balanced; discrete GPU -> high (keep ultra if selected)
          q.autoTier = q.isSoftware ? 'performance' : (q.isIntegrated ? 'balanced' : (cur === 'ultra' ? 'ultra' : 'high'));
          q.apply(q.autoTier, true);
          q.governorCooldownUntil = performance.now() + 1800;
        } else {
          q.autoTier = s.quality;
          q.autoDyn = 1;
          q.apply(s.quality);
        }
        break;
      }
      case 'targetFps': {
        const n = Number(val);
        s.targetFps = [0, 60, 120, 144].includes(n) ? n : 60;
        q._resetMeasurements(12);
        q.governorCooldownUntil = performance.now() + 1400;
        q._refreshMeta();
        break;
      }
      case 'rayTrace':
        s.rayTrace = !!val; q.rebuildComposer(); q._refreshMeta(); break;
      case 'bloom':
        s.bloom = !!val; q.rebuildComposer(); q._refreshMeta(); break;
      case 'showPerfHud':
        s.showPerfHud = !!val; this.ui._updatePerf(); break;
      case 'shake':
        s.shake = !!val; break;
      case 'sound':
        s.sound = !!val;
        if (s.sound) this.ensureAudio(); else if (this.audio && this.audio.ctx) this.audio.setEnabled(false);
        break;
      case 'volume':
        s.volume = Math.max(0, Math.min(1, Number(val) || 0));
        if (this.audio) this.audio.setVolume(s.volume);
        break;
      default: break;
    }
    saveSettings(s);
  }

  onAutoQuality(tier, kind) {
    const now = performance.now();
    if (kind === 'dyn') {
      if (now - this._lastAutoToast < 3500) return;
      this._lastAutoToast = now;
      this.ui?.toast(`帧率保护：动态分辨率降至 ${Math.round(this.quality.currentDpr * 100)}%`, 'info');
      return;
    }
    if (now - this._lastAutoToast < 2800 && kind === this._lastAutoKind) return;
    this._lastAutoToast = now; this._lastAutoKind = kind;
    const label = QUALITY_PRESETS[tier]?.label || tier;
    if (kind === 'down') this.ui?.toast(`帧率保护：自动画质已调整为「${label}」`, 'info');
    else if (kind === 'up') this.ui?.toast(`性能充裕：自动画质已提升至「${label}」`, 'good');
  }

  // ============================================================ developer mode
  async verifyDevKey(raw) {
    const cleaned = String(raw || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (cleaned.length !== SECURITY_CONFIG.keyLength) {
      return { ok: false, error: `需要 50 位访问密钥（当前 ${cleaned.length} 位）` };
    }
    for (const ch of cleaned) if (!KEY_ALPHABET.includes(ch)) return { ok: false, error: `包含非法字符「${ch}」` };
    try {
      const subtle = window.crypto && window.crypto.subtle;
      if (!subtle) return { ok: false, error: 'WebCrypto 不可用，无法校验密钥' };
      const enc = new TextEncoder();
      const key = await subtle.importKey('raw', enc.encode(cleaned), 'PBKDF2', false, ['deriveBits']);
      const bits = await subtle.deriveBits({
        name: 'PBKDF2', salt: b64ToBytes(SECURITY_CONFIG.saltB64),
        iterations: SECURITY_CONFIG.iterations, hash: 'SHA-256',
      }, key, 256);
      const derived = new Uint8Array(bits);
      const verifier = b64ToBytes(SECURITY_CONFIG.verifierB64);
      let diff = 0;
      for (let i = 0; i < verifier.length; i++) diff |= derived[i] ^ verifier[i];
      if (diff !== 0) return { ok: false, error: '访问密钥无效' };
      this.game.dev.unlocked = true;
      this.ui.updateDevUI();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: '校验失败：' + (err && err.message ? err.message : '未知错误') };
    }
  }

  setWireframe(on) {
    this.wireframeOn = !!on;
    const m = this.world.mats;
    this.world.terrainMesh.material.wireframe = this.wireframeOn;
    if (this.world.roadMesh && this.world.roadMesh.material) this.world.roadMesh.material.wireframe = this.wireframeOn;
    m.metalVC.wireframe = this.wireframeOn;
    m.concreteVC.wireframe = this.wireframeOn;
    m.concrete.wireframe = this.wireframeOn;
    this.ui?.updateDevUI();
  }

  devRelock() {
    const g = this.game;
    g.dev.unlocked = false;
    g.dev.infiniteCredits = false; g.dev.coreInvincible = false; g.dev.damageMult = 1;
    g.dev.freezeEnemies = false; g.dev.oneHitKill = false; g.dev.rapidFire = false; g.dev.autoWave = false; g.dev.hideHud = false;
    if (g.credits > 99999) g.credits = 2500;
    if (g.state === 'playing') g.speed = 1;
    this.setWireframe(false);
    this.ui.devPanelOpen = false;
    this.ui.updateDevUI();
    this.ui.syncHud();
  }

  // developer-mode: force victory & PNG screenshot (uses a fresh synchronous render so the drawing buffer is valid)
  devForceWin() {
    if (this.game.state !== 'playing') return false;
    this.game.devForceWin();
    this.state = this.game.state;
    this.paused = false; this.keys.clear();
    this.ui.setPauseVisible(false);
    this.ui.syncHud();
    return true;
  }

  saveScreenshot() {
    try {
      this.quality.render(0);
      const url = this.renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `IRONVEIL-${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      return true;
    } catch (err) {
      return false;
    }
  }

  // ============================================================ projection helper (used by health bars)
  projectPoint(x, y, z) {
    const cam = this.camera, out = this._proj;
    const m = cam.matrixWorldInverse.elements;
    const vx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const vy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const vz = m[2] * x + m[6] * y + m[10] * z + m[14];
    if (vz > -0.25) { out.visible = false; return out; }
    const p = cam.projectionMatrix.elements;
    const w = -vz;
    const nx = (p[0] * vx + p[8] * vz) / w;
    const ny = (p[5] * vy + p[9] * vz) / w;
    out.x = (nx * 0.5 + 0.5) * this.viewW;
    out.y = (-ny * 0.5 + 0.5) * this.viewH;
    out.visible = true;
    return out;
  }

  // ============================================================ main loop
  _frame(now) {
    if (this._fatal) return;
    requestAnimationFrame(this._frameBound);
    try {
      this._step(now);
    } catch (err) {
      this._fatal = true;
      console.error('[IRONVEIL] fatal frame error', err);
      showBootError(err);
    }
  }

  _step(now) {
    if (!this._booted) {
      this._booted = true; this.lastFrameTime = now;
      const boot = document.getElementById('boot-screen');
      if (boot) boot.classList.add('done');
      if (this.testMode) window.__TD_READY__ = true;
    }
    let rawMs = now - this.lastFrameTime;
    this.lastFrameTime = now;
    if (!(rawMs > 0) || rawMs > 250) rawMs = 16.67;
    if (!document.hidden) this.quality.recordFrame(rawMs);
    const rawDt = Math.min(0.05, rawMs / 1000);
    this.time += rawDt; this.lastRawDt = rawDt;
    const modal = this.ui.modalOpen();

    if (this.game.state === 'playing' && !this.paused && !modal) {
      const speed = this.game.speed || 1;
      let remain = rawDt * speed;
      let steps = 0;
      while (remain > 1e-5 && steps < 16 && this.game.state === 'playing') {
        const step = Math.min(0.03, remain);
        this.game.update(step);
        remain -= step; steps++;
      }
      if (this.game.state !== 'playing') {
        this.state = this.game.state; this.paused = false; this.keys.clear();
        this.ui.setPauseVisible(false);
        this.ui.syncHud();
      }
      const fxDt = Math.min(0.09, rawDt * speed);
      this.vfx.update(fxDt, this.camera);
      this.world.update(fxDt, this.time);
    } else {
      const adt = Math.min(rawDt, 0.05);
      this.vfx.update(adt, this.camera);
      this.world.update(adt, this.time);
    }

    this.rig.update(rawDt, this);
    this._updateHoverAndPreview();
    this.ui.tick(now);
    this.quality.render(rawDt);

    if (now - this._perfCalcAt > 240) {
      this._perfCalcAt = now;
      this.quality.samplePerf(now);
      this.quality.updateGovernor(now);
    }
  }
}

// ------------------------------------------------------------ entry
const canvas = document.getElementById('game-canvas');
const app = new IronveilApp(canvas);
const params = new URLSearchParams(location.search);
app.testMode = params.has('test');
try {
  if (app.boot() && app.testMode) {
    window.__TD_TEST__ = { app, game: app.game, ui: app.ui, THREE, quality: app.quality, rig: app.rig };
  }
} catch (err) {
  console.error('[IRONVEIL] boot error', err);
  showBootError(err);
}