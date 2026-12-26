// Runtime entities: Tower (model + aiming + firing cadence) and Enemy (movement + health).
import * as THREE from 'three';
import { TOWERS, ENEMIES, WORLD, hpMultiplier } from './config.js';
import { getTowerTemplate, getCommonBase, getBaseAccent } from './towers.js';
import { getEnemyTemplate } from './enemies.js';

const _vec = new THREE.Vector3();

function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function turnToward(cur, target, maxStep) {
  const d = angleDelta(cur, target);
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}

let nextTowerId = 1;
let nextEnemyId = 1;

export class Tower {
  constructor(game, type, x, y, z) {
    this.game = game;
    this.type = type;
    this.def = TOWERS[type];
    this.level = 1;
    this.id = nextTowerId++;
    this.x = x; this.y = y; this.z = z;
    this.invested = this.def.cost;
    this.kills = 0; this.damage = 0;
    this.cooldown = 0.15; this.retarget = 0; this.target = null;
    this.yaw = Math.PI * 0.72; this.pitchAngle = 0;
    this.recoil = 0; this.heat = 0; this.spinSpeed = 0; this.fireAnim = 0;
    this.salvoLeft = 0; this.salvoTimer = 0; this.salvoIndex = 0;
    this.lockTime = 0; this.laserFx = 0;
    this.aimedAt = false;

    const mats = game.mats;
    this.group = new THREE.Group();
    this.group.position.set(x, y, z);
    const base = getCommonBase();
    this.baseConcrete = new THREE.Mesh(base.concreteGeo, mats.concreteVC);
    this.baseConcrete.castShadow = true; this.baseConcrete.receiveShadow = true;
    this.baseMetal = new THREE.Mesh(base.metalGeo, mats.metalVC);
    this.baseMetal.castShadow = true; this.baseMetal.receiveShadow = true;
    this.baseAccent = new THREE.Mesh(getBaseAccent(type), mats.glowVC);
    this.group.add(this.baseConcrete, this.baseMetal, this.baseAccent);

    this.head = new THREE.Group();
    this.head.position.y = 0.84;
    this.group.add(this.head);
    this.pitch = new THREE.Group();
    this.head.add(this.pitch);
    this.spin = new THREE.Group();
    this.pitch.add(this.spin);

    this.headMetal = new THREE.Mesh(undefined, mats.metalVC);
    this.headMetal.castShadow = true; this.headMetal.receiveShadow = true;
    this.headGlow = new THREE.Mesh(undefined, mats.glowVC);
    this.head.add(this.headMetal, this.headGlow);
    this.barrelMesh = new THREE.Mesh(undefined, mats.metalVC);
    this.barrelMesh.castShadow = true; this.barrelMesh.receiveShadow = true;
    this.barrelMesh.position.set(0, 0, 0);
    if (type === 'tesla') this.spin.visible = false;
    this.spin.add(this.barrelMesh);

    this.applyTemplate();
    game.scene.add(this.group);
  }

