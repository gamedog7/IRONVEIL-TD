// Pooled visual effects: tracers, rail beams, chain lightning, explosions, smoke, sparks and scorch marks.
import * as THREE from 'three';
import { createFireballTexture } from './textures.js';

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3();
const Z_AXIS = new THREE.Vector3(0, 0, 1), Y_AXIS = new THREE.Vector3(0, 1, 0);
const _col = new THREE.Color();
const _dummy = new THREE.Object3D();
const _up = new THREE.Vector3(0, 1, 0);

export class VfxSystem {
  constructor(scene, env, qualityRef) {
    this.scene = scene;
    this.env = env;
    this.qualityRef = qualityRef;
    this.time = 0;
    this.shake = 0;
    this.rand = (() => { let s = 1234567; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; })();
    this.fireTex = createFireballTexture(512, 11);
    this.fireTex2 = createFireballTexture(512, 29);
    this._initTracers();
    this._initBeams();
    this._initLightning();
    this._initSprites();
    this._initRings();
    this._initScorch();
    this._initDebris();
  }

  _initTracers() {
    const g = new THREE.BoxGeometry(1, 1, 1);
    this.tracerMax = 180;
    this.tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, toneMapped: false, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.95,
      depthWrite: false, fog: false,
    });
    this.tracerMesh = new THREE.InstancedMesh(g, this.tracerMat, this.tracerMax);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.count = 0;
    this.tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tracerMesh.setColorAt(0, _col.setRGB(1, 0.6, 0.2));
    this.tracerMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.tracerMesh);
    this.tracers = [];
  }

  _initBeams() {
    this.beams = [];
    const outerGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    const coreGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    for (let i = 0; i < 8; i++) {
      const outerMat = new THREE.MeshBasicMaterial({ color: 0x2f8cff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false });
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xd8f2ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false });
      const outer = new THREE.Mesh(outerGeo, outerMat);
      const core = new THREE.Mesh(coreGeo, coreMat);
      outer.visible = false; core.visible = false;
      outer.frustumCulled = false; core.frustumCulled = false;
      this.scene.add(outer); this.scene.add(core);
      this.beams.push({ outer, core, outerMat, coreMat, life: 0, maxLife: 0.25, radius: 0.4 });
    }
  }

  _initLightning() {
    this._jagPool = [];
    for (let i = 0; i < 24; i++) this._jagPool.push(new THREE.Vector3());
    this.lightnings = [];
    for (let i = 0; i < 9; i++) {
      const MAXP = 22;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(MAXP * 2 * 3);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const idx = [];
      for (let k = 0; k < MAXP - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      geo.setIndex(idx);
      geo.setDrawRange(0, 0);
      const mat = new THREE.MeshBasicMaterial({ color: 0xb48cff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false; mesh.visible = false;
      this.scene.add(mesh);
      const pts = [];
      for (let k = 0; k < 8; k++) pts.push(new THREE.Vector3());
      this.lightnings.push({ mesh, geo, mat, life: 0, maxLife: 0.2, pts, ptCount: 0, seed: 0, width: 0.16, active: false });
    }
  }

  _initSprites() {
    const mkPool = (tex, blending, count, toneMapped = false) => {
      const pool = [];
      for (let i = 0; i < count; i++) {
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0, blending, depthWrite: false, toneMapped, fog: false });
        const sp = new THREE.Sprite(mat);
        sp.visible = false; sp.frustumCulled = false;
        this.scene.add(sp);
        pool.push({ sp, mat, life: 0, maxLife: 1, active: false, s0: 1, s1: 2, op0: 1, vy: 0, vr: 0 });
      }
      return pool;
    };
    this.flashes = mkPool(this.env.glowOrange, THREE.AdditiveBlending, 18);
    this.fireballs = mkPool(this.fireTex, THREE.AdditiveBlending, 24);
    this.fireballs2 = mkPool(this.fireTex2, THREE.AdditiveBlending, 20);
    this.muzzles = mkPool(this.env.muzzleTex, THREE.AdditiveBlending, 20);
    this.smokes = mkPool(this.env.smokeTex, THREE.NormalBlending, 60);
    this.cyanFlashes = mkPool(this.env.glowCyan, THREE.AdditiveBlending, 16);
    this.violetFlashes = mkPool(this.env.glowViolet, THREE.AdditiveBlending, 16);
    this.orangeFlashes = mkPool(this.env.glowOrange, THREE.AdditiveBlending, 16);
    this.fireStreams = mkPool(this.fireTex2, THREE.AdditiveBlending, 30);
  }

  _initRings() {
    this.rings = [];
    const geo = new THREE.RingGeometry(0.86, 1.0, 48);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffb060, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.rings.push({ mesh, mat, life: 0, maxLife: 0.38, r0: 1, r1: 4, active: false });
    }
  }

  _initScorch() {
    this.scorches = [];
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 26; i++) {
      const mat = new THREE.MeshBasicMaterial({ map: this.env.scorchTex, transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false; mesh.renderOrder = 1; mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.scorches.push({ mesh, mat, life: 0, active: false, idx: i });
    }
    this.scorchCursor = 0;
  }

  _initDebris() {
    this.debrisMax = 560;
    this.debris = [];
    const geo = new THREE.BufferGeometry();
    this.debrisPos = new Float32Array(this.debrisMax * 3);
    this.debrisCol = new Float32Array(this.debrisMax * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.debrisPos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.debrisCol, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({
      map: this.env.sparkTex, size: 0.42, sizeAttenuation: true, vertexColors: true, transparent: true,
      opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false,
    });
    this.debrisPoints = new THREE.Points(geo, mat);
    this.debrisPoints.frustumCulled = false;
    this.debrisPoints.renderOrder = 5;
    this.scene.add(this.debrisPoints);
  }

  // ---------- spawners ----------
  spawnTracer(from, to, opts = {}) {
    if (this.tracers.length >= this.tracerMax) this.tracers.shift();
    _v1.subVectors(to, from);
    const dist = _v1.length();
    if (dist < 0.05) return;
    _v1.multiplyScalar(1 / dist);
    _q.setFromUnitVectors(Z_AXIS, _v1);
    const c = opts.color || [2.6, 1.55, 0.55];
    this.tracers.push({
      fx: from.x, fy: from.y, fz: from.z, dx: _v1.x, dy: _v1.y, dz: _v1.z,
      qx: _q.x, qy: _q.y, qz: _q.z, qw: _q.w, dist, head: 0,
      speed: opts.speed || 230, len: opts.length || Math.min(3.6, dist), w: opts.width || 1.05,
      r: c[0], g: c[1], b: c[2],
    });
  }

  spawnBeam(from, to, color = [0.3, 0.85, 2.8], radius = 0.24, life = 0.26) {
    const slot = this.beams.find(b => b.life <= 0) || this.beams[0];
    _v1.subVectors(to, from);
    const len = _v1.length();
    if (len < 0.05) return;
    _v2.copy(_v1).multiplyScalar(1 / len);
    _q.setFromUnitVectors(Y_AXIS, _v2);
    _v3.addVectors(from, to).multiplyScalar(0.5);
    for (const m of [slot.outer, slot.core]) {
      m.position.copy(_v3); m.quaternion.copy(_q); m.visible = true;
    }
    slot.len = len;
    slot.radius = radius;
    slot.life = life; slot.maxLife = life;
    slot.outerMat.color.setRGB(color[0] * 0.55, color[1] * 0.55, color[2] * 0.55);
    slot.coreMat.color.setRGB(Math.min(3, color[0] + 1.4), Math.min(3, color[1] + 1.4), Math.min(3, color[2] + 1.2));
  }

  spawnLightning(points, opts = {}) {
    const slot = this.lightnings.find(l => !l.active) || this.lightnings[0];
    const n = Math.min(points.length, slot.pts.length);
    for (let i = 0; i < n; i++) slot.pts[i].copy(points[i]);
    slot.ptCount = n;
    slot.life = opts.life || 0.2; slot.maxLife = slot.life; slot.seed = this.rand() * 1000;
    slot.width = opts.width || 0.18;
    const c = opts.color || [0.95, 0.6, 2.6];
    slot.mat.color.setRGB(c[0], c[1], c[2]);
    slot.active = true; slot.mesh.visible = true;
  }

  _sprite(pool, x, y, z, { life = 0.5, s0 = 1, s1 = 2, op0 = 1, color = 0xffffff, vy = 0, delay = 0, vr = 0 } = {}) {
    let item = null;
    for (const p of pool) { if (!p.active) { item = p; break; } }
    if (!item) { // recycle the one closest to death
      let min = Infinity;
      for (const p of pool) { if (p.life < min) { min = p.life; item = p; } }
    }
    if (!item) return;
    item.active = true; item.sp.visible = delay <= 0; item.delay = delay;
    item.sp.position.set(x, y, z);
    item.sp.material.rotation = vr ? this.rand() * 6.28 : 0;
    item.life = life; item.maxLife = life; item.s0 = s0; item.s1 = s1; item.op0 = op0; item.vy = vy; item.vr = vr;
    item.sp.scale.setScalar(s0);
    item.mat.opacity = op0;
    if (typeof color === 'number') item.mat.color.setHex(color);
    else item.mat.color.setRGB(color[0], color[1], color[2]);
  }

  spawnMuzzle(pos, size = 1.4, color = 0xffc27a) {
    this._sprite(this.muzzles, pos.x, pos.y, pos.z, { life: 0.055, s0: size * 0.6, s1: size * 1.8, op0: 0.95, color, vr: 1 });
  }

  spawnImpact(pos, { size = 0.7, sparks = 4, color = [2.8, 1.5, 0.5], flash = true } = {}) {
    if (flash) this._sprite(this.orangeFlashes, pos.x, pos.y, pos.z, { life: 0.09, s0: size * 0.5, s1: size * 1.6, op0: 0.7 });
    this.spawnSparks(pos, sparks, { speed: 9 * size, spread: 0.8, color, life: 0.35, size: 1 });
  }

  spawnSparks(pos, count, opts = {}) {
    const speed = opts.speed || 10, spread = opts.spread || 1, life = opts.life || 0.45;
    const col = opts.color || [2.8, 1.4, 0.4];
    const upBias = opts.upBias ?? 0.45;
    const n = Math.max(1, Math.round(count * (this.qualityRef?.vfxScale ?? 1)));
    for (let i = 0; i < n; i++) {
      if (this.debris.length >= this.debrisMax) this.debris.shift();
      const a = this.rand() * Math.PI * 2;
      const el = (this.rand() - 0.25) * 1.4;
      const sp = speed * (0.35 + this.rand() * 0.9);
      this.debris.push({
        x: pos.x, y: pos.y, z: pos.z,
        vx: Math.cos(a) * Math.cos(el) * sp * spread, vy: (Math.sin(el) + upBias) * sp * spread, vz: Math.sin(a) * Math.cos(el) * sp * spread,
        life: life * (0.55 + this.rand() * 0.7), maxLife: life, grav: opts.grav ?? 16,
        r: col[0] * (0.7 + this.rand() * 0.5), g: col[1] * (0.6 + this.rand() * 0.5), b: col[2] * (0.5 + this.rand() * 0.5),
        drag: 1.6,
      });
    }
  }

  spawnRing(pos, radius, opts = {}) {
    const slot = this.rings.find(r => !r.active) || this.rings[0];
    if (!slot) return;
    slot.active = true; slot.mesh.visible = true;
    slot.mesh.position.set(pos.x, pos.y + 0.12, pos.z);
    slot.life = opts.life || 0.4; slot.maxLife = slot.life; slot.r0 = radius * 0.25; slot.r1 = radius;
    const c = opts.color || [2.4, 1.1, 0.38];
    slot.mat.color.setRGB(c[0], c[1], c[2]);
    slot.op0 = opts.opacity ?? 0.85;
    slot.mat.opacity = slot.op0;
  }

  spawnScorch(pos, radius) {
    const s = this.scorches[this.scorchCursor % this.scorches.length];
    this.scorchCursor++;
    s.mesh.position.set(pos.x, pos.y + 0.075, pos.z);
    s.mesh.rotation.y = this.rand() * Math.PI * 2;
    s.mesh.scale.set(radius * 2.1, 1, radius * 2.1);
    s.mesh.visible = true;
    s.mat.opacity = 0.78;
    s.life = 30; s.active = true;
  }

  spawnExplosion(pos, scale = 1, opts = {}) {
    const s = scale;
    const groundPos = opts.groundPos || pos;
    const delay = opts.delay || 0;
    if (delay > 0) {
      // queue via delayed callback list would require per-frame dispatch; use immediate short cooldown instead
    }
    // core flash + fireball + smoke + ring + sparks
    this.spawnRing(groundPos, 4.4 * s, { life: 0.38 + 0.05 * s, color: opts.ringColor || [2.3, 1.15, 0.42] });
    this._sprite(this.orangeFlashes, pos.x, pos.y, pos.z, { life: 0.14 + 0.03 * s, s0: 2.5 * s, s1: 8.5 * s, op0: 0.95, color: 0xffcf94 });
    const nFire = Math.min(5, 2 + Math.round(s * 1.3));
    for (let i = 0; i < nFire; i++) {
      const a = this.rand() * Math.PI * 2, r = this.rand() * 0.75 * s;
      const pool = i % 2 === 0 ? this.fireballs : this.fireballs2;
      this._sprite(pool, pos.x + Math.cos(a) * r, pos.y + 0.2 + this.rand() * 0.55 * s, pos.z + Math.sin(a) * r, {
        life: 0.34 + this.rand() * 0.2 + 0.08 * s, s0: 1.3 * s, s1: (3.6 + this.rand() * 1.4) * s, op0: 1,
        vy: 1.8 * s, color: i % 2 ? 0xffd9a0 : 0xffffff,
      });
    }
    const nSmoke = Math.round(3 + s * 2.1);
    for (let i = 0; i < nSmoke; i++) {
      const a = this.rand() * Math.PI * 2, r = this.rand() * 1.15 * s;
      const shade = 70 + this.rand() * 70;
      this._sprite(this.smokes, pos.x + Math.cos(a) * r, pos.y + 0.4 + this.rand() * 0.8 * s, pos.z + Math.sin(a) * r, {
        life: 0.95 + this.rand() * 0.75 + 0.15 * s, s0: 1.5 * s, s1: (4.8 + this.rand() * 2.2) * s, op0: 0.58, vy: (0.9 + this.rand() * 1.1) * s,
        color: (shade << 16) | ((shade * 0.93 | 0) << 8) | (shade * 0.86 | 0), vr: 1,
      });
    }
    this.spawnSparks({ x: pos.x, y: pos.y + 0.2, z: pos.z }, 16 + s * 14, { speed: 12 + s * 5, spread: 1.15, color: [3.0, 1.55, 0.5], life: 0.55 + s * 0.12 });
    if (this.qualityRef?.scorch !== false) this.spawnScorch(groundPos, Math.min(6.2, 1.25 * s + 1.0));
    this.shake = Math.min(1.6, this.shake + 0.16 * s);
  }

  spawnExplosionSmall(pos, scale = 0.55, opts = {}) {
    this._sprite(this.orangeFlashes, pos.x, pos.y, pos.z, { life: 0.1, s0: 0.8 * scale, s1: 2.6 * scale, op0: 0.85 });
    this._sprite(this.fireballs, pos.x, pos.y, pos.z, { life: 0.26, s0: 0.7 * scale, s1: 2.2 * scale, op0: 0.9, vy: 1 });
    if (!opts.noSmoke) this._sprite(this.smokes, pos.x, pos.y + 0.2, pos.z, { life: 0.8, s0: 0.8 * scale, s1: 2.6 * scale, op0: 0.38, vy: 0.8, color: 0x777470 });
    this.spawnSparks(pos, 5, { speed: 7, spread: 0.8, life: 0.3, color: [2.6, 1.3, 0.4] });
  }

  // ---------- update ----------
  update(dt, camera) {
    this.time += dt;
    this._updateTracers(dt);
    this._updateBeams(dt);
    this._updateLightning(dt, camera);
    this._updateSprites(this.flashes, dt); this._updateSprites(this.fireballs, dt); this._updateSprites(this.fireballs2, dt);
    this._updateSprites(this.muzzles, dt); this._updateSprites(this.smokes, dt); this._updateSprites(this.cyanFlashes, dt);
    this._updateSprites(this.violetFlashes, dt); this._updateSprites(this.orangeFlashes, dt);
    this._updateSprites(this.fireStreams, dt);
    this._updateRings(dt);
    this._updateScorch(dt);
    this._updateDebris(dt);
    this.shake = Math.max(0, this.shake - dt * 3.8);
  }

  _updateTracers(dt) {
    let n = 0;
    for (let i = 0; i < this.tracers.length; i++) {
      const t = this.tracers[i];
      t.head += t.speed * dt;
      if (t.head - t.len > t.dist) continue;
      const tail = Math.max(0, t.head - t.len), head = Math.min(t.dist, t.head);
      const segLen = Math.max(0.05, head - tail), mid = (tail + head) * 0.5;
      _dummy.position.set(t.fx + t.dx * mid, t.fy + t.dy * mid, t.fz + t.dz * mid);
      _dummy.quaternion.set(t.qx, t.qy, t.qz, t.qw);
      _dummy.scale.set(t.w, t.w, segLen);
      _dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(n, _dummy.matrix);
      _col.setRGB(t.r, t.g, t.b);
      this.tracerMesh.setColorAt(n, _col);
      this.tracers[n++] = t;
    }
    this.tracers.length = n;
    this.tracerMesh.count = n;
    this.tracerMesh.instanceMatrix.needsUpdate = true;
    if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;
  }

  _updateBeams(dt) {
    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) { b.outer.visible = false; b.core.visible = false; continue; }
      const k = b.life / b.maxLife;
      const rad = b.radius * (0.35 + 0.65 * k);
      b.outer.scale.set(rad * 2.3, b.len, rad * 2.3);
      b.core.scale.set(rad, b.len, rad);
      b.outerMat.opacity = 0.5 * k;
      b.coreMat.opacity = Math.min(1, 1.2 * k);
    }
  }

  _updateLightning(dt, camera) {
    const camPos = camera.position;
    for (const l of this.lightnings) {
      if (!l.active) continue;
      l.life -= dt;
      if (l.life <= 0) { l.active = false; l.mesh.visible = false; continue; }
      const fade = Math.min(1, l.life / l.maxLife * 1.8);
      l.mat.opacity = fade;
      const pts = l.pts;
      const nSeg = Math.max(2, l.ptCount || pts.length);
      const pos = l.geo.attributes.position.array;
      // generate jagged points into pre-allocated pool (zero per-frame Vector3 allocations)
      let jagLen = 0;
      const t = this.time * 60 + l.seed;
      for (let s = 0; s < nSeg - 1; s++) {
        const a = pts[s], b = pts[s + 1];
        const sub = 3;
        for (let k = 0; k < sub && jagLen < this._jagPool.length - 1; k++) {
          const f = k / sub;
          const amp = (s === 0 && k === 0) ? 0 : (0.55 * l.width * 2.2);
          const j1 = (Math.sin(t * 1.7 + s * 9.3 + k * 5.1) + Math.sin(t * 2.9 + s * 3.7 + k * 11.7)) * 0.5 * amp * (k === 0 ? 0.6 : 1);
          _v1.lerpVectors(a, b, f);
          _v2.subVectors(b, a).normalize();
          _v3.crossVectors(_v2, _up).normalize();
          if (_v3.lengthSq() < 0.01) _v3.set(1, 0, 0);
          _v1.addScaledVector(_v3, j1);
          _v1.y += Math.cos(t * 2.1 + s * 4.4 + k * 7.7) * amp * 0.55 * (k === 0 ? 0.5 : 1);
          this._jagPool[jagLen++].copy(_v1);
        }
      }
      this._jagPool[jagLen++].copy(pts[nSeg - 1]);
      // camera-facing ribbon
      for (let i = 0; i < jagLen; i++) {
        const p = this._jagPool[i];
        const prev = this._jagPool[Math.max(0, i - 1)], next = this._jagPool[Math.min(jagLen - 1, i + 1)];
        _v1.subVectors(next, prev).normalize();
        _v2.subVectors(camPos, p).normalize();
        _v3.crossVectors(_v1, _v2).normalize();
        const w = l.width * (0.65 + 0.35 * Math.sin(Math.PI * i / Math.max(1, jagLen - 1))) * (0.75 + 0.25 * fade);
        const o = i * 6;
        pos[o] = p.x + _v3.x * w; pos[o + 1] = p.y + _v3.y * w; pos[o + 2] = p.z + _v3.z * w;
        pos[o + 3] = p.x - _v3.x * w; pos[o + 4] = p.y - _v3.y * w; pos[o + 5] = p.z - _v3.z * w;
      }
      l.geo.attributes.position.needsUpdate = true;
      l.geo.setDrawRange(0, Math.max(0, (jagLen - 1) * 6));
    }
  }

  _updateSprites(pool, dt) {
    for (const p of pool) {
      if (!p.active) continue;
      if (p.delay > 0) { p.delay -= dt; if (p.delay > 0) { p.sp.visible = false; continue; } p.sp.visible = true; }
      p.life -= dt;
      if (p.life <= 0) { p.active = false; p.sp.visible = false; continue; }
      const k = 1 - p.life / p.maxLife;
      const ease = 1 - (1 - k) * (1 - k);
      const sc = p.s0 + (p.s1 - p.s0) * ease;
      p.sp.scale.setScalar(sc);
      p.sp.position.y += p.vy * dt * (1 - k * 0.55);
      if (p.vr) p.mat.rotation += dt * (p.vr === 1 ? 0.6 : p.vr);
      let op;
      if (k < 0.12) op = p.op0 * (k / 0.12); else op = p.op0 * Math.pow(1 - (k - 0.12) / 0.88, 1.6);
      p.mat.opacity = op;
    }
  }

  _updateRings(dt) {
    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) { r.active = false; r.mesh.visible = false; continue; }
      const k = 1 - r.life / r.maxLife;
      const ease = 1 - Math.pow(1 - k, 2.4);
      r.mesh.scale.setScalar(r.r0 + (r.r1 - r.r0) * ease);
      r.mat.opacity = r.op0 * Math.pow(1 - k, 1.5);
    }
  }

  _updateScorch(dt) {
    for (const s of this.scorches) {
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) { s.active = false; s.mesh.visible = false; continue; }
      if (s.life < 6) s.mat.opacity = 0.78 * (s.life / 6);
    }
  }

  _updateDebris(dt) {
    let n = 0;
    const pos = this.debrisPos, col = this.debrisCol;
    for (let i = 0; i < this.debris.length; i++) {
      const p = this.debris[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.grav * dt;
      const dragF = Math.max(0, 1 - p.drag * dt);
      p.vx *= dragF; p.vz *= dragF;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.15) { p.y = 0.15; p.vy = -p.vy * 0.35; p.vx *= 0.6; p.vz *= 0.6; }
      const k = Math.max(0, p.life / p.maxLife);
      pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z;
      const bright = k * k;
      col[n * 3] = p.r * bright; col[n * 3 + 1] = p.g * bright; col[n * 3 + 2] = p.b * bright;
      n++;
      this.debris[n - 1] = p;
    }
    this.debris.length = n;
    this.debrisPoints.geometry.setDrawRange(0, n);
    this.debrisPoints.geometry.attributes.position.needsUpdate = true;
    this.debrisPoints.geometry.attributes.color.needsUpdate = true;
  }

  clear() {
    this.tracers.length = 0; this.tracerMesh.count = 0;
    for (const p of [...this.flashes, ...this.fireballs, ...this.fireballs2, ...this.muzzles, ...this.smokes, ...this.cyanFlashes, ...this.violetFlashes, ...this.orangeFlashes]) { p.active = false; p.sp.visible = false; }
    for (const r of this.rings) { r.active = false; r.mesh.visible = false; }
    for (const s of this.scorches) { s.active = false; s.mesh.visible = false; }
    for (const b of this.beams) { b.life = 0; b.outer.visible = false; b.core.visible = false; }
    for (const l of this.lightnings) { l.active = false; l.mesh.visible = false; }
    this.debris.length = 0; this.debrisPoints.geometry.setDrawRange(0, 0);
    this.shake = 0;
  }
}