// Tower 3D model templates: built once per (type, level) as merged vertex-coloured geometry.
import {
  Merger, HDR, C, addBox, addCyl, addSphere, addTorus, templateFromMerge,
} from './geometry.js';

function buildCommonBase() {
  const conc = new Merger();
  const metal = new Merger();
  addCyl(conc, C.concrete, 2.15, 2.42, 0.52, 8, 0, 0.22, 0);
  addCyl(conc, 0xffffff, 1.92, 1.98, 0.14, 8, 0, 0.55, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    addBox(conc, 0xeeeae0, 0.75, 0.34, 0.55, Math.cos(a) * 1.95, 0.3, Math.sin(a) * 1.95, 0, -a + Math.PI / 2, 0, 0.05);
  }
  addCyl(metal, C.dark, 1.62, 1.72, 0.18, 16, 0, 0.66, 0);
  addCyl(metal, C.steel, 1.25, 1.32, 0.12, 16, 0, 0.78, 0);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const isYellow = i % 4 === 0 || i % 4 === 1;
    addBox(metal, isYellow ? C.yellowPaint : C.darkest, 0.52, 0.12, 0.2, Math.sin(a) * 1.78, 0.65, Math.cos(a) * 1.78, 0, a, 0);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    addBox(metal, C.gunmetal, 0.5, 0.24, 0.86, Math.cos(a) * 2.05, 0.58, Math.sin(a) * 2.05, 0, -a + Math.PI / 2, 0, 0.05);
    addCyl(metal, 0x1a1c20, 0.16, 0.2, 0.2, 8, Math.cos(a) * 2.05, 0.74, Math.sin(a) * 2.05);
  }
  return { concreteGeo: conc.build(), metalGeo: metal.build() };
}

function buildBaseAccent(type) {
  const map = { vulcan: 'orange', mortar: 'amber', railgun: 'blue', missile: 'red', tesla: 'violet', cryo: 'frost', flame: 'orange', emp: 'green', laser: 'magenta' };
  const g = new Merger();
  addTorus(g, HDR[map[type]], 1.58, 0.035, 0, 0.77, 0, Math.PI / 2, 0, 0, 6, 40);
  const cnt = type === 'tesla' || type === 'emp' ? 8 : 4;
  const key = map[type];
  for (let i = 0; i < cnt; i++) {
    const a = i / cnt * Math.PI * 2 + (type === 'tesla' ? 0 : Math.PI / 4);
    addBox(g, HDR[key], 0.08, 0.04, 0.3, Math.sin(a) * 1.38, 0.85, Math.cos(a) * 1.38, 0, a, 0);
  }
  return g.build();
}

// ---------- VULCAN ----------
function buildVulcan(level) {
  const head = new Merger(), glow = new Merger(), barrel = new Merger();
  addCyl(head, C.dark, 0.72, 0.86, 0.34, 16, 0, -0.02, 0);
  addCyl(head, C.gunmetal, 0.6, 0.72, 0.2, 16, 0, 0.2, 0);
  addBox(head, C.steel, 1.56, 0.72, 1.42, 0, 0.3, -0.18, 0, 0, 0, 0.16);
  addBox(head, C.gunmetal, 1.22, 0.6, 0.62, 0, 0.26, 0.5, 0, 0, 0, 0.12);
  addBox(head, C.dark, 1.7, 0.14, 0.85, 0, 0.03, -0.2, 0, 0, 0, 0.05);
  for (const s of [-1, 1]) {
    addBox(head, C.orangePaint, 0.1, 0.46, 0.92, s * 0.81, 0.34, -0.22, 0, 0, 0, 0.035);
    addBox(head, C.oliveDark, 0.46, 0.36, 0.62, s * 0.92, 0.24, 0.38, 0, 0, 0, 0.06);
    addCyl(head, C.gunmetal, 0.09, 0.09, 0.4, 8, s * 0.72, 0.7, -0.38, 0, 0, Math.PI / 2);
    addBox(head, C.steelLight, 0.06, 0.28, 0.06, s * 0.48, 0.76, -0.42, 0.35, 0, 0);
  }
  addCyl(head, C.oliveDark, 0.42, 0.42, 0.95, 16, 0, 0.44, -0.92, 0, 0, Math.PI / 2);
  addCyl(head, C.yellowPaint, 0.435, 0.435, 0.12, 16, 0.28, 0.44, -0.92, 0, 0, Math.PI / 2);
  addCyl(head, C.yellowPaint, 0.435, 0.435, 0.12, 16, -0.28, 0.44, -0.92, 0, 0, Math.PI / 2);
  addBox(head, C.darkest, 0.42, 0.3, 0.34, 0.46, 0.78, 0.05, 0, 0, 0, 0.05);
  addBox(glow, HDR.cyan, 0.2, 0.09, 0.03, 0.46, 0.79, 0.225);
  addBox(glow, HDR.orange, 0.72, 0.045, 0.04, 0, 0.5, 0.82);
  if (level >= 2) {
    addBox(head, C.steelLight, 1.38, 0.28, 0.22, 0, 0.56, 0.7, -0.35, 0, 0, 0.06);
    addBox(head, C.dark, 0.08, 0.55, 0.08, -0.48, 0.92, -0.38);
    addBox(head, C.steelLight, 0.42, 0.28, 0.34, -0.48, 1.2, -0.3, 0.25, 0.3, 0);
    addBox(glow, HDR.cyan, 0.22, 0.1, 0.04, -0.48, 1.2, -0.11);
    addBox(head, C.orangePaint, 1.04, 0.38, 0.2, 0, 0.36, -0.92, 0, 0, 0, 0.05);
  }
  if (level >= 3) {
    for (const s of [-1, 1]) {
      addBox(head, C.dark, 0.34, 0.34, 0.72, s * 0.9, 0.68, 0.12, 0, 0, 0, 0.07);
      addCyl(head, 0x191b1f, 0.09, 0.09, 0.05, 10, s * 0.9, 0.68, 0.5, Math.PI / 2, 0, 0);
      addSphere(head, C.redPaint, 0.09, s * 0.9, 0.68, 0.51, 1, 1, 0.5, true);
    }
    addBox(head, C.yellowPaint, 1.0, 0.06, 0.9, 0, 0.68, 0.16, 0, 0, 0, 0.02);
    addBox(glow, HDR.orange, 0.86, 0.05, 0.04, 0, 0.36, -0.18);
  }
  const len = level === 1 ? 2.0 : level === 2 ? 2.2 : 2.42;
  addCyl(barrel, C.gunmetal, 0.35, 0.35, 0.34, 12, 0, 0, 0.15, Math.PI / 2, 0, 0);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const bx = Math.cos(a) * 0.185, by = Math.sin(a) * 0.185;
    addCyl(barrel, C.darkest, 0.062, 0.07, len, 8, bx, by, len / 2, Math.PI / 2, 0, 0);
    addCyl(barrel, C.gunmetal, 0.086, 0.086, 0.22, 8, bx, by, len - 0.14, Math.PI / 2, 0, 0);
  }
  addCyl(barrel, C.steel, 0.115, 0.115, len + 0.12, 10, 0, 0, len / 2 + 0.02, Math.PI / 2, 0, 0);
  addCyl(barrel, C.steelLight, 0.31, 0.31, 0.12, 12, 0, 0, len * 0.42, Math.PI / 2, 0, 0);
  addCyl(barrel, C.steelLight, 0.3, 0.3, 0.12, 12, 0, 0, len * 0.8, Math.PI / 2, 0, 0);
  if (level >= 2) addBox(barrel, C.orangePaint, 0.52, 0.12, 0.42, 0, 0.39, len * 0.58, 0, 0, 0, 0.04);
  return templateFromMerge(head, glow, { barrelMetal: barrel.build(), barrelLength: len });
}

