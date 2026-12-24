// World: terrain, sky, road, vegetation, fortified core and static battlefield props.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { WORLD, PATH_POINTS, TOWER_ORDER } from './config.js';
import {
  resolveTextureResolution, initTextureEngine, createSkyTexture,
  createGroundTextures, createAsphaltTextures, createConcreteTextures, createMetalTextures,
  createGlowTexture, createSparkTexture, createSoftSmokeTexture, createRingTexture, createMuzzleTexture,
  createScorchTexture, fbm2D,
} from './textures.js';
import { Merger, HDR, C, addBox, addCyl, addSphere, addTorus, createMaterials } from './geometry.js';

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeTreeGeometry() {
  const m = new Merger();
  addCyl(m, 0x5b4634, 0.22, 0.42, 3.2, 7, 0, 1.6, 0);
  const tiers = [
    [2.35, 3.4, 3.6, 0x3f5e42], [1.85, 3.0, 5.25, 0x4a6c4a], [1.35, 2.6, 6.75, 0x557851], [0.82, 2.15, 8.1, 0x5e8258],
  ];
  for (const [r, h, y, col] of tiers) addCyl(m, col, 0.02, r, h, 9, 0, y, 0);
  return m.build();
}

function makeRockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 0.72 + fbm2D(x * 1.8 + 3, z * 1.8 + y * 1.3, 3, 21) * 0.62;
    p.setXYZ(i, x * n, y * n * 0.8, z * n);
  }
  g.computeVertexNormals();
  return g;
}

function makeBushGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 0.8 + fbm2D(x * 2 + 5, z * 2 + y, 2, 33) * 0.45;
    p.setXYZ(i, x * n, Math.max(-0.15, y * n * 0.75), z * n);
  }
  g.computeVertexNormals();
  return g;
}