  applyTemplate() {
    const tpl = getTowerTemplate(this.type, this.level);
    this.tpl = tpl;
    const type = this.type;
    this.headMetal.geometry = tpl.metal;
    this.headGlow.geometry = tpl.glow;
    this.barrelMesh.geometry = tpl.barrelMetal || undefined;
    this.barrelMesh.visible = !!tpl.barrelMetal;
    this.head.position.y = 0.84;
    this.spin.position.set(0, 0, 0);
    this.pitch.position.set(0, 0, 0);
    this.pitch.rotation.x = 0;
    this.barrelMesh.position.set(0, 0, 0);
    if (type === 'vulcan') {
      this.pitch.position.set(0, 0.28, 0.55);
      this.barrelMesh.position.set(0, 0, 0.06);
      this.pitchAngle = -0.05;
      this.spin.visible = true;
    } else if (type === 'mortar') {
      this.pitch.position.set(0, 0.78, 0.12);
      this.pitchAngle = -0.98;
      this.pitch.rotation.x = this.pitchAngle;
      this.spin.visible = true;
    } else if (type === 'railgun') {
      this.pitch.position.set(0, 0.4, 0.72);
      this.pitchAngle = 0.02;
      this.spin.visible = true;
    } else if (type === 'missile') {
      this.pitch.position.set(0, 1.28, 0.02);
      this.pitchAngle = -0.28;
      this.barrelMesh.position.set(0, 0, 0.16);
      this.spin.visible = true;
    } else if (type === 'flame') {
      this.pitch.position.set(0, 0.42, 0.42);
      this.pitchAngle = 0.02;
      this.barrelMesh.position.set(0, 0, 0.04);
      this.spin.visible = true;
    } else if (type === 'laser') {
      this.pitch.position.set(0, 1.32, 0.3);
      this.pitchAngle = -0.06;
      this.pitch.rotation.x = this.pitchAngle;
      this.spin.visible = true;
    } else if (type === 'cryo') {
      // rotating frost emitter ring around the cryogen tank
      this.spin.position.set(0, 0.32, 0);
      this.spin.visible = true;
      this.pitchAngle = 0;
    } else if (type === 'emp') {
      // rotating conductor rings around the pylon mast
      this.spin.position.set(0, 1.72, 0);
      this.spin.visible = true;
      this.pitchAngle = 0;
    } else {
      this.spin.visible = false;
      this.pitchAngle = 0;
    }
    this.head.rotation.y = this.yaw;
  }

  setLevel(level) {
    this.level = level;
    this.applyTemplate();
  }

  recoilOffset() {
    if (this.type === 'railgun') return -this.recoil * 0.48;
    if (this.type === 'mortar') return -this.recoil * 0.34;
    if (this.type === 'vulcan') return -this.recoil * 0.08;
    if (this.type === 'flame') return -this.recoil * 0.045;
    return 0;
  }

