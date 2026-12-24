// Tactical camera rig: cinematic menu orbit, smooth gameplay camera, input and projection helpers.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.target = camera.position.clone().set(4.5, 2.0, 1.0);
    this.dTarget = this.target.clone();
    this.dist = 62; this.dDist = 62;
    this.az = 0.5; this.dAz = 0.5;
    this.el = 0.42; this.dEl = 0.42;
    this.menuTime = 0;
    this.minDist = 26; this.maxDist = 110;
    this.viewW = window.innerWidth; this.viewH = window.innerHeight;
    this._proj = { x: 0, y: 0, visible: false };
    this.snapMenu();
  }

  gameDefaults() {
    const aspect = this.camera.aspect || 1.6;
    const dist = aspect < 1.45 ? 92 : aspect > 2.05 ? 73 : 80;
    return { x: -0.8, y: 0.5, z: -1.0, dist, az: -0.035, el: 0.70 };
  }

  _menuPose(t) {
    return {
      x: 4.5 + Math.sin(t * 0.052) * 1.3,
      y: 2.0,
      z: 1.0 + Math.cos(t * 0.041) * 1.1,
      dist: 62 + Math.sin(t * 0.033) * 2.8,
      az: 0.50 + Math.sin(t * 0.047) * 0.11,
      el: 0.42 + Math.sin(t * 0.039) * 0.018,
    };
  }

  snapMenu() {
    this.menuTime = 0;
    const p = this._menuPose(0);
    this.target.set(p.x, p.y, p.z);
    this.dist = p.dist; this.az = p.az; this.el = p.el;
    this.dDist = p.dist; this.dAz = p.az; this.dEl = p.el;
    this.dTarget.copy(this.target);
    this._applyPosition(0, null);
  }

  startPlay(snap = false) {
    const p = this.gameDefaults();
    this.dTarget.set(p.x, p.y, p.z);
    this.dDist = p.dist; this.dAz = p.az; this.dEl = p.el;
    if (snap) {
      this.target.copy(this.dTarget);
      this.dist = p.dist; this.az = p.az; this.el = p.el;
    }
  }

  resetPlay() {
    const p = this.gameDefaults();
    this.dTarget.set(p.x, p.y, p.z);
    this.dDist = p.dist; this.dAz = p.az; this.dEl = p.el;
  }

  rotateBy(dx, dy) {
    this.dAz = clamp(this.dAz - dx * 0.0046, -2.3, 2.3);
    this.dEl = clamp(this.dEl + dy * 0.0036, 0.34, 1.30);
  }

  panBy(dx, dy) {
    const c = this.dAz, s = this.dEl;
    const cosE = Math.cos(s);
    // camera-forward on the ground plane and camera-right
    const fx = -Math.sin(c), fz = -Math.cos(c);
    const rx = Math.cos(c), rz = -Math.sin(c);
    const k = this.dDist * 0.00125 * clamp(cosE, 0.45, 1);
    this.dTarget.x = clamp(this.dTarget.x - rx * dx * k + fx * dy * k, -46, 46);
    this.dTarget.z = clamp(this.dTarget.z - rz * dx * k + fz * dy * k, -27, 24);
    this.dTarget.y = 0.5;
  }

  zoomBy(deltaY) {
    this.dDist = clamp(this.dDist * Math.exp(deltaY * 0.00105), this.minDist, this.maxDist);
    // zoom toward pointer-agnostic center; vertical elevation stays
  }

  update(dt, app) {
    const c = this.camera;
    const mode = app.state === 'menu' ? 'menu' : 'play';
    if (mode === 'menu') {
      this.menuTime += dt;
      const p = this._menuPose(this.menuTime);
      const k = 1 - Math.exp(-2.2 * dt);
      this.target.x += (p.x - this.target.x) * k;
      this.target.y += (p.y - this.target.y) * k;
      this.target.z += (p.z - this.target.z) * k;
      this.dist += (p.dist - this.dist) * k;
      this.az += (p.az - this.az) * k;
      this.el += (p.el - this.el) * k;
    } else {
      // WASD / arrows pan, Q/E rotate
      const keys = app.keys;
      if (keys && keys.size && !app.ui?.modalOpen()) {
        let f = 0, r = 0, rot = 0;
        if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) r += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) r -= 1;
        if (keys.has('KeyE')) rot += 1;
        if (keys.has('KeyQ')) rot -= 1;
        if (f || r) {
          const speed = this.dDist * 0.62 * dt;
          const fx = -Math.sin(this.dAz), fz = -Math.cos(this.dAz);
          const rx = Math.cos(this.dAz), rz = -Math.sin(this.dAz);
          this.dTarget.x = clamp(this.dTarget.x + (fx * f + rx * r) * speed, -46, 46);
          this.dTarget.z = clamp(this.dTarget.z + (fz * f + rz * r) * speed, -27, 24);
        }
        if (rot) this.dAz = clamp(this.dAz + rot * dt * 1.15, -2.3, 2.3);
      }
      const rate = 9;
      this.target.x = damp(this.target.x, this.dTarget.x, rate, dt);
      this.target.y = damp(this.target.y, this.dTarget.y, rate, dt);
      this.target.z = damp(this.target.z, this.dTarget.z, rate, dt);
      this.dist = damp(this.dist, this.dDist, 8, dt);
      this.az = damp(this.az, this.dAz, 9, dt);
      this.el = damp(this.el, this.dEl, 9, dt);
    }
    this._applyPosition(dt, app);
  }

  _applyPosition(dt, app) {
    const c = this.camera;
    this.el = clamp(this.el, 0.2, 1.45);
    this.dist = clamp(this.dist, this.minDist, this.maxDist);
    const ce = Math.cos(this.el), se = Math.sin(this.el);
    const x = this.target.x + Math.sin(this.az) * ce * this.dist;
    const y = Math.max(2.0, this.target.y + se * this.dist);
    const z = this.target.z + Math.cos(this.az) * ce * this.dist;
    c.position.set(x, y, z);
    c.lookAt(this.target);
    if (app && app.state === 'playing' && app.settings?.shake && app.vfx && app.vfx.shake > 0.001) {
      const s = Math.min(1.6, app.vfx.shake);
      const t = performance.now() / 1000;
      c.position.x += Math.sin(t * 61.3) * s * 0.11;
      c.position.y += Math.cos(t * 53.7) * s * 0.085;
      c.position.z += Math.sin(t * 47.1 + 1.7) * s * 0.07;
      c.lookAt(this.target.x + Math.sin(t * 44.2) * s * 0.04, this.target.y, this.target.z);
    }
    c.updateMatrixWorld();
  }

  // Project a world-space point to CSS pixel coordinates. Returns a shared object.
  project(x, y, z) {
    const cam = this.camera;
    const m = cam.matrixWorldInverse.elements;
    const vx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const vy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const vz = m[2] * x + m[6] * y + m[10] * z + m[14];
    const out = this._proj;
    if (vz > -0.25) { out.visible = false; return out; }
    const p = cam.projectionMatrix.elements;
    const w = -vz;
    const nx = (p[0] * vx + p[8] * vz) / w;
    const ny = (p[5] * vy + p[9] * vz) / w;
    out.x = (nx * 0.5 + 0.5) * (this.viewW || window.innerWidth);
    out.y = (-ny * 0.5 + 0.5) * (this.viewH || window.innerHeight);
    out.visible = true;
    return out;
  }
}