export function createWorld(renderer, options = {}) {
  const scene = new THREE.Scene();
  const anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  const rand = rng(93217);

  // ---------- textures & materials (baked on the GPU: 4K / 2K / 1K depending on GPU class & quality preset) ----------
  const texRes = resolveTextureResolution(renderer, options.quality || 'auto', options.gpuName || '');
  initTextureEngine(renderer, { res: texRes, anisotropy });
  const groundTex = createGroundTextures(anisotropy);
  const asphaltTex = createAsphaltTextures(anisotropy);
  const concreteTex = createConcreteTextures(anisotropy);
  const metalTex = createMetalTextures(anisotropy);
  const noiseNormal = metalTex.normalMap;
  const metalRough = metalTex.roughnessMap;
  const mats = createMaterials({ concrete: concreteTex, noiseNormal, metalRough });
  const env = { mats, anisotropy, groundTex, asphaltTex, concreteTex, noiseNormal, metalRough, texRes };
  env.glowOrange = createGlowTexture('rgba(255,250,235,1)', 'rgba(255,165,70,0.8)', 'rgba(255,110,20,0)', 256);
  env.glowCyan = createGlowTexture('rgba(240,255,255,1)', 'rgba(80,210,255,0.75)', 'rgba(30,120,255,0)', 256);
  env.glowRed = createGlowTexture('rgba(255,240,220,1)', 'rgba(255,80,45,0.75)', 'rgba(200,20,10,0)', 256);
  env.glowViolet = createGlowTexture('rgba(250,240,255,1)', 'rgba(170,110,255,0.75)', 'rgba(80,40,220,0)', 256);
  env.smokeTex = createSoftSmokeTexture(512, 5);
  env.sparkTex = createSparkTexture(128);
  env.ringTex = createRingTexture(512);
  env.muzzleTex = createMuzzleTexture(256);
  env.scorchTex = createScorchTexture(512);

  // ---------- path data ----------
  const curve = new THREE.CatmullRomCurve3(PATH_POINTS.map(p => new THREE.Vector3(p[0], WORLD.pathY, p[1])), false, 'centripetal');
  curve.arcLengthDivisions = 900;
  const pathLength = curve.getLength();
  const COARSE = 240;
  const coarse = [];
  for (let i = 0; i <= COARSE; i++) {
    const u = i / COARSE;
    const p = curve.getPointAt(u), t = curve.getTangentAt(u);
    const tl = Math.hypot(t.x, t.z) || 1;
    coarse.push({ x: p.x, z: p.z, tx: t.x / tl, tz: t.z / tl, nx: t.z / tl, nz: -t.x / tl, u, dist: u * pathLength });
  }
  function pathDistance(x, z) {
    let best = Infinity, bi = 0;
    for (let i = 0; i < coarse.length; i += 2) {
      const dx = x - coarse[i].x, dz = z - coarse[i].z;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; bi = i; }
    }
    // refine with neighbors
    for (let k = Math.max(0, bi - 2); k <= Math.min(coarse.length - 1, bi + 2); k++) {
      const dx = x - coarse[k].x, dz = z - coarse[k].z;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; bi = k; }
    }
    return { dist: Math.sqrt(best), index: bi };
  }

  // ---------- terrain ----------
  function terrainHeight(x, z) {
    const pathD = pathDistance(x, z).dist;
    const e = Math.hypot(x / 51.5, z / 36.5);
    const mountainMask = smoothstep(0.9, 1.62, e);
    const ridge = fbm2D(x * 0.043 + 3.1, z * 0.043 - 2.4, 5, 11, 0.55);
    const ridge2 = fbm2D(x * 0.11 - 1.7, z * 0.11 + 2.2, 3, 17);
    const base = (fbm2D(x * 0.032, z * 0.032, 4, 3) - 0.5) * 1.8 + (fbm2D(x * 0.09, z * 0.09, 3, 7) - 0.5) * 0.5;
    let h = base * 0.42 + mountainMask * (17 + ridge * 31 + (ridge2 - 0.5) * 7) + smoothstep(1.25, 2.25, e) * 9;
    // flatten road corridor
    const pf = 1 - smoothstep(WORLD.pathHalfWidth + 0.6, WORLD.pathHalfWidth + 3.1, pathD);
    const pathH = WORLD.pathY - 0.1 + (fbm2D(x * 0.22, z * 0.22, 2, 5) - 0.5) * 0.045;
    h = h * (1 - pf) + pathH * pf;
    // flatten the core compound
    const dc = Math.hypot(x - WORLD.corePos.x, z - WORLD.corePos.z);
    const cf = 1 - smoothstep(7.5, 13.5, dc);
    h = h * (1 - cf) + 0.42 * cf;
    return h;
  }

  const terrainGeo = new THREE.PlaneGeometry(WORLD.terrainSize, WORLD.terrainSize, WORLD.terrainSegments, WORLD.terrainSegments);
  terrainGeo.rotateX(-Math.PI / 2);
  {
    const pos = terrainGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cValley = new THREE.Color(0xf2f5e4), cMid = new THREE.Color(0xeae4d8), cRock = new THREE.Color(0xc9c0b6), cPeak = new THREE.Color(0xeeeae6);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = terrainHeight(x, z);
      pos.setY(i, h);
      const e = Math.hypot(x / 51.5, z / 36.5);
      const m = smoothstep(0.86, 1.35, e);
      tmp.copy(cValley).lerp(cMid, Math.max(0, Math.min(1, (h + 0.5) / 3.5)));
      tmp.lerp(cRock, m);
      const peak = smoothstep(16, 34, h);
      tmp.lerp(cPeak, peak * 0.85);
      // slope shadowing based on noise
      const shade = 0.86 + fbm2D(x * 0.15, z * 0.15, 3, 45) * 0.26;
      colors[i * 3] = tmp.r * shade; colors[i * 3 + 1] = tmp.g * shade; colors[i * 3 + 2] = tmp.b * shade;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
  }
  // tile the meadow texture 26× across the terrain via UVs (textures stay repeat=1 and are shared with the road shoulders)
  {
    const uv = terrainGeo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 26, uv.getY(i) * 26);
    uv.needsUpdate = true;
  }
  const terrainMat = new THREE.MeshStandardMaterial({
    map: groundTex.map, normalMap: groundTex.normalMap, normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: groundTex.roughnessMap, roughness: 1.0, metalness: 0.0, vertexColors: true,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.matrixAutoUpdate = false;
  terrainMesh.updateMatrix();
  scene.add(terrainMesh);

  // ---------- road & shoulders ----------
  function buildRibbon(halfWidth, yOff, vScale, N, uScale = 1) {
    const positions = new Float32Array((N + 1) * 2 * 3);
    const uvs = new Float32Array((N + 1) * 2 * 2);
    const indices = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const tl = Math.hypot(t.x, t.z) || 1;
      const nx = t.z / tl, nz = -t.x / tl;
      // gentle variable width on shoulders
      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -1 : 1;
        const vi = (i * 2 + s) * 3;
        positions[vi] = p.x + nx * halfWidth * side;
        positions[vi + 1] = WORLD.pathY + yOff;
        positions[vi + 2] = p.z + nz * halfWidth * side;
        const ui = (i * 2 + s) * 2;
        uvs[ui] = s * uScale; uvs[ui + 1] = (u * pathLength) / vScale;
      }
      if (i < N) {
        const a = i * 2, b = a + 1, c = a + 2, d2 = a + 3;
        indices.push(a, c, b, b, c, d2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();
    return g;
  }
  const shoulderGeo = buildRibbon(WORLD.pathHalfWidth + 0.85, 0.035, 5.5, 360, 1.6);
  // shoulder shares the ground textures (UVs carry the 1.6× tiling across the verge) — no duplicated 4K maps
  const shoulderMat = new THREE.MeshStandardMaterial({
    map: groundTex.map, normalMap: groundTex.normalMap, roughnessMap: groundTex.roughnessMap,
    color: 0xe9dfd0, roughness: 1, metalness: 0,
    normalScale: new THREE.Vector2(0.8, 0.8),
  });
  const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = true; shoulderMesh.matrixAutoUpdate = false;
  scene.add(shoulderMesh);

  const roadMat = new THREE.MeshStandardMaterial({
    map: asphaltTex.map, normalMap: asphaltTex.normalMap, normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: asphaltTex.roughnessMap, roughness: 1.0, metalness: 0.04, color: 0xffffff,
  });
  const roadGeo = buildRibbon(WORLD.pathHalfWidth, 0.065, 6.8, 380);
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true; roadMesh.matrixAutoUpdate = false;
  scene.add(roadMesh);

  // concrete edge curbs (instanced)
  const curbPositions = [];
  const spacing = 1.62;
  for (let d = 2; d < pathLength - 2; d += spacing) {
    const u = d / pathLength;
    if (rand() < 0.06) continue;
    const p = curve.getPointAt(u), t = curve.getTangentAt(u);
    const tl = Math.hypot(t.x, t.z) || 1;
    const nx = t.z / tl, nz = -t.x / tl, yaw = Math.atan2(t.x, t.z);
    for (const side of [-1, 1]) {
      if (rand() < 0.05) continue;
      curbPositions.push({ x: p.x + nx * (WORLD.pathHalfWidth + 0.28) * side, z: p.z + nz * (WORLD.pathHalfWidth + 0.28) * side, yaw, t: 1 + (rand() - 0.5) * 0.06 });
    }
  }
  const curbGeo = new THREE.BoxGeometry(0.32, 0.24, 1.42);
  const curbs = new THREE.InstancedMesh(curbGeo, mats.concrete, curbPositions.length);
  {
    const dummy = new THREE.Object3D();
    curbPositions.forEach((c, i) => {
      dummy.position.set(c.x, WORLD.pathY + 0.16, c.z);
      dummy.rotation.set(0, c.yaw, 0);
      dummy.scale.set(1, c.t, 1);
      dummy.updateMatrix();
      curbs.setMatrixAt(i, dummy.matrix);
    });
    curbs.castShadow = true; curbs.receiveShadow = true;
    curbs.instanceMatrix.needsUpdate = true;
    scene.add(curbs);
  }

  // ---------- sky & lighting ----------
  scene.fog = new THREE.Fog(0xb9b2aa, 74, 200);
  const skyTex = createSkyTexture();
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(420, 40, 24), skyMat);
  skyMesh.rotation.y = 0.0;
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  scene.add(skyMesh);

  const hemi = new THREE.HemisphereLight(0xa7c7ff, 0x5c4c3a, 1.28);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd4a4, 3.15);
  sun.position.set(-38, 47, 27);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -48; sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 42; sun.shadow.camera.bottom = -42;
  sun.shadow.camera.near = 2; sun.shadow.camera.far = 145;
  sun.shadow.bias = -0.00035; sun.shadow.normalBias = 0.045;
  sun.shadow.radius = 2.2;
  scene.add(sun); scene.add(sun.target);
  sun.target.position.set(0, 0, 0);
  const fill = new THREE.DirectionalLight(0x86aef0, 0.42);
  fill.position.set(30, 18, -26);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffa866, 0.38);
  rim.position.set(-18, 10, -34);
  scene.add(rim);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.62;
  pmrem.dispose();

  // atmospheric dust motes
  const dustCount = 380;
  const dustGeo = new THREE.BufferGeometry();
  {
    const pos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      pos[i * 3] = (rand() - 0.5) * 115;
      pos[i * 3 + 1] = 0.6 + rand() * 15;
      pos[i * 3 + 2] = (rand() - 0.5) * 70;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  }
  const dustMat = new THREE.PointsMaterial({
    map: env.sparkTex, color: 0xffe0b0, size: 0.22, sizeAttenuation: true, transparent: true, opacity: 0.42,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  // ---------- static props / core ----------
  const propsConcrete = new Merger();
  const propsMetal = new Merger();
  const propsGlow = new Merger();
  const colliders = [];

  // subtle scorched decals on shoulders (merged into one canvas texture-free transparent plane set? skip heavy decals)
  function placeLamp(x, z, yaw) {
    const y = terrainHeight(x, z) + 0.02;
    addCyl(propsMetal, C.gunmetal, 0.13, 0.2, 7.6, 8, x, y + 3.8, z);
    addCyl(propsMetal, C.dark, 0.34, 0.42, 0.45, 8, x, y + 0.22, z);
    // arm pointing along yaw (world direction rotated 90 from tangent)
    const ax = Math.sin(yaw), az = Math.cos(yaw);
    addBox(propsMetal, C.gunmetal, 0.14, 0.14, 2.1, x + ax * 0.85, y + 7.45, z + az * 0.85, 0, yaw, 0, 0.04);
    addBox(propsMetal, C.dark, 0.62, 0.2, 0.86, x + ax * 1.82, y + 7.34, z + az * 1.82, 0, yaw, 0, 0.06);
    addBox(propsGlow, HDR.warmWhite, 0.44, 0.06, 0.62, x + ax * 1.82, y + 7.22, z + az * 1.82, 0, yaw, 0);
    return { x: x + ax * 1.82, y: y + 7.15, z: z + az * 1.82 };
  }
  const lampPositions = [];
  {
    const lampDistances = [18, 36, 55, 76, 98, 120, 140];
    lampDistances.forEach((d, idx) => {
      const u = Math.min(0.96, d / pathLength);
      const p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const tl = Math.hypot(t.x, t.z) || 1;
      const nx = t.z / tl, nz = -t.x / tl;
      const side = idx % 2 === 0 ? 1 : -1;
      const off = 3.55;
      const lx = p.x + nx * off * side, lz = p.z + nz * off * side;
      const yaw = Math.atan2(-nx * side, -nz * side);
      lampPositions.push(placeLamp(lx, lz, yaw));
      colliders.push({ x: lx, z: lz, r: 1.0 });
    });
  }

  // watchtower builder
  function addWatchtower(x, z) {
    const y = terrainHeight(x, z);
    const tx = x, tz = z, ty = y;
    // 4 legs
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      addBox(propsMetal, C.gunmetal, 0.22, 8.2, 0.22, tx + sx * 1.25, ty + 4.1, tz + sz * 1.25, sz * -0.055, 0, sx * 0.055, 0.03);
    }
    for (let lvl = 1; lvl <= 3; lvl++) {
      const yy = ty + lvl * 1.9;
      const sp = 1.45 - lvl * 0.06;
      addBox(propsMetal, C.steel, sp * 2, 0.12, 0.12, tx, yy, tz + sp, 0, 0, 0, 0.02);
      addBox(propsMetal, C.steel, sp * 2, 0.12, 0.12, tx, yy, tz - sp, 0, 0, 0, 0.02);
      addBox(propsMetal, C.steel, 0.12, 0.12, sp * 2, tx + sp, yy, tz, 0, 0, 0, 0.02);
      addBox(propsMetal, C.steel, 0.12, 0.12, sp * 2, tx - sp, yy, tz, 0, 0, 0, 0.02);
    }
    // platform + cabin
    addBox(propsMetal, C.dark, 4.2, 0.26, 4.2, tx, ty + 8.25, tz, 0, 0, 0, 0.06);
    addBox(propsConcrete, C.concrete, 3.4, 2.1, 3.4, tx, ty + 9.35, tz, 0, 0, 0, 0.08);
    addBox(propsMetal, C.oliveDark, 3.7, 0.24, 3.7, tx, ty + 10.52, tz, 0, 0, 0, 0.06);
    addBox(propsMetal, C.dark, 3.5, 0.2, 3.5, tx, ty + 10.75, tz, 0, 0, 0, 0.08);
    // slit window glow
    for (const [ox, oz, w, d] of [[0, 1.72, 2.3, 0.05], [0, -1.72, 2.3, 0.05], [1.72, 0, 0.05, 2.3], [-1.72, 0, 0.05, 2.3]]) {
      addBox(propsGlow, HDR.warmWhite, w, 0.16, d, tx + ox, ty + 9.65, tz + oz);
    }
    addCyl(propsMetal, C.dark, 0.06, 0.09, 2.8, 6, tx, ty + 12.2, tz);
    addSphere(propsGlow, HDR.red, 0.13, tx, ty + 13.65, tz, 1, 1, 1, true);
    addSphere(propsGlow, HDR.red, 0.1, tx + 0.95, ty + 9.55, tz + 1.3, 1, 1, 1, true);
    // sandbag wall around base
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      addBox(propsConcrete, 0xffffff, 1.05, 0.55, 0.55, tx + Math.sin(a) * 2.7, ty + 0.34 + (i % 2) * 0.22, tz + Math.cos(a) * 2.7, 0, a, 0, 0.14);
    }
    colliders.push({ x: tx, z: tz, r: 4.0 });
  }
  addWatchtower(-43.2, 12.0);
  addWatchtower(-44.0, -8.5);
  addWatchtower(43.4, -15.8);

  // communications mast
  {
    const x = -43.5, z = 3.0, y = terrainHeight(x, z);
    addCyl(propsConcrete, C.concrete, 1.3, 1.6, 1.0, 8, x, y + 0.5, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(propsMetal, C.steel, 0.14, 12.5, 0.14, x + sx * 0.52, y + 7.1, z + sz * 0.52, sz * -0.02, 0, sx * 0.02, 0.02);
    for (let lvl = 1; lvl <= 5; lvl++) {
      const yy = y + 1.1 + lvl * 2.1;
      addBox(propsMetal, C.steel, 0.95, 0.09, 0.09, x, yy, z + 0.48, 0, 0, lvl % 2 ? 0.7 : -0.7, 0.01);
      addBox(propsMetal, C.steel, 0.95, 0.09, 0.09, x, yy, z - 0.48, 0, 0, lvl % 2 ? -0.7 : 0.7, 0.01);
    }
    addBox(propsMetal, C.gunmetal, 1.5, 0.18, 1.5, x, y + 12.8, z, 0, 0, 0, 0.05);
    addCyl(propsMetal, C.dark, 0.07, 0.1, 3.4, 6, x, y + 14.5, z);
    addBox(propsMetal, 0xd8d4c8, 1.6, 1.2, 0.24, x, y + 10.4, z + 0.55, -0.2, 0, 0, 0.08);
    addBox(propsMetal, 0xd8d4c8, 0.9, 1.1, 0.2, x - 0.7, y + 8.1, z + 0.2, 0.1, 0.5, 0.1, 0.07);
    addSphere(propsGlow, HDR.red, 0.16, x, y + 16.3, z, 1, 1, 1, true);
    addBox(propsGlow, HDR.cyan, 0.45, 0.06, 0.24, x, y + 12.95, z);
    colliders.push({ x, z, r: 2.6 });
  }

  // fuel depot on the far-left edge
  {
    const x = -43.6, z = 20.2, y = terrainHeight(x, z);
    for (const s of [-1, 1]) {
      addCyl(propsMetal, C.olive, 1.18, 1.18, 4.2, 16, x + s * 1.55, y + 1.65, z, 0, 0, Math.PI / 2);
      addCyl(propsMetal, C.dark, 1.2, 1.2, 0.22, 16, x + s * 1.55 - 1.0, y + 1.65, z, 0, 0, Math.PI / 2);
      addCyl(propsMetal, C.dark, 1.2, 1.2, 0.22, 16, x + s * 1.55 + 1.0, y + 1.65, z, 0, 0, Math.PI / 2);
      addBox(propsMetal, C.yellowPaint, 0.45, 0.65, 0.1, x + s * 1.55, y + 2.55, z + 1.25, -0.2, 0, 0, 0.03);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) addBox(propsConcrete, 0xffffff, 0.5, 0.95, 0.9, x + sx * 2.7, y + 0.15, z + sz * 0.6, 0, 0, 0, 0.06);
    colliders.push({ x, z, r: 4.4 });
  }

  // HESCO barriers and supply crates framing the buildable valley (inside corners far from path)
  const extras = [
    [-35.5, 17.6, 0.3, 'barrier'], [-33.4, 18.4, 0.15, 'crate'], [34.5, -18.8, -0.25, 'barrier'],
    [35.9, -17.2, 0.5, 'crate'], [13.2, 19.6, 0.1, 'barrier'], [15.0, 19.9, 0.05, 'barrier'],
    [-19.0, -20.4, 0.25, 'barrier'], [-16.7, -20.7, 0.2, 'crate'], [21.0, 17.9, -0.2, 'crate'],
    [-12.5, 14.0, 0.45, 'barrier'], [37.8, -8.5, 0.2, 'barrier'],
  ];
  for (const [x, z, yaw, kind] of extras) {
    const y = terrainHeight(x, z);
    if (kind === 'barrier') {
      addBox(propsConcrete, 0xe4dfd2, 2.3, 1.15, 1.15, x, y + 0.58, z, 0, yaw, 0, 0.1);
      addBox(propsMetal, C.gunmetal, 2.36, 0.12, 1.2, x, y + 1.1, z, 0, yaw, 0, 0.04);
      colliders.push({ x, z, r: 1.9 });
    } else {
      addBox(propsMetal, C.oliveDark, 1.45, 1.0, 1.15, x, y + 0.5, z, 0, yaw, 0, 0.07);
      addBox(propsMetal, C.olive, 1.48, 0.12, 1.18, x, y + 0.84, z, 0, yaw, 0, 0.03);
      addBox(propsMetal, C.gunmetal, 1.3, 0.82, 0.2, x + 0.95, y + 0.42, z + 0.26, 0, yaw + 0.3, 0, 0.05);
      colliders.push({ x, z, r: 1.55 });
    }
  }
  // concrete jersey barriers beside entrance road
  {
    const entranceSamples = [0.015, 0.032, 0.05, 0.074];
    entranceSamples.forEach((u, i) => {
      const p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const tl = Math.hypot(t.x, t.z) || 1; const nx = t.z / tl, nz = -t.x / tl;
      const side = i % 2 === 0 ? 1 : -1;
      const x = p.x + nx * 3.65 * side, z = p.z + nz * 3.65 * side;
      addBox(propsConcrete, 0xdcd7cb, 2.2, 0.85, 0.7, x, terrainHeight(x, z) + 0.42, z, 0, Math.atan2(t.x, t.z), 0, 0.09);
      addBox(propsMetal, C.yellowPaint, 2.22, 0.16, 0.72, x, terrainHeight(x, z) + 0.74, z, 0, Math.atan2(t.x, t.z), 0, 0.03);
      colliders.push({ x, z, r: 1.5 });
    });
  }

  const propsConcreteGeo = propsConcrete.build();
  const propsMetalGeo = propsMetal.build();
  const propsGlowGeo = propsGlow.build();
  const propsConcreteMesh = new THREE.Mesh(propsConcreteGeo, mats.concreteVC);
  propsConcreteMesh.castShadow = true; propsConcreteMesh.receiveShadow = true; propsConcreteMesh.matrixAutoUpdate = false;
  scene.add(propsConcreteMesh);
  const propsMetalMesh = new THREE.Mesh(propsMetalGeo, mats.metalVC);
  propsMetalMesh.castShadow = true; propsMetalMesh.receiveShadow = true; propsMetalMesh.matrixAutoUpdate = false;
  scene.add(propsMetalMesh);
  const propsGlowMesh = new THREE.Mesh(propsGlowGeo, mats.glowVC);
  propsGlowMesh.matrixAutoUpdate = false;
  scene.add(propsGlowMesh);

  // warm lamp glow sprites
  for (const lp of lampPositions) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({
      map: env.glowOrange, color: 0xffd7a0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8, fog: false,
    }));
    s.position.set(lp.x, lp.y, lp.z);
    s.scale.setScalar(4.0);
    scene.add(s);
  }

  // ---------- COMMAND CORE ----------
  const coreGroup = new THREE.Group();
  coreGroup.position.set(WORLD.corePos.x, 0.42, WORLD.corePos.z);
  const coreConc = new Merger(), coreMetal = new Merger(), coreGlow = new Merger();
  // octagonal foundation + stepped tiers
  addBox(coreConc, C.concrete, 8.6, 1.35, 8.4, 0, 0.67, 0, 0, 0, 0, 0.28);
  addBox(coreConc, 0xf6f1e6, 7.4, 1.1, 7.2, 0, 1.75, 0, 0, 0, 0, 0.22);
  addBox(coreMetal, C.dark, 6.7, 0.38, 6.5, 0, 2.42, 0, 0, 0, 0, 0.12);
  // main armored block
  addBox(coreConc, 0xdedacf, 5.9, 2.25, 5.7, 0, 3.6, 0, 0, 0, 0, 0.26);
  addBox(coreMetal, C.oliveDark, 6.35, 0.42, 6.15, 0, 4.72, 0, 0, 0, 0, 0.14);
  addBox(coreMetal, C.gunmetal, 4.9, 0.42, 4.7, 0, 5.1, 0, 0, 0, 0, 0.16);
  // corner buttresses
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    addBox(coreConc, 0xe8e2d5, 1.4, 2.5, 1.4, sx * 3.2, 2.15, sz * 3.1, 0, sx * sz * 0.12, 0, 0.16);
    addBox(coreMetal, C.oliveDark, 1.55, 0.3, 1.55, sx * 3.2, 3.42, sz * 3.1, 0, sx * sz * 0.12, 0, 0.08);
    addBox(coreMetal, C.steel, 0.55, 2.3, 0.22, sx * 2.5, 3.35, sz * 2.92, 0, 0, sx * sz * -0.2, 0.05);
  }
  // blast door facing west (-X) toward incoming road
  addBox(coreMetal, C.gunmetal, 0.34, 2.55, 2.55, -3.02, 2.2, 0, 0, 0, 0, 0.08);
  addBox(coreGlow, HDR.amber, 0.07, 0.18, 2.2, -3.2, 3.25, 0);
  addBox(coreMetal, C.yellowPaint, 0.1, 2.3, 0.24, -3.21, 2.1, 1.02);
  addBox(coreMetal, C.yellowPaint, 0.1, 2.3, 0.24, -3.21, 2.1, -1.02);
  // glowing reactor windows around upper tier
  for (const [x, z, w, d] of [[0, 2.88, 2.6, 0.08], [0, -2.88, 2.6, 0.08], [2.98, 0, 0.08, 2.6], [-2.98, 0, 0.08, 2.6]]) {
    addBox(coreGlow, HDR.cyan, w, 0.26, d, x, 3.95, z);
    addBox(coreMetal, C.steel, w + 0.3, 0.14, d + 0.16, x, 4.18, z, 0, 0, 0, 0.03);
  }
  // roof defense turrets (static)
  for (const [x, z, yaw] of [[-1.8, 1.5, -2.35], [1.8, -1.4, 0.85]]) {
    addCyl(coreMetal, C.dark, 0.5, 0.62, 0.26, 12, x, 5.42, z);
    addBox(coreMetal, C.oliveDark, 0.78, 0.5, 0.95, x, 5.78, z, 0, yaw, 0, 0.12);
    const dx = Math.sin(yaw) * 1.05, dz = Math.cos(yaw) * 1.05;
    addCyl(coreMetal, C.darkest, 0.07, 0.09, 1.45, 8, x + dx, 5.78, z + dz, Math.PI / 2, yaw, 0);
  }
  // antenna mast + beacon
  addCyl(coreMetal, C.steel, 0.1, 0.16, 4.6, 8, 1.0, 7.2, -1.1);
  addBox(coreMetal, C.gunmetal, 0.08, 0.08, 2.2, 1.0, 8.45, -1.1, 0, 0.4, Math.PI / 2);
  addBox(coreMetal, C.gunmetal, 0.08, 0.08, 1.4, 1.0, 7.65, -1.1, 0, -0.5, Math.PI / 2);
  addSphere(coreGlow, HDR.red, 0.17, 1.0, 9.55, -1.1, 1, 1, 1, true);
  // radar pedestal (dish itself is a separate rotating mesh)
  addCyl(coreMetal, C.steel, 0.34, 0.5, 1.55, 10, -1.35, 6.08, 0.75);
  addCyl(coreMetal, C.dark, 0.55, 0.62, 0.26, 12, -1.35, 6.94, 0.75);
  // roof sandbags / vents
  for (let i = 0; i < 5; i++) addBox(coreMetal, C.dark, 1.1, 0.35, 0.7, -2.0 + i * 1.0, 5.46, 2.0, 0, 0.02, 0, 0.06);
  // entrance blast barriers + hazard lights
  addBox(coreConc, C.concrete, 1.1, 1.05, 3.4, -4.8, 0.6, 0.0, 0, 0, 0, 0.14);
  for (const s of [-1, 1]) addBox(coreConc, C.concrete, 1.1, 1.05, 1.8, -4.75, 0.6, s * 3.05, 0, s * 0.45, 0, 0.14);
  for (const s of [-1, 0, 1]) addSphere(coreGlow, HDR.amber, 0.11, -3.28, 3.55, s * 1.65, 1, 1, 1, true);

  const coreConcMesh = new THREE.Mesh(coreConc.build(), mats.concreteVC);
  coreConcMesh.castShadow = true; coreConcMesh.receiveShadow = true; coreGroup.add(coreConcMesh);
  const coreMetalMesh = new THREE.Mesh(coreMetal.build(), mats.metalVC);
  coreMetalMesh.castShadow = true; coreMetalMesh.receiveShadow = true; coreGroup.add(coreMetalMesh);
  const coreGlowMesh = new THREE.Mesh(coreGlow.build(), mats.glowVC);
  coreGroup.add(coreGlowMesh);

  // rotating radar dish
  const radarM = new Merger(), radarG = new Merger();
  addBox(radarM, C.gunmetal, 0.55, 0.55, 0.9, 0, 0.4, 0.1, 0, 0, 0, 0.08);
  addCyl(radarM, 0xdcd9cf, 2.1, 1.35, 0.42, 18, 0, 1.22, 0.88, -0.35, 0, 0);
  addCyl(radarM, C.dark, 0.09, 0.09, 0.85, 8, 0, 1.38, 1.15, -0.35 + Math.PI / 2, 0, 0);
  addBox(radarG, HDR.cyan, 0.16, 0.08, 0.06, 0, 1.38, 1.52);
  const radar = new THREE.Mesh(radarM.build(), mats.metalVC);
  const radarGlow = new THREE.Mesh(radarG.build(), mats.glowVC);
  radar.add(radarGlow);
  radar.position.set(-1.35, 7.02, 0.75);
  radar.castShadow = true;
  coreGroup.add(radar);

  // core status glow ring (pulses when hit; color shifts with health via material color)
  const coreRingMat = new THREE.MeshBasicMaterial({ color: 0x69e6ff, transparent: true, opacity: 0.8, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false });
  const coreRing = new THREE.Mesh(new THREE.TorusGeometry(3.35, 0.055, 6, 64), coreRingMat);
  coreRing.rotation.x = Math.PI / 2;
  coreRing.position.y = 5.36;
  coreGroup.add(coreRing);

  const coreLight = new THREE.PointLight(0x64dcff, 26, 26, 2);
  coreLight.position.set(-3.6, 3.3, 0);
  coreGroup.add(coreLight);
  const coreBeaconLight = new THREE.PointLight(0xff3b25, 20, 22, 2);
  coreBeaconLight.position.set(1.0, 9.4, -1.1);
  coreGroup.add(coreBeaconLight);
  scene.add(coreGroup);
  colliders.push({ x: WORLD.corePos.x, z: WORLD.corePos.z, r: 6.2 });

  // ---------- vegetation ----------
  const treeGeo = makeTreeGeometry();
  const foliageMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0, color: 0xffffff });
  const treePos = [];
  let guard = 0;
  while (treePos.length < 330 && guard++ < 8000) {
    const x = (rand() - 0.5) * 150, z = -72 + rand() * 104; // mostly north & flanks, sparing south foreground
    const e = Math.hypot(x / 51.5, z / 36.5);
    const inBuild = x > -38.8 && x < 38.8 && z > -22.5 && z < 22.0;
    const nearCore = Math.hypot(x - WORLD.corePos.x, z - WORLD.corePos.z) < 13;
    const nearPath = pathDistance(x, z).dist < 5.8;
    if (inBuild || nearCore || nearPath) continue;
    if (z > 22.5 && rand() < 0.8) continue;
    if (e < 0.82 || e > 1.75) continue;
    if (x < -38 && z > 8 && z < 24 && Math.abs(z - 12) < 4) continue; // keep watchtower clear
    treePos.push({ x, z, s: 0.68 + rand() * 0.72, yaw: rand() * Math.PI * 2, tint: 0.82 + rand() * 0.28, hue: rand() });
  }
  const trees = new THREE.InstancedMesh(treeGeo, foliageMat, treePos.length);
  {
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    treePos.forEach((t, i) => {
      dummy.position.set(t.x, terrainHeight(t.x, t.z) - 0.15, t.z);
      dummy.rotation.set((rand() - 0.5) * 0.06, t.yaw, (rand() - 0.5) * 0.06);
      dummy.scale.set(t.s * (0.85 + t.hue * 0.25), t.s, t.s * (0.85 + (1 - t.hue) * 0.25));
      dummy.updateMatrix();
      trees.setMatrixAt(i, dummy.matrix);
      col.setRGB(t.tint * (0.92 + t.hue * 0.14), t.tint, t.tint * (0.9 + (1 - t.hue) * 0.14));
      trees.setColorAt(i, col);
    });
    trees.castShadow = true; trees.receiveShadow = false;
    trees.instanceMatrix.needsUpdate = true; if (trees.instanceColor) trees.instanceColor.needsUpdate = true;
    trees.frustumCulled = false;
    scene.add(trees);
  }

  const rockGeo = makeRockGeometry();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0.02, flatShading: true, map: concreteTex.map, normalMap: concreteTex.normalMap, roughnessMap: concreteTex.roughnessMap });
  const rockData = [];
  guard = 0;
  while (rockData.length < 125 && guard++ < 5000) {
    const x = (rand() - 0.5) * 150, z = -68 + rand() * 104;
    const e = Math.hypot(x / 51.5, z / 36.5);
    if (e < 0.9 || e > 1.68) continue;
    if (x > -39.5 && x < 39.5 && z > -23 && z < 22.5) continue;
    if (pathDistance(x, z).dist < 4.8) continue;
    if (Math.hypot(x - WORLD.corePos.x, z - WORLD.corePos.z) < 14) continue;
    const s = 0.45 + Math.pow(rand(), 2.2) * 4.2;
    rockData.push({ x, z, s, yaw: rand() * Math.PI * 2, sy: 0.55 + rand() * 0.55, shade: 0.52 + rand() * 0.28 });
  }
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, rockData.length);
  {
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    rockData.forEach((r, i) => {
      dummy.position.set(r.x, terrainHeight(r.x, r.z) + r.s * 0.24, r.z);
      dummy.rotation.set((rand() - 0.5) * 0.4, r.yaw, (rand() - 0.5) * 0.4);
      dummy.scale.set(r.s * (0.8 + rand() * 0.5), r.s * r.sy, r.s * (0.8 + rand() * 0.5));
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
      col.setRGB(r.shade * 1.08, r.shade, r.shade * 0.92);
      rocks.setColorAt(i, col);
    });
    rocks.castShadow = true; rocks.receiveShadow = true;
    rocks.instanceMatrix.needsUpdate = true; if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.frustumCulled = false;
    scene.add(rocks);
  }

  // low bushes around the valley fringe
  const bushGeo = makeBushGeometry();
  const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0, flatShading: true });
  const bushData = [];
  guard = 0;
  while (bushData.length < 150 && guard++ < 5000) {
    const x = (rand() - 0.5) * 100, z = -46 + rand() * 76;
    const inBuild = x > -38.6 && x < 38.6 && z > -22.2 && z < 21.8;
    if (inBuild) continue;
    if (pathDistance(x, z).dist < 5.0) continue;
    if (Math.hypot(x - WORLD.corePos.x, z - WORLD.corePos.z) < 12.5) continue;
    bushData.push({ x, z, s: 0.45 + rand() * 0.95, yaw: rand() * 6.28, g: 0.65 + rand() * 0.5 });
  }
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushData.length);
  {
    const dummy = new THREE.Object3D(), col = new THREE.Color();
    bushData.forEach((b, i) => {
      dummy.position.set(b.x, terrainHeight(b.x, b.z) + b.s * 0.35, b.z);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.set(b.s * 1.4, b.s * 0.8, b.s * 1.1);
      dummy.updateMatrix();
      bushes.setMatrixAt(i, dummy.matrix);
      col.setRGB(0.27 * b.g, 0.36 * b.g, 0.21 * b.g);
      bushes.setColorAt(i, col);
    });
    bushes.receiveShadow = true;
    bushes.instanceMatrix.needsUpdate = true; if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
    bushes.frustumCulled = false;
    scene.add(bushes);
  }

  // ---------- API ----------
  function getPathSample(u) {
    const uu = Math.max(0, Math.min(1, u));
    const p = curve.getPointAt(uu), t = curve.getTangentAt(uu);
    const tl = Math.hypot(t.x, t.z) || 1;
    return { x: p.x, y: WORLD.pathY, z: p.z, tx: t.x / tl, tz: t.z / tl, nx: t.z / tl, nz: -t.x / tl, u: uu };
  }
  const flyingStart = new THREE.Vector3(coarse[0].x, 0, coarse[0].z);
  const coreTarget = new THREE.Vector3(WORLD.corePos.x - 1.5, 3.4, WORLD.corePos.z);

  function canBuildAt(x, z, clearance = WORLD.pathClearance, ignoreTower = null) {
    const b = WORLD.buildBounds;
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) return false;
    if (pathDistance(x, z).dist < clearance) return false;
    if (Math.hypot(x - WORLD.corePos.x, z - WORLD.corePos.z) < 9.4) return false;
    for (const c of colliders) {
      const rr = c.r + 1.55;
      if ((x - c.x) ** 2 + (z - c.z) ** 2 < rr * rr) return false;
    }
    return true;
  }

  let beaconPulse = 0;
  function update(dt, elapsed) {
    radar.rotation.y += dt * 0.45;
    beaconPulse += dt;
    const pulse = 0.72 + 0.28 * Math.sin(beaconPulse * 4.2);
    coreRing.scale.setScalar(1 + 0.015 * Math.sin(beaconPulse * 2.2));
    coreRingMat.opacity = 0.62 + 0.22 * Math.sin(beaconPulse * 2.2);
    coreBeaconLight.intensity = 12 + 14 * pulse;
    dust.rotation.y = Math.sin(elapsed * 0.03) * 0.045;
    dust.position.y = Math.sin(elapsed * 0.22) * 0.35;
    dust.position.x = Math.sin(elapsed * 0.05) * 2.0;
  }

  return {
    scene, curve, pathLength, coarse, env, mats, sun, hemi, fill, rim, groundTex, asphaltTex, concreteTex, noiseNormal, texRes,
    terrainMesh, roadMesh, coreGroup, coreRingMat, coreLight, colliders, centerTarget: new THREE.Vector3(0.5, 0.8, 0.6),
    pathDistance, terrainHeight, getPathSample, canBuildAt, update, flyingStart, coreTarget,
    skyMesh, dust,
  };
}