  update(dt) {
    this.cooldown -= dt;
    if (this.game.dev.rapidFire) this.cooldown = Math.min(this.cooldown, 0.02);
    this.retarget -= dt;
    this.fireAnim = Math.max(0, this.fireAnim - dt);
    this.heat = Math.max(0, this.heat - dt);
    this.recoil = Math.max(0, this.recoil - dt * 4.6);
    const lvl = this.def.levels[this.level - 1];
    const game = this.game;

    // tesla: slow rotating coil and pulsing orb
    if (this.type === 'tesla') {
      this.head.rotation.y += dt * 0.35;
      const pulse = 1 + 0.035 * Math.sin(game.time * 4.2 + this.id);
      this.headGlow.scale.setScalar(pulse);
      for (const e of game.enemies) {
        if (e.dead) continue;
        const dx = e.group.position.x - this.x, dz = e.group.position.z - this.z;
        if (dx * dx + dz * dz <= lvl.range * lvl.range && !(e.flying && !this.def.targetsAir)) { this.target = e; break; }
      }
      if (this.cooldown <= 0) {
        const tgt = game.findTarget(this, lvl.range);
        if (tgt) {
          this.cooldown = lvl.interval;
          this.fireAnim = 0.16;
          this.recoil = 0.6;
          game.fireTesla(this, tgt, lvl);
        }
      }
      return;
    }

    // cryo / emp: static emitters with rotating ring assemblies and cyclic area pulses
    if (this.type === 'cryo' || this.type === 'emp') {
      const isCryo = this.type === 'cryo';
      this.spin.rotation.y += dt * (isCryo ? 0.75 : 0.45 + this.heat * 26);
      if (isCryo) this.spin.position.y = 0.32 + Math.sin(game.time * 1.8 + this.id) * 0.07;
      const pulse = 1 + 0.05 * Math.sin(game.time * (isCryo ? 3.6 : 5.2) + this.id) + this.fireAnim * 0.25;
      this.headGlow.scale.setScalar(pulse);
      if (this.retarget <= 0 || !this.target || this.target.dead || !this.targetInRange(this.target, lvl.range)) {
        this.target = game.findTarget(this, lvl.range);
        this.retarget = 0.15;
      }
      if (this.cooldown <= 0) {
        const tgt = game.findTarget(this, lvl.range);
        if (tgt) {
          this.cooldown = lvl.interval;
          this.fireAnim = 0.28;
          this.heat = isCryo ? 0.14 : 0.4;
          this.recoil = isCryo ? 0.5 : 0.9;
          game.beginTowerAttack(this, tgt, lvl);
        }
      }
      return;
    }

    // laser: sustained beam that ramps up damage while locked on the same target
    if (this.type === 'laser') {
      if (this.retarget <= 0 || !this.target || this.target.dead || !this.targetInRange(this.target, lvl.range)) {
        const prev = this.target;
        this.target = game.findTarget(this, lvl.range);
        this.retarget = 0.15;
        if (this.target !== prev) this.lockTime = 0;
      }
      this.barrelMesh.position.z = -this.recoil * 0.14;
      if (this.target) {
        const tgt = this.target;
        const aim = tgt.getAimPoint(_vec);
        const dx = aim.x - this.x, dz = aim.z - this.z;
        const hd = Math.hypot(dx, dz);
        const desiredYaw = Math.atan2(dx, dz);
        this.yaw = turnToward(this.yaw, desiredYaw, dt * 3.6);
        this.head.rotation.y = this.yaw;
        const pivotY = this.y + 0.84 + 1.32;
        const desiredElev = Math.max(-0.36, Math.min(0.6, Math.atan2(aim.y - pivotY, Math.max(1.5, hd))));
        const targetPitch = -desiredElev;
        this.pitchAngle += (targetPitch - this.pitchAngle) * Math.min(1, dt * 6.5);
        this.pitch.rotation.x = this.pitchAngle;
        const yawOk = Math.abs(angleDelta(this.yaw, desiredYaw)) < 0.14;
        const pitchOk = Math.abs(this.pitchAngle - targetPitch) < 0.12;
        this.aimedAt = yawOk && pitchOk;
        if (this.aimedAt) {
          game.fireLaserTick(this, tgt, lvl, dt);
          this.fireAnim = 0.2;
          this.heat = 0.22;
          this.recoil = 0.55;
        } else {
          this.lockTime = Math.max(0, this.lockTime - dt * 2);
        }
      } else {
        this.lockTime = Math.max(0, this.lockTime - dt * 3);
        const idleYaw = Math.PI * 0.78 + Math.sin(game.time * 0.3 + this.id * 1.7) * 0.3;
        this.yaw = turnToward(this.yaw, idleYaw, dt * 0.8);
        this.head.rotation.y = this.yaw;
        this.pitchAngle += (-0.08 - this.pitchAngle) * Math.min(1, dt * 2.2);
        this.pitch.rotation.x = this.pitchAngle;
      }
      const glowPulse = 1 + 0.04 * Math.sin(game.time * 6 + this.id) + this.fireAnim * 0.5;
      this.headGlow.scale.setScalar(glowPulse);
      return;
    }

    if (this.retarget <= 0 || !this.target || this.target.dead || !this.targetInRange(this.target, lvl.range)) {
      this.target = game.findTarget(this, lvl.range);
      this.retarget = 0.12;
    }

    this.barrelMesh.position.z = (this.type === 'missile' ? 0.16 : this.type === 'vulcan' ? 0.06 : this.type === 'flame' ? 0.04 : 0) + this.recoilOffset();

    if (this.target) {
      const tgt = this.target;
      const aim = tgt.getAimPoint(_vec);
      const dx = aim.x - this.x, dz = aim.z - this.z;
      const hd = Math.hypot(dx, dz);
      const desiredYaw = Math.atan2(dx, dz);
      const turnRate = this.type === 'railgun' ? 3.6 : this.type === 'mortar' ? 3.0 : this.type === 'flame' ? 5.4 : 6.2;
      this.yaw = turnToward(this.yaw, desiredYaw, dt * turnRate);
      this.head.rotation.y = this.yaw;

      const pivotY = this.y + 0.84 + (this.type === 'vulcan' ? 0.28 : this.type === 'flame' ? 0.42 : 0.4);
      const desiredElev = Math.max(-0.32, Math.min(0.55, Math.atan2(aim.y - pivotY, Math.max(1.5, hd))));
      let targetPitch;
      if (this.type === 'mortar') targetPitch = -0.98;
      else if (this.type === 'missile') targetPitch = -0.28 - Math.max(-0.25, Math.min(0.25, desiredElev)) * 0.6;
      else targetPitch = -desiredElev;
      const pr = this.type === 'railgun' ? 7.0 : this.type === 'flame' ? 6.2 : 5.5;
      this.pitchAngle += (targetPitch - this.pitchAngle) * Math.min(1, dt * pr);
      this.pitch.rotation.x = this.pitchAngle;

      const yawOk = Math.abs(angleDelta(this.yaw, desiredYaw)) < 0.16;
      const pitchOk = this.type === 'mortar' || this.type === 'missile' || Math.abs(this.pitchAngle - targetPitch) < 0.14;
      this.aimedAt = yawOk && pitchOk;

      if (this.cooldown <= 0 && this.aimedAt) {
        this.cooldown = lvl.interval;
        this.fireAnim = 0.2;
        this.heat = 0.16;
        game.beginTowerAttack(this, tgt, lvl);
        if (this.type === 'vulcan') {
          this.salvoLeft = 0;
        } else if (this.type === 'missile') {
          this.salvoLeft = lvl.missiles - 1;
          this.salvoTimer = 0.105;
          this.salvoIndex = 1;
        }
      }
    } else {
      // idle return to a calm watch position
      const idleYaw = Math.PI * 0.78 + Math.sin(game.time * 0.35 + this.id * 1.7) * 0.35;
      this.yaw = turnToward(this.yaw, idleYaw, dt * 0.9);
      this.head.rotation.y = this.yaw;
      const idlePitch = this.type === 'mortar' ? -0.98 : this.type === 'missile' ? -0.28 : this.type === 'flame' ? 0.02 : -0.02;
      this.pitchAngle += (idlePitch - this.pitchAngle) * Math.min(1, dt * 2.2);
      this.pitch.rotation.x = this.pitchAngle;
    }

    // rotary cannon spin-up
    if (this.type === 'vulcan') {
      const want = this.heat > 0 ? 36 : 0;
      this.spinSpeed += (want - this.spinSpeed) * Math.min(1, dt * (want > this.spinSpeed ? 18 : 2.5));
      this.spin.rotation.z += this.spinSpeed * dt;
    }

    // missile ripple fire continuation
    if (this.type === 'missile' && this.salvoLeft > 0) {
      this.salvoTimer -= dt;
      if (this.salvoTimer <= 0) {
        const ok = game.fireMissileSingle(this, lvl, this.salvoIndex);
        if (ok) { this.salvoLeft--; this.salvoIndex++; this.salvoTimer = 0.105; this.heat = 0.12; }
        else this.salvoLeft = 0;
      }
    }
  }