// ---------- MORTAR ----------
function buildMortar(level) {
  const head = new Merger(), glow = new Merger(), tube = new Merger();
  addCyl(head, C.dark, 0.9, 1.05, 0.36, 16, 0, 0.0, 0);
  addCyl(head, C.gunmetal, 0.76, 0.84, 0.24, 16, 0, 0.26, 0);
  for (const s of [-1, 1]) {
    addBox(head, C.oliveDark, 0.3, 0.78, 1.25, s * 0.86, 0.52, 0.05, 0, 0, 0, 0.07);
    addBox(head, C.yellowPaint, 0.32, 0.16, 0.52, s * 0.86, 0.76, 0.16, 0, 0, 0, 0.035);
    addCyl(head, C.steel, 0.14, 0.14, 0.34, 10, s * 1.02, 0.36, 0.0, 0, 0, Math.PI / 2);
    addBox(head, C.dark, 0.28, 0.3, 0.7, s * 0.94, 0.13, -0.68, 0, 0, 0, 0.04);
  }
  addBox(head, C.olive, 1.36, 0.54, 0.46, 0, 0.38, -0.76, 0, 0, 0, 0.08);
  addBox(head, C.yellowPaint, 1.38, 0.1, 0.48, 0, 0.52, -0.76, 0, 0, 0, 0.02);
  for (let i = 0; i < 3; i++) {
    const sx = -0.38 + i * 0.38;
    addCyl(head, C.steelLight, 0.09, 0.09, 0.52, 8, sx, 0.86, -0.76, 0.15, 0, 0);
    addCyl(head, C.steel, 0.06, 0.09, 0.22, 8, sx, 1.18, -0.66, 0.15, 0, 0);
    addCyl(head, C.orangePaint, 0.095, 0.095, 0.07, 8, sx, 0.76, -0.79, 0.15, 0, 0);
  }
  addBox(head, C.olive, 1.36, 0.52, 0.16, 0, 0.66, 0.56, -0.28, 0, 0, 0.05);
  addBox(glow, HDR.amber, 0.34, 0.05, 0.04, 0, 0.73, 0.7);
  const L = level === 1 ? 2.15 : level === 2 ? 2.45 : 2.75;
  addCyl(tube, C.gunmetal, 0.31, 0.38, L, 16, 0, 0, L / 2 - 0.3, Math.PI / 2, 0, 0);
  addCyl(tube, C.steel, 0.43, 0.43, 0.34, 16, 0, 0, L / 2 - 0.12, Math.PI / 2, 0, 0);
  addCyl(tube, C.darkest, 0.28, 0.31, 0.26, 16, 0, 0, L / 2 + 0.15, Math.PI / 2, 0, 0);
  addSphere(tube, C.steel, 0.43, 0, 0, -0.32, 0.95, 0.95, 1);
  addCyl(tube, C.yellowPaint, 0.36, 0.36, 0.09, 16, 0, 0, L * 0.22, Math.PI / 2, 0, 0);
  for (const s of [-1, 1]) {
    addCyl(tube, C.steelLight, 0.085, 0.085, L * 0.55, 10, s * 0.3, -0.34, L * 0.3, Math.PI / 2, 0, 0);
    addCyl(tube, C.dark, 0.12, 0.12, 0.28, 10, s * 0.3, -0.34, L * 0.58, Math.PI / 2, 0, 0);
    addBox(tube, C.steel, 0.1, 0.3, 0.12, s * 0.3, -0.14, L * 0.58, 0, 0, 0, 0.03);
  }
  if (level >= 2) {
    addBox(tube, C.oliveDark, 0.7, 0.2, 0.9, 0, 0.36, 0.45, 0, 0, 0, 0.06);
    addBox(tube, C.yellowPaint, 0.74, 0.07, 0.26, 0, 0.47, 0.62, 0, 0, 0, 0.02);
    addBox(head, C.steel, 0.32, 0.56, 0.38, 0.72, 1.0, -0.3, 0, 0, 0, 0.06);
    addBox(glow, HDR.amber, 0.16, 0.1, 0.04, 0.72, 1.06, -0.1);
  }
  if (level >= 3) {
    addBox(tube, C.steelLight, 0.82, 0.26, 1.25, 0, 0.38, 0.95, 0, 0, 0, 0.07);
    addBox(tube, C.dark, 0.88, 0.13, 0.3, 0, 0.38, 1.5, 0, 0, 0, 0.04);
    addCyl(tube, C.steelLight, 0.2, 0.2, 0.5, 12, 0, 0.46, L / 2 - 0.45, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) addBox(tube, C.yellowPaint, 0.12, 0.5, 0.16, s * 0.7, 0.55, 0.15, 0, 0, 0, 0.03);
    addBox(head, C.steelLight, 1.2, 0.2, 0.7, 0, 0.86, -0.62, 0, 0, 0, 0.04);
  }
  return templateFromMerge(head, glow, { barrelMetal: tube.build(), barrelLength: L, mortar: true });
}

