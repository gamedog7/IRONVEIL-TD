// Core simulation: waves, economy, towers, targeting, projectiles and developer-mode operations.
import * as THREE from 'three';
import {
  WORLD, TOWERS, ENEMIES, WAVES, buildSpawnQueue, rewardMultiplier, getWaveConfig, rewardMultiplierEndless,
} from './config.js';
import { Tower, Enemy } from './entities.js';
import { Merger, addCyl, addBox, addSphere } from './geometry.js';
import { LAN } from './lan.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function randRange(r, a, b) { return a + (b - a) * r(); }

export class Game {
  constructor({ scene, world, vfx, audio, mats, env }) {
    this.scene = scene; this.world = world; this.vfx = vfx; this.audio = audio; this.mats = mats; this.env = env;
    this.ui = null;
    this.state = 'menu';
    this.phase = 'prep';
    this.mode = 'campaign';
    this.endlessBest = this._loadEndlessBest();
    this._newRecord = false;
    this.wave = 0; this.credits = 0; this.coreHp = WORLD.coreHp; this.maxCoreHp = WORLD.coreHp;
    this.prepTimer = 0; this.queue = []; this.spawnIndex = 0; this.waveTime = 0;
    this.towers = []; this.enemies = []; this.projectiles = [];
    this.selectedTower = null; this.buildType = null;
    this.time = 0; this.playTime = 0; this.speed = 1;
    this.dev = { unlocked: false, infiniteCredits: false, coreInvincible: false, damageMult: 1, freezeEnemies: false, oneHitKill: false, rapidFire: false, autoWave: false, hideHud: false };
    // 局域网 1V1 对战运行时状态
    this.lan = { peerName: '', elapsed: 0, incomeAcc: 0, attacksSent: 0, byLeave: false };
    this.onLanCoreDamage = null;
    this.ghostTowers = [];        // 局域网对战：对手防御车的红色镜像（仅展示，不参与战斗）
    this.onLocalTowerChange = null; // (act:'build'|'upgrade'|'sell', tower) => void  —— 局域网下本地防御车变化回调
    this.seed = 987654321;
    this.rand = () => { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0; return this.seed / 4294967296; };
    this.stats = this._freshStats();
    // stop distance: just before the command core's western blast door
    let stop = world.pathLength - 11.2;
    for (let i = 0; i < world.coarse.length; i++) {
      const s = world.coarse[i];
      if (s.u > 0.72 && s.x >= 35.3 && s.z > 9.5) { stop = s.dist; break; }
    }
    this.pathStopDist = stop;
    this._createPools();
  }

  _freshStats() {
    return {
      kills: 0, leaked: 0, creditsEarned: 0, creditsSpent: 0, towersBuilt: 0,
      wavesCleared: 0, score: 0, damage: 0, coreDamage: 0,
    };
  }

