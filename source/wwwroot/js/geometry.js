// Shared materials, merged-geometry helper and cached primitive builders.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Linear HDR colours for glowing geometry (picked up by bloom).
export const HDR = {
  cyan: [0.25, 1.6, 2.4],
  blue: [0.22, 0.82, 2.5],
  orange: [2.8, 1.05, 0.22],
  amber: [2.6, 1.55, 0.32],
  red: [2.8, 0.25, 0.12],
  violet: [1.3, 0.62, 2.8],
  warmWhite: [2.6, 2.2, 1.6],
  green: [0.3, 2.2, 0.55],
  magenta: [2.9, 0.45, 2.15],
  frost: [0.55, 1.75, 2.6],
  white: [2.2, 2.2, 2.2],
};

const _color = new THREE.Color();
const _pos = new THREE.Vector3();
const _scl = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _eul = new THREE.Euler();
const _mat = new THREE.Matrix4();

export function applyMetricBoxUV(geo, tileMeters = 2.6, yOffset = 0, sx = 1, sy = 1, sz = 1) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  let uv = geo.attributes.uv;
  if (!pos || !norm) return geo;
  if (!uv) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    geo.setAttribute('uv', uv);
  }
  const invS = 1 / Math.max(0.05, tileMeters);
  const invX = 1 / (Math.abs(sx) || 1), invY = 1 / (Math.abs(sy) || 1), invZ = 1 / (Math.abs(sz) || 1);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) * sx, py = pos.getY(i) * sy, pz = pos.getZ(i) * sz;
    const nx = Math.abs(norm.getX(i) * invX), ny = Math.abs(norm.getY(i) * invY), nz = Math.abs(norm.getZ(i) * invZ);
    if (ny >= nx && ny >= nz) uv.setXY(i, px * invS + 0.25, pz * invS + 0.25);
    else if (nx >= nz) uv.setXY(i, pz * invS + 0.25, (py + yOffset) * invS + 0.125);
    else uv.setXY(i, px * invS + 0.25, (py + yOffset) * invS + 0.125);
  }
  uv.needsUpdate = true;
  return geo;
}

function applyMetricGeoUV(g, srcGeo, sx, sy, sz, tileMeters, yOffset = 0) {
  const kind = srcGeo.type || '';
  if (kind === 'BoxGeometry' || kind === 'RoundedBoxGeometry') {
    applyMetricBoxUV(g, tileMeters, yOffset, sx, sy, sz);
    return;
  }
  const uv = g.attributes.uv;
  if (!uv) return;
  if (kind === 'CylinderGeometry') {
    const p = srcGeo.parameters || {};
    const r = Math.max(Math.abs(p.radiusTop || 0), Math.abs(p.radiusBottom || 0), 0.25) * Math.max(Math.abs(sx), Math.abs(sz));
    const uReps = Math.max(1, Math.round((2 * Math.PI * r) / tileMeters));
    const vScale = Math.max(0.15, Math.abs(sy) * (p.height || 1) / tileMeters);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uReps, uv.getY(i) * vScale);
    uv.needsUpdate = true;
  } else if (kind === 'SphereGeometry' || kind === 'TorusGeometry') {
    const r = Math.max(Math.abs(sx), Math.abs(sy), Math.abs(sz));
    const reps = Math.max(1, Math.round((2 * Math.PI * r) / tileMeters));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * reps, uv.getY(i) * Math.max(1, Math.round(reps * 0.5)));
    uv.needsUpdate = true;
  }
}