// ---------- RAILGUN ----------
function buildRailgun(level) {
  const head = new Merger(), glow = new Merger(), rails = new Merger();
  addCyl(head, C.dark, 0.9, 1.0, 0.34, 16, 0, -0.02, 0);
  addCyl(head, C.gunmetal, 0.76, 0.86, 0.2, 16, 0, 0.22, 0);
  addBox(head, C.steel, 1.46, 0.68, 1.72, 0, 0.32, -0.3, 0, 0, 0, 0.13);
  addBox(head, C.gunmetal, 1.2, 0.46, 0.82, 0, 0.42, 0.56, 0, 0, 0, 0.1);
  for (const s of [-1, 1]) {
    addBox(head, C.steelLight, 0.12, 0.48, 1.3, s * 0.76, 0.36, -0.28, 0, 0, 0, 0.04);
    addBox(head, C.dark, 0.04, 0.34, 0.82, s * 0.84, 0.37, -0.3, 0, 0, 0, 0.01);
    for (let k = 0; k < 4; k++) addBox(head, C.steelLight, 0.07, 0.33, 0.06, s * 0.87, 0.37, -0.62 + k * 0.22);
    addBox(glow, HDR.blue, 0.04, 0.06, 0.7, s * 0.89, 0.57, -0.3);
  }
  addBox(head, C.oliveDark, 1.32, 0.86, 0.56, 0, 0.38, -1.04, 0, 0, 0, 0.1);
  addCyl(head, C.copper, 0.16, 0.16, 0.94, 12, -0.4, 0.52, -1.06, 0, 0, Math.PI / 2);
  addCyl(head, C.copper, 0.16, 0.16, 0.94, 12, 0.4, 0.52, -1.06, 0, 0, Math.PI / 2);
  addBox(glow, HDR.blue, 0.64, 0.06, 0.04, 0, 0.8, -1.33);
  addBox(glow, HDR.blue, 0.06, 0.35, 0.04, 0, 0.42, -1.33);
  addBox(head, C.dark, 0.44, 0.3, 0.42, -0.4, 0.8, 0.02, 0, 0, 0, 0.05);
  addBox(glow, HDR.cyan, 0.2, 0.07, 0.03, -0.4, 0.82, 0.24);
  addBox(head, C.oliveDark, 1.22, 0.22, 0.32, 0.02, 0.65, -0.82, 0, 0, 0, 0.05);
  const RL = level === 1 ? 3.6 : level === 2 ? 3.95 : 4.35;
  addBox(rails, C.dark, 1.02, 0.68, 0.9, 0, 0, -0.15, 0, 0, 0, 0.09);
  addBox(rails, C.steel, 0.86, 0.55, 0.28, 0, 0, 0.28, 0, 0, 0, 0.06);
  for (const s of [-1, 1]) {
    addBox(rails, C.gunmetal, 0.23, 0.38, RL, s * 0.27, 0.04, RL / 2, 0, 0, 0, 0.045);
    addBox(rails, C.steelLight, 0.27, 0.1, RL * 0.86, s * 0.27, 0.25, RL / 2 - 0.1, 0, 0, 0, 0.025);
    addBox(rails, C.darkest, 0.08, 0.12, RL * 0.9, s * 0.38, 0.04, RL / 2, 0, 0, 0, 0.02);
    for (let k = 0; k < 5; k++) addBox(rails, C.steelLight, 0.08, 0.28, 0.14, s * 0.46, 0.06, 1.0 + k * (RL - 1.4) / 4, 0, 0, 0, 0.025);
  }
  addBox(glow, HDR.blue, 0.11, 0.11, RL - 0.45, 0, 0.07, RL / 2, 0, 0, 0, 0.02);
  const rings = level === 1 ? 3 : level === 2 ? 4 : 5;
  for (let k = 0; k < rings; k++) {
    const z = 0.65 + k * (RL - 0.95) / (rings - 1);
    addBox(rails, C.steel, 0.95, 0.56, 0.16, 0, 0.04, z, 0, 0, 0, 0.05);
    addBox(glow, HDR.blue, 0.62, 0.05, 0.19, 0, 0.34, z);
  }
  addBox(rails, C.steel, 1.06, 0.5, 0.28, 0, 0.04, RL - 0.02, 0, 0, 0, 0.06);
  for (const s of [-1, 1]) addBox(rails, C.steelLight, 0.16, 0.22, 0.55, s * 0.36, 0.04, RL + 0.22, 0, 0, 0, 0.04);
  if (level >= 2) {
    addBox(head, C.oliveDark, 1.4, 0.24, 0.5, 0, 0.8, -0.55, 0, 0, 0, 0.05);
    addBox(glow, HDR.blue, 0.55, 0.05, 0.05, 0, 0.87, -0.3);
    addBox(head, C.steelLight, 0.3, 0.26, 0.64, 0.62, 0.76, -0.6, 0, 0, 0, 0.06);
  }
  if (level >= 3) {
    for (const s of [-1, 1]) {
      addBox(rails, C.olive, 0.24, 0.46, RL * 0.62, s * 0.6, 0.04, RL * 0.45, 0, 0, 0, 0.07);
      addBox(glow, HDR.blue, 0.05, 0.06, RL * 0.42, s * 0.73, 0.14, RL * 0.45);
    }
    addCyl(rails, C.copper, 0.12, 0.12, 0.6, 10, 0, 0.48, 1.15, Math.PI / 2, 0, 0);
    addCyl(rails, C.copper, 0.12, 0.12, 0.6, 10, 0, 0.48, 2.0, Math.PI / 2, 0, 0);
    addBox(head, C.steel, 0.42, 0.3, 0.42, 0.46, 0.86, -0.2, 0, 0, 0, 0.05);
  }
  return templateFromMerge(head, glow, { barrelMetal: rails.build(), barrelLength: RL + 0.42, rail: true });
}