  _createPools() {
    // pooled missile meshes (merged)
    const mm = new Merger();
    addCyl(mm, 0xd8d4ca, 0.115, 0.115, 0.72, 8, 0, 0, 0, Math.PI / 2, 0, 0);
    addCyl(mm, 0xb83a2a, 0.115, 0.02, 0.3, 8, 0, 0, 0.51, Math.PI / 2, 0, 0);
    addCyl(mm, 0x2b2e34, 0.13, 0.13, 0.12, 8, 0, 0, -0.3, Math.PI / 2, 0, 0);
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      addBox(mm, 0x4a515c, 0.05, 0.3, 0.26, Math.cos(a) * 0.18, Math.sin(a) * 0.18, -0.3, 0, 0, a + Math.PI / 2, 0.01);
    }
    this.missileGeo = mm.build();
    this.missilePool = [];
    for (let i = 0; i < 30; i++) {
      const mesh = new THREE.Mesh(this.missileGeo, this.mats.metalVC);
      mesh.visible = false; mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.missilePool.push(mesh);
    }
    // pooled mortar shells
    const sm = new Merger();
    addCyl(sm, 0x343a44, 0.17, 0.2, 0.56, 10, 0, 0, 0, Math.PI / 2, 0, 0);
    addCyl(sm, 0xc9992e, 0.205, 0.205, 0.09, 10, 0, 0, 0.02, Math.PI / 2, 0, 0);
    addCyl(sm, 0x252a31, 0.2, 0.08, 0.34, 10, 0, 0, 0.44, Math.PI / 2, 0, 0);
    for (let i = 0; i < 3; i++) addBox(sm, 0x4a515c, 0.04, 0.34, 0.22, Math.cos(i * 2.1) * 0.17, Math.sin(i * 2.1) * 0.17, -0.3, 0, 0, i * 2.1, 0.01);
    this.shellGeo = sm.build();
    this.shellPool = [];
    for (let i = 0; i < 18; i++) {
      const mesh = new THREE.Mesh(this.shellGeo, this.mats.metalVC);
      mesh.visible = false; mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.shellPool.push(mesh);
    }
  }

  // ---------- lifecycle ----------
  resetEntities() {
    for (const t of this.towers) t.dispose();
    this.towers.length = 0;
    this._disposeGhostTowers();
    for (const e of this.enemies) {
      this.scene.remove(e.group);
      if (e.hpUI && this.ui) this.ui.removeHealthBar(e);
    }
    this.enemies.length = 0;
    for (const p of this.projectiles) this._releaseProjectileMesh(p);
    this.projectiles.length = 0;
    this.selectedTower = null; this.buildType = null;
    this.vfx.clear();
    if (this.ui) { this.ui.clearHealthBars(); this.ui.hideBossBar(); this.ui.syncSelection(null, null, null); }
  }

  isEndless() { return this.mode === 'endless'; }

  _loadEndlessBest() {
    try { return Math.max(0, parseInt(localStorage.getItem('ironveil.endlessBest') || '0', 10) || 0); } catch (e) { return 0; }
  }

  _saveEndlessBest(wave) {
    if (wave <= this.endlessBest) return false;
    this.endlessBest = wave;
    try { localStorage.setItem('ironveil.endlessBest', String(wave)); } catch (e) { /* ignore */ }
    return true;
  }

  startGame(mode = this.mode || 'campaign') {
    this.resetEntities();
    this.mode = mode === 'endless' ? 'endless' : (mode === 'lan' ? 'lan' : 'campaign');
    const isLan = this.mode === 'lan';
    this._newRecord = false;
    this.state = 'playing'; this.phase = isLan ? 'lan' : 'prep';
    this.wave = 0;
    this.credits = isLan ? LAN.startingCredits : WORLD.startingCredits;
    this.coreHp = this.maxCoreHp = isLan ? LAN.coreHp : WORLD.coreHp;
    this.prepTimer = isLan ? 0 : WORLD.prepFirst; this.queue = []; this.spawnIndex = 0; this.waveTime = 0;
    this.playTime = 0; this.speed = 1;
    this.stats = this._freshStats();
    this.lan.elapsed = 0; this.lan.incomeAcc = 0; this.lan.attacksSent = 0; this.lan.byLeave = false;
    this.dev.infiniteCredits = false; this.dev.coreInvincible = false; this.dev.damageMult = 1;
    this.dev.freezeEnemies = false; this.dev.oneHitKill = false; this.dev.rapidFire = false; this.dev.autoWave = false;
    if (this.ui) {
      if (isLan) {
        this.ui.showBanner('局域网对战 · 开战', `对手 ${this.lan.peerName || '指挥官'} 已就位 · 派攻击车摧毁敌方基地，用防御车守住己方核心`, 'wave');
      } else if (this.isEndless()) {
        this.ui.showBanner('无限模式 · 无尽攻势', '敌军规模与强度持续攀升 · 每 5 波迎战陆行要塞', 'wave');
      } else {
        this.ui.showBanner('防线已接管', '在道路两侧部署防御塔，抵挡 12 波装甲集群', 'info');
      }
      this.ui.syncAll();
    }
    this.audio.play('ui');
    this.audio.setMusicPhase(isLan ? 'wave' : 'prep');
  }

  restart() { this.startGame(this.mode); }

  toMenu() {
    this.resetEntities();
    this.state = 'menu'; this.phase = 'prep';
    if (this.ui) { this.ui.hideBossBar(); this.ui.syncAll(); }
    this.audio.setMusicPhase('menu');
  }

  addCredits(n) {
    if (this.dev.infiniteCredits) { this.credits = 999999; return; }
    this.credits = Math.min(9999999, this.credits + n);
  }

  spend(n) {
    if (this.dev.infiniteCredits) return true;
    if (this.credits < n) return false;
    this.credits -= n;
    return true;
  }

  // ---------- wave control ----------
  startWave() {
    if (this.state !== 'playing' || this.phase !== 'prep') return false;
    const early = Math.max(0, this.prepTimer);
    if (early > 0.35) {
      const bonus = Math.round(early * 3);
      this.addCredits(bonus);
      this.stats.creditsEarned += bonus;
      if (this.ui) this.ui.toast(`提前出击奖励 +${bonus} 信用点`, 'good');
    }
    this.wave++;
    const cfg = getWaveConfig(this.mode, this.wave);
    this.queue = buildSpawnQueue(this.wave, this.mode);
    this.spawnIndex = 0; this.waveTime = 0; this.phase = 'wave';
    this.prepTimer = 0;
    if (this.ui) {
      this.ui.showBanner(`第 ${this.wave} 波 · ${cfg.name}`, cfg.sub, cfg.boss ? 'boss' : 'wave');
      this.ui.syncHud();
    }
    this.audio.play(cfg.boss ? 'boss' : 'waveStart');
    this.audio.setMusicPhase(cfg.boss ? 'boss' : 'wave');
    return true;
  }

  spawnEnemy(type, opts = {}) {
    const e = new Enemy(this, { type, wave: opts.wave || Math.max(1, this.wave), ...opts });
    this.enemies.push(e);
    return e;
  }

  onWaveCleared() {
    const cfg = getWaveConfig(this.mode, this.wave);
    const bonus = Math.round(cfg.clearBonus * (1 + 0.03 * (this.wave - 1)));
    this.addCredits(bonus);
    this.stats.creditsEarned += bonus;
    this.stats.wavesCleared = this.wave;
    const endless = this.isEndless();
    if (endless) {
      const record = this._saveEndlessBest(this.wave);
      if (record) this._newRecord = true;
    } else if (this.wave >= WAVES.length) { this.endGame(true); return; }
    this.phase = 'prep';
    this.prepTimer = endless ? Math.max(6, WORLD.prepNext - Math.min(2, Math.floor((this.wave - 1) / 8))) : WORLD.prepNext;
    this.queue = []; this.spawnIndex = 0;
    if (this.ui) {
      if (endless) {
        const bestTxt = this.endlessBest > this.wave ? `历史最佳 ${this.endlessBest} 波` : '新纪录！';
        this.ui.showBanner(`第 ${this.wave} 波已肃清`, `防御奖金 +${bonus} 信用点 · ${bestTxt}`, 'clear');
      } else {
        this.ui.showBanner(`第 ${this.wave} 波已肃清`, `防御奖金 +${bonus} 信用点 · 下一波即将抵达`, 'clear');
      }
      this.ui.syncHud();
    }
    this.audio.play('waveClear');
    this.audio.setMusicPhase('prep');
  }

  endGame(victory) {
    if (this.state !== 'playing') return;
    this.state = victory ? 'won' : 'lost';
    this.phase = 'over';
    if (this.ui) {
      this.ui.hideBossBar();
      this.ui.showResult(victory, this.getSummary(victory));
    }
    this.audio.play(victory ? 'victory' : 'defeat');
    this.audio.setMusicPhase('off');
  }

  getSummary(victory) {
    const endless = this.isEndless();
    const lanMode = this.mode === 'lan';
    const wavesCleared = this.stats.wavesCleared;
    return {
      victory, mode: this.mode, wave: this.wave, wavesCleared, totalWaves: WAVES.length,
      endlessBest: Math.max(this.endlessBest, wavesCleared), newRecord: this._newRecord,
      kills: this.stats.kills, leaked: this.stats.leaked, coreHp: this.coreHp,
      creditsEarned: this.stats.creditsEarned, creditsSpent: this.stats.creditsSpent,
      towersBuilt: this.stats.towersBuilt, towersAlive: this.towers.length,
      peerName: this.lan.peerName || '对手', attacksSent: this.lan.attacksSent || 0, peerLeft: !!this.lan.byLeave,
      score: Math.round(this.stats.score + (lanMode ? this.stats.kills * 25 + this.stats.coreDamage * 10 + this.lan.attacksSent * 30 : (endless ? wavesCleared * 150 + (this._newRecord ? 300 : 0) : (victory ? 500 + this.coreHp * 8 + Math.max(0, 900 - this.playTime) : 0)))),
      damage: Math.round(this.stats.damage), time: this.playTime, speed: this.speed,
    };
  }

  // ---------- simulation ----------
  update(dt) {
    if (this.state !== 'playing') return;
    this.time += dt; this.playTime += dt;

    if (this.mode === 'lan') {
      // 局域网 1V1：无固定波次，持续补给；敌军只来自对手派出的攻击车
      this.lan.elapsed += dt;
      this.lan.incomeAcc += dt * LAN.baseIncome;
      if (this.lan.incomeAcc >= 1) {
        const gain = Math.floor(this.lan.incomeAcc);
        this.lan.incomeAcc -= gain;
        this.addCredits(gain);
        this.stats.creditsEarned += gain;
      }
    } else {
      if (this.phase === 'prep') {
        if (this.dev.autoWave) this.prepTimer = 0;
        this.prepTimer -= dt;
        if (this.prepTimer <= 0) { this.prepTimer = 0; this.startWave(); }
      }
      if (this.phase === 'wave') {
        this.waveTime += dt;
        while (this.spawnIndex < this.queue.length && this.queue[this.spawnIndex].time <= this.waveTime) {
          const s = this.queue[this.spawnIndex++];
          this.spawnEnemy(s.type, { wave: this.wave, hpScale: s.hpScale, lane: s.lane, scale: s.scale, name: s.name });
        }
      }
    }

    const list = this.enemies;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (e && !e.dead) e.update(dt);
    }
    for (const t of this.towers) t.update(dt);
    for (const t of this.ghostTowers) t.updateGhost(dt);
    this.updateProjectiles(dt);

    if (this.phase === 'wave' && this.spawnIndex >= this.queue.length && this.enemies.length === 0 && this.state === 'playing') {
      this.onWaveCleared();
    }
  }

  findTarget(tower, range) {
    let best = null, bestScore = -Infinity;
    const r2 = range * range;
    for (const e of this.enemies) {
      if (e.dead) continue;
      if (e.flying && !tower.def.targetsAir) continue;
      const dx = e.group.position.x - tower.x, dz = e.group.position.z - tower.z;
      if (dx * dx + dz * dz > r2) continue;
      let score = e.flying ? e.flightT * 180 - 26 : e.progress;
      if (tower.type === 'missile' && e.flying) score += 22;
      if (e.isBoss) score += 5;
      if (score > bestScore) { bestScore = score; best = e; }
    }
    return best;
  }

  // ---------- tower firing ----------
  beginTowerAttack(tower, target, lvl) {
    switch (tower.type) {
      case 'vulcan': this.fireVulcan(tower, target, lvl); break;
      case 'mortar': this.fireMortar(tower, target, lvl); break;
      case 'railgun': this.fireRailgun(tower, target, lvl); break;
      case 'missile': tower.salvoIndex = 0; this.fireMissileSingle(tower, lvl, 0); break;
      case 'cryo': this.fireCryo(tower, lvl); break;
      case 'flame': this.fireFlame(tower, target, lvl); break;
      case 'emp': this.fireEmp(tower, lvl); break;
    }
  }

  fireVulcan(tower, target, lvl) {
    const muzzle = tower.getMuzzleWorld(new THREE.Vector3());
    const aim = target.getAimPoint(new THREE.Vector3());
    const spread = 0.28 * target.radius;
    aim.x += randRange(this.rand, -spread, spread); aim.z += randRange(this.rand, -spread, spread); aim.y += randRange(this.rand, -0.3, 0.35);
    const crit = this.rand() < (lvl.crit || 0);
    const dmg = lvl.damage * randRange(this.rand, 0.92, 1.08) * (crit ? 2 : 1);
    const tracerStart = muzzle.clone();
    this.damageEnemy(target, dmg, { source: tower, kind: 'bullet' });
    this.vfx.spawnTracer(tracerStart, aim, crit
      ? { color: [3.4, 2.5, 1.1], width: 1.65, speed: 280, length: 4.4 }
      : { color: [2.9, 1.5, 0.48], width: 1.0, speed: 240, length: 3.2 });
    this.vfx.spawnMuzzle(muzzle, 1.25 + tower.level * 0.12, 0xffc16e);
    if (this.rand() < 0.4) {
      const g = { x: target.group.position.x, y: target.group.position.y + 0.9 * target.modelScale, z: target.group.position.z };
      this.vfx.spawnSparks(g, 2, { speed: 5, life: 0.22, color: [2.8, 1.5, 0.5] });
    }
    this.audio.play('vulcan');
    tower.recoil = 1; tower.heat = 0.16;
  }

  fireMortar(tower, target, lvl) {
    const muzzle = tower.getMuzzleWorld(new THREE.Vector3());
    const tp = target.group.position;
    const hdNow = Math.hypot(tp.x - tower.x, tp.z - tower.z);
    const flight = clamp(hdNow / 26 + 0.82, 0.85, 1.85);
    let tx = tp.x + target.velX * flight, tz = tp.z + target.velZ * flight;
    // keep the predicted impact inside range
    let dx = tx - tower.x, dz = tz - tower.z;
    const hdPred = Math.hypot(dx, dz);
    if (hdPred > lvl.range * 0.97) {
      const k = (lvl.range * 0.97) / hdPred;
      tx = tower.x + dx * k; tz = tower.z + dz * k;
      dx = tx - tower.x; dz = tz - tower.z;
    }
    const targetPos = new THREE.Vector3(tx, WORLD.pathY + 0.14, tz);
    const dist = Math.hypot(dx, dz);
    const mesh = this.shellPool.find(m => !m.visible) || this.shellPool[0];
    mesh.visible = true; mesh.position.copy(muzzle); mesh.lookAt(targetPos);
    this.projectiles.push({
      kind: 'mortar', mesh, start: muzzle.clone(), pos: muzzle.clone(), target: targetPos, t: 0, dur: flight,
      arc: 4.2 + dist * 0.17, damage: lvl.damage, splash: lvl.splash, source: tower, trail: 0,
    });
    tower.recoil = 1.5;
    this.vfx.spawnMuzzle(muzzle, 2.2, 0xffcf8c);
    this.vfx.spawnRing(new THREE.Vector3(tower.x, tower.y, tower.z), 3.2, { color: [2.0, 1.2, 0.4], opacity: 0.5 });
    for (let i = 0; i < 3; i++) {
      this.vfx._sprite(this.vfx.smokes, muzzle.x + randRange(this.rand, -0.4, 0.4), muzzle.y + 0.2, muzzle.z + randRange(this.rand, -0.4, 0.4), {
        life: 1.0, s0: 0.8, s1: 2.7, op0: 0.5, vy: 1.1, color: 0x9a938b, vr: 1,
      });
    }
    this.vfx.spawnSparks(muzzle, 5, { speed: 8, color: [2.8, 1.6, 0.6], life: 0.3 });
    this.audio.play('mortarFire');
    this.vfx.shake = Math.min(1.5, this.vfx.shake + 0.08);
  }

  fireRailgun(tower, target, lvl) {
    const muzzle = tower.getMuzzleWorld(new THREE.Vector3());
    const aim = target.getAimPoint(new THREE.Vector3());
    let dx = aim.x - tower.x, dz = aim.z - tower.z;
    const hd = Math.hypot(dx, dz) || 1;
    dx /= hd; dz /= hd;
    // collect pierced targets along horizontal ray
    const hits = [];
    for (const e of this.enemies) {
      if (e.dead) continue;
      const ex = e.group.position.x - tower.x, ez = e.group.position.z - tower.z;
      const forward = ex * dx + ez * dz;
      if (forward < 0.2 || forward > lvl.range) continue;
      const perp = Math.abs(ex * dz - ez * dx);
      if (perp > lvl.width + e.radius * 0.42) continue;
      hits.push({ e, forward });
    }
    hits.sort((a, b) => a.forward - b.forward);
    const hitList = hits.slice(0, lvl.pierceCount);
    let endForward = lvl.range + 1.5;
    for (const h of hitList) {
      const e = h.e;
      const dmg = lvl.damage * randRange(this.rand, 0.97, 1.05);
      const hp = e.getAimPoint(new THREE.Vector3());
      this.damageEnemy(e, dmg, { source: tower, kind: 'rail', armorPierce: lvl.armorPierce });
      this.vfx.spawnSparks(hp, 10, { speed: 16, spread: 1.0, life: 0.42, color: [1.2, 2.0, 3.2] });
      this.vfx._sprite(this.vfx.cyanFlashes, hp.x, hp.y, hp.z, { life: 0.15, s0: 1.0, s1: 3.4, op0: 0.9 });
      endForward = Math.min(endForward, h.forward + 2.2);
    }
    let endY = muzzle.y + clamp(aim.y - muzzle.y, -1.2, 1.2) - 0.05;
    const end = new THREE.Vector3(muzzle.x + dx * (endForward - 0.8), endY, muzzle.z + dz * (endForward - 0.8));
    this.vfx.spawnBeam(muzzle, end, [0.32, 0.9, 3.0], 0.25 + tower.level * 0.035, 0.3);
    this.vfx._sprite(this.vfx.cyanFlashes, muzzle.x, muzzle.y, muzzle.z, { life: 0.16, s0: 1.8, s1: 5.5, op0: 0.95 });
    this.vfx.spawnSparks(muzzle, 6, { speed: 12, spread: 0.8, life: 0.3, color: [1.2, 1.9, 3.2] });
    tower.recoil = 2.2;
    this.audio.play('railgun');
    this.vfx.shake = Math.min(1.6, this.vfx.shake + 0.2);
  }

  fireMissileSingle(tower, lvl, index) {
    let target = tower.target;
    if (!target || target.dead || !tower.targetInRange(target, lvl.range)) {
      target = this.findTarget(tower, lvl.range);
      tower.target = target;
    }
    if (!target) return false;
    tower.lastPortIndex = index;
    const muzzle = tower.getMuzzleWorld(new THREE.Vector3());
    const mesh = this.missilePool.find(m => !m.visible) || this.missilePool[0];
    mesh.visible = true; mesh.position.copy(muzzle);
    const forward = new THREE.Vector3(target.group.position.x - tower.x, 0, target.group.position.z - tower.z).normalize();
    const vel = new THREE.Vector3(forward.x * 7 + randRange(this.rand, -2.2, 2.2), 8.5 + this.rand() * 1.5, forward.z * 7 + randRange(this.rand, -1.5, 1.5));
    this.projectiles.push({
      kind: 'missile', mesh, pos: muzzle.clone(), vel, target, speed: 24 + tower.level * 2.8, life: 3.4,
      damage: lvl.damage, splash: lvl.splash, airMult: lvl.airMult, source: tower, trail: 0,
    });
    this.vfx.spawnMuzzle(muzzle, 2.0, 0xffc07a);
    for (let i = 0; i < 3; i++) {
      this.vfx._sprite(this.vfx.smokes, muzzle.x + randRange(this.rand, -0.25, 0.25), muzzle.y - 0.15, muzzle.z + randRange(this.rand, -0.25, 0.25), {
        life: 0.9 + this.rand() * 0.3, s0: 0.65, s1: 2.4, op0: 0.52, vy: 0.9, color: 0x9b958d, vr: 1,
      });
    }
    this.vfx.spawnSparks(muzzle, 4, { speed: 8, color: [3.0, 1.7, 0.6], life: 0.28 });
    this.audio.play('missile');
    tower.recoil = 0.8;
    this.vfx.shake = Math.min(1.3, this.vfx.shake + 0.035);
    return true;
  }

  fireTesla(tower, target, lvl) {
    const orb = tower.getMuzzleWorld(new THREE.Vector3());
    const chain = [];
    const used = new Set();
    let cur = target;
    for (let i = 0; i < lvl.chain && cur; i++) {
      chain.push(cur); used.add(cur);
      let next = null, bestD = 7.4 * 7.4;
      const cp = cur.group.position;
      for (const e of this.enemies) {
        if (e.dead || used.has(e)) continue;
        const tx = e.group.position.x - tower.x, tz = e.group.position.z - tower.z;
        if (tx * tx + tz * tz > (lvl.range + 5.5) * (lvl.range + 5.5)) continue;
        const d = (e.group.position.x - cp.x) ** 2 + (e.group.position.z - cp.z) ** 2 + (e.group.position.y - cp.y) ** 2 * 0.6;
        if (d < bestD) { bestD = d; next = e; }
      }
      cur = next;
    }
    const points = [orb.clone()];
    for (const e of chain) {
      const p = e.getAimPoint(new THREE.Vector3());
      p.x += randRange(this.rand, -0.3, 0.3); p.y += randRange(this.rand, -0.3, 0.3); p.z += randRange(this.rand, -0.3, 0.3);
      points.push(p);
    }
    this.vfx.spawnLightning(points, { color: [1.0, 0.62, 2.9], width: 0.17 + tower.level * 0.03, life: 0.2 });
    this.vfx._sprite(this.vfx.violetFlashes, orb.x, orb.y, orb.z, { life: 0.16, s0: 2.2, s1: 5.2, op0: 0.95 });
    for (let i = 0; i < chain.length; i++) {
      const e = chain[i];
      const p = points[i + 1];
      const dmg = lvl.damage * (1 - i * 0.07) * randRange(this.rand, 0.93, 1.07);
      if (!e.dead) {
        e.applySlow(lvl.slow * (e.isBoss ? 0.55 : 1), lvl.slowTime);
      }
      this.damageEnemy(e, dmg, { source: tower, kind: 'tesla' });
      this.vfx._sprite(this.vfx.violetFlashes, p.x, p.y, p.z, { life: 0.18, s0: 0.9, s1: 2.8, op0: 0.85 });
      this.vfx.spawnSparks(p, 4, { speed: 8, spread: 0.9, life: 0.3, color: [1.5, 0.9, 3.0] });
    }
    this.audio.play('tesla');
  }

  // ---------- CRYO: area frost pulse (damage + heavy slow) ----------
  fireCryo(tower, lvl) {
    const orb = tower.getMuzzleWorld(new THREE.Vector3());
    const r2 = lvl.range * lvl.range;
    let hits = 0;
    for (const e of this.enemies.slice()) {
      if (e.dead) continue;
      if (e.flying && !tower.def.targetsAir) continue;
      const ep = e.group.position;
      if ((ep.x - tower.x) ** 2 + (ep.z - tower.z) ** 2 > r2) continue;
      const dmg = lvl.damage * randRange(this.rand, 0.94, 1.06);
      this.damageEnemy(e, dmg, { source: tower, kind: 'cryo' });
      if (!e.dead) e.applySlow(lvl.slow * (e.isBoss ? 0.62 : 1), lvl.slowTime);
      const hp = e.getAimPoint(new THREE.Vector3());
      this.vfx._sprite(this.vfx.cyanFlashes, hp.x, hp.y, hp.z, { life: 0.22, s0: 0.8, s1: 2.4 * e.modelScale, op0: 0.75 });
      this.vfx.spawnSparks(hp, 4, { speed: 5, spread: 0.9, life: 0.4, color: [1.1, 1.9, 2.9], grav: 4 });
      hits++;
    }
    // expanding frost shockwave on the ground + cold flash at the emitter
    this.vfx.spawnRing(new THREE.Vector3(tower.x, tower.y, tower.z), lvl.range, { color: [0.55, 1.45, 2.5], opacity: 0.62, life: 0.62 });
    this.vfx.spawnRing(new THREE.Vector3(tower.x, tower.y + 0.25, tower.z), lvl.range * 0.62, { color: [0.9, 2.2, 2.9], opacity: 0.4, life: 0.46 });
    this.vfx._sprite(this.vfx.cyanFlashes, orb.x, orb.y, orb.z, { life: 0.26, s0: 1.6, s1: 4.6, op0: 0.85 });
    for (let i = 0; i < 6; i++) {
      const a = this.rand() * Math.PI * 2, rr = (0.35 + this.rand() * 0.65) * lvl.range;
      this.vfx._sprite(this.vfx.cyanFlashes, tower.x + Math.cos(a) * rr, tower.y + 0.7 + this.rand() * 0.8, tower.z + Math.sin(a) * rr, {
        life: 0.5 + this.rand() * 0.3, s0: 0.25, s1: 1.1 + this.rand() * 0.6, op0: 0.5, vy: 0.5 + this.rand() * 0.4, color: 0xbfe9ff, vr: 1,
      });
    }
    this.audio.play('cryo', hits ? 1 : 0.7);
    this.vfx.shake = Math.min(1.3, this.vfx.shake + 0.07);
  }

  // ---------- FLAME: short-range cone stream + burn DoT ----------
  fireFlame(tower, target, lvl) {
    const muzzle = tower.getMuzzleWorld(new THREE.Vector3());
    const yaw = tower.yaw;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const cosCone = Math.cos(lvl.cone);
    let hits = 0;
    for (const e of this.enemies.slice()) {
      if (e.dead || e.flying) continue;
      const ep = e.group.position;
      const dx = ep.x - tower.x, dz = ep.z - tower.z;
      const dist = Math.hypot(dx, dz);
      if (dist > lvl.range + e.radius * 0.35) continue;
      if (dist > 1.6 && (dx * fx + dz * fz) / dist < cosCone) continue;
      const dmg = lvl.damage * randRange(this.rand, 0.9, 1.1);
      this.damageEnemy(e, dmg, { source: tower, kind: 'flame' });
      if (!e.dead) e.applyBurn(lvl.burnDps, lvl.burnTime, tower);
      hits++;
      if (this.rand() < 0.45) {
        const hp = e.getAimPoint(new THREE.Vector3());
        this.vfx._sprite(this.vfx.fireStreams, hp.x, hp.y, hp.z, { life: 0.3, s0: 0.5, s1: 1.7 * e.modelScale, op0: 0.8, vy: 1.4, color: 0xffa14e });
      }
    }
    // flame cone stream particles
    const reach = lvl.range * (0.72 + this.rand() * 0.26);
    for (let i = 0; i < 3; i++) {
      const a = yaw + randRange(this.rand, -1, 1) * lvl.cone * 0.78;
      const d = reach * (0.28 + this.rand() * 0.7);
      const x = tower.x + Math.sin(a) * d, z = tower.z + Math.cos(a) * d;
      const y = muzzle.y - 0.25 + (d / reach) * 1.1 + randRange(this.rand, -0.25, 0.35);
      this.vfx._sprite(this.vfx.fireStreams, x, y, z, {
        life: 0.2 + this.rand() * 0.16, s0: 0.34 + d * 0.035, s1: 1.25 + d * 0.1, op0: 0.78 - (d / reach) * 0.25,
        vy: 1.6, color: i === 0 ? 0xffd27a : 0xff8a3c, vr: 1,
      });
    }
    if (this.rand() < 0.5) {
      const d = reach * 0.85, a = yaw + randRange(this.rand, -0.6, 0.6) * lvl.cone;
      this.vfx._sprite(this.vfx.smokes, tower.x + Math.sin(a) * d, muzzle.y + 1.0, tower.z + Math.cos(a) * d, { life: 0.8, s0: 0.6, s1: 2.1, op0: 0.24, vy: 1.5, color: 0x4b4642, vr: 1 });
    }
    this.vfx.spawnMuzzle(muzzle, 1.5 + tower.level * 0.1, 0xff9a4e);
    if (this.rand() < 0.35) this.vfx.spawnSparks(muzzle, 2, { speed: 7, color: [2.9, 1.4, 0.45], life: 0.26, upBias: 0.5, grav: 3 });
    this.audio.play('flame', hits ? 1 : 0.8);
    tower.heat = 0.2; tower.recoil = 0.5;
  }

  // ---------- EMP: area stun + armor shred ----------
  fireEmp(tower, lvl) {
    const orb = tower.getMuzzleWorld(new THREE.Vector3());
    const r2 = lvl.range * lvl.range;
    const struck = [];
    for (const e of this.enemies.slice()) {
      if (e.dead) continue;
      const ep = e.group.position;
      if ((ep.x - tower.x) ** 2 + (ep.z - tower.z) ** 2 > r2) continue;
      const dmg = lvl.damage * randRange(this.rand, 0.95, 1.05);
      this.damageEnemy(e, dmg, { source: tower, kind: 'emp' });
      if (!e.dead) {
        e.applyStun(lvl.stun * (e.isBoss ? lvl.bossStun : 1));
        e.applyArmorShred(lvl.armorShred);
        struck.push(e);
      }
    }
    // pulse rings + arcs to every struck target
    this.vfx.spawnRing(new THREE.Vector3(tower.x, tower.y, tower.z), lvl.range, { color: [1.15, 2.45, 0.55], opacity: 0.8, life: 0.58 });
    this.vfx.spawnRing(new THREE.Vector3(tower.x, tower.y, tower.z), lvl.range * 0.86, { color: [0.6, 2.1, 0.9], opacity: 0.55, life: 0.42 });
    this.vfx._sprite(this.vfx.cyanFlashes, orb.x, orb.y, orb.z, { life: 0.24, s0: 2.0, s1: 6.0, op0: 0.95, color: 0xc8ff9a });
    const shown = struck.slice(0, 6);
    for (const e of shown) {
      const p = e.getAimPoint(new THREE.Vector3());
      p.x += randRange(this.rand, -0.3, 0.3); p.y += randRange(this.rand, -0.2, 0.3); p.z += randRange(this.rand, -0.3, 0.3);
      this.vfx.spawnLightning([orb.clone(), p], { color: [1.25, 2.7, 0.65], width: 0.16 + tower.level * 0.025, life: 0.24 });
      this.vfx.spawnSparks(p, 4, { speed: 8, spread: 0.9, life: 0.3, color: [1.4, 2.6, 0.7] });
    }
    for (let i = 0; i < 8; i++) {
      const a = this.rand() * Math.PI * 2, rr = (0.3 + this.rand() * 0.7) * lvl.range;
      this.vfx._sprite(this.vfx.cyanFlashes, tower.x + Math.cos(a) * rr, tower.y + 0.6 + this.rand() * 1.2, tower.z + Math.sin(a) * rr, {
        life: 0.3 + this.rand() * 0.2, s0: 0.2, s1: 0.9, op0: 0.55, vy: 0.8, color: 0xd4ffa6,
      });
    }
    this.audio.play('emp', struck.length ? 1 : 0.75);
    this.vfx.shake = Math.min(1.6, this.vfx.shake + 0.24);
  }

  // ---------- LASER: per-frame sustained beam with ramp-up ----------
  fireLaserTick(tower, target, lvl, dt) {
    tower.lockTime = Math.min(60, tower.lockTime + dt);
    const rampK = Math.min(1, tower.lockTime / lvl.rampTime);
    const ramp = 1 + (lvl.rampMax - 1) * rampK;
    this.damageEnemy(target, lvl.dps * ramp * dt, { source: tower, kind: 'laser', armorPierce: lvl.armorPierce });
    tower.laserFx -= dt;
    if (tower.laserFx <= 0) {
      tower.laserFx = 0.05;
      const muzzle = tower.getMuzzleWorld(new THREE.Vector3());
      const aim = target.getAimPoint(new THREE.Vector3());
      this.vfx.spawnBeam(muzzle, aim, [2.9, 0.55, 2.2], 0.085 + rampK * 0.085 + tower.level * 0.02, 0.085);
      if (this.rand() < 0.4) {
        this.vfx._sprite(this.vfx.violetFlashes, aim.x, aim.y, aim.z, { life: 0.1, s0: 0.7 + rampK * 0.7, s1: 1.8 + rampK * 1.5, op0: 0.75, color: [2.8, 0.75, 2.3] });
      }
      if (this.rand() < 0.35) this.vfx.spawnSparks(aim, 1, { speed: 9, spread: 0.9, life: 0.24, color: [2.8, 0.7, 2.2] });
      this.audio.play('laser', 0.8 + rampK * 0.3);
    }
  }

  // ---------- damage & kills ----------
  damageEnemy(e, raw, opts = {}) {
    if (!e || e.dead || this.state !== 'playing') return 0;
    let dmg = raw * (this.dev.damageMult || 1);
    const pierce = clamp(opts.armorPierce || 0, 0, 1);
    const effArmor = Math.max(0, e.armor - (e.armorShred || 0));
    dmg *= 1 - effArmor * (1 - pierce);
    if (opts.airMult && e.flying) dmg *= opts.airMult;
    dmg = Math.max(1, dmg);
    if (this.dev.oneHitKill) dmg = Math.max(dmg, e.hp + 1);
    e.hp -= dmg; e.hitFlash = 0.12;
    if (opts.source) opts.source.damage += dmg;
    this.stats.damage += dmg;
    if (e.hp <= 0) { e.hp = 0; this.killEnemy(e, opts.source || null, opts); }
    return dmg;
  }

  killEnemy(e, source, opts = {}) {
    if (e.dead) return;
    e.dead = true;
    const p = e.group.position.clone();
    const air = e.flying;
    const gp = new THREE.Vector3(p.x, air ? this.world.terrainHeight(p.x, p.z) + 0.06 : WORLD.pathY + 0.09, p.z);
    if (air) p.y = e.altitude;
    else p.y += 0.55 * e.modelScale;
    const baseScale = e.type === 'tank' ? 1.65 : e.type === 'apc' ? 1.05 : e.type === 'drone' ? 1.0 : 0.9;
    if (e.isBoss) {
      this.vfx.spawnExplosion(p, 2.35, { groundPos: gp });
      this.vfx.spawnExplosion(new THREE.Vector3(p.x + 1.8, p.y + 0.6, p.z - 1.0), 1.5, { groundPos: gp });
      this.vfx.spawnExplosion(new THREE.Vector3(p.x - 1.8, p.y + 0.9, p.z + 1.2), 1.45, { groundPos: gp });
      this.audio.play('explosionBig');
      this.vfx.shake = Math.min(2.0, this.vfx.shake + 0.9);
    } else {
      this.vfx.spawnExplosion(p, baseScale, { groundPos: gp });
      this.audio.play(e.type === 'tank' || e.type === 'apc' ? 'explosion' : 'enemyDie');
      this.vfx.shake = Math.min(1.4, this.vfx.shake + (e.type === 'tank' ? 0.22 : 0.06));
    }
    if (!opts.noReward) {
      const reward = Math.round(e.reward * (this.isEndless() ? rewardMultiplierEndless(this.wave) : rewardMultiplier(this.wave)));
      this.addCredits(reward);
      this.stats.creditsEarned += reward;
    }
    this.stats.kills++;
    this.stats.score += e.cfg.score;
    if (source) source.kills++;
    this.removeEnemy(e);
    if (this.ui) this.ui.syncHud();
  }

  enemyReachedCore(e) {
    if (e.dead) return;
    e.dead = true;
    const dmg = this.dev.coreInvincible ? 0 : e.coreDamage;
    this.coreHp = Math.max(0, this.coreHp - dmg);
    this.stats.coreDamage += dmg; this.stats.leaked++;
    const p = new THREE.Vector3(WORLD.corePos.x - 3.4, 2.3, WORLD.corePos.z + (e.lane || 0) * 0.5);
    this.vfx.spawnExplosion(p, e.isBoss ? 1.9 : 0.82, { groundPos: new THREE.Vector3(WORLD.corePos.x - 4.0, 0.45, WORLD.corePos.z) });
    this.audio.play('coreHit');
    this.vfx.shake = Math.min(1.8, this.vfx.shake + (e.isBoss ? 1.0 : 0.32));
    if (!this.dev.coreInvincible && this.ui) this.ui.flashDamage();
    this.removeEnemy(e);
    if (this.ui) this.ui.syncHud();
    // 局域网对战：攻击车撞上己方核心 → 回传战报给对手（含击杀通知）
    if (this.mode === 'lan' && this.onLanCoreDamage) this.onLanCoreDamage(dmg, this.coreHp);
    if (this.coreHp <= 0) this.endGame(false);
  }

  removeEnemy(e) {
    const idx = this.enemies.indexOf(e);
    if (idx >= 0) this.enemies.splice(idx, 1);
    this.scene.remove(e.group);
    if (e.hpUI && this.ui) this.ui.removeHealthBar(e);
    if (this.ui && this.ui.onEnemyRemoved) this.ui.onEnemyRemoved(e);
  }

  getBoss() {
    let boss = null;
    for (const e of this.enemies) { if (e.isBoss && !e.dead) { if (!boss || e.maxHp > boss.maxHp) boss = e; } }
    return boss;
  }

  // ---------- projectiles ----------
  _releaseProjectileMesh(p) {
    if (p.kind === 'missile') {
      if (!this.missilePool.includes(p.mesh)) this.missilePool.push(p.mesh);
    } else if (p.kind === 'mortar') {
      if (!this.shellPool.includes(p.mesh)) this.shellPool.push(p.mesh);
    }
    if (p.mesh) { p.mesh.visible = false; if (!p.mesh.parent) this.scene.add(p.mesh); }
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.kind === 'mortar') {
        p.t += dt;
        const k = Math.min(1, p.t / p.dur);
        const x = p.start.x + (p.target.x - p.start.x) * k;
        const z = p.start.z + (p.target.z - p.start.z) * k;
        const baseY = p.start.y + (p.target.y - p.start.y) * k;
        const y = baseY + Math.sin(Math.PI * k) * p.arc;
        p.pos.set(x, y, z);
        p.mesh.position.copy(p.pos);
        const k2 = Math.min(1, k + 0.03);
        _a.set(p.start.x + (p.target.x - p.start.x) * k2, p.start.y + (p.target.y - p.start.y) * k2 + Math.sin(Math.PI * k2) * p.arc, p.start.z + (p.target.z - p.start.z) * k2);
        p.mesh.lookAt(_a);
        p.trail -= dt;
        if (p.trail <= 0 && k < 0.95) {
          p.trail = 0.055;
          this.vfx._sprite(this.vfx.smokes, x, y, z, { life: 0.85, s0: 0.32, s1: 1.35, op0: 0.34, vy: 0.25, color: 0x989189, vr: 1 });
        }
        if (k >= 1) {
          this._mortarImpact(p);
          p.mesh.visible = false;
          this.projectiles.splice(i, 1);
        }
      } else {
        // missile
        if (p.target && !p.target.dead) {
          const aim = p.target.getAimPoint(_a);
          _b.subVectors(aim, p.pos);
          const dist = _b.length();
          _b.multiplyScalar(p.speed / Math.max(0.1, dist));
          const steer = 1 - Math.exp(-5.8 * dt);
          p.vel.lerp(_b, steer);
          if (p.vel.lengthSq() > 0.01) p.vel.setLength(p.speed);
          p.pos.addScaledVector(p.vel, dt);
          p.life -= dt;
          p.mesh.position.copy(p.pos);
          p.mesh.lookAt(_c.copy(p.pos).add(p.vel));
          p.trail -= dt;
          if (p.trail <= 0) {
            p.trail = 0.036;
            this.vfx._sprite(this.vfx.smokes, p.pos.x - p.vel.x * 0.02, p.pos.y - 0.1, p.pos.z - p.vel.z * 0.02, {
              life: 0.95, s0: 0.4, s1: 1.75, op0: 0.42, vy: 0.45, color: 0x97928c, vr: 1,
            });
            if (this.rand() < 0.55) this.vfx._sprite(this.vfx.orangeFlashes, p.pos.x, p.pos.y, p.pos.z, { life: 0.11, s0: 0.45, s1: 1.25, op0: 0.8, color: 0xffb15e });
          }
          if (dist < 1.15 + p.target.radius * 0.2 * p.target.modelScale) {
            this._missileImpact(p, aim, p.target);
            this.projectiles.splice(i, 1);
            continue;
          }
        } else {
          p.life -= dt;
          p.pos.addScaledVector(p.vel, dt);
          p.vel.y -= 4.5 * dt;
          p.mesh.position.copy(p.pos);
          p.mesh.lookAt(_c.copy(p.pos).add(p.vel));
        }
        if (p.life <= 0 || (p.pos.y <= 0.3 && !p.target?.flying)) {
          const gp = new THREE.Vector3(p.pos.x, Math.max(0.4, this.world.terrainHeight(p.pos.x, p.pos.z) + 0.1), p.pos.z);
          this._missileImpact(p, new THREE.Vector3(p.pos.x, Math.max(0.6, p.pos.y), p.pos.z), null, gp);
          this.projectiles.splice(i, 1);
        }
      }
    }
  }

  _mortarImpact(p) {
    const pos = p.target.clone(); pos.y += 0.35;
    const scale = 1.1 + p.splash * 0.16;
    this.vfx.spawnExplosion(pos, scale, { groundPos: p.target });
    this.audio.play('explosion', 1.15);
    this.vfx.shake = Math.min(1.8, this.vfx.shake + 0.3);
    const r = p.splash;
    for (const e of this.enemies.slice()) {
      if (e.dead || e.flying) continue;
      const ep = e.group.position;
      const d = Math.hypot(ep.x - p.target.x, ep.z - p.target.z);
      if (d > r + e.radius * 0.22) continue;
      const falloff = d <= r * 0.58 ? 1 : 1 - 0.58 * ((d - r * 0.58) / (r * 0.42));
      this.damageEnemy(e, p.damage * falloff * randRange(this.rand, 0.94, 1.08), { source: p.source, kind: 'mortar' });
    }
  }

  _missileImpact(p, worldPos, directTarget, groundOverride) {
    const gp = groundOverride || new THREE.Vector3(worldPos.x, Math.max(WORLD.pathY + 0.08, (directTarget && !directTarget.flying) ? WORLD.pathY + 0.08 : this.world.terrainHeight(worldPos.x, worldPos.z) + 0.08), worldPos.z);
    const visualPos = worldPos.clone(); visualPos.y = Math.max(0.8, visualPos.y);
    this.vfx.spawnExplosion(visualPos, 0.86 + p.splash * 0.1, { groundPos: gp });
    this.audio.play('missileHit');
    this.vfx.shake = Math.min(1.6, this.vfx.shake + 0.1);
    const r = p.splash;
    for (const e of this.enemies.slice()) {
      if (e.dead) continue;
      const ep = e.group.position;
      const ey = e.flying ? ep.y : ep.y + 1.2 * e.modelScale;
      const d = Math.hypot(ep.x - worldPos.x, ep.z - worldPos.z) + Math.abs(ey - visualPos.y) * 0.35;
      const isDirect = e === directTarget;
      if (!isDirect && d > r + e.radius * 0.35) continue;
      const mult = isDirect ? 1 : 0.55;
      this.damageEnemy(e, p.damage * mult * randRange(this.rand, 0.94, 1.06), { source: p.source, kind: 'missile', airMult: p.airMult });
    }
    p.mesh.visible = false;
  }

  // ---------- construction / economy ----------
  makeTower(type, x, z) {
    const y = this.world.terrainHeight(x, z) - 0.08;
    return new Tower(this, type, x, y, z);
  }

  canPlace(type, x, z) {
    if (this.state !== 'playing') return { ok: false, reason: '当前无法部署' };
    if (!this.world.canBuildAt(x, z)) return { ok: false, reason: '地形受限：道路或障碍物附近' };
    for (const t of this.towers) {
      if ((t.x - x) ** 2 + (t.z - z) ** 2 < WORLD.towerSpacing ** 2) return { ok: false, reason: '距离其他防御塔过近' };
    }
    return { ok: true };
  }

  tryBuild(type, x, z) {
    const def = TOWERS[type];
    if (!def) return { ok: false, reason: '未知型号' };
    const place = this.canPlace(type, x, z);
    if (!place.ok) return place;
    if (!this.dev.infiniteCredits && this.credits < def.cost) return { ok: false, reason: '信用点不足' };
    if (!this.spend(def.cost)) return { ok: false, reason: '信用点不足' };
    this.stats.creditsSpent += def.cost;
    this.stats.towersBuilt++;
    const tower = this.makeTower(type, x, z);
    this.towers.push(tower);
    const y = tower.y;
    this.vfx.spawnRing(new THREE.Vector3(x, y + 0.72, z), 3.6, { color: [2.1, 1.35, 0.55], opacity: 0.6, life: 0.5 });
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.28;
      this.vfx._sprite(this.vfx.smokes, x + Math.cos(a) * 2.0, y + 0.4, z + Math.sin(a) * 2.0, { life: 1.1, s0: 0.7, s1: 2.3, op0: 0.42, vy: 0.7, color: 0xa8a096, vr: 1 });
    }
    this.vfx.spawnSparks(new THREE.Vector3(x, y + 0.8, z), 8, { speed: 7, color: [2.6, 1.5, 0.55], life: 0.35, upBias: 0.6 });
    this.audio.play('build');
    if (this.onLocalTowerChange) this.onLocalTowerChange('build', tower);
    if (this.ui) this.ui.syncHud();
    return { ok: true, tower };
  }

  upgradeCost(tower) {
    if (!tower || tower.level >= 3) return null;
    return tower.def.upgrades[tower.level - 1];
  }

  upgradeTower(tower) {
    if (!tower || tower.level >= 3) return { ok: false, reason: '已达最高等级' };
    const cost = this.upgradeCost(tower);
    if (!this.dev.infiniteCredits && this.credits < cost) return { ok: false, reason: '信用点不足' };
    this.spend(cost);
    tower.invested += cost; this.stats.creditsSpent += cost;
    tower.setLevel(tower.level + 1);
    this.vfx.spawnRing(new THREE.Vector3(tower.x, tower.y + 0.72, tower.z), 3.8, { color: [0.9, 1.9, 3.0], opacity: 0.7, life: 0.55 });
    this.vfx.spawnSparks(new THREE.Vector3(tower.x, tower.y + 1.9, tower.z), 14, { speed: 8, color: [1.4, 2.0, 3.0], life: 0.5, upBias: 0.8 });
    this.audio.play('upgrade');
    if (this.onLocalTowerChange) this.onLocalTowerChange('upgrade', tower);
    if (this.ui) this.ui.syncHud();
    return { ok: true, level: tower.level };
  }

  sellValue(tower) { return Math.floor(tower.invested * 0.7); }

  sellTower(tower) {
    if (!tower) return 0;
    const refund = this.sellValue(tower);
    this.addCredits(refund);
    const idx = this.towers.indexOf(tower);
    if (idx >= 0) this.towers.splice(idx, 1);
    this.vfx._sprite(this.vfx.cyanFlashes, tower.x, tower.y + 1.6, tower.z, { life: 0.3, s0: 2, s1: 5, op0: 0.6 });
    this.vfx.spawnSparks(new THREE.Vector3(tower.x, tower.y + 1.2, tower.z), 10, { speed: 7, color: [2.4, 1.6, 0.6], life: 0.4 });
    if (this.onLocalTowerChange) this.onLocalTowerChange('sell', tower);
    tower.dispose();
    if (this.selectedTower === tower) this.selectedTower = null;
    this.audio.play('sell');
    if (this.ui) { this.ui.syncSelection(null, null, null); this.ui.clearPreview?.(); this.ui.syncHud(); }
    return refund;
  }

  // ---------- 局域网镜像防御车（对手部署的防御车，红色涂装，仅展示/不索敌开火） ----------
  _ghostTint() {
    // 共享的红色克隆材质（首次用到时创建，随重置销毁）
    if (!this._ghostMats || !this._ghostMats.length) {
      const mats = this.mats || {};
      const mk = (src, r, g, b) => { const m = src ? src.clone() : new THREE.MeshStandardMaterial({ color: 0x8a2a22, roughness: 0.6, metalness: 0.35 }); m.color.setRGB(r, g, b); return m; };
      this._ghostMats = [
        mk(mats.metalVC, 1.0, 0.42, 0.36),
        mk(mats.glowVC, 1.0, 0.42, 0.3),
        mk(mats.concreteVC, 0.95, 0.52, 0.46),
      ];
    }
    return this._ghostMats;
  }

  _applyGhostTint(tower) {
    const mats = this.mats || {};
    const tint = this._ghostTint();
    const [metal, glow, concrete] = tint;
    tower.group.traverse((o) => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m === mats.metalVC) o.material = metal;
      else if (m === mats.glowVC) o.material = glow;
      else if (m === mats.concreteVC) o.material = concrete;
    });
  }

  addGhostTower({ id, type, x, z, level = 1 }) {
    const def = TOWERS[type];
    const gx = Number(x), gz = Number(z);
    const tid = Math.round(Number(id) || 0);
    if (!def || !tid || !Number.isFinite(gx) || !Number.isFinite(gz)) return false;
    const old = this.findGhostTower(tid);
    if (old) this.removeGhostTower(tid, true);
    let gy;
    try { gy = this.world.terrainHeight(gx, gz) - 0.08; } catch (e) { gy = 0; }
    const tower = new Tower(this, type, gx, gy, gz);
    tower.isGhost = true;
    tower.netId = tid;
    tower.level = Math.max(1, Math.min(3, Math.round(Number(level) || 1)));
    if (tower.level > 1 && tower.setLevel) tower.setLevel(tower.level);
    this._applyGhostTint(tower);
    // 敌方信标：红色地环 + 光柱，保证在战场上一眼能认出是对手的防御车
    if (!this._ghostRingGeo) {
      this._ghostRingGeo = new THREE.RingGeometry(2.15, 2.7, 48, 1);
      this._ghostRingGeo.rotateX(-Math.PI / 2);
    }
    if (!this._ghostBeamGeo) this._ghostBeamGeo = new THREE.CylinderGeometry(0.055, 0.055, 13, 6);
    if (!this._ghostRingMat) {
      this._ghostRingMat = new THREE.MeshBasicMaterial({ color: 0xff5544, transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
      this._ghostBeamMat = new THREE.MeshBasicMaterial({ color: 0xff5544, transparent: true, opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false });
    }
    const ring = new THREE.Mesh(this._ghostRingGeo, this._ghostRingMat);
    ring.position.set(0, 0.16, 0);
    const beam = new THREE.Mesh(this._ghostBeamGeo, this._ghostBeamMat);
    beam.position.set(0, 7.0, 0);
    tower.group.add(ring);
    tower.group.add(beam);
    tower._ghostExtra = [ring, beam];
    this.ghostTowers.push(tower);
    return true;
  }

  findGhostTower(tid) {
    if (!tid) return null;
    for (const t of this.ghostTowers) if (t.netId === tid) return t;
    return null;
  }

  upgradeGhostTower(tid, level) {
    const t = this.findGhostTower(Math.round(Number(tid) || 0));
    if (!t) return false;
    const lv = Math.max(1, Math.min(3, Math.round(Number(level) || 1)));
    if (lv > t.level && t.setLevel) t.setLevel(lv);
    t.level = lv;
    this.vfx.spawnRing(new THREE.Vector3(t.x, t.y + 0.72, t.z), 3.4, { color: [2.2, 0.6, 0.4], opacity: 0.65, life: 0.5 });
    return true;
  }

  removeGhostTower(tid, silent = false) {
    const tidN = Math.round(Number(tid) || 0);
    const idx = this.ghostTowers.findIndex((t) => t.netId === tidN);
    if (idx < 0) return false;
    const t = this.ghostTowers[idx];
    this.ghostTowers.splice(idx, 1);
    if (!silent) {
      this.vfx.spawnRing(new THREE.Vector3(t.x, t.y + 0.72, t.z), 3.0, { color: [2.0, 0.7, 0.45], opacity: 0.55, life: 0.45 });
    }
    this._disposeGhostOne(t);
    return true;
  }

  clearGhostTowers() { this._disposeGhostTowers(); }

  _disposeGhostOne(t) {
    if (!t) return;
    try { this.scene.remove(t.group); } catch (e) { /* ignore */ }
    t.dispose && t.dispose();
  }

  _disposeGhostTowers() {
    for (const t of this.ghostTowers) this._disposeGhostOne(t);
    this.ghostTowers.length = 0;
    if (this._ghostMats) { for (const m of this._ghostMats) { try { m.dispose(); } catch (e) { /* ignore */ } } this._ghostMats = null; }
  }

  // ---------- developer mode operations ----------
  setInfiniteCredits(on) {
    this.dev.infiniteCredits = !!on;
    if (on) this.credits = 999999; else this.credits = Math.min(Math.max(this.credits, 2500), 999999);
    if (this.ui) this.ui.syncHud();
  }
  setCoreInvincible(on) { this.dev.coreInvincible = !!on; }
  setDamageMult(v) { this.dev.damageMult = Number(v) || 1; }
  setSpeed(v) { this.speed = v; if (this.ui) this.ui.syncHud(); }

  devKillAll(withReward = false) {
    for (const e of this.enemies.slice()) {
      if (e.dead) continue;
      this.killEnemy(e, null, { noReward: !withReward });
    }
    if (this.ui) this.ui.syncHud();
  }

  devNextWave() {
    if (this.state !== 'playing') return;
    if (this.phase === 'wave') {
      this.queue = []; this.spawnIndex = 0;
      this.devKillAll(false);
      if (this.phase === 'wave' && this.enemies.length === 0 && this.state === 'playing') this.onWaveCleared();
      if (this.state !== 'playing' || this.phase !== 'prep') return;
    }
    if (this.phase === 'prep') { this.prepTimer = 0; this.startWave(); }
  }

  devSpawn(type, count = 1) {
    if (this.state !== 'playing' || !ENEMIES[type]) return null;
    const n = Math.max(1, Math.min(60, Math.floor(Number(count) || 1)));
    let last = null;
    for (let i = 0; i < n; i++) {
      last = this.spawnEnemy(type, { wave: Math.max(1, this.wave), lane: randRange(this.rand, -0.6, 0.6), hpScale: 1 });
    }
    if (this.ui) this.ui.toast(n > 1 ? `已生成 ${n} 个敌方单位：${last.name}` : `已生成敌方单位：${last.name}`, 'info');
    return last;
  }

  // ---------- extended developer operations ----------
  setFreezeEnemies(on) { this.dev.freezeEnemies = !!on; }
  setOneHitKill(on) { this.dev.oneHitKill = !!on; }
  setRapidFire(on) { this.dev.rapidFire = !!on; }
  setAutoWave(on) { this.dev.autoWave = !!on; }
  setHideHud(on) { this.dev.hideHud = !!on; }

  devSetCredits(n) {
    n = Math.floor(Number(n));
    if (!Number.isFinite(n)) return false;
    this.credits = Math.max(0, Math.min(9999999, n));
    if (this.ui) this.ui.syncHud();
    return true;
  }

  devSetCoreHp(n) {
    n = Math.round(Number(n));
    if (!Number.isFinite(n)) return false;
    this.coreHp = Math.max(1, Math.min(this.maxCoreHp, n));
    if (this.ui) this.ui.syncHud();
    return true;
  }

  devJumpToWave(n) {
    if (this.state !== 'playing') return false;
    n = Math.floor(Number(n));
    if (!Number.isFinite(n) || n < 1) return false;
    if (this.mode !== 'endless') n = Math.min(WAVES.length, n);
    this.devKillAll(false);
    for (const p of this.projectiles) this._releaseProjectileMesh(p);
    this.projectiles.length = 0;
    this.queue = []; this.spawnIndex = 0; this.waveTime = 0;
    this.wave = n - 1;
    this.phase = 'prep'; this.prepTimer = 0;
    return this.startWave();
  }

  devUpgradeAll() {
    let n = 0;
    for (const t of this.towers) {
      if (t.level < 3) { t.setLevel(3); n++; }
    }
    if (n) {
      if (this.audio) this.audio.play('upgrade');
      const sel = this.selectedTower;
      if (this.ui && sel) this.ui.syncSelection(sel, null, null);
      if (this.ui) this.ui.syncHud();
    }
    return n;
  }

  devClearTowers() {
    const n = this.towers.length;
    if (!n) return 0;
    for (const t of this.towers.slice()) t.dispose();
    this.towers.length = 0;
    this.selectedTower = null;
    if (this.onLocalTowerChange) this.onLocalTowerChange('clear', null);
    if (this.ui) { this.ui.syncSelection(null, null, null); this.ui.syncHud(); }
    return n;
  }

  devAutoDeploy(maxTowers = 24) {
    if (this.state !== 'playing') return 0;
    const limit = Math.max(1, Math.min(64, Math.floor(Number(maxTowers) || 24)));
    const step = WORLD.towerSpacing + 0.05;
    const cands = [];
    for (let x = -45; x <= 45; x += step) {
      for (let z = -27; z <= 26; z += step) {
        if (this.world.canBuildAt(x, z)) cands.push({ x, z, d: this.world.pathDistance(x, z).dist });
      }
    }
    cands.sort((a, b) => a.d - b.d);
    let placed = 0, typeIdx = 0;
    for (const c of cands) {
      if (this.towers.length >= limit) break;
      let clash = false;
      for (const t of this.towers) {
        if ((t.x - c.x) ** 2 + (t.z - c.z) ** 2 < WORLD.towerSpacing ** 2) { clash = true; break; }
      }
      if (clash) continue;
      const type = TOWER_ORDER[typeIdx % TOWER_ORDER.length]; typeIdx++;
      const tower = this.makeTower(type, c.x, c.z);
      this.towers.push(tower);
      this.stats.towersBuilt++;
      if (this.onLocalTowerChange) this.onLocalTowerChange('build', tower);
      placed++;
    }
    if (placed) {
      if (this.audio) this.audio.play('build');
      if (this.ui) this.ui.syncHud();
    }
    return placed;
  }

  devKillBoss() {
    let n = 0;
    for (const e of this.enemies.slice()) {
      if (e.isBoss && !e.dead) { this.killEnemy(e, null, {}); n++; }
    }
    if (n && this.ui) this.ui.syncHud();
    return n;
  }

  devNuke(fraction = 0.5) {
    const frac = Math.max(0.05, Math.min(1, Number(fraction) || 0.5));
    let n = 0;
    for (const e of this.enemies.slice()) {
      if (e.dead) continue;
      this.damageEnemy(e, e.maxHp * frac, { armorPierce: 1, kind: 'dev' });
      n++;
    }
    if (n) {
      if (this.vfx) this.vfx.shake = Math.min(2.0, (this.vfx.shake || 0) + 0.8);
      if (this.audio) this.audio.play('explosionBig');
      if (this.ui) this.ui.syncHud();
    }
    return n;
  }

  devForceWin() {
    if (this.state !== 'playing') return false;
    this.devKillAll(false);
    this.endGame(true);
    return true;
  }
}