  targetInRange(e, range) {
    const dx = e.group.position.x - this.x, dz = e.group.position.z - this.z;
    return dx * dx + dz * dz <= range * range;
  }

  getMuzzleWorld(out) {
    this.group.updateWorldMatrix(true, true);
    if (this.type === 'vulcan') {
      return this.spin.localToWorld(out.set(0.185, 0, (this.tpl.barrelLength || 2) + 0.08));
    }
    if (this.type === 'mortar') {
      return this.pitch.localToWorld(out.set(0, 0, (this.tpl.barrelLength || 2) / 2 + 0.28));
    }
    if (this.type === 'railgun') {
      return this.pitch.localToWorld(out.set(0, 0.04, (this.tpl.barrelLength || 3.8) + 0.08));
    }
    if (this.type === 'missile') {
      const port = this.tpl.ports[this.lastPortIndex % this.tpl.ports.length] || this.tpl.ports[0];
      return this.spin.localToWorld(out.set(port[0], port[1], port[2]));
    }
    if (this.type === 'flame') {
      return this.spin.localToWorld(out.set(0, 0.04, (this.tpl.barrelLength || 1.5) + 0.06));
    }
    if (this.type === 'laser') {
      return this.pitch.localToWorld(out.set(0, 0.02, (this.tpl.barrelLength || 4) - 0.02));
    }
    return this.head.localToWorld(out.set(0, this.tpl.orbY || 3.2, 0));
  }

