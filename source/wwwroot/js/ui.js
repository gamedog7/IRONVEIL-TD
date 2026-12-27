// UI layer: HUD, build bar, side panel, health bars, modals, settings and developer console.
import { TOWERS, TOWER_ORDER, WAVES, ENEMIES, getWaveConfig } from './config.js';
import { LAN, LAN_UNITS, LAN_UNIT_MAP } from './lan.js';

const $ = (id) => document.getElementById(id);
const pad2 = (n) => String(n).padStart(2, '0');
const fmtInt = (n) => Math.round(n).toLocaleString('en-US');
const ROMAN = ['I', 'II', 'III'];
const TOWER_ICON = { vulcan: 'i-t-vulcan', mortar: 'i-t-mortar', railgun: 'i-t-railgun', missile: 'i-t-missile', tesla: 'i-t-tesla', cryo: 'i-t-cryo', flame: 'i-t-flame', emp: 'i-t-emp', laser: 'i-t-laser' };
const QUALITY_NAMES = { ultra: '极致', high: '高', balanced: '均衡', performance: '性能', low: '流畅' };
const texLabel = (res) => (res >= 4096 ? '4K' : res >= 2048 ? '2K' : res >= 1024 ? '1K' : '512');
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  return `${pad2(Math.floor(sec / 60))}:${pad2(sec % 60)}`;
}

function towerStats(type, lvl) {
  const L = lvl;
  const dps = (d) => Math.round(d);
  switch (type) {
    case 'vulcan':
      return [
        { k: '单发伤害', v: L.damage }, { k: '理论 DPS', v: dps(L.damage * (1 + L.crit) / L.interval) },
        { k: '射速', v: (1 / L.interval).toFixed(1), u: '发/秒' }, { k: '射程', v: L.range.toFixed(1), u: 'm' },
        { k: '暴击率', v: Math.round(L.crit * 100), u: '%' }, { k: '对空能力', v: '有效' },
      ];
    case 'mortar':
      return [
        { k: '单发伤害', v: L.damage }, { k: '爆破半径', v: L.splash.toFixed(1), u: 'm' },
        { k: '理论 DPS', v: dps(L.damage / L.interval) }, { k: '射速', v: (1 / L.interval).toFixed(2), u: '发/秒' },
        { k: '射程', v: L.range.toFixed(0), u: 'm' }, { k: '对空能力', v: '无效' },
      ];
    case 'railgun':
      return [
        { k: '单发伤害', v: L.damage }, { k: '穿甲比例', v: Math.round(L.armorPierce * 100), u: '%' },
        { k: '穿透目标', v: L.pierceCount, u: '个' }, { k: '理论 DPS', v: dps(L.damage / L.interval) },
        { k: '射速', v: (1 / L.interval).toFixed(2), u: '发/秒' }, { k: '射程', v: L.range.toFixed(0), u: 'm' },
      ];
    case 'missile':
      return [
        { k: '单发伤害', v: L.damage }, { k: '齐射数量', v: L.missiles, u: '枚' },
        { k: '对空加成', v: '×' + L.airMult.toFixed(1) }, { k: '理论 DPS', v: dps(L.damage * L.missiles / L.interval) },
        { k: '射速', v: (1 / L.interval).toFixed(2), u: '轮/秒' }, { k: '射程', v: L.range.toFixed(0), u: 'm' },
      ];
    case 'tesla':
      return [
        { k: '单发伤害', v: L.damage }, { k: '连锁目标', v: L.chain, u: '个' },
        { k: '减速效果', v: Math.round(L.slow * 100), u: '%' }, { k: '理论 DPS', v: dps(L.damage / L.interval) },
        { k: '射速', v: (1 / L.interval).toFixed(2), u: '发/秒' }, { k: '射程', v: L.range.toFixed(1), u: 'm' },
      ];
    case 'cryo':
      return [
        { k: '脉冲伤害', v: L.damage }, { k: '减速效果', v: Math.round(L.slow * 100), u: '%' },
        { k: '减速时长', v: L.slowTime.toFixed(1), u: 's' }, { k: '脉冲间隔', v: L.interval.toFixed(2), u: 's' },
        { k: '作用半径', v: L.range.toFixed(1), u: 'm' }, { k: '索敌', v: '地面 + 空中' },
      ];
    case 'flame':
      return [
        { k: '单发伤害', v: L.damage }, { k: '喷射频率', v: (1 / L.interval).toFixed(1), u: '次/秒' },
        { k: '每秒燃烧', v: L.burnDps }, { k: '燃烧时长', v: L.burnTime.toFixed(1), u: 's' },
        { k: '综合 DPS', v: dps(L.damage / L.interval + L.burnDps), u: '含燃烧' }, { k: '喷射距离', v: L.range.toFixed(1), u: 'm' },
      ];
    case 'emp':
      return [
        { k: '脉冲伤害', v: L.damage }, { k: '眩晕时长', v: L.stun.toFixed(2), u: 's' },
        { k: '首领眩晕', v: L.bossStun.toFixed(2), u: 's' }, { k: '装甲削弱', v: Math.round(L.armorShred * 100), u: '%' },
        { k: '脉冲间隔', v: L.interval.toFixed(1), u: 's' }, { k: '作用半径', v: L.range.toFixed(1), u: 'm' },
      ];
    case 'laser':
      return [
        { k: '基础 DPS', v: L.dps }, { k: '满蓄 DPS', v: dps(L.dps * L.rampMax) },
        { k: '蓄能时间', v: L.rampTime.toFixed(1), u: 's' }, { k: '穿甲比例', v: Math.round(L.armorPierce * 100), u: '%' },
        { k: '最大射程', v: L.range.toFixed(0), u: 'm' }, { k: '索敌', v: '地面 + 空中' },
      ];
  }
  return [];
}

function statsHTML(type, lvl) {
  return towerStats(type, lvl).map((s) => `<div><small>${s.k}</small><b>${s.v}${s.u ? `<span>${s.u}</span>` : ''}</b></div>`).join('');
}

export class UI {
  constructor(app) {
    this.app = app;
    this.game = app.game;
    this.elements = {};
    this.buildBar = $('build-bar');
    this.sidePanel = $('side-panel');
    this.healthLayer = $('health-layer');
    this.devPanel = $('dev-panel');
    this.devRibbon = $('dev-ribbon');
    this.devModal = $('dev-modal');
    this.settingsModal = $('settings-modal');
    this.lanModal = $('lan-modal');
    this.lanPanel = $('lan-panel');
    this.lanUnitsEl = $('lan-units');
    this._lanUnitsBuilt = false;
    this._lanRoomSig = '';
    this.pauseScreen = $('pause-screen');
    this.resultScreen = $('result-screen');
    this.startScreen = $('start-screen');
    this.hud = $('hud');
    this.banner = $('banner');
    this.toastLayer = $('toasts');
    this.damageFlash = $('damage-flash');
    this.sidePanel.innerHTML = '';
    this._hideTimer = null;
    this._damageTimer = null;
    this._damageTimer2 = null;
    this._v = { x: 0, y: 0, z: 0 };
    this.selTower = null; this.selBuild = null;
    this.devPanelOpen = false;
    this.devAttempts = 0;
    this.panelKey = '';
    this.lastCredits = null;
    this._lastPerfUpdate = 0;
    this._lastHudUpdate = 0;
    this._lastDevUpdate = 0;
    this._lastBarsVisible = true;
    this._buildBarBuilt = false;
    this._init();
  }

  _init() {
    this._buildCards();
    this._buildStatics();
    this._buildLanUnits();
    this._bind();
    this._syncSettingsControls();
    this.refreshStartMeta();
    this.updateDevUI();
    this.syncHud();
  }