export class Merger {
  constructor(opts = {}) {
    this.geos = [];
    this.tileMeters = opts.tileMeters ?? 2.2;
  }
  addGeo(geometry, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    if (this.tileMeters > 0) applyMetricGeoUV(g, geometry, sx, sy, sz, this.tileMeters, y);
    _eul.set(rx, ry, rz, 'XYZ');
    _quat.setFromEuler(_eul);
    _mat.compose(_pos.set(x, y, z), _quat, _scl.set(sx, sy, sz));
    g.applyMatrix4(_mat);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    if (Array.isArray(color)) {
      for (let i = 0; i < n; i++) { colors[i * 3] = color[0]; colors[i * 3 + 1] = color[1]; colors[i * 3 + 2] = color[2]; }
    } else {
      _color.set(color);
      for (let i = 0; i < n; i++) { colors[i * 3] = _color.r; colors[i * 3 + 1] = _color.g; colors[i * 3 + 2] = _color.b; }
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    this.geos.push(g);
    return this;
  }
  build() {
    if (!this.geos.length) return null;
    const merged = mergeGeometries(this.geos, false);
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
    return merged;
  }
}

// ---------- cached primitive geometries ----------
const geoCache = new Map();
function cached(key, make) { let g = geoCache.get(key); if (!g) { g = make(); geoCache.set(key, g); } return g; }
const unitBox = () => cached('box', () => new THREE.BoxGeometry(1, 1, 1, 1, 1, 1));
const unitSphere = () => cached('sph', () => new THREE.SphereGeometry(1, 16, 10));
const unitSphereLo = () => cached('sphlo', () => new THREE.SphereGeometry(1, 9, 6));
function roundedRaw(w, h, d, r, seg = 2) {
  const rr = Math.max(0.005, Math.min(r, Math.min(w, h, d) * 0.48));
  const key = `rb:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${rr.toFixed(3)}:${seg}`;
  return cached(key, () => new RoundedBoxGeometry(w, h, d, seg, rr));
}
function cylRaw(rt, rb, seg) {
  const key = `cy:${rt.toFixed(4)}:${rb.toFixed(4)}:${seg}`;
  return cached(key, () => new THREE.CylinderGeometry(rt, rb, 1, seg, 1, false));
}
function torusRaw(tubeRatio, radialSeg, tubularSeg) {
  const key = `to:${tubeRatio.toFixed(4)}:${radialSeg}:${tubularSeg}`;
  return cached(key, () => new THREE.TorusGeometry(1, tubeRatio, radialSeg, tubularSeg));
}

export function addBox(m, color, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0, r = 0) {
  if (r > 0) m.addGeo(roundedRaw(w, h, d, r), color, x, y, z, rx, ry, rz);
  else m.addGeo(unitBox(), color, x, y, z, rx, ry, rz, w, h, d);
}
// Cylinder along Y by default. rx = PI/2 points it along +Z, rz = PI/2 along X.
export function addCyl(m, color, rt, rb, h, seg, x, y, z, rx = 0, ry = 0, rz = 0) {
  m.addGeo(cylRaw(rt, rb, seg), color, x, y, z, rx, ry, rz, 1, h, 1);
}
export function addSphere(m, color, r, x, y, z, sx = 1, sy = 1, sz = 1, lo = false) {
  m.addGeo(lo ? unitSphereLo() : unitSphere(), color, x, y, z, 0, 0, 0, r * sx, r * sy, r * sz);
}
export function addTorus(m, color, R, tube, x, y, z, rx = Math.PI / 2, ry = 0, rz = 0, radial = 8, tubular = 28) {
  m.addGeo(torusRaw(tube / R, radial, tubular), color, x, y, z, rx, ry, rz, R, R, R);
}
export function addWheel(m, x, y, z, r, w) {
  addCyl(m, 0x121315, r, r, w, 16, x, y, z, 0, 0, Math.PI / 2);
  addCyl(m, 0x3c4047, r * 0.52, r * 0.52, w * 1.06, 12, x, y, z, 0, 0, Math.PI / 2);
  addCyl(m, 0x22252a, r * 0.22, r * 0.22, w * 1.12, 8, x, y, z, 0, 0, Math.PI / 2);
}

// ---------- palette ----------
export const C = {
  steel: 0x4a515c, steelLight: 0x69727f, dark: 0x24282f, darkest: 0x14171b,
  gunmetal: 0x343a44, olive: 0x5a6350, oliveDark: 0x434b3c, oliveLight: 0x737a61,
  canvas: 0x8a8068, orangePaint: 0xc56b26, yellowPaint: 0xc9992e, redPaint: 0xa8372b,
  whitePaint: 0xc9cdd2, copper: 0xb06b3c, ceramic: 0xa4a8ad, concrete: 0xf2eee4,
  tire: 0x121416, glassDark: 0x0d1a22,
};

// ---------- material library ----------
export function createMaterials(tex) {
  const concrete = new THREE.MeshStandardMaterial({
    map: tex.concrete.map, normalMap: tex.concrete.normalMap, normalScale: new THREE.Vector2(1.22, 1.22),
    roughnessMap: tex.concrete.roughnessMap, roughness: 1.0, metalness: 0.03, color: 0xffffff,
  });
  const concreteVC = concrete.clone(); concreteVC.vertexColors = true;
  const metalVC = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1.0, metalness: 0.64, normalMap: tex.noiseNormal,
    normalScale: new THREE.Vector2(0.56, 0.56), roughnessMap: tex.metalRough || null,
    envMapIntensity: 1.0,
  });
  const glowVC = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false });
  const glowTower = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  return { concrete, concreteVC, metalVC, glowVC, glowTower };
}

export function templateFromMerge(mMetal, mGlow, extra = {}) {
  return {
    metal: mMetal ? mMetal.build() : null,
    glow: mGlow ? mGlow.build() : null,
    ...extra,
  };
}