  // 局域网镜像防御车（isGhost）：只做待机动画，不索敌、不开火
  updateGhost(dt) {
    const game = this.game;
    this.fireAnim = Math.max(0, this.fireAnim - dt);
    if (this.type === 'tesla') {
      this.head.rotation.y += dt * 0.35;
      this.headGlow.scale.setScalar(1 + 0.035 * Math.sin(game.time * 4.2 + this.id));
      return;
    }
    if (this.type === 'cryo' || this.type === 'emp') {
      const isCryo = this.type === 'cryo';
      this.spin.rotation.y += dt * (isCryo ? 0.75 : 0.45);
      if (isCryo) this.spin.position.y = 0.32 + Math.sin(game.time * 1.8 + this.id) * 0.07;
      this.headGlow.scale.setScalar(1 + 0.05 * Math.sin(game.time * (isCryo ? 3.6 : 5.2) + this.id));
      return;
    }
    const idleYaw = Math.PI * 0.78 + Math.sin(game.time * 0.35 + this.id * 1.7) * 0.35;
    this.yaw = turnToward(this.yaw, idleYaw, dt * 0.9);
    this.head.rotation.y = this.yaw;
    const idlePitch = this.type === 'mortar' ? -0.98 : this.type === 'missile' ? -0.28 : this.type === 'flame' ? 0.02 : -0.02;
    this.pitchAngle += (idlePitch - this.pitchAngle) * Math.min(1, dt * 2.2);
    this.pitch.rotation.x = this.pitchAngle;
  }

  dispose() {
    this.game.scene.remove(this.group);
  }
}

export class Enemy {
  constructor(game, opts) {
    this.game = game;
    this.id = nextEnemyId++;
    this.type = opts.type;
    const cfg = ENEMIES[opts.type];
    this.cfg = cfg;
    this.name = opts.name || cfg.name;
    this.isBoss = opts.type === 'boss';
    this.wave = opts.wave || game.wave;
    const hpMult = hpMultiplier(this.wave) * (opts.hpScale || 1);
    this.maxHp = Math.max(1, Math.round(cfg.hp * hpMult));
    this.hp = this.maxHp;
    this.armor = cfg.armor;
    this.baseSpeed = cfg.speed * (0.97 + game.rand() * 0.06);
    this.reward = cfg.reward;
    this.coreDamage = cfg.coreDamage;
    this.flying = cfg.flying;
    this.radius = cfg.radius;
    this.modelScale = opts.scale || (this.flying ? 1.15 : 1.0);
    this.lane = (opts.lane || 0) * (this.flying ? 3.2 : 0.95);
    this.progress = opts.progress ?? 0;
    this.slowFactor = 0; this.slowTime = 0;
    this.stunTime = 0;
    this.burnDps = 0; this.burnTime = 0; this.burnTick = 0; this.burnSource = null;
    this.armorShred = 0;
    this.dead = false; this.hitFlash = 0; this.bob = game.rand() * 6.28;
    this.velX = 0; this.velZ = 0; this.curSpeed = this.baseSpeed;
    this.smokeTimer = game.rand() * 0.2;
    this.turretYaw = 0;
    this.altitude = 5.4 + game.rand() * 1.1;
    this.wobbleAmp = 0.8 + game.rand() * 0.6;
    this.wobbleFreq = 0.7 + game.rand() * 0.5;

    const mats = game.mats;
    const tpl = getEnemyTemplate(opts.type);
    this.tpl = tpl;
    this.group = new THREE.Group();
    this.bodyMesh = new THREE.Mesh(tpl.bodyGeo, mats.metalVC);
    this.bodyMesh.castShadow = true; this.bodyMesh.receiveShadow = true;
    this.bodyGlow = new THREE.Mesh(tpl.bodyGlowGeo, mats.glowVC);
    this.group.add(this.bodyMesh, this.bodyGlow);
    if (tpl.turretGeo) {
      this.turretGroup = new THREE.Group();
      this.turretGroup.position.y = tpl.turretY;
      this.turretMesh = new THREE.Mesh(tpl.turretGeo, mats.metalVC);
      this.turretMesh.castShadow = true; this.turretMesh.receiveShadow = true;
      this.turretGlow = new THREE.Mesh(tpl.turretGlowGeo, mats.glowVC);
      this.turretGroup.add(this.turretMesh, this.turretGlow);
      this.group.add(this.turretGroup);
    }
    this.group.scale.setScalar(this.modelScale);

    // initial placement
    if (this.flying) {
      this.start = game.world.flyingStart.clone();
      this.start.x += 1.5; this.start.z += this.lane * 1.6;
      const gx = WORLD.corePos.x - 0.8, gz = WORLD.corePos.z;
      this.goal = new THREE.Vector3(gx, 3.5, gz);
      this.flightDist = Math.hypot(gx - this.start.x, gz - this.start.z);
      this.flightT = 0;
      this._placeFlight(0);
    } else {
      this.stopDist = game.pathStopDist;
      this._placeGround(0);
    }
    game.scene.add(this.group);
    if (game.ui) this.hpUI = game.ui.createHealthBar(this);
  }