  // ------------------------------------------------------------ build bars
  _buildCards() {
    this.buildBar.innerHTML = TOWER_ORDER.map((type, i) => {
      const def = TOWERS[type];
      return `<button class="tower-card glass" data-type="${type}" style="--tc:${def.accent}" title="${def.name} · ${def.tag}">
        <span class="tc-key">${i + 1}</span>
        <span class="tc-icon"><svg><use href="#${TOWER_ICON[type]}"/></svg></span>
        <span class="tc-body">
          <span class="tc-top"><b>${def.short || def.name}</b><span class="tc-cost">◆ ${def.cost}</span></span>
          <small class="tc-role">${def.tag}</small>
          <span class="tc-bar"><i></i></span>
        </span>
      </button>`;
    }).join('');
    this.buildBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.tower-card');
      if (!btn) return;
      this.app.toggleBuildType(btn.dataset.type);
    });
  }

  _buildStatics() {
    this.elements = {
      hud: this.hud,
      coreCard: this.hud.querySelector('.core-card'),
      coreHpText: $('core-hp-text'), coreHpFill: $('core-hp-fill'),
      threatLabel: $('threat-label'), waveLabel: $('wave-label'),
      perfBar: $('perf-bar'), pmFps: $('pm-fps'), pmMs: $('pm-ms'), pmLow: $('pm-low'), pmRes: $('pm-res'), pmCalls: $('pm-calls'), pmQ: $('pm-q'),
      waveControl: $('wave-control'), wcPrep: $('wc-prep'), wcWave: $('wc-wave'),
      wcPrepLabel: $('wc-prep-label'), wcPrepName: $('wc-prep-name'), wcTimer: $('wc-timer'), btnCallWave: $('btn-call-wave'), wcBonus: $('wc-bonus'),
      wcWaveLabel: $('wc-wave-label'), wcWaveName: $('wc-wave-name'), wcRemaining: $('wc-remaining'), wcSpawned: $('wc-spawned'), wcProgressFill: $('wc-progress-fill'),
      creditsText: $('credits-text'), creditPill: this.hud.querySelector('.credit-pill'),
      coreMaxLabel: this.hud.querySelector('.core-label em'),
      btnStartLan: $('btn-start-lan'), lanModalClose: this.lanModal ? this.lanModal.querySelector('[data-close="lan-modal"]') : null,
      lanUnavailable: $('lan-unavailable'), lanName: $('lan-name'), lanRoomName: $('lan-room-name'), lanPort: $('lan-port'),
      btnLanHost: $('btn-lan-host'), lanHostInfo: $('lan-host-info'), lanHostAddr: $('lan-host-addr'), lanHostStatus: $('lan-host-status'), lanFwStatus: $('lan-fw-status'),
      btnLanCopy: $('btn-lan-copy'), btnLanHostStop: $('btn-lan-host-stop'), btnLanDiscover: $('btn-lan-discover'), lanRooms: $('lan-rooms'),
      lanDiscoverHint: $('lan-discover-hint'), lanJoinAddr: $('lan-join-addr'), btnLanJoin: $('btn-lan-join'), lanStatusBar: $('lan-status-bar'),
      wcLan: $('wc-lan'), wcLanName: $('wc-lan-name'), wcLanHp: $('wc-lan-hp'), wcLanTime: $('wc-lan-time'), wcLanFill: $('wc-lan-fill'),
      lpPing: $('lp-ping'), lpPeer: $('lp-peer'), lpOppHp: $('lp-opp-hp'), lpOppFill: $('lp-opp-fill'), lpIncoming: $('lp-incoming'), lpIncome: $('lp-income'), lpSent: $('lp-sent'), lpAcked: $('lp-acked'),
      fpsPill: $('fps-pill'), fpsDot: $('fps-dot'), fpsText: $('fps-text'), perfModeText: $('perf-mode-text'),
      btnPause: $('btn-pause'), btnSettings: $('btn-settings'), btnDev: $('btn-dev'),
      bossBar: $('boss-bar'), bossName: $('boss-name'), bossHpText: $('boss-hp-text'), bossFill: $('boss-fill'),
      bannerEyebrow: $('banner-eyebrow'), bannerTitle: $('banner-title'), bannerSub: $('banner-sub'),
      speedBtns: Array.from(document.querySelectorAll('.speed-btn')),
      btnSpeedToggle: $('btn-speed-toggle'),
      btnCameraReset: $('btn-camera-reset'),
      btnStart: $('btn-start'), btnStartEndless: $('btn-start-endless'), btnSettingsStart: $('btn-settings-start'), btnDevStart: $('btn-dev-start'),
      btnResume: $('btn-resume'), btnRestartPause: $('btn-restart-pause'), btnSettingsPause: $('btn-settings-pause'), btnMenuPause: $('btn-menu-pause'),
      btnAgain: $('btn-again'), btnMenuResult: $('btn-menu-result'),
      resultCard: document.querySelector('.result-card'), resultEyebrow: $('result-eyebrow'), resultTitle: $('result-title'), resultSub: $('result-sub'), resultGrade: $('result-grade'), resultStats: $('result-stats'),
      settingsClose: this.settingsModal.querySelector('[data-close="settings-modal"]'),
      devClose: this.devModal.querySelector('[data-close="dev-modal"]'),
      setQuality: $('set-quality'), setFps: $('set-fps'), setRt: $('set-rt'), setBloom: $('set-bloom'), setPerf: $('set-perf'), setShake: $('set-shake'), setSound: $('set-sound'), setVolume: $('set-volume'), setVolumeLabel: $('set-volume-label'), setEffective: $('set-effective-label'),
      devKeyInput: $('dev-key-input'), devKeyToggle: $('dev-key-toggle'), devCharCount: $('dev-char-count'), devError: $('dev-error'), btnDevUnlock: $('btn-dev-unlock'), devDialog: this.devModal.querySelector('.dev-dialog'),
      devTitle: this.devModal.querySelector('.dev-dialog h3'),
      devInfCredits: $('dev-inf-credits'), devCoreInv: $('dev-core-inv'), devWireframe: $('dev-wireframe'),
      devFreeze: $('dev-freeze'), devOhk: $('dev-ohk'), devRapid: $('dev-rapid'), devAutoWave: $('dev-auto-wave'), devHideHud: $('dev-hide-hud'),
      devDmgSeg: $('dev-dmg-seg'), devSpeedSeg: $('dev-speed-seg'),
      devNextWave: $('dev-next-wave'), devKillAll: $('dev-kill-all'), devSpawnType: $('dev-spawn-type'), devSpawnCount: $('dev-spawn-count'), devSpawnBtn: $('dev-spawn-btn'),
      devAddCredits: $('dev-add-credits'), devHealCore: $('dev-heal-core'), devRelock: $('dev-relock'), devPanelClose: $('dev-panel-close'),
      devUpgradeAll: $('dev-upgrade-all'), devClearTowers: $('dev-clear-towers'), devAutoDeploy: $('dev-auto-deploy'), devKillBoss: $('dev-kill-boss'),
      devForceWin: $('dev-force-win'), devResetCam: $('dev-reset-cam'), devScreenshot: $('dev-screenshot'),
      devCreditsInput: $('dev-credits-input'), devSetCredits: $('dev-set-credits'), devCoreInput: $('dev-core-input'), devSetCore: $('dev-set-core'),
      devWaveInput: $('dev-wave-input'), devJumpWave: $('dev-jump-wave'), devCmdInput: $('dev-cmd-input'), devCmdRun: $('dev-cmd-run'), devCmdLog: $('dev-cmd-log'),
      devStatFps: $('dev-stat-fps'), devStatMs: $('dev-stat-ms'), devStatLow: $('dev-stat-low'), devStatRes: $('dev-stat-res'), devStatDpr: $('dev-stat-dpr'),
      devStatCalls: $('dev-stat-calls'), devStatTris: $('dev-stat-tris'), devStatMem: $('dev-stat-mem'), devStatQuality: $('dev-stat-quality'), devStatHeap: $('dev-stat-heap'), devStatGpu: $('dev-stat-gpu'),
      devStatWave: $('dev-stat-wave'), devStatEnemies: $('dev-stat-enemies'), devStatTowers: $('dev-stat-towers'), devStatTime: $('dev-stat-time'),
    };
    this.elements.devKeyInput.maxLength = 72; // allow pasting a hyphen-grouped key; input handler strips separators
  }

  // ------------------------------------------------------------ events
  _bind() {
    const a = this.app;
    const clickSfx = () => this.app.audio?.play('ui');
    const on = (el, fn, sfx = true) => {
      if (!el) return;
      el.addEventListener('click', (e) => { if (sfx) clickSfx(); fn(e); });
    };

    on(this.elements.btnStart, () => a.startFromMenu('campaign'));
    on(this.elements.btnStartEndless, () => a.startFromMenu('endless'));
    on(this.elements.btnSettingsStart, () => this.openSettings());
    on(this.elements.btnDevStart, () => this.openDevFlow());
    on(this.elements.btnStartLan, () => this.openLanModal());
    this._bindLan();

    on(this.elements.btnResume, () => a.setPaused(false));
    on(this.elements.btnRestartPause, () => a.restartGame());
    on(this.elements.btnSettingsPause, () => this.openSettings());
    on(this.elements.btnMenuPause, () => a.returnToMenu());

    on(this.elements.btnAgain, () => a.restartGame());
    on(this.elements.btnMenuResult, () => a.returnToMenu());

    on(this.elements.btnPause, () => a.togglePause(), false);
    on(this.elements.btnSpeedToggle, () => a.togglePause(), false);
    on(this.elements.btnSettings, () => this.openSettings());
    on(this.elements.btnDev, () => this.openDevFlow(), false);
    on(this.elements.btnCallWave, () => a.callNextWave(), false);
    on(this.elements.btnCameraReset, () => a.resetCamera(), false);
    for (const btn of this.elements.speedBtns) {
      on(btn, () => a.setSpeed(Number(btn.dataset.speed)), false);
    }
    on(this.elements.fpsPill, () => {
      const s = this.app.settings;
      this.app.updateSetting('showPerfHud', !s.showPerfHud);
      this._syncSettingsControls();
    }, false);

    // settings
    this.elements.setQuality.addEventListener('change', (e) => {
      this.app.updateSetting('quality', e.target.value);
    });
    this.elements.setFps.addEventListener('change', (e) => {
      this.app.updateSetting('targetFps', Number(e.target.value));
    });
    for (const k of ['rt', 'bloom', 'perf', 'shake', 'sound']) {
      const map = { rt: 'rayTrace', bloom: 'bloom', perf: 'showPerfHud', shake: 'shake', sound: 'sound' };
      const input = { rt: this.elements.setRt, bloom: this.elements.setBloom, perf: this.elements.setPerf, shake: this.elements.setShake, sound: this.elements.setSound }[k];
      input.addEventListener('change', () => {
        this.app.updateSetting(map[k], input.checked);
        if (k === 'perf') this._syncSettingsControls();
        if (k === 'sound') clickSfx();
      });
    }
    this.elements.setVolume.addEventListener('input', (e) => {
      const v = Number(e.target.value);
      this.elements.setVolumeLabel.textContent = `${v}%`;
      this.app.updateSetting('volume', v / 100, true);
    });
    this.elements.setVolume.addEventListener('change', () => this.app.audio?.play('ui'));

    on(this.elements.settingsClose, () => this.closeSettings());
    on(this.elements.devClose, () => this.closeDevModal());

    // click on modal backdrops closes settings/dev auth
    for (const layer of [this.settingsModal, this.devModal]) {
      const back = layer.querySelector('.modal-backdrop');
      back.addEventListener('click', () => {
        if (layer === this.settingsModal) this.closeSettings(); else this.closeDevModal();
      });
    }

    // sidebar delegation
    this.sidePanel.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]');
      if (!act) return;
      e.stopPropagation();
      const name = act.dataset.act;
      if (name === 'close') { a.clearSelectionAndBuild(); return; }
      if (name === 'upgrade') a.attemptUpgradeSelected();
      else if (name === 'sell') a.attemptSellSelected();
    });

    // dev auth modal
    const keyInput = this.elements.devKeyInput;
    keyInput.addEventListener('input', () => {
      const raw = keyInput.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 50);
      if (raw !== keyInput.value) keyInput.value = raw;
      this.elements.devCharCount.textContent = `${raw.length} / 50`;
      this.elements.devError.textContent = '';
    });
    keyInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); this._submitDevKey(); }
      e.stopPropagation();
    });
    on(this.elements.devKeyToggle, () => {
      const showing = keyInput.type === 'text';
      keyInput.type = showing ? 'password' : 'text';
      this.elements.devKeyToggle.textContent = showing ? '显示' : '隐藏';
      keyInput.focus();
    }, false);
    on(this.elements.btnDevUnlock, () => this._submitDevKey(), false);

    // developer panel
    on(this.devRibbon, () => this.toggleDevPanel(), false);
    on(this.elements.devPanelClose, () => this.toggleDevPanel(false), false);
    this.elements.devInfCredits.addEventListener('change', () => {
      if (!this._requireDev()) return;
      const on_ = this.elements.devInfCredits.checked;
      this.game.setInfiniteCredits(on_);
      this.toast(on_ ? '无限信用点已开启' : '无限信用点已关闭', on_ ? 'info' : 'info');
      this.updateDevUI();
    });
    this.elements.devCoreInv.addEventListener('change', () => {
      if (!this._requireDev()) return;
      this.game.setCoreInvincible(this.elements.devCoreInv.checked);
    });
    this.elements.devWireframe.addEventListener('change', () => {
      if (!this._requireDev()) return;
      this.app.setWireframe(this.elements.devWireframe.checked);
    });
    const devToggle = (el, apply) => {
      if (!el) return;
      el.addEventListener('change', () => {
        if (!this._requireDev()) { this.updateDevUI(); return; }
        apply(el.checked);
        this.updateDevUI();
      });
    };
    devToggle(this.elements.devFreeze, (v) => this.game.setFreezeEnemies(v));
    devToggle(this.elements.devOhk, (v) => this.game.setOneHitKill(v));
    devToggle(this.elements.devRapid, (v) => this.game.setRapidFire(v));
    devToggle(this.elements.devAutoWave, (v) => { this.game.setAutoWave(v); if (v && this.game.phase === 'prep' && this.game.state === 'playing') this.game.prepTimer = 0; });
    devToggle(this.elements.devHideHud, (v) => this.game.setHideHud(v));
    this.elements.devDmgSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-dmg]');
      if (!b || !this._requireDev()) return;
      const v = Number(b.dataset.dmg);
      this.game.setDamageMult(v);
      this.updateDevUI();
      this.toast(`伤害倍率已设为 ×${v}`, 'info');
    });
    this.elements.devSpeedSeg.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-dspeed]');
      if (!b || !this._requireDev()) return;
      this.game.setSpeed(Number(b.dataset.dspeed));
      this.updateDevUI();
    });
    on(this.elements.devNextWave, () => {
      if (!this._requireDev()) return;
      if (this.game.state !== 'playing') { this.toast('请先开始一局游戏', 'warn'); return; }
      if (this.app.paused) this.app.setPaused(false);
      this.game.devNextWave();
      this.syncHud();
    }, false);
    on(this.elements.devKillAll, () => {
      if (!this._requireDev()) return;
      if (this.game.state !== 'playing') { this.toast('请先开始一局游戏', 'warn'); return; }
      if (this.game.enemies.length === 0) { this.toast('当前没有存活的敌军', 'info'); return; }
      this.game.devKillAll(false);
      this.toast('已清除全部存活敌军', 'info');
      this.syncHud();
    }, false);
    on(this.elements.devSpawnBtn, () => {
      if (!this._requireDev()) return;
      const cnt = Math.max(1, Math.min(60, Math.floor(Number(this.elements.devSpawnCount && this.elements.devSpawnCount.value) || 1)));
      const e = this.game.devSpawn(this.elements.devSpawnType.value, cnt);
      if (!e) this.toast('请先开始一局游戏', 'warn');
      this.syncHud();
    }, false);
    on(this.elements.devAddCredits, () => {
      if (!this._requireDev()) return;
      if (this.game.state !== 'playing') { this.toast('请先开始一局游戏', 'warn'); return; }
      this.game.addCredits(10000);
      this.syncHud();
      this.toast(this.game.dev.infiniteCredits ? '无限信用点模式下资金恒为无限' : '已增加 10,000 信用点', 'good');
    }, false);
    on(this.elements.devHealCore, () => {
      if (!this._requireDev()) return;
      if (this.game.state !== 'playing') { this.toast('请先开始一局游戏', 'warn'); return; }
      this.game.coreHp = this.game.maxCoreHp;
      this.syncHud();
      this.toast('核心完整度已修复至 100', 'good');
    }, false);
    const needPlaying = () => {
      if (this.game.state !== 'playing') { this.toast('请先开始一局游戏', 'warn'); return false; }
      return true;
    };
    on(this.elements.devUpgradeAll, () => {
      if (!this._requireDev() || !needPlaying()) return;
      const n = this.game.devUpgradeAll();
      this.toast(n > 0 ? `已将 ${n} 座防御塔直接升至 3 级` : '所有防御塔均已达到最高等级', n > 0 ? 'good' : 'info');
      this.updateDevUI();
    }, false);
    on(this.elements.devClearTowers, () => {
      if (!this._requireDev() || !needPlaying()) return;
      const n = this.game.devClearTowers();
      this.toast(n > 0 ? `已拆除全部 ${n} 座防御塔` : '当前没有防御塔', 'info');
    }, false);
    on(this.elements.devAutoDeploy, () => {
      if (!this._requireDev() || !needPlaying()) return;
      const n = this.game.devAutoDeploy(24);
      this.toast(n > 0 ? `已自动部署 ${n} 座防御塔（9 类轮换）` : '没有可用的部署位置或已达上限', n > 0 ? 'good' : 'warn');
    }, false);
    on(this.elements.devKillBoss, () => {
      if (!this._requireDev() || !needPlaying()) return;
      const n = this.game.devKillBoss();
      this.toast(n > 0 ? `已击杀 ${n} 个首领单位` : '当前没有存活的首领', 'info');
    }, false);
    on(this.elements.devForceWin, () => {
      if (!this._requireDev() || !needPlaying()) return;
      this.app.devForceWin();
      this.toast('已强制判定本局胜利', 'good');
    }, false);
    on(this.elements.devResetCam, () => {
      if (!this._requireDev()) return;
      this.app.resetCamera();
    }, false);
    on(this.elements.devScreenshot, () => {
      if (!this._requireDev()) return;
      const ok = this.app.saveScreenshot();
      this.toast(ok ? '截图已导出为 PNG 文件' : '截图导出失败', ok ? 'good' : 'warn');
    }, false);
    on(this.elements.devSetCredits, () => {
      if (!this._requireDev() || !needPlaying()) return;
      const raw = this.elements.devCreditsInput.value;
      const v = Number(raw);
      if (raw === '' || !Number.isFinite(v)) { this.toast('请输入有效的信用点数值', 'warn'); return; }
      if (this.game.dev.infiniteCredits) this.game.setInfiniteCredits(false);
      this.game.devSetCredits(v);
      this.updateDevUI(); this.syncHud();
      this.toast(`信用点已设为 ${fmtInt(this.game.credits)}`, 'good');
    }, false);
    on(this.elements.devSetCore, () => {
      if (!this._requireDev() || !needPlaying()) return;
      const raw = this.elements.devCoreInput.value;
      const v = Number(raw);
      if (raw === '' || !Number.isFinite(v)) { this.toast('请输入 1 – 100 之间的核心生命值', 'warn'); return; }
      this.game.devSetCoreHp(v);
      this.toast(`核心生命值已设为 ${this.game.coreHp} / ${this.game.maxCoreHp}`, 'good');
    }, false);
    on(this.elements.devJumpWave, () => {
      if (!this._requireDev() || !needPlaying()) return;
      const raw = this.elements.devWaveInput.value;
      const v = Math.floor(Number(raw));
      if (raw === '' || !Number.isFinite(v) || v < 1) { this.toast('请输入有效的波次数字', 'warn'); return; }
      if (this.app.paused) this.app.setPaused(false);
      if (this.game.devJumpToWave(v)) this.toast(`已跳转至第 ${this.game.wave} 波`, 'info');
      else this.toast('无法跳转到该波次', 'warn');
    }, false);
    const bindEnter = (input, btn) => {
      if (!input || !btn) return;
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault(); e.stopPropagation();
        btn.click();
      });
    };
    bindEnter(this.elements.devCreditsInput, this.elements.devSetCredits);
    bindEnter(this.elements.devCoreInput, this.elements.devSetCore);
    bindEnter(this.elements.devWaveInput, this.elements.devJumpWave);
    on(this.elements.devCmdRun, () => {
      if (!this._requireDev()) return;
      this._runDevCommand(this.elements.devCmdInput.value);
      this.elements.devCmdInput.value = '';
    }, false);
    if (this.elements.devCmdInput) {
      this.elements.devCmdInput.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault(); e.stopPropagation();
        if (!this._requireDev()) return;
        this._runDevCommand(this.elements.devCmdInput.value);
        this.elements.devCmdInput.value = '';
      });
    }
    on(this.elements.devRelock, () => {
      this.app.devRelock();
      this.devPanelOpen = false;
      this.updateDevUI();
      this.syncHud();
      this.toast('开发者模式已锁定 · 再次进入需重新验证密钥', 'warn');
    }, false);

    // Escape capture for settings / dev modal
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (this.isSettingsOpen()) { e.preventDefault(); e.stopImmediatePropagation(); this.closeSettings(); }
      else if (this.isDevModalOpen()) { e.preventDefault(); e.stopImmediatePropagation(); this.closeDevModal(); }
    }, true);
  }

  _requireDev() {
    if (this.game.dev.unlocked) return true;
    this.toast('开发者模式未授权', 'bad');
    return false;
  }

  // ------------------------------------------------------------ screens
  hideStart() { this.startScreen.classList.add('off'); this.hud.classList.remove('hidden'); }
  showStart() { this.startScreen.classList.remove('off'); this.hud.classList.add('hidden'); this.refreshStartMeta(); }
  showHud() { this.hud.classList.remove('hidden'); }
  hideHud() { this.hud.classList.add('hidden'); }
  setPauseVisible(v) {
    this.pauseScreen.classList.toggle('hidden', !v);
  }
  hideResult() { this.resultScreen.classList.add('hidden'); }

  showPause() { this.pauseScreen.classList.remove('hidden'); }
  hidePause() { this.pauseScreen.classList.add('hidden'); }
  isPausedShown() { return !this.pauseScreen.classList.contains('hidden'); }

  isSettingsOpen() { return !this.settingsModal.classList.contains('hidden'); }
  isDevModalOpen() { return !this.devModal.classList.contains('hidden'); }
  isLanModalOpen() { return !!this.lanModal && !this.lanModal.classList.contains('hidden'); }
  modalOpen() { return this.isSettingsOpen() || this.isDevModalOpen() || this.isLanModalOpen(); }

  // ------------------------------------------------------------ LAN 1V1 lobby
  _bindLan() {
    const e = this.elements, lan = this.app.lan;
    if (!e.lanName || !this.lanModal) return;
    const playSfx = () => this.app.audio?.play('ui');
    const hostStart = () => {
      if (!lan) return;
      if (lan.state === 'hosting' || lan.state === 'connected') return;
      lan.setName(e.lanName.value);
      const port = Number(e.lanPort.value) || LAN.defaultPort;
      if (!Number.isFinite(port) || port < 1024 || port > 65535) { this.toast('端口需在 1024–65535 之间', 'warn'); return; }
      lan.hostRoom(port, (e.lanRoomName.value || '').trim() || `${lan.displayName} 的房间`);
    };
    const doJoin = () => {
      if (!lan || !lan.available) return;
      if (lan.state === 'hosting' || lan.state === 'joining' || lan.state === 'connected') return;
      lan.setName(e.lanName.value);
      let raw = (e.lanJoinAddr.value || '').trim();
      if (!raw) { this.toast('请输入主机地址（如 192.168.1.23:47100），或从上方房间列表选择', 'warn'); return; }
      let ip = raw, port = LAN.defaultPort;
      const m = raw.match(/^([^:]+):(\d{2,5})$/);
      if (m) { ip = m[1]; port = Number(m[2]); }
      lan.joinRoom(ip, port);
    };
    if (e.btnLanHost) e.btnLanHost.addEventListener('click', () => { playSfx(); hostStart(); });
    if (e.btnLanJoin) e.btnLanJoin.addEventListener('click', () => { playSfx(); doJoin(); });
    if (e.btnLanDiscover) e.btnLanDiscover.addEventListener('click', () => {
      playSfx();
      if (!lan) return;
      lan.error = '';
      lan.rooms = []; this._lanRoomSig = '';
      if (e.lanDiscoverHint) e.lanDiscoverHint.textContent = '正在搜索局域网房间…（约 1 秒）';
      lan.discover();
    });
    if (e.btnLanHostStop) e.btnLanHostStop.addEventListener('click', () => {
      playSfx();
      if (!lan) return;
      lan.leaveRoom();
      this.toast('房间已关闭', 'info');
    });
    if (e.btnLanCopy) e.btnLanCopy.addEventListener('click', () => {
      playSfx();
      const addr = e.lanHostAddr ? (e.lanHostAddr.dataset.copy || e.lanHostAddr.textContent || '') : '';
      if (!addr) return;
      const done = () => this.toast(`已复制主机地址：${addr}`, 'good');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(addr).then(done).catch(() => this._legacyCopy(addr) && done());
      } else if (this._legacyCopy(addr)) done();
    });
    if (e.lanName) {
      e.lanName.addEventListener('change', () => { if (lan) lan.setName(e.lanName.value); });
      e.lanName.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); e.lanName.blur(); } });
    }
    if (e.lanRoomName) e.lanRoomName.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); hostStart(); } });
    if (e.lanJoinAddr) e.lanJoinAddr.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); doJoin(); } });
    if (e.lanPort) e.lanPort.addEventListener('keydown', (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); hostStart(); } });
    if (e.lanRooms) e.lanRooms.addEventListener('click', (ev) => {
      const b = ev.target.closest('.lan-room');
      if (!b || !lan) return;
      const r = (lan.rooms || [])[Number(b.dataset.idx)];
      if (!r) return;
      playSfx();
      lan.setName(e.lanName.value);
      lan.joinRoom(r.ip, r.port);
    });
    if (e.lanModalClose) e.lanModalClose.addEventListener('click', () => { playSfx(); this.closeLanModal(); });
    const back = this.lanModal.querySelector('.modal-backdrop');
    if (back) back.addEventListener('click', () => this.closeLanModal());
    // 大厅内每 4 秒自动刷新附近房间
    this._lanDiscoverTimer = setInterval(() => {
      if (!lan || !lan.available || !this.isLanModalOpen()) return;
      if (lan.state === 'joining' || lan.state === 'connected' || lan.inMatch) return;
      lan.discover();
    }, 4000);
  }

  _legacyCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) { return false; }
  }

  openLanModal() {
    const e = this.elements, lan = this.app.lan;
    if (!lan || !this.lanModal) return;
    if (this.app.state !== 'menu') return;
    if (!e.lanName.value) e.lanName.value = lan.displayName;
    if (!e.lanRoomName.value) e.lanRoomName.value = `${lan.displayName} 的房间`;
    if (!e.lanPort.value) e.lanPort.value = String(LAN.defaultPort);
    this.lanModal.classList.remove('hidden');
    this._blurActive();
    this.refreshLanLobby();
    if (lan.available && (lan.state === 'idle' || lan.state === 'hosting')) {
      lan.rooms = []; this._lanRoomSig = '';
      if (e.lanDiscoverHint) e.lanDiscoverHint.textContent = '正在搜索局域网房间…（约 1 秒）';
      lan.discover();
    }
  }

  closeLanModal(silent = false) {
    if (!this.lanModal || this.lanModal.classList.contains('hidden')) return;
    this.lanModal.classList.add('hidden');
    this._blurActive();
    if (silent) return;
    const lan = this.app.lan;
    if (!lan) return;
    // 客机：正在连接 / 已连接但未开局时关闭 → 断开；主机：房间保持在后台运行，可随时重新打开面板查看
    if (lan.state === 'joining' || (lan.state === 'connected' && lan.role === 'guest' && !lan.inMatch)) lan.leaveRoom(true);
    this.refreshLanLobby();
  }

  refreshLanLobby() {
    const e = this.elements, lan = this.app.lan;
    if (!lan || !this.lanModal) return;
    if (e.lanUnavailable) e.lanUnavailable.classList.toggle('hidden', lan.available);
    if (e.lanName && document.activeElement !== e.lanName && !e.lanName.value) e.lanName.value = lan.displayName;

    const hosting = lan.role === 'host' && (lan.state === 'hosting' || lan.state === 'connected');
    const joining = lan.state === 'joining';
    const connected = lan.state === 'connected';

    if (e.btnLanHost) {
      e.btnLanHost.disabled = hosting || joining || connected;
      const s = e.btnLanHost.querySelector('span');
      if (s) s.textContent = hosting ? '房间运行中' : (joining ? '连接中…' : '创建房间');
    }
    if (e.btnLanJoin) {
      e.btnLanJoin.disabled = hosting || joining || connected;
      const s = e.btnLanJoin.querySelector('span');
      if (s) s.textContent = joining ? '连接中…' : (connected && lan.role === 'guest' ? '已连接' : '连接');
    }
    if (e.btnLanDiscover) {
      e.btnLanDiscover.disabled = !lan.available || joining || (connected && lan.role === 'guest');
      const s = e.btnLanDiscover.querySelector('span');
      if (s) s.textContent = (connected && lan.role === 'guest') ? '已连接房间' : '搜索局域网房间';
    }

    // 主机信息
    const info = lan.hostInfo;
    if (e.lanHostInfo) e.lanHostInfo.classList.toggle('hidden', !(hosting && info));
    if (hosting && info) {
      const port = Number(info.port) || LAN.defaultPort;
      const addrs = Array.isArray(info.addresses) ? info.addresses : [];
      const all = addrs.length ? addrs.map((a) => `${a}:${port}`) : [];
      const txt = all.length ? all.join('  /  ') : `未检测到局域网地址（端口 ${port}）`;
      if (e.lanHostAddr.textContent !== txt) e.lanHostAddr.textContent = txt;
      e.lanHostAddr.dataset.copy = all.length ? `${addrs[0]}:${port}` : '';
      let hs = '等待对手加入…（请把上面的地址告诉对手）';
      if (connected || lan.inMatch) hs = lan.peerName ? `对手已连接：${lan.peerName}` : '对手已接入，正在握手…';
      if (e.lanHostStatus.textContent !== hs) e.lanHostStatus.textContent = hs;
    }

    // 防火墙状态
    if (e.lanFwStatus) {
      const fw = lan.firewall;
      let fwTxt = '尚未检查', fwCls = '';
      if (fw) {
        switch (fw.status) {
          case 'checking': fwTxt = '正在检查防火墙规则…'; break;
          case 'already': fwTxt = '规则已存在 · 入站已放行'; fwCls = 'ok'; break;
          case 'allowed': fwTxt = '已自动放行（TCP 47100–47119 / UDP 47101）'; fwCls = 'ok'; break;
          case 'denied': fwTxt = 'UAC 未同意，放行被拒绝 · 请在系统防火墙中手动允许，或以管理员身份运行'; fwCls = 'bad'; break;
          default: fwTxt = fw.message || '防火墙配置失败'; fwCls = 'bad'; break;
        }
      }
      if (e.lanFwStatus.textContent !== fwTxt) e.lanFwStatus.textContent = fwTxt;
      e.lanFwStatus.classList.toggle('lan-ok', fwCls === 'ok');
      e.lanFwStatus.classList.toggle('lan-bad', fwCls === 'bad');
    }

    // 房间列表
    if (e.lanRooms) {
      const rooms = Array.isArray(lan.rooms) ? lan.rooms : [];
      const sig = rooms.map((r) => `${r.ip}:${r.port}:${r.name}:${r.host}`).join('|') + `#${lan.state}#${lan.role}#${lan.available}`;
      if (sig !== this._lanRoomSig) {
        this._lanRoomSig = sig;
        if (!lan.available) {
          e.lanRooms.innerHTML = '<div class="lan-empty">桌面版中可用</div>';
        } else if (!rooms.length) {
          e.lanRooms.innerHTML = `<div class="lan-empty">${hosting ? '你正在主持房间 · 同一局域网的其他玩家会自动看到它' : '尚未搜索到房间 · 确认双方在同一 Wi-Fi / 局域网，或让主机把地址发给你手动连接'}</div>`;
        } else {
          e.lanRooms.innerHTML = rooms.map((r, i) => `<button class="lan-room" data-idx="${i}"><span class="lan-room-name">${escHtml(r.name || '未命名房间')}</span><small>${escHtml(r.host || '主机')} · ${escHtml(String(r.ip || ''))}:${Number(r.port) || LAN.defaultPort}</small><em>加入</em></button>`).join('');
        }
      }
      if (e.lanDiscoverHint) {
        const hint = joining || connected ? '' : (rooms.length ? `发现 ${rooms.length} 个房间 · 每 4 秒自动刷新` : '');
        if (hint && e.lanDiscoverHint.textContent !== hint && !e.lanDiscoverHint.textContent.startsWith('正在搜索')) e.lanDiscoverHint.textContent = hint;
      }
    }

    // 底部状态条
    if (e.lanStatusBar) {
      let st = '选择「创建房间」或「搜索局域网房间」开始 1V1 对战。';
      let cls = '';
      if (lan.error) { st = `⚠ ${lan.error}`; cls = 'bad'; }
      else if (lan.state === 'hosting') st = lan.hostInfo ? `房间「${lan.roomName}」已开启 · 端口 ${lan.hostInfo.port} · 等待对手加入…` : '正在开启房间…';
      else if (lan.state === 'joining') st = `正在连接 ${lan.joinTarget ? `${lan.joinTarget.ip}:${lan.joinTarget.port}` : '主机'} …`;
      else if (lan.state === 'connected') st = lan.peerName ? `已连接对手：${lan.peerName} · 延迟 ${lan.latency} ms` : '链路已建立，正在握手…';
      else if (lan.role === 'guest' && lan.peerLeft) { st = '对手已断开连接。'; cls = 'bad'; }
      if (e.lanStatusBar.textContent !== st) e.lanStatusBar.textContent = st;
      e.lanStatusBar.classList.toggle('lan-status-bad', cls === 'bad');
    }

    // 主菜单按钮副标题
    if (e.btnStartLan) {
      const sub = e.btnStartLan.querySelector('.endless-best');
      if (sub) {
        const t = !lan.available ? '仅桌面版可用' : hosting ? '房间开启中' : (connected ? '已连接对手' : '1v1 · 防火墙自动放行');
        if (sub.textContent !== t) sub.textContent = t;
      }
    }
  }

  _buildLanUnits() {
    const box = this.lanUnitsEl;
    if (!box || this._lanUnitsBuilt) return;
    box.innerHTML = LAN_UNITS.map((u) => {
      const def = ENEMIES[u.id] || {};
      return `<button class="lp-unit" data-unit="${u.id}" style="--uc:${u.accent}" title="${u.name} · ${u.role} · 命中核心 ${def.coreDamage || 0} 点伤害 / 耐久 ${def.hp || 0}">
        <span class="lp-key">${u.key}</span>
        <span class="lp-unit-body"><b>${u.name}</b><small>${def.coreDamage || 0} 核心伤害 · 耐久 ${def.hp || 0}</small></span>
        <span class="lp-cost">◆ ${u.cost}</span>
      </button>`;
    }).join('');
    box.addEventListener('click', (ev) => {
      const b = ev.target.closest('.lp-unit');
      if (!b) return;
      this.app.audio?.play('ui');
      this.app.deployAttackCar(b.dataset.unit);
    });
    this._lanUnitsBuilt = true;
  }

  updateLanHud() {
    const g = this.game, e = this.elements, lan = this.app.lan;
    if (!this.lanPanel) return;
    const show = g.mode === 'lan' && g.state === 'playing';
    this.lanPanel.classList.toggle('hidden', !show);
    if (!show) return;
    if (!lan) return;
    this._buildLanUnits();
    const peer = lan.peerName || g.lan.peerName || '对手';
    const peerTxt = `对手 · ${peer}`;
    if (e.lpPeer.textContent !== peerTxt) e.lpPeer.textContent = peerTxt;
    const oppHp = Math.max(0, Math.round(lan.opponentCoreHp));
    const hpTxt = `${oppHp} / ${LAN.coreHp}`;
    if (e.lpOppHp.textContent !== hpTxt) e.lpOppHp.textContent = hpTxt;
    e.lpOppFill.style.width = `${Math.max(0, Math.min(100, (oppHp / LAN.coreHp) * 100))}%`;
    const pingTxt = lan.connected ? `${lan.latency} ms` : '已断开';
    if (e.lpPing.textContent !== pingTxt) e.lpPing.textContent = pingTxt;
    e.lpPing.classList.toggle('bad', !lan.connected);
    const incTxt = String(lan.incomingCount || 0);
    if (e.lpIncoming.textContent !== incTxt) e.lpIncoming.textContent = incTxt;
    if (e.lpSent) { const sTxt = String(lan.attacksSent || 0); if (e.lpSent.textContent !== sTxt) e.lpSent.textContent = sTxt; }
    if (e.lpAcked) { const aTxt = String(lan.attacksAcked || 0); if (e.lpAcked.textContent !== aTxt) e.lpAcked.textContent = aTxt; }
    const inf = g.dev.infiniteCredits;
    const incomeTxt = inf ? '无限补给' : `+${LAN.baseIncome}/秒`;
    if (e.lpIncome.textContent !== incomeTxt) e.lpIncome.textContent = incomeTxt;
    if (this.lanUnitsEl) {
      for (const b of this.lanUnitsEl.children) {
        const u = LAN_UNIT_MAP[b.dataset.unit];
        if (!u) continue;
        const poor = !inf && g.credits < u.cost;
        if (b.classList.contains('poor') !== poor) b.classList.toggle('poor', poor);
      }
    }
  }

  _blurActive() {
    const el = document.activeElement;
    if (el && typeof el.blur === 'function') el.blur();
  }

  openSettings() {
    this._syncSettingsControls();
    this.settingsModal.classList.remove('hidden');
    this._blurActive();
    this.elements.settingsClose.focus({ preventScroll: true });
  }
  closeSettings() {
    if (!this.isSettingsOpen()) return;
    this.settingsModal.classList.add('hidden');
    this._blurActive();
  }
  _syncSettingsControls() {
    const s = this.app.settings;
    c(this.elements.setQuality, s.quality);
    c(this.elements.setFps, String(s.targetFps));
    if (this.elements.setRt) this.elements.setRt.checked = s.rayTrace !== false;
    this.elements.setBloom.checked = !!s.bloom;
    this.elements.setPerf.checked = !!s.showPerfHud;
    this.elements.setShake.checked = !!s.shake;
    this.elements.setSound.checked = !!s.sound;
    const vol = Math.round((s.volume ?? 0.55) * 100);
    this.elements.setVolume.value = String(vol);
    this.elements.setVolumeLabel.textContent = `${vol}%`;
    function c(sel, v) { for (const o of sel.options) o.selected = o.value === v; }
  }

  // ------------------------------------------------------------ dev flow
  openDevFlow() {
    if (this.game.dev.unlocked) {
      if (this.app.state === 'menu') {
        // panel is visible above the start screen as well
        this.toggleDevPanel();
      } else {
        this.toggleDevPanel();
      }
      return;
    }
    const inp = this.elements.devKeyInput;
    inp.value = '';
    inp.type = 'password';
    this.elements.devKeyToggle.textContent = '显示';
    this.elements.devCharCount.textContent = '0 / 50';
    this.elements.devError.textContent = '';
    this.devModal.classList.remove('hidden');
    setTimeout(() => inp.focus({ preventScroll: true }), 30);
  }
  closeDevModal() {
    if (!this.isDevModalOpen()) return;
    this.devModal.classList.add('hidden');
    this._blurActive();
  }
  async _submitDevKey() {
    const inp = this.elements.devKeyInput;
    const raw = inp.value.toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (raw.length !== 50) {
      this.elements.devError.textContent = `需要完整的 50 位密钥（当前 ${raw.length} 位）`;
      return;
    }
    for (const ch of raw) {
      if (!ALPHABET.includes(ch)) {
        this.elements.devError.textContent = `包含非法的 Crockford Base32 字符「${ch}」`;
        return;
      }
    }
    const btn = this.elements.btnDevUnlock;
    if (btn.classList.contains('loading')) return;
    const label = btn.querySelector('span');
    btn.classList.add('loading');
    label.textContent = '正在校验 PBKDF2 · 310,000 次迭代…';
    this.elements.devError.textContent = '';
    let res;
    try { res = await this.app.verifyDevKey(raw); } catch (err) { res = { ok: false, error: '校验过程发生错误' }; }
    if (res && res.ok) {
      btn.classList.remove('loading');
      label.textContent = '验证并解锁';
      inp.value = '';
      this.devAttempts = 0;
      this.closeDevModal();
      this.devPanelOpen = true;
      this.updateDevUI();
      this.updateDevTelemetry(true);
      this.toast('开发者模式已解锁 · 250-bit 密钥验证通过', 'good');
      this.app.audio?.play('upgrade');
      return;
    }
    this.devAttempts++;
    const delay = this.devAttempts >= 3 ? Math.min(5000, 1000 * (this.devAttempts - 2)) : 0;
    const baseMsg = (res && res.error) || '访问密钥无效';
    if (delay > 0) {
      let left = Math.ceil(delay / 1000);
      label.textContent = `已冻结 · ${left} 秒后可重试`;
      this.elements.devError.textContent = `${baseMsg} · 连续失败 ${this.devAttempts} 次`;
      const timer = setInterval(() => {
        left--;
        if (left <= 0) {
          clearInterval(timer);
          btn.classList.remove('loading');
          label.textContent = '验证并解锁';
          this.elements.devError.textContent = '请核对密钥后重试';
        } else {
          label.textContent = `已冻结 · ${left} 秒后可重试`;
        }
      }, 1000);
    } else {
      btn.classList.remove('loading');
      label.textContent = '验证并解锁';
      this.elements.devError.textContent = baseMsg;
    }
    this.elements.devDialog.classList.remove('shake');
    void this.elements.devDialog.offsetWidth;
    this.elements.devDialog.classList.add('shake');
    this.app.audio?.play('error');
    inp.focus({ preventScroll: true });
    inp.select();
  }

  toggleDevPanel(force) {
    if (!this.game.dev.unlocked) { this.openDevFlow(); return; }
    this.devPanelOpen = typeof force === 'boolean' ? force : !this.devPanelOpen;
    this.updateDevUI();
    if (this.devPanelOpen) this.updateDevTelemetry(true);
  }

  _devLog(msg) {
    const el = this.elements.devCmdLog;
    if (!el) return;
    this._devLogLines = this._devLogLines || [];
    this._devLogLines.push(String(msg));
    while (this._devLogLines.length > 4) this._devLogLines.shift();
    el.textContent = this._devLogLines.join('\n');
    el.scrollTop = el.scrollHeight;
  }

  _runDevCommand(raw) {
    const parts = String(raw || '').trim().split(/\s+/).filter(Boolean);
    const cmd = (parts.shift() || '').toLowerCase();
    const g = this.game;
    const out = (m) => this._devLog(m);
    if (!cmd) return;
    const num = (i, d) => { const s = parts[i]; if (s === undefined || s === '') return d; const v = Number(s); return Number.isFinite(v) ? v : d; };
    const playing = () => { if (g.state === 'playing') return true; out('✗ 请先开始一局游戏'); return false; };
    switch (cmd) {
      case 'help':
        out('指令：credits <n> · hp <n> · wave <n> · spawn <type> [n] · kill · boss [n] · nuke [0-1] · win · speed <x> · dmg <x> · upgrade · deploy [n] · clear · freeze · god · ohk · rapid · auto · cam');
        return;
      case 'credits': case 'money': {
        if (!playing()) return;
        const v = num(0, NaN);
        if (!Number.isFinite(v)) return out('用法：credits <数值>');
        if (g.dev.infiniteCredits) g.setInfiniteCredits(false);
        g.devSetCredits(v); this.updateDevUI(); this.syncHud();
        return out(`✓ 信用点已设为 ${fmtInt(g.credits)}`);
      }
      case 'hp': {
        if (!playing()) return;
        const v = num(0, NaN);
        if (!Number.isFinite(v)) return out('用法：hp <1-100>');
        g.devSetCoreHp(v); return out(`✓ 核心生命已设为 ${g.coreHp} / ${g.maxCoreHp}`);
      }
      case 'wave': case 'skip': {
        if (!playing()) return;
        const v = num(0, NaN);
        if (!Number.isFinite(v) || v < 1) return out('用法：wave <波次>');
        if (this.app.paused) this.app.setPaused(false);
        if (g.devJumpToWave(v)) out(`✓ 已跳转至第 ${g.wave} 波`); else out('✗ 跳转失败');
        return;
      }
      case 'spawn': {
        if (!playing()) return;
        const type = (parts[0] || '').toLowerCase();
        if (!ENEMIES[type]) return out(`未知敌军类型：${type || '(空)'} · 可选 scout / apc / tank / drone / boss`);
        const n = Math.max(1, Math.min(60, Math.floor(num(1, 1))));
        g.devSpawn(type, n);
        return out(`✓ 已生成 ${n} × ${ENEMIES[type].name || type}`);
      }
      case 'kill': case 'killall': {
        if (!playing()) return;
        const c = g.enemies.length;
        g.devKillAll(false); this.syncHud();
        return out(`✓ 已清除 ${c} 个敌军`);
      }
      case 'boss': {
        if (!playing()) return;
        const n = Math.max(1, Math.min(10, Math.floor(num(0, 1))));
        g.devSpawn('boss', n);
        return out(`✓ 已生成 ${n} 个首领`);
      }
      case 'nuke': {
        if (!playing()) return;
        const frac = Math.max(0.05, Math.min(1, num(0, 0.5)));
        const n = g.devNuke(frac);
        return out(`✓ 战术打击：对 ${n} 个敌军造成 ${Math.round(frac * 100)}% 最大生命伤害`);
      }
      case 'win': {
        if (!playing()) return;
        this.app.devForceWin();
        return out('✓ 已强制判定本局胜利');
      }
      case 'speed': {
        const v = num(0, NaN);
        if (!Number.isFinite(v) || v <= 0) return out('用法：speed <倍率>，例如 speed 4');
        this.app.setSpeed(Math.max(0.1, Math.min(16, v))); this.updateDevUI();
        return out(`✓ 游戏速度已设为 ${g.speed}×`);
      }
      case 'dmg': {
        const v = num(0, NaN);
        if (!Number.isFinite(v) || v <= 0) return out('用法：dmg <倍率>，例如 dmg 50');
        g.setDamageMult(v); this.updateDevUI();
        return out(`✓ 伤害倍率已设为 ×${g.dev.damageMult}`);
      }
      case 'upgrade': {
        if (!playing()) return;
        const n = g.devUpgradeAll();
        return out(n > 0 ? `✓ 已升级 ${n} 座防御塔至满级` : '所有防御塔均已满级（或尚未建造）');
      }
      case 'deploy': {
        if (!playing()) return;
        const n = g.devAutoDeploy(num(0, 24));
        return out(n > 0 ? `✓ 已自动部署 ${n} 座防御塔` : '✗ 没有可用部署位置');
      }
      case 'clear': {
        if (!playing()) return;
        const n = g.devClearTowers();
        return out(`✓ 已拆除 ${n} 座防御塔`);
      }
      case 'freeze': { g.setFreezeEnemies(!g.dev.freezeEnemies); this.updateDevUI(); return out(`冻结敌军：${g.dev.freezeEnemies ? '开' : '关'}`); }
      case 'god': { g.setCoreInvincible(!g.dev.coreInvincible); this.updateDevUI(); return out(`核心无敌：${g.dev.coreInvincible ? '开' : '关'}`); }
      case 'ohk': { g.setOneHitKill(!g.dev.oneHitKill); this.updateDevUI(); return out(`一击必杀：${g.dev.oneHitKill ? '开' : '关'}`); }
      case 'rapid': { g.setRapidFire(!g.dev.rapidFire); this.updateDevUI(); return out(`极速冷却：${g.dev.rapidFire ? '开' : '关'}`); }
      case 'auto': { g.setAutoWave(!g.dev.autoWave); this.updateDevUI(); return out(`自动续波：${g.dev.autoWave ? '开' : '关'}`); }
      case 'cam': { this.app.resetCamera(); return out('✓ 镜头已复位'); }
      default: return out(`✗ 未知指令：${cmd} · 输入 help 查看列表`);
    }
  }

  updateDevUI() {
    const e = this.elements;
    const unlocked = !!this.game.dev.unlocked;
    const dev = this.game.dev;
    document.body.classList.toggle('dev-mode', unlocked);
    if (this.devRibbon) this.devRibbon.classList.toggle('hidden', !unlocked);
    if (this.devPanel) this.devPanel.classList.toggle('hidden', !(unlocked && this.devPanelOpen));
    if (e.btnDev) {
      e.btnDev.classList.toggle('unlocked', unlocked);
      const use = e.btnDev.querySelector('use');
      if (use) use.setAttribute('href', unlocked ? '#i-unlock' : '#i-lock');
      e.btnDev.title = unlocked ? '开发者控制台 (`)' : '开发者模式';
    }
    if (e.btnDevStart) {
      e.btnDevStart.classList.toggle('authorized', unlocked);
      const span = e.btnDevStart.querySelector('span');
      if (span) span.textContent = unlocked ? '开发者模式 · 已授权' : '开发者模式';
      const use = e.btnDevStart.querySelector('use');
      if (use) use.setAttribute('href', unlocked ? '#i-unlock' : '#i-lock');
    }
    e.devInfCredits.checked = !!dev.infiniteCredits;
    e.devCoreInv.checked = !!dev.coreInvincible;
    e.devWireframe.checked = !!this.app.wireframeOn;
    if (e.devFreeze) e.devFreeze.checked = !!dev.freezeEnemies;
    if (e.devOhk) e.devOhk.checked = !!dev.oneHitKill;
    if (e.devRapid) e.devRapid.checked = !!dev.rapidFire;
    if (e.devAutoWave) e.devAutoWave.checked = !!dev.autoWave;
    if (e.devHideHud) e.devHideHud.checked = !!dev.hideHud;
    document.body.classList.toggle('hide-hud', !!dev.hideHud && unlocked);
    for (const b of e.devDmgSeg.querySelectorAll('button')) b.classList.toggle('active', Number(b.dataset.dmg) === dev.damageMult);
    for (const b of e.devSpeedSeg.querySelectorAll('button')) b.classList.toggle('active', Number(b.dataset.dspeed) === this.game.speed);
  }

  updateDevTelemetry(force = false) {
    const now = performance.now();
    if (!force && now - this._lastDevUpdate < 240) return;
    this._lastDevUpdate = now;
    const p = this.app.perf;
    const e = this.elements;
    if (!p) return;
    e.devStatFps.textContent = p.fps.toFixed(0);
    e.devStatMs.textContent = `${p.frameMs.toFixed(2)} ms`;
    e.devStatLow.textContent = `${p.low1.toFixed(0)} FPS`;
    e.devStatRes.textContent = `${p.resW}×${p.resH}`;
    e.devStatDpr.textContent = `${p.dpr.toFixed(2)}×`;
    e.devStatCalls.textContent = fmtInt(p.calls);
    e.devStatTris.textContent = fmtInt(p.tris);
    e.devStatMem.textContent = `${p.geos} / ${p.texs}`;
    e.devStatQuality.textContent = `${p.qualityLabel}${p.auto ? ' · 自动' : ' · 手动'} · 贴图 ${texLabel(p.texRes)}`;
    e.devStatHeap.textContent = p.heapMB != null ? `${p.heapMB.toFixed(0)} MB` : 'N/A';
    e.devStatGpu.textContent = `GPU: ${p.gpu || '未知'}`;
    const g = this.game;
    const inGame = g.state === 'playing';
    if (e.devStatWave) e.devStatWave.textContent = inGame ? `${g.wave} / ${g.mode === 'endless' ? '∞' : WAVES.length}` : '--';
    if (e.devStatEnemies) e.devStatEnemies.textContent = inGame ? String(g.enemies.length) : '--';
    if (e.devStatTowers) e.devStatTowers.textContent = inGame ? String(g.towers.length) : '--';
    if (e.devStatTime) e.devStatTime.textContent = inGame ? fmtTime(g.playTime) : '--';
  }

  // ------------------------------------------------------------ banners / toasts
  showBanner(title, sub, kind = 'info') {
    const e = this.elements;
    const eyebrows = {
      wave: 'INCOMING WAVE · 敌军来袭',
      boss: 'WARNING · BOSS INBOUND',
      clear: 'SECTOR CLEAR · 区域肃清',
      info: 'MISSION BRIEFING · 行动简报',
    };
    e.bannerEyebrow.textContent = eyebrows[kind] || eyebrows.info;
    e.bannerTitle.textContent = title || '';
    e.bannerSub.textContent = sub || '';
    this.banner.classList.remove('show', 'wave', 'boss', 'clear', 'info');
    void this.banner.offsetWidth;
    this.banner.classList.add('show', kind);
    clearTimeout(this._bannerTimer);
    const dur = kind === 'boss' ? 3200 : kind === 'clear' ? 2500 : 2900;
    this._bannerTimer = setTimeout(() => this.banner.classList.remove('show'), dur);
  }

  hideBanner() { clearTimeout(this._bannerTimer); this.banner.classList.remove('show'); }

  toast(msg, kind = 'info') {
    const layer = this.toastLayer;
    if (!layer) return;
    while (layer.children.length >= 5) layer.removeChild(layer.firstElementChild);
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    layer.appendChild(el);
    setTimeout(() => el.classList.add('out'), 2100);
    setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 2450);
  }

  flashDamage() {
    const el = this.damageFlash;
    el.classList.add('hit');
    clearTimeout(this._damageTimer);
    clearTimeout(this._damageTimer2);
    this._damageTimer = setTimeout(() => {
      el.classList.remove('hit');
    }, 110);
  }

  // ------------------------------------------------------------ health bars
  createHealthBar(enemy) {
    if (enemy.isBoss) return null;
    const el = document.createElement('div');
    el.className = `hpbar ${enemy.type}`;
    const width = enemy.cfg?.barWidth || 46;
    el.style.width = `${width}px`;
    const fill = document.createElement('i');
    el.appendChild(fill);
    this.healthLayer.appendChild(el);
    return { el, fill, width, lastPct: -1, lastTransform: '', slowed: false, off: false };
  }

  removeHealthBar(enemy) {
    if (enemy.hpUI && enemy.hpUI.el && enemy.hpUI.el.parentNode) enemy.hpUI.el.parentNode.removeChild(enemy.hpUI.el);
    enemy.hpUI = null;
  }

  clearHealthBars() {
    if (this.healthLayer) this.healthLayer.innerHTML = '';
  }

  updateHealthBars() {
    const g = this.game;
    const visible = g.state === 'playing';
    if (this._lastBarsVisible !== visible) {
      this._lastBarsVisible = visible;
      this.healthLayer.style.display = visible ? '' : 'none';
    }
    if (!visible) return;
    const cam = this.app.camera;
    const W = this.app.viewW, H = this.app.viewH;
    const pt = this._v;
    for (const e of g.enemies) {
      const ui = e.hpUI;
      if (!ui || !ui.el) continue;
      if (e.dead) { ui.el.classList.add('offscreen'); ui.off = true; continue; }
      e.getBarWorldPoint(pt);
      const wx = pt.x, wy = pt.y, wz = pt.z;
      // manual perspective projection (avoids Vector3 allocation)
      const v = this.app.projectPoint(wx, wy, wz);
      const on = v.visible && v.x > -20 && v.x < W + 20 && v.y > -20 && v.y < H + 20;
      if (!on) {
        if (!ui.off) { ui.off = true; ui.el.classList.add('offscreen'); }
        continue;
      }
      if (ui.off) { ui.off = false; ui.el.classList.remove('offscreen'); }
      const px = Math.round(v.x - ui.width / 2), py = Math.round(v.y - 10);
      const tr = `translate3d(${px}px,${py}px,0)`;
      if (tr !== ui.lastTransform) { ui.lastTransform = tr; ui.el.style.transform = tr; }
      const pct = Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100));
      if (Math.abs(pct - ui.lastPct) > 0.4) {
        ui.lastPct = pct;
        ui.fill.style.width = `${pct.toFixed(1)}%`;
      }
      const slow = (e.slowTime || 0) > 0;
      if (slow !== ui.slowed) { ui.slowed = slow; ui.el.classList.toggle('slowed', slow); }
    }
  }

  onEnemyRemoved(enemy) {
    if (enemy.hpUI && enemy.hpUI.el && enemy.hpUI.el.parentNode) enemy.hpUI.el.parentNode.removeChild(enemy.hpUI.el);
    enemy.hpUI = null;
  }

  hideBossBar() { this.elements.bossBar.classList.add('hidden'); }

  // ------------------------------------------------------------ HUD sync
  syncHud() {
    const g = this.game, e = this.elements;
    if (!e.creditsText) return;
    // credits
    let creditsTxt;
    if (g.dev.infiniteCredits) creditsTxt = '∞';
    else creditsTxt = fmtInt(g.credits);
    if (e.creditsText.textContent !== creditsTxt) e.creditsText.textContent = creditsTxt;
    if (this.lastCredits != null && !g.dev.infiniteCredits && g.credits > this.lastCredits + 0.5) {
      e.creditPill.classList.remove('flash'); void e.creditPill.offsetWidth; e.creditPill.classList.add('flash');
    }
    this.lastCredits = g.dev.infiniteCredits ? null : g.credits;

    // core
    const hp = Math.max(0, g.coreHp);
    const pct = Math.max(0, Math.min(100, (hp / g.maxCoreHp) * 100));
    const hpTxt = String(Math.round(hp));
    if (e.coreHpText.textContent !== hpTxt) e.coreHpText.textContent = hpTxt;
    e.coreHpFill.style.width = `${pct}%`;
    e.coreCard.classList.toggle('low', pct <= 30);
    if (e.coreMaxLabel) {
      const mx = `/ ${Math.round(g.maxCoreHp)}`;
      if (e.coreMaxLabel.textContent !== mx) e.coreMaxLabel.textContent = mx;
    }
    if (g.mode === 'lan') {
      const lanTxt = `局域网对战 · 核心 ${Math.round(hp)}/${Math.round(g.maxCoreHp)}`;
      if (e.waveLabel.textContent !== lanTxt) e.waveLabel.textContent = lanTxt;
    } else {
      const wl = g.isEndless() ? `波次 ${pad2(g.wave)} · 无尽` : `波次 ${pad2(g.wave)} / ${WAVES.length}`;
      if (e.waveLabel.textContent !== wl) e.waveLabel.textContent = wl;
    }

    // speeds & pause icon
    for (const b of e.speedBtns) b.classList.toggle('active', Number(b.dataset.speed) === g.speed);
    const usePause = e.btnPause.querySelector('use');
    const useToggle = e.btnSpeedToggle.querySelector('use');
    const href = this.app.paused ? '#i-play' : '#i-pause';
    if (usePause.getAttribute('href') !== href) usePause.setAttribute('href', href);
    if (useToggle.getAttribute('href') !== href) useToggle.setAttribute('href', href);
    this.updateDevUI();
    this._refreshAffordability();
    this.updateWaveControl(performance.now());
    this._updateBossBar();
    this._updateThreatLabel();
  }

  syncAll() {
    this.syncHud();
    const g = this.game;
    this.syncSelection(g.selectedTower, g.buildType);
  }

  _updateThreatLabel() {
    const g = this.game;
    const el = this.elements.threatLabel;
    let txt = '待命中';
    if (g.state === 'playing') {
      const endless = g.isEndless();
      if (this.app.paused) txt = '战术暂停';
      else if (g.mode === 'lan') txt = g.getBoss() ? '警告 · 敌方要塞来袭' : '局域网对战 · 交战中';
      else if (g.phase === 'prep') txt = g.wave === 0 ? (endless ? '无尽部署 · 准备中' : '部署阶段 · 准备中') : '部署阶段 · 下一波筹备';
      else if (g.phase === 'wave') txt = g.getBoss() ? '警告 · 首领交战中' : (endless ? `无尽交战中 · 第 ${g.wave} 波` : '交战中 · 防线运转');
      else txt = '作战结束';
    } else if (g.state === 'won') txt = g.mode === 'lan' ? '对战胜利 · 敌方基地已摧毁' : '任务完成 · 防线安全';
    else if (g.state === 'lost') txt = g.mode === 'lan' ? '核心失守 · 对局失败' : (g.isEndless() ? `无尽结束 · 坚守至第 ${g.wave} 波` : '核心失守');
    if (el.textContent !== txt) el.textContent = txt;
  }

  updateWaveControl(now = performance.now()) {
    const g = this.game, e = this.elements;
    const active = g.state === 'playing';
    e.waveControl.style.visibility = active ? 'visible' : 'hidden';
    if (this.lanPanel) this.lanPanel.classList.toggle('hidden', !(active && g.mode === 'lan'));
    if (!active) return;
    if (g.mode === 'lan') {
      e.wcPrep.classList.add('hidden'); e.wcWave.classList.add('hidden');
      if (e.wcLan) {
        e.wcLan.classList.remove('hidden');
        const lan = this.app.lan;
        const peer = (lan && lan.peerName) || g.lan.peerName || '对手';
        const nameTxt = `对手 · ${peer}`;
        if (e.wcLanName.textContent !== nameTxt) e.wcLanName.textContent = nameTxt;
        const oppHp = Math.max(0, Math.round(lan ? lan.opponentCoreHp : LAN.coreHp));
        const hpTxt = `敌方核心 ${oppHp} / ${LAN.coreHp}`;
        if (e.wcLanHp.textContent !== hpTxt) e.wcLanHp.textContent = hpTxt;
        e.wcLanFill.style.width = `${Math.max(0, Math.min(100, (oppHp / LAN.coreHp) * 100))}%`;
        const tTxt = fmtTime(g.lan.elapsed);
        if (e.wcLanTime.textContent !== tTxt) e.wcLanTime.textContent = tTxt;
      }
      this.updateLanHud();
      return;
    }
    if (e.wcLan) e.wcLan.classList.add('hidden');
    if (g.phase === 'prep') {
      e.wcPrep.classList.remove('hidden'); e.wcWave.classList.add('hidden');
      const nextWave = g.isEndless() ? g.wave + 1 : Math.min(g.wave + 1, WAVES.length);
      const cfg = getWaveConfig(g.mode, nextWave) || WAVES[WAVES.length - 1];
      const label = `下一波 · 第 ${pad2(nextWave)} 波${cfg.boss ? ' · 首领' : ''}`;
      if (e.wcPrepLabel.textContent !== label) e.wcPrepLabel.textContent = label;
      if (e.wcPrepName.textContent !== cfg.name) e.wcPrepName.textContent = cfg.name;
      const timer = fmtTime(Math.ceil(g.prepTimer));
      if (e.wcTimer.textContent !== timer) e.wcTimer.textContent = timer;
      const bonus = Math.round(Math.max(0, g.prepTimer) * 3);
      const bonusTxt = `提前奖励 +${bonus} 信用点`;
      if (e.wcBonus.textContent !== bonusTxt) e.wcBonus.textContent = bonusTxt;
      const disabled = this.app.paused;
      if (e.btnCallWave.disabled !== disabled) e.btnCallWave.disabled = disabled;
    } else {
      e.wcPrep.classList.add('hidden'); e.wcWave.classList.remove('hidden');
      const cfg = getWaveConfig(g.mode, g.wave);
      if (cfg) {
        const label = g.isEndless() ? `第 ${pad2(g.wave)} 波 · ${cfg.boss ? '首领战' : '无尽'}` : `第 ${pad2(g.wave)} 波 · ${cfg.boss ? '首领战' : '进行中'}`;
        if (e.wcWaveLabel.textContent !== label) e.wcWaveLabel.textContent = label;
        if (e.wcWaveName.textContent !== cfg.name) e.wcWaveName.textContent = cfg.name;
        const remain = Math.max(0, (g.queue.length - g.spawnIndex) + g.enemies.length);
        const remTxt = String(remain);
        if (e.wcRemaining.textContent !== remTxt) e.wcRemaining.textContent = remTxt;
        const sp = `${g.spawnIndex} / ${g.queue.length} 已出动`;
        if (e.wcSpawned.textContent !== sp) e.wcSpawned.textContent = sp;
        const prog = g.queue.length ? Math.min(100, (g.spawnIndex / g.queue.length) * 100) : 100;
        e.wcProgressFill.style.width = `${prog}%`;
      }
    }
  }

  _updateBossBar() {
    const g = this.game, e = this.elements;
    if (g.state !== 'playing') { e.bossBar.classList.add('hidden'); return; }
    const boss = g.getBoss();
    if (!boss) { e.bossBar.classList.add('hidden'); return; }
    e.bossBar.classList.remove('hidden');
    const name = boss.name || '首领';
    if (e.bossName.textContent !== name) e.bossName.textContent = name;
    const hpTxt = `${fmtInt(Math.max(0, boss.hp))} / ${fmtInt(boss.maxHp)}`;
    if (e.bossHpText.textContent !== hpTxt) e.bossHpText.textContent = hpTxt;
    e.bossFill.style.width = `${Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100))}%`;
  }

  // ------------------------------------------------------------ side panel
  syncSelection(tower, buildType, extra) {
    this.selTower = tower || null;
    this.selBuild = buildType || null;
    this._renderSidePanel();
    for (const card of this.buildBar.children) {
      card.classList.toggle('active', card.dataset.type === this.selBuild);
    }
    this._refreshAffordability();
  }

  clearPreview() {
    // hook for main's placement preview; nothing to render in the panel
  }

  _renderSidePanel() {
    const tower = this.selTower, buildType = this.selBuild;
    if (!tower && !buildType) {
      this.sidePanel.classList.add('hidden');
      this.sidePanel.innerHTML = '';
      this.panelKey = '';
      return;
    }
    let key, html;
    const g = this.game;
    if (tower) {
      if (tower.dead || !g.towers.includes(tower)) { this.selTower = null; this._renderSidePanel(); return; }
      const def = tower.def;
      const lvl = tower.level;
      key = `t:${tower.id}:${lvl}`;
      const cost = g.upgradeCost(tower);
      const refund = g.sellValue(tower);
      const nextRoman = lvl < 3 ? ROMAN[lvl] : '';
      const lvlHTML = [1, 2, 3].map((l) => `<div class="${l === lvl ? (lvl >= 3 ? 'on max' : 'on') : ''}">MK ${ROMAN[l - 1]}</div>`).join('');
      html = `
        <div class="sp-head" style="--tc:${def.accent}">
          <div class="sp-icon"><svg><use href="#${TOWER_ICON[def.id]}"/></svg></div>
          <div class="sp-title">
            <div class="sp-code">${def.code} // MK ${ROMAN[lvl - 1]}</div>
            <h3>${def.name}</h3>
            <small>${def.tag}</small>
          </div>
          <button class="sp-close" data-act="close" title="取消选择 (Esc)"><svg><use href="#i-close"/></svg></button>
        </div>
        <div class="sp-desc">${def.description}</div>
        <div class="sp-stats">${statsHTML(def.id, def.levels[lvl - 1])}</div>
        <div class="sp-levels">${lvlHTML}</div>
        <div class="sp-actions">
          <button class="btn btn-primary btn-upgrade" data-act="upgrade" ${lvl >= 3 ? 'disabled' : ''}>
            <span>${lvl >= 3 ? '已达最高等级' : `升级至 Mk ${nextRoman}`}</span>
            <small>${cost != null ? `◆ ${cost} 信用点` : 'MAX LEVEL'}</small>
          </button>
          <button class="btn btn-danger-ghost btn-sell" data-act="sell" title="出售 (X)">
            <span>出售</span><small>+◆ ${refund}</small>
          </button>
        </div>
        <div class="sp-record">服役记录 <b>击杀 ${tower.kills || 0}</b><i></i><b>累计伤害 ${fmtInt(tower.damage || 0)}</b></div>
        <div class="sp-hint"><kbd>U</kbd> 升级 <kbd>X</kbd> 出售 <kbd>Esc</kbd> 取消选择</div>`;
    } else {
      const def = TOWERS[buildType];
      if (!def) { this.sidePanel.classList.add('hidden'); return; }
      key = `b:${buildType}`;
      const lvlHTML = `<div class="on">MK I</div><div>MK II</div><div>MK III</div>`;
      html = `
        <div class="sp-head" style="--tc:${def.accent}">
          <div class="sp-icon"><svg><use href="#${TOWER_ICON[def.id]}"/></svg></div>
          <div class="sp-title">
            <div class="sp-code">${def.code} // DEPLOY PREVIEW</div>
            <h3>${def.name}</h3>
            <small>${def.tag}</small>
          </div>
          <button class="sp-close" data-act="close" title="取消建造 (右键 / Esc)"><svg><use href="#i-close"/></svg></button>
        </div>
        <div class="sp-desc">${def.description}</div>
        <div class="sp-stats">${statsHTML(def.id, def.levels[0])}</div>
        <div class="sp-levels">${lvlHTML}</div>
        <div class="sp-deploy">
          <span>部署费用 <b class="sp-cost" data-afford="cost">◆ ${def.cost}</b></span>
          <span class="sp-deploy-keys"><kbd>左键</kbd> 放置 · <kbd>右键</kbd> 取消</span>
        </div>
        <div class="sp-hint">将光标移至道路两侧空地，绿色预览表示可部署。</div>`;
    }
    if (key !== this.panelKey) {
      this.panelKey = key;
      this.sidePanel.innerHTML = html;
    }
    this.sidePanel.classList.remove('hidden');
  }

  _refreshAffordability() {
    const g = this.game, e = this.elements;
    const inf = g.dev.infiniteCredits;
    for (const card of this.buildBar.children) {
      const def = TOWERS[card.dataset.type];
      card.classList.toggle('poor', !inf && g.credits < def.cost);
      card.classList.toggle('active', card.dataset.type === this.selBuild);
    }
    if (!this.sidePanel.classList.contains('hidden')) {
      if (this.selTower) {
        if (!g.towers.includes(this.selTower)) { this.selTower = null; this._renderSidePanel(); return; }
        const cost = g.upgradeCost(this.selTower);
        const btn = this.sidePanel.querySelector('[data-act="upgrade"]');
        if (btn) {
          const dis = cost != null && !inf && g.credits < cost;
          if (btn.disabled !== dis) btn.disabled = dis;
        }
      } else if (this.selBuild) {
        const costEl = this.sidePanel.querySelector('[data-afford="cost"]');
        if (costEl) {
          const poor = !inf && g.credits < TOWERS[this.selBuild].cost;
          costEl.classList.toggle('poor', poor);
        }
      }
    }
  }

  // ------------------------------------------------------------ result
  showResult(victory, summary) {
    const e = this.elements;
    const endless = summary.mode === 'endless';
    const lan = summary.mode === 'lan';
    const wonCampaign = victory && !endless && !lan;
    e.resultCard.classList.toggle('defeat', lan ? !victory : !wonCampaign);
    e.resultCard.classList.toggle('endless', endless);
    let cells;
    if (lan) {
      const peer = summary.peerName || '对手';
      const attacks = summary.attacksSent || 0;
      const kills = Math.max(0, summary.kills || 0);
      const hpLeft = Math.max(0, Math.round(summary.coreHp));
      const pct = hpLeft / LAN.coreHp;
      e.resultEyebrow.textContent = victory ? 'LAN VICTORY · 局域网对战胜利' : 'LAN DEFEAT · 局域网对战失败';
      e.resultTitle.textContent = victory ? (summary.peerLeft ? '对手撤离 · 判定胜利' : '敌方基地已摧毁') : '己方核心已失守';
      e.resultSub.textContent = victory
        ? (summary.peerLeft
          ? `${peer} 退出了战局，本局判定你获胜。`
          : `你派出的攻击车击毁了 ${peer} 的基地核心，己方核心剩余 ${hpLeft} / ${LAN.coreHp}。`)
        : `${peer} 的攻击车击穿了防线，己方核心归零。调整防御车布局，再战一场。`;
      const grade = victory
        ? (pct >= 0.85 ? 'S' : pct >= 0.55 ? 'A' : pct >= 0.25 ? 'B' : 'C')
        : (kills >= 6 ? 'B' : kills >= 3 ? 'C' : 'D');
      e.resultGrade.innerHTML = `<small>评级</small><b>${grade}</b>`;
      cells = [
        ['对战模式', '1V1 局域网'],
        ['对手', escHtml(peer)],
        ['剩余核心', `${hpLeft}<span>/ ${LAN.coreHp}</span>`],
        ['歼灭来袭', fmtInt(kills)],
        ['派出攻击车', `${attacks}<span>辆</span>`],
        ['累计伤害', fmtInt(summary.damage)],
        ['防御车', `${summary.towersAlive}<span>座 · 共 ${summary.towersBuilt}</span>`],
        ['作战用时', fmtTime(summary.time)],
      ];
    } else if (endless) {
      const best = summary.endlessBest || summary.wavesCleared;
      e.resultEyebrow.textContent = summary.newRecord ? 'NEW RECORD · 无尽新纪录' : 'ENDLESS OVER · 无尽模式结束';
      e.resultTitle.textContent = `坚守至第 ${summary.wave} 波`;
      e.resultSub.textContent = `无尽攻势的第 ${summary.wave} 波冲垮了防线。本局肃清 ${summary.wavesCleared} 波，历史最佳 ${best} 波 —— 换一套塔组合，再冲更高纪录。`;
      const gc = summary.wavesCleared;
      const grade = gc >= 30 ? 'S' : gc >= 20 ? 'A' : gc >= 12 ? 'B' : gc >= 6 ? 'C' : 'D';
      e.resultGrade.innerHTML = `<small>评级</small><b>${grade}</b>`;
      cells = [
        ['坚守波次', `${summary.wavesCleared}<span>波</span>`],
        ['历史最佳', `${best}<span>波</span>`],
        ['歼灭敌军', fmtInt(summary.kills)],
        ['综合得分', fmtInt(summary.score)],
        ['累计伤害', fmtInt(summary.damage)],
        ['防御塔', `${summary.towersBuilt}<span>座 · 存活 ${summary.towersAlive}</span>`],
        ['信用点收入', fmtInt(summary.creditsEarned)],
        ['作战用时', fmtTime(summary.time)],
      ];
    } else {
      e.resultEyebrow.textContent = victory ? 'MISSION COMPLETE · 防线守住了' : 'CORE LOST · 核心已失守';
      e.resultTitle.textContent = victory ? '防线守住了' : '核心已失守';
      e.resultSub.textContent = victory
        ? `AEGIS-07 核心完整度 ${Math.round(summary.coreHp)}%，余烬山谷恢复静默。装甲集群的十二波攻势全部被击退。`
        : `敌军突破了最后屏障。你在第 ${summary.wave} 波失守，核心完整度归零。调整防御塔组合，再次迎战。`;
      let grade = 'C';
      if (victory) grade = summary.coreHp >= 85 ? 'S' : summary.coreHp >= 55 ? 'A' : summary.coreHp >= 25 ? 'B' : 'C';
      else grade = summary.wavesCleared >= 9 ? 'B' : summary.wavesCleared >= 5 ? 'C' : 'D';
      e.resultGrade.innerHTML = `<small>评级</small><b>${grade}</b>`;
      cells = [
        ['抵达波次', `${summary.wave}<span>/ ${summary.totalWaves}</span>`],
        ['歼灭敌军', fmtInt(summary.kills)],
        ['核心完整度', `${Math.round(summary.coreHp)}<span>/ 100</span>`],
        ['综合得分', fmtInt(summary.score)],
        ['累计伤害', fmtInt(summary.damage)],
        ['防御塔', `${summary.towersBuilt}<span>座 · 存活 ${summary.towersAlive}</span>`],
        ['信用点收入', fmtInt(summary.creditsEarned)],
        ['作战用时', fmtTime(summary.time)],
      ];
    }
    e.resultStats.innerHTML = cells.map(([k, v]) => `<div class="rs-cell"><small>${k}</small><b>${v}</b></div>`).join('');
    this.hideBanner();
    this.hideBossBar();
    if (this.lanPanel) this.lanPanel.classList.add('hidden');
    this.resultScreen.classList.remove('hidden');
    setTimeout(() => e.btnAgain.focus({ preventScroll: true }), 30);
  }

  refreshStartMeta() {
    const el = document.getElementById('endless-best');
    if (!el) return;
    let best = 0;
    try { best = parseInt(localStorage.getItem('ironveil.endlessBest') || '0', 10) || 0; } catch (e) { best = 0; }
    el.textContent = best > 0 ? `最佳 ${best} 波` : '无尽挑战';
    el.classList.toggle('has-record', best > 0);
    if (this.app && this.app.lan) this.refreshLanLobby();
  }

  // ------------------------------------------------------------ frame tick
  tick(now) {
    this.updateHealthBars();
    if (now - this._lastHudUpdate > 90) {
      this._lastHudUpdate = now;
      this.updateWaveControl(now);
      this._updateBossBar();
      this._updateThreatLabel();
    }
    if (now - this._lastPerfUpdate > 240) {
      this._lastPerfUpdate = now;
      this._updatePerf();
    }
    if (this.devPanelOpen && this.game.dev.unlocked) this.updateDevTelemetry(now);
  }

  _updatePerf() {
    const p = this.app.perf, e = this.elements;
    if (!p) return;
    const fps = Math.round(p.fps);
    const txt = `${fps} FPS`;
    if (e.fpsText.textContent !== txt) e.fpsText.textContent = txt;
    const mode = `${p.auto ? '自动·' : ''}${p.qualityLabel}`;
    if (e.perfModeText.textContent !== mode) e.perfModeText.textContent = mode;
    const target = p.effectiveTarget || 60;
    let dot = '';
    if (target > 0) { if (p.fps < target * 0.8) dot = 'bad'; else if (p.fps < target * 0.92) dot = 'warn'; }
    else { if (p.fps < 40) dot = 'bad'; else if (p.fps < 55) dot = 'warn'; }
    if (e.fpsDot.className !== dot) e.fpsDot.className = dot;
    const set = (el, t) => { if (el && el.textContent !== t) el.textContent = t; };
    set(e.pmFps, String(fps));
    set(e.pmMs, `${p.frameMs.toFixed(1)} ms`);
    set(e.pmLow, `${Math.round(p.low1)}`);
    set(e.pmRes, `${p.resW}×${p.resH}`);
    set(e.pmCalls, String(p.calls));
    const rtTag = p.rtOn ? ' · 光追' : '';
    set(e.pmQ, `${p.qualityLabel}${rtTag} ${p.dpr.toFixed(2)}× · 贴图${p.texRes ? texLabel(p.texRes) : '—'}`);
    e.perfBar.classList.toggle('hidden', !this.app.settings.showPerfHud);
    if (this.isSettingsOpen()) {
      const eff = `${p.auto ? '自动控制' : '手动预设'} · ${p.qualityLabel}${rtTag} · 渲染像素比 ${p.dpr.toFixed(2)}× · 贴图 ${p.texRes ? texLabel(p.texRes) + ' 级' : '—'} · 目标 ${target > 0 ? target + ' FPS' : '无限制'}`;
      if (e.setEffective.textContent !== eff) e.setEffective.textContent = eff;
    }
  }

  // called by main when full state reset should also clear stale UI
  resetForNewRun() {
    this.clearHealthBars();
    this.hideBossBar();
    this.hideBanner();
    this.selTower = null; this.selBuild = null;
    this.panelKey = '';
    this.sidePanel.innerHTML = '';
    this.sidePanel.classList.add('hidden');
    this.lastCredits = null;
    this.hideResult();
    this.hidePause();
    this.closeSettings();
    this.closeDevModal();
    this.closeLanModal(true);
    if (this.lanPanel) this.lanPanel.classList.add('hidden');
    if (this.elements.wcLan) this.elements.wcLan.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.toastLayer.innerHTML = '';
  }
}