// ---------- MISSILE ----------
function buildMissile(level) {
  const head = new Merger(), glow = new Merger(), pod = new Merger();
  const cols = level === 1 ? 3 : level === 2 ? 4 : 3;
  const rows = level === 3 ? 3 : 2;
  addCyl(head, C.dark, 0.95, 1.05, 0.34, 16, 0, -0.02, 0);
  addCyl(head, C.gunmetal, 0.8, 0.88, 0.22, 16, 0, 0.22, 0);
  addBox(head, C.oliveDark, 1.72, 0.42, 0.92, 0, 0.5, -0.08, 0, 0, 0, 0.1);
  for (const s of [-1, 1]) {
    addBox(head, C.steel, 0.25, 1.25, 0.72, s * 1.0, 0.92, -0.08, 0, 0, 0, 0.07);
    addCyl(head, C.steelLight, 0.22, 0.22, 0.32, 12, s * 1.02, 1.28, 0.08, 0, 0, Math.PI / 2);
    addCyl(head, C.yellowPaint, 0.24, 0.24, 0.1, 12, s * 1.14, 1.28, 0.08, 0, 0, Math.PI / 2);
    addBox(head, C.dark, 0.35, 0.52, 0.84, s * 1.0, 0.5, -0.62, 0, 0, 0, 0.06);
    addCyl(head, C.steelLight, 0.07, 0.07, 0.8, 8, s * 0.9, 0.66, 0.3, 0.9, 0, 0);
  }
  // radar dish
  addCyl(head, C.dark, 0.08, 0.1, 0.5, 8, 1.03, 1.44, -0.42, 0.2, 0, 0);
  addCyl(head, 0xe3e0d6, 0.46, 0.3, 0.16, 16, 1.03, 1.7, -0.37, 0.2 + Math.PI / 2, 0, 0);
  addCyl(head, C.dark, 0.46, 0.46, 0.02, 16, 1.03, 1.78, -0.34, 0.2 + Math.PI / 2, 0, 0);
  addCyl(head, C.steelLight, 0.035, 0.035, 0.55, 6, 1.03, 1.86, -0.31, 0.2 + Math.PI / 2, 0, 0);
  addBox(glow, HDR.cyan, 0.06, 0.06, 0.04, 1.03, 1.44, -0.18);
  const tw = 0.58, th = 0.58, td = 2.15, gap = 0.06;
  const FW = cols * tw + (cols - 1) * gap + 0.26;
  const FH = rows * th + (rows - 1) * gap + 0.26;
  addBox(pod, C.dark, FW, 0.14, td + 0.14, 0, FH / 2 - 0.02, 0.95, 0, 0, 0, 0.05);
  addBox(pod, C.dark, FW, 0.14, td + 0.14, 0, -FH / 2 + 0.02, 0.95, 0, 0, 0, 0.05);
  addBox(pod, C.dark, 0.14, FH, td + 0.14, -FW / 2 + 0.02, 0, 0.95, 0, 0, 0, 0.05);
  addBox(pod, C.dark, 0.14, FH, td + 0.14, FW / 2 - 0.02, 0, 0.95, 0, 0, 0, 0.05);
  addBox(pod, C.dark, FW - 0.1, FH - 0.1, 0.22, 0, 0, -0.02, 0, 0, 0, 0.05);
  addBox(pod, C.olive, FW + 0.08, 0.22, 0.86, 0, FH / 2 + 0.06, 0.02, 0, 0, 0, 0.06);
  addBox(pod, C.yellowPaint, FW + 0.1, 0.1, 1.35, 0, FH / 2 + 0.16, 0.62, 0, 0, 0, 0.03);
  addBox(pod, C.steel, FW + 0.06, 0.2, 0.3, 0, FH / 2 + 0.05, 1.62, 0, 0, 0, 0.05);
  const ports = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const px = (c - (cols - 1) / 2) * (tw + gap);
    const py = (r - (rows - 1) / 2) * (th + gap);
    addBox(pod, C.oliveDark, tw, th, td, px, py, 0.98, 0, 0, 0, 0.09);
    addBox(pod, C.olive, tw + 0.015, 0.1, td * 0.92, px, py + th / 2 - 0.04, 0.98, 0, 0, 0, 0.03);
    addCyl(pod, 0x0c0d0f, 0.215, 0.215, 0.05, 14, px, py, 2.08, Math.PI / 2, 0, 0);
    addTorus(pod, C.steelLight, 0.235, 0.035, px, py, 2.085, 0, 0, 0, 6, 20);
    addCyl(pod, C.steelLight, 0.17, 0.17, 0.16, 12, px, py, 2.13, Math.PI / 2, 0, 0);
    addCyl(pod, C.redPaint, 0.17, 0.03, 0.22, 12, px, py, 2.3, Math.PI / 2, 0, 0);
    addSphere(pod, C.steelLight, 0.04, px, py + 0.15, 2.02, 1, 1, 1, true);
    ports.push([px, py, 2.12]);
  }
  addBox(glow, HDR.orange, FW * 0.72, 0.04, 0.06, 0, FH / 2 + 0.23, 0.65);
  addBox(glow, HDR.orange, 0.06, 0.05, 1.25, -FW / 2 - 0.05, 0.16, 0.8);
  addBox(glow, HDR.orange, 0.06, 0.05, 1.25, FW / 2 + 0.05, 0.16, 0.8);
  if (level >= 2) {
    addBox(head, C.olive, 1.64, 0.26, 0.3, 0, 0.74, -0.76, 0, 0, 0, 0.05);
    addBox(glow, HDR.red, 0.38, 0.07, 0.04, 0, 0.87, -0.6);
  }
  if (level >= 3) {
    addBox(pod, C.steelLight, 0.2, 0.2, 1.5, -FW / 2 - 0.1, FH / 2 - 0.1, 0.7, 0, 0, 0, 0.05);
    addBox(pod, C.steelLight, 0.2, 0.2, 1.5, FW / 2 + 0.1, FH / 2 - 0.1, 0.7, 0, 0, 0, 0.05);
    addBox(head, C.steel, 0.44, 0.34, 0.46, -0.92, 1.56, -0.4, 0, 0, 0, 0.06);
    addBox(glow, HDR.cyan, 0.2, 0.08, 0.04, -0.92, 1.6, -0.16);
  }
  return templateFromMerge(head, glow, { barrelMetal: pod.build(), ports, missileRack: true, podHeight: FH });
}