  _placeGround(dt) {
    const w = this.game.world;
    const u = Math.max(0, Math.min(1, this.progress / w.pathLength));
    const s = w.getPathSample(u);
    this.group.position.set(s.x + s.nx * this.lane, WORLD.pathY + 0.07, s.z + s.nz * this.lane);
    this.targetYaw = Math.atan2(s.tx, s.tz);
    this.velX = s.tx * this.curSpeed; this.velZ = s.tz * this.curSpeed;
  }

  _placeFlight(time) {
    const k = Math.max(0, Math.min(1, this.flightT));
    const x = this.start.x + (this.goal.x - this.start.x) * k;
    const z = this.start.z + (this.goal.z - this.start.z) * k;
    const dirX = this.goal.x - this.start.x, dirZ = this.goal.z - this.start.z;
    const len = Math.hypot(dirX, dirZ) || 1;
    const wob = Math.sin(time * this.wobbleFreq + this.bob) * this.wobbleAmp * Math.min(1, k * 4) * Math.min(1, (1 - k) * 4);
    const y = this.altitude + Math.sin(time * 1.9 + this.bob) * 0.35;
    this.group.position.set(x + (-dirZ / len) * wob, y, z + (dirX / len) * wob);
    this.targetYaw = Math.atan2(dirX, dirZ);
    const sp = this.flightDist > 0 ? this.curSpeed / this.flightDist : 0;
    this.velX = (dirX / len) * this.curSpeed; this.velZ = (dirZ / len) * this.curSpeed;
  }

  getAimPoint(out) {
    const p = this.group.position;
    if (this.flying) return out.set(p.x, p.y, p.z);
    const tpl = this.tpl;
    const cy = (tpl.turretY ? tpl.turretY + 0.5 : 1.2) * this.modelScale;
    return out.set(p.x, p.y + cy, p.z);
  }

  getBarWorldPoint(out) {
    const p = this.group.position;
    const tpl = this.tpl;
    // works with both THREE.Vector3 and plain {x,y,z} targets
    out.x = p.x;
    out.y = p.y + (tpl.barY || 2.4) * this.modelScale + (this.flying ? 0.4 : 0);
    out.z = p.z;
    return out;
  }

  applySlow(factor, time) {
    if (factor >= this.slowFactor || this.slowTime <= 0) { this.slowFactor = Math.max(this.slowFactor, factor); }
    this.slowTime = Math.max(this.slowTime, time);
  }

  applyBurn(dps, time, source) {
    if (dps >= this.burnDps || this.burnTime <= 0) {
      this.burnDps = Math.max(this.burnDps, dps);
      if (source) this.burnSource = source;
    }
    this.burnTime = Math.max(this.burnTime, time);
  }

  applyStun(time) {
    this.stunTime = Math.max(this.stunTime, time);
  }

  applyArmorShred(amount) {
    this.armorShred = Math.min(this.armor, Math.max(this.armorShred, amount));
  }