// ---------- TESLA ----------
function buildTesla(level) {
  const head = new Merger(), glow = new Merger();
  addCyl(head, C.dark, 0.86, 1.0, 0.34, 16, 0, 0.0, 0);
  addCyl(head, C.gunmetal, 0.74, 0.84, 0.2, 16, 0, 0.26, 0);
  const tiers = level === 1 ? 3 : level === 2 ? 4 : 5;
  addCyl(head, C.gunmetal, 0.46, 0.62, 0.42, 16, 0, 0.56, 0);
  for (let i = 0; i < tiers; i++) {
    const y = 0.9 + i * 0.32;
    addCyl(head, C.ceramic, 0.34, 0.44, 0.17, 16, 0, y, 0);
    addCyl(head, C.ceramic, 0.26, 0.52, 0.12, 16, 0, y + 0.15, 0);
    addTorus(head, C.copper, 0.47 - i * 0.018, 0.075, 0, y + 0.02, 0, Math.PI / 2, 0, 0, 8, 24);
    addTorus(head, C.copper, 0.45 - i * 0.018, 0.07, 0, y + 0.14, 0, Math.PI / 2, 0, 0, 8, 24);
  }
  const topY = 0.9 + tiers * 0.32 + 0.05;
  addCyl(glow, HDR.violet, 0.13, 0.19, tiers * 0.32 + 0.55, 10, 0, 0.56 + (tiers * 0.32 + 0.55) / 2 + 0.2, 0);
  const prongs = level === 1 ? 3 : 4;
  for (let i = 0; i < prongs; i++) {
    const a = i / prongs * Math.PI * 2 + Math.PI / 4;
    const cx = Math.cos(a), sz = Math.sin(a);
    addBox(head, C.steelLight, 0.14, 0.5, 0.14, cx * 0.68, topY + 0.08, sz * 0.68, sz * 0.32, -a, cx * 0.32, 0.03);
    addBox(head, C.steelLight, 0.13, 0.46, 0.13, cx * 0.88, topY + 0.48, sz * 0.88, sz * 0.12, -a, cx * 0.12, 0.03);
    addSphere(head, C.copper, 0.13, cx * 0.93, topY + 0.76, sz * 0.93, 1, 1, 1, true);
    addSphere(glow, HDR.violet, 0.085, cx * 0.93, topY + 0.76, sz * 0.93, 1, 1, 1, true);
  }
  const orbY = topY + 0.28;
  addCyl(head, C.steel, 0.32, 0.42, 0.3, 14, 0, topY - 0.02, 0);
  addTorus(head, C.copper, 0.48, 0.07, 0, topY + 0.12, 0, Math.PI / 2, 0, 0, 8, 24);
  addSphere(glow, HDR.violet, 0.31, 0, orbY + 0.24, 0);
  addTorus(glow, HDR.violet, 0.58, 0.032, 0, orbY + 0.24, 0, Math.PI / 2 + 0.22, 0, 0, 6, 28);
  addTorus(head, C.steelLight, 0.63, 0.045, 0, orbY + 0.24, 0, Math.PI / 2 - 0.22, 0, 0, 6, 28);
  for (const s of [-1, 1]) {
    addCyl(head, C.steel, 0.2, 0.24, 0.62, 12, s * 0.66, 0.68, -0.32);
    addCyl(head, C.copper, 0.21, 0.21, 0.1, 12, s * 0.66, 0.9, -0.32);
    addBox(glow, HDR.violet, 0.05, 0.25, 0.04, s * 0.69, 0.62, -0.08);
  }
  if (level >= 2) {
    addTorus(head, C.ceramic, 0.5, 0.11, 0, orbY - 0.18, 0, Math.PI / 2, 0, 0, 8, 24);
    addTorus(glow, HDR.violet, 0.7, 0.028, 0, orbY + 0.42, 0, Math.PI / 2 + 0.45, 0, 0.3, 6, 28);
    addBox(head, C.oliveDark, 1.3, 0.3, 0.44, 0, 0.54, -0.74, 0, 0, 0, 0.06);
  }
  if (level >= 3) {
    addTorus(head, C.steelLight, 0.8, 0.05, 0, orbY + 0.05, 0, Math.PI / 2 - 0.35, 0, -0.3, 6, 28);
    addTorus(glow, HDR.cyan, 0.72, 0.028, 0, topY + 0.6, 0, Math.PI / 2, 0, 0, 6, 28);
    addCyl(head, C.olive, 0.34, 0.42, 0.55, 12, 0, topY - 0.02, 0);
  }
  return templateFromMerge(head, glow, { coil: true, orbY: orbY + 0.24 });
}

// ---------- CRYO (霜环冰封塔) — cryo tank + rotating frost emitter ring ----------
function buildCryo(level) {
  const head = new Merger(), glow = new Merger(), ring = new Merger();
  addCyl(head, C.dark, 0.82, 0.98, 0.34, 16, 0, 0.0, 0);
  addCyl(head, C.gunmetal, 0.68, 0.8, 0.2, 16, 0, 0.26, 0);
  // insulated cryogen tank
  addCyl(head, C.steelLight, 0.62, 0.66, 1.15, 16, 0, 0.98, 0);
  addSphere(head, C.steelLight, 0.62, 0, 1.55, 0, 1, 0.72, 1);
  addCyl(head, C.whitePaint, 0.64, 0.64, 0.16, 16, 0, 1.12, 0);
  addCyl(head, C.gunmetal, 0.5, 0.62, 0.2, 16, 0, 1.82, 0);
  addTorus(head, C.dark, 0.66, 0.05, 0, 0.62, 0, Math.PI / 2, 0, 0, 8, 24);
  addTorus(head, C.dark, 0.66, 0.05, 0, 1.44, 0, Math.PI / 2, 0, 0, 8, 24);
  // side coolant bottles + feed pipes
  for (const s of [-1, 1]) {
    addCyl(head, C.oliveDark, 0.24, 0.24, 0.62, 12, s * 0.85, 0.66, -0.1);
    addSphere(head, C.oliveDark, 0.24, s * 0.85, 0.97, -0.1, 1, 0.6, 1);
    addCyl(head, C.copper, 0.07, 0.07, 0.4, 8, s * 0.68, 0.72, -0.05, 0, 0, Math.PI / 2);
    addBox(head, C.steel, 0.3, 0.5, 0.56, s * 0.9, 0.3, -0.1, 0, 0, 0, 0.06);
    addBox(glow, HDR.frost, 0.05, 0.28, 0.04, s * 0.96, 0.44, 0.19);
  }
  // vent panels around the tank
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    addBox(head, C.dark, 0.26, 0.44, 0.12, Math.sin(a) * 0.64, 1.0, Math.cos(a) * 0.64, 0, a, 0, 0.03);
    addBox(glow, HDR.frost, 0.16, 0.3, 0.03, Math.sin(a) * 0.7, 1.0, Math.cos(a) * 0.7, 0, a, 0);
  }
  // frost core on top
  addCyl(glow, HDR.frost, 0.2, 0.28, 0.36, 12, 0, 2.08, 0);
  addSphere(glow, HDR.frost, 0.3, 0, 2.28, 0);
  // rotating emitter ring
  const R = level === 1 ? 1.05 : level === 2 ? 1.16 : 1.28;
  addTorus(ring, C.steelLight, R, 0.085, 0, 0, 0, Math.PI / 2, 0, 0, 8, 36);
  addTorus(ring, C.copper, R * 0.86, 0.05, 0, 0.09, 0, Math.PI / 2, 0, 0, 8, 32);
  const prongs = level === 1 ? 3 : level === 2 ? 4 : 6;
  for (let i = 0; i < prongs; i++) {
    const a = i / prongs * Math.PI * 2;
    const cx = Math.sin(a), cz = Math.cos(a);
    addBox(ring, C.steel, 0.22, 0.34, 0.34, cx * R, 0.15, cz * R, 0, a, 0, 0.05);
    addBox(ring, C.steelLight, 0.14, 0.56, 0.14, cx * (R + 0.05), 0.42, cz * (R + 0.05), 0, 0, 0, 0.03);
    addSphere(ring, C.whitePaint, 0.13, cx * (R + 0.05), 0.74, cz * (R + 0.05), 1, 1, 1, true);
    addSphere(glow, HDR.frost, 0.085, cx * (R + 0.05), 0.74, cz * (R + 0.05), 1, 1, 1, true);
  }
  if (level >= 2) {
    addTorus(ring, C.dark, R * 0.62, 0.07, 0, -0.18, 0, Math.PI / 2, 0, 0, 8, 28);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + Math.PI / 4;
      addBox(ring, C.orangePaint, 0.3, 0.12, 0.44, Math.sin(a) * R * 0.9, 0.26, Math.cos(a) * R * 0.9, 0, a, 0, 0.03);
    }
  }
  if (level >= 3) {
    addCyl(head, C.steelLight, 0.5, 0.6, 0.5, 16, 0, 0.5, 0);
    addTorus(ring, HDR.frost, R * 1.08, 0.022, 0, 0.18, 0, Math.PI / 2, 0, 0, 6, 36);
    addTorus(head, HDR.frost, 0.7, 0.03, 0, 2.05, 0, Math.PI / 2 + 0.2, 0, 0, 6, 28);
    addTorus(head, C.steel, 0.74, 0.045, 0, 2.05, 0, Math.PI / 2 - 0.2, 0, 0, 6, 28);
  }
  return templateFromMerge(head, glow, { barrelMetal: ring.build(), barrelLength: R, orbY: 2.28, cryo: true });
}

// ---------- FLAME (熔炉喷火塔) — twin fuel tanks + flamethrower nozzles ----------
function buildFlame(level) {
  const head = new Merger(), glow = new Merger(), nozzle = new Merger();
  addCyl(head, C.dark, 0.86, 1.0, 0.34, 16, 0, 0, 0);
  addCyl(head, C.gunmetal, 0.72, 0.84, 0.2, 16, 0, 0.24, 0);
  addBox(head, C.steel, 1.36, 0.62, 1.3, 0, 0.42, -0.14, 0, 0, 0, 0.12);
  addBox(head, C.redPaint, 1.0, 0.2, 0.9, 0, 0.74, -0.24, 0, 0, 0, 0.05);
  for (const s of [-1, 1]) {
    addCyl(head, C.oliveDark, 0.3, 0.3, 1.25, 14, s * 0.82, 0.5, -0.42, Math.PI / 2, 0, 0);
    addSphere(head, C.oliveDark, 0.3, s * 0.82, 0.5, -1.05, 1, 1, 0.7);
    addCyl(head, C.yellowPaint, 0.315, 0.315, 0.16, 14, s * 0.82, 0.5, -0.7, Math.PI / 2, 0, 0);
    addCyl(head, C.yellowPaint, 0.315, 0.315, 0.12, 14, s * 0.82, 0.5, -0.05, Math.PI / 2, 0, 0);
    addCyl(head, C.copper, 0.07, 0.07, 0.56, 8, s * 0.55, 0.66, 0.3, 0.6, s * 0.35, 0);
    addCyl(head, C.steel, 0.07, 0.07, 0.34, 8, s * 0.82, 0.82, -0.42, 0, 0, 0);
    addBox(head, C.dark, 0.36, 0.42, 0.62, s * 0.86, 0.3, -0.5, 0, 0, 0, 0.06);
    addBox(glow, HDR.red, 0.05, 0.22, 0.04, s * 0.9, 0.44, 0.14);
  }
  addCyl(head, C.gunmetal, 0.34, 0.4, 0.5, 14, 0, 0.92, -0.32);
  addCyl(head, C.steelLight, 0.24, 0.3, 0.16, 14, 0, 1.22, -0.32);
  addBox(glow, HDR.orange, 0.26, 0.07, 0.04, 0, 1.02, -0.1);
  addBox(head, C.darkest, 0.7, 0.16, 0.06, 0, 0.56, 0.5, -0.2, 0, 0, 0.02);
  addBox(glow, HDR.orange, 0.62, 0.04, 0.03, 0, 0.56, 0.535, -0.2, 0, 0);
  const L = level === 1 ? 1.35 : level === 2 ? 1.55 : 1.78;
  addBox(nozzle, C.steel, 0.62, 0.5, 0.5, 0, 0, 0.05, 0, 0, 0, 0.08);
  for (const s of [-1, 1]) {
    addCyl(nozzle, C.gunmetal, 0.2, 0.24, L, 12, s * 0.2, 0.04, L / 2 + 0.05, Math.PI / 2, 0, 0);
    addCyl(nozzle, C.steelLight, 0.26, 0.26, 0.24, 12, s * 0.2, 0.04, L - 0.05, Math.PI / 2, 0, 0);
    addTorus(nozzle, C.dark, 0.23, 0.05, s * 0.2, 0.04, L + 0.08, 0, 0, 0, 8, 18);
    addCyl(nozzle, C.copper, 0.055, 0.055, L * 0.7, 8, s * 0.2, 0.26, L / 2, Math.PI / 2, 0, 0);
    addTorus(nozzle, C.steelLight, 0.25, 0.04, s * 0.2, 0.04, L * 0.35, 0, 0, 0, 8, 16);
    addSphere(glow, HDR.orange, 0.13, s * 0.2, 0.04, L + 0.1, 1, 1, 1, true);
  }
  if (level >= 2) {
    addBox(head, C.steelLight, 1.15, 0.22, 0.5, 0, 0.95, 0.25, 0, 0, 0, 0.05);
    addBox(glow, HDR.red, 0.7, 0.05, 0.04, 0, 0.95, 0.51);
    addBox(nozzle, C.yellowPaint, 0.62, 0.12, 0.26, 0, 0.32, L * 0.55, 0, 0, 0, 0.03);
  }
  if (level >= 3) {
    addCyl(head, C.redPaint, 0.2, 0.24, 0.7, 10, -0.6, 0.98, -0.6, Math.PI / 2, 0, 0);
    addCyl(head, C.redPaint, 0.2, 0.24, 0.7, 10, 0.6, 0.98, -0.6, Math.PI / 2, 0, 0);
    addBox(nozzle, C.steelLight, 0.34, 0.34, 0.8, 0, -0.26, L * 0.55, 0, 0, 0, 0.05);
    addBox(nozzle, C.dark, 0.44, 0.1, 0.5, 0, -0.44, L * 0.6, 0, 0, 0, 0.03);
  }
  return templateFromMerge(head, glow, { barrelMetal: nozzle.build(), barrelLength: L + 0.12, flame: true });
}