  update(dt) {
    if (this.dead) return;
    const g = this.game;
    this.slowTime = Math.max(0, this.slowTime - dt);
    if (this.slowTime <= 0) this.slowFactor = 0;
    this.stunTime = Math.max(0, this.stunTime - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt);

    // burning damage-over-time (ticks 5x per second, ignores armor)
    if (this.burnTime > 0) {
      this.burnTime -= dt;
      this.burnTick -= dt;
      if (this.burnTick <= 0) {
        this.burnTick = 0.2;
        g.damageEnemy(this, this.burnDps * 0.2, { source: this.burnSource, kind: 'burn', armorPierce: 1 });
        if (this.dead) return;
        if (g.rand() < 0.55) {
          const p = this.group.position;
          g.vfx._sprite(g.vfx.fireStreams, p.x + (g.rand() - 0.5) * 1.1 * this.modelScale, p.y + (this.flying ? 0 : 1.2 * this.modelScale) + g.rand() * 0.6, p.z + (g.rand() - 0.5) * 1.1 * this.modelScale, {
            life: 0.34, s0: 0.45 * this.modelScale, s1: 1.5 * this.modelScale, op0: 0.85, vy: 1.6, color: 0xff9a4e,
          });
        }
      }
      if (this.burnTime <= 0) { this.burnTime = 0; this.burnDps = 0; }
    }

    if (this.stunTime > 0) {
      // electromagnetic stun: completely immobilized
      this.curSpeed = 0;
      if (!this.flying) { this.velX = 0; this.velZ = 0; }
      if (this.turretGroup) this.turretGroup.rotation.y = Math.sin(g.time * 30 + this.id) * 0.08;
      return;
    }

    const slowMul = 1 - (this.slowTime > 0 ? this.slowFactor : 0);
    this.curSpeed = this.baseSpeed * slowMul;
    if (g.dev && g.dev.freezeEnemies) this.curSpeed = 0;

    if (this.flying) {
      this.flightT += (this.curSpeed * dt) / Math.max(1, this.flightDist);
      if (this.flightT >= 1) {
        this._placeFlight(g.time);
        this.group.rotation.y = this.targetYaw;
        g.enemyReachedCore(this);
        return;
      }
      this._placeFlight(g.time);
      this.group.rotation.y = this.targetYaw;
      this.group.rotation.z = Math.sin(g.time * 2.3 + this.bob) * 0.06;
      this.group.rotation.x = Math.sin(g.time * 1.7 + this.bob) * 0.035;
    } else {
      this.progress += this.curSpeed * dt;
      if (this.progress >= this.stopDist) {
        this.progress = this.stopDist;
        this._placeGround(dt);
        const cur = this.group.rotation.y;
        this.group.rotation.y = cur + angleDelta(cur, this.targetYaw) * Math.min(1, dt * 10);
        g.enemyReachedCore(this);
        return;
      }
      this._placeGround(dt);
      const cur = this.group.rotation.y;
      this.group.rotation.y = cur + angleDelta(cur, this.targetYaw) * Math.min(1, dt * 8.5);
    }

    if (this.turretGroup) {
      const scan = Math.sin(g.time * 0.5 + this.id * 2.1) * 0.45;
      this.turretGroup.rotation.y = scan;
      if (this.isBoss) this.turretGroup.rotation.x = Math.sin(g.time * 0.8) * 0.025;
    }

    // accumulate burning smoke when heavily damaged
    if (this.hp / this.maxHp < (this.cfg.smokeAt || 0.5)) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.12 + g.rand() * 0.1;
        const p = this.group.position;
        const smokePos = _vec.set(p.x + (g.rand() - 0.5) * 0.7 * this.modelScale, p.y + 1.3 * this.modelScale, p.z + (g.rand() - 0.5) * 0.7 * this.modelScale);
        g.vfx._sprite(g.vfx.smokes, smokePos.x, smokePos.y, smokePos.z, {
          life: 1.15, s0: 0.7 * this.modelScale, s1: 2.8 * this.modelScale, op0: 0.42, vy: 2.2, color: this.hp / this.maxHp < 0.25 ? 0x3b3a39 : 0x6f6c68, vr: 1,
        });
        if (g.rand() < 0.35 && this.hp / this.maxHp < 0.4) {
          g.vfx._sprite(g.vfx.orangeFlashes, smokePos.x, smokePos.y, smokePos.z, { life: 0.18, s0: 0.4 * this.modelScale, s1: 1.1 * this.modelScale, op0: 0.65, color: 0xffa050 });
        }
      }
    }
  }
}