// ---------- EMP (脉冲震荡塔) — pylon with capacitor pods + rotating conductor rings ----------
function buildEmp(level) {
  const head = new Merger(), glow = new Merger(), rings = new Merger();
  addCyl(head, C.dark, 0.92, 1.06, 0.36, 16, 0, 0, 0);
  addCyl(head, C.gunmetal, 0.78, 0.9, 0.22, 16, 0, 0.26, 0);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const cx = Math.sin(a), cz = Math.cos(a);
    addBox(head, C.oliveDark, 0.44, 0.86, 0.4, cx * 0.86, 0.64, cz * 0.86, 0, a, 0, 0.08);
    addCyl(head, C.copper, 0.16, 0.2, 0.3, 10, cx * 0.86, 1.24, cz * 0.86);
    addCyl(glow, HDR.green, 0.1, 0.13, 0.22, 8, cx * 0.86, 1.44, cz * 0.86);
    addBox(head, C.steel, 0.26, 0.12, 0.46, cx * 0.86, 0.46, cz * 0.86, 0, a, 0, 0.03);
  }
  addCyl(head, C.gunmetal, 0.42, 0.56, 0.5, 16, 0, 0.64, 0);
  addCyl(head, C.steel, 0.2, 0.28, 1.5, 12, 0, 1.6, 0);
  for (let k = 0; k < 3; k++) addTorus(head, C.ceramic, 0.34 - k * 0.03, 0.08, 0, 1.0 + k * 0.36, 0, Math.PI / 2, 0, 0, 8, 22);
  const R = level === 1 ? 0.95 : level === 2 ? 1.08 : 1.22;
  addTorus(rings, C.steelLight, R, 0.07, 0, 0, 0, Math.PI / 2 + 0.16, 0, 0, 8, 36);
  addTorus(rings, C.copper, R * 0.9, 0.05, 0, 0.34, 0, Math.PI / 2 - 0.16, 0, 0.4, 8, 36);
  const nodes = level === 1 ? 3 : level === 2 ? 4 : 6;
  for (let i = 0; i < nodes; i++) {
    const a = i / nodes * Math.PI * 2;
    const cx = Math.sin(a), cz = Math.cos(a);
    addSphere(rings, C.steelLight, 0.12, cx * R, 0, cz * R, 1, 1, 1, true);
    addSphere(glow, HDR.green, 0.075, cx * R, 0, cz * R, 1, 1, 1, true);
    addBox(rings, C.dark, 0.14, 0.5, 0.14, cx * R * 0.9, 0.25, cz * R * 0.9, 0, a, 0, 0.03);
  }
  const topY = 2.55;
  addCyl(head, C.steelLight, 0.16, 0.24, 0.22, 10, 0, topY - 0.12, 0);
  addSphere(glow, HDR.green, 0.34, 0, topY + 0.2, 0);
  addTorus(head, C.steelLight, 0.55, 0.045, 0, topY + 0.2, 0, Math.PI / 2 + 0.25, 0, 0, 6, 28);
  addTorus(glow, HDR.green, 0.62, 0.028, 0, topY + 0.2, 0, Math.PI / 2 - 0.25, 0, 0, 6, 28);
  if (level >= 2) {
    addBox(head, C.oliveDark, 1.15, 0.26, 0.48, 0, 0.98, 0, 0, 0, 0, 0.05);
    addBox(glow, HDR.green, 0.6, 0.05, 0.04, 0, 1.04, 0.25);
    addTorus(rings, HDR.green, R * 1.12, 0.02, 0, 0.16, 0, Math.PI / 2, 0, 0, 6, 36);
  }
  if (level >= 3) {
    addCyl(head, C.steel, 0.34, 0.42, 0.35, 12, 0, 0.5, 0);
    addSphere(glow, HDR.green, 0.2, 0, topY + 0.72, 0);
    addTorus(head, C.copper, 0.4, 0.055, 0, topY + 0.72, 0, Math.PI / 2, 0, 0, 8, 24);
    for (let i = 0; i < 4; i++) {
      const a = i / 4 * Math.PI * 2 + Math.PI / 4;
      addBox(rings, C.steelLight, 0.1, 0.66, 0.1, Math.sin(a) * R * 0.8, 0.6, Math.cos(a) * R * 0.8, 0, a, 0, 0.03);
    }
  }
  return templateFromMerge(head, glow, { barrelMetal: rings.build(), orbY: topY + 0.2, emp: true });
}

// ---------- LASER (天穹光矛) — pedestal + long focusing emitter with magenta capacitors ----------
function buildLaser(level) {
  const head = new Merger(), glow = new Merger(), barrel = new Merger();
  addCyl(head, C.dark, 0.9, 1.0, 0.36, 16, 0, 0, 0);
  addCyl(head, C.gunmetal, 0.76, 0.88, 0.22, 16, 0, 0.26, 0);
  addCyl(head, C.steel, 0.5, 0.7, 0.8, 16, 0, 0.72, 0);
  addCyl(head, C.steelLight, 0.44, 0.56, 0.22, 16, 0, 1.16, 0);
  for (const s of [-1, 1]) {
    addCyl(head, C.oliveDark, 0.28, 0.32, 0.9, 12, s * 0.78, 0.72, -0.25);
    for (let k = 0; k < 3; k++) addTorus(head, C.copper, 0.3, 0.05, s * 0.78, 0.46 + k * 0.28, -0.25, Math.PI / 2, 0, 0, 8, 20);
    addCyl(head, C.steelLight, 0.22, 0.3, 0.16, 12, s * 0.78, 1.24, -0.25);
    addCyl(glow, HDR.magenta, 0.12, 0.16, 0.3, 8, s * 0.78, 1.42, -0.25);
    addBox(head, C.steel, 0.36, 0.5, 0.68, s * 0.88, 0.32, -0.25, 0, 0, 0, 0.07);
    addBox(glow, HDR.magenta, 0.05, 0.26, 0.04, s * 0.96, 0.46, 0.1);
  }
  for (let k = 0; k < 4; k++) addBox(head, C.dark, 0.8, 0.42, 0.08, 0, 0.62, -0.74 - k * 0.14, 0.12, 0, 0, 0.02);
  addBox(head, C.oliveDark, 1.2, 0.34, 0.42, 0, 0.3, -0.5, 0, 0, 0, 0.06);
  const BL = level === 1 ? 2.9 : level === 2 ? 3.25 : 3.65;
  addBox(barrel, C.gunmetal, 0.86, 0.72, 1.05, 0, 0, 0.1, 0, 0, 0, 0.1);
  addBox(barrel, C.steel, 0.98, 0.2, 0.7, 0, 0.44, 0.05, 0, 0, 0, 0.05);
  addBox(barrel, C.dark, 0.5, 0.2, 0.62, 0.56, 0.05, 0.02, 0, 0, 0, 0.04);
  addCyl(barrel, C.steelLight, 0.3, 0.36, 0.5, 14, 0, 0.02, 0.86, Math.PI / 2, 0, 0);
  addCyl(barrel, C.gunmetal, 0.2, 0.25, BL, 14, 0, 0.02, 0.9 + BL / 2, Math.PI / 2, 0, 0);
  addCyl(barrel, C.steelLight, 0.27, 0.27, 0.18, 14, 0, 0.02, BL * 0.55, Math.PI / 2, 0, 0);
  addCyl(barrel, C.steelLight, 0.27, 0.27, 0.18, 14, 0, 0.02, BL * 0.85, Math.PI / 2, 0, 0);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + Math.PI / 4;
    const cx = Math.cos(a), sy = Math.sin(a);
    addBox(barrel, C.steel, 0.1, 0.42, 0.56, cx * 0.26, 0.02 + sy * 0.26, BL + 0.78, 0, 0, 0, 0.03);
    addSphere(glow, HDR.magenta, 0.075, cx * 0.2, 0.02 + sy * 0.2, BL + 1.02, 1, 1, 1, true);
  }
  addCyl(glow, HDR.magenta, 0.11, 0.15, BL - 0.6, 8, 0, 0.02, 0.95 + (BL - 0.6) / 2, Math.PI / 2, 0, 0);
  addTorus(glow, HDR.magenta, 0.32, 0.035, 0, 0.02, 0.86, 0, 0, 0, 6, 22);
  addSphere(glow, HDR.magenta, 0.16, 0, 0.02, BL + 1.04, 1, 1, 1, true);
  if (level >= 2) {
    addBox(barrel, C.oliveDark, 0.5, 0.3, 1.1, 0, 0.6, 0.4, 0, 0, 0, 0.07);
    addBox(glow, HDR.magenta, 0.36, 0.05, 0.05, 0, 0.77, 0.9);
    addCyl(barrel, C.copper, 0.1, 0.1, 0.7, 10, 0.42, 0.32, 1.5, 0, 0, 0);
    addCyl(barrel, C.copper, 0.1, 0.1, 0.7, 10, -0.42, 0.32, 1.5, 0, 0, 0);
  }
  if (level >= 3) {
    for (const s of [-1, 1]) {
      addBox(barrel, C.olive, 0.16, 0.34, BL * 0.7, s * 0.4, 0.02, 0.9 + BL * 0.36, 0, 0, 0, 0.05);
      addBox(glow, HDR.magenta, 0.05, 0.05, BL * 0.5, s * 0.49, 0.12, 0.9 + BL * 0.36);
    }
    addCyl(glow, HDR.white, 0.26, 0.3, 0.14, 16, 0, 0.02, BL + 0.72, Math.PI / 2, 0, 0);
    addTorus(barrel, C.steelLight, 0.52, 0.06, 0, 0.02, BL * 0.7, 0, 0, 0, 8, 26);
  }
  return templateFromMerge(head, glow, { barrelMetal: barrel.build(), barrelLength: BL + 1.1, laser: true, orbY: 1.42 });
}

const towerTemplateCache = new Map();
export function getTowerTemplate(type, level) {
  const key = `${type}:${level}`;
  if (towerTemplateCache.has(key)) return towerTemplateCache.get(key);
  let tpl;
  if (type === 'vulcan') tpl = buildVulcan(level);
  else if (type === 'mortar') tpl = buildMortar(level);
  else if (type === 'railgun') tpl = buildRailgun(level);
  else if (type === 'missile') tpl = buildMissile(level);
  else if (type === 'cryo') tpl = buildCryo(level);
  else if (type === 'flame') tpl = buildFlame(level);
  else if (type === 'emp') tpl = buildEmp(level);
  else if (type === 'laser') tpl = buildLaser(level);
  else tpl = buildTesla(level);
  towerTemplateCache.set(key, tpl);
  return tpl;
}

let commonBaseCache = null, baseAccentCache = null;
export function getCommonBase() { if (!commonBaseCache) commonBaseCache = buildCommonBase(); return commonBaseCache; }
export function getBaseAccent(type) {
  if (!baseAccentCache) baseAccentCache = {};
  if (!baseAccentCache[type]) baseAccentCache[type] = buildBaseAccent(type);
  return baseAccentCache[type];
}