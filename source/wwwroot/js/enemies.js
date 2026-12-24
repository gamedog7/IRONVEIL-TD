// Enemy 3D model templates. All vehicles face +Z; geometry is merged per material class.
import { Merger, HDR, C, addBox, addCyl, addSphere, addTorus, addWheel } from './geometry.js';

function buildScout() {
  const b = new Merger(), g = new Merger();
  addBox(b, C.oliveDark, 1.72, 0.42, 3.15, 0, 0.72, 0, 0, 0, 0, 0.12);
  addBox(b, C.olive, 1.3, 0.44, 1.25, 0, 1.06, 0.28, 0, 0, 0, 0.13);
  addBox(b, C.olive, 1.52, 0.34, 0.9, 0, 0.88, 1.18, -0.22, 0, 0, 0.1);
  addBox(b, C.dark, 1.46, 0.24, 0.72, 0, 0.98, -1.15, 0, 0, 0, 0.06);
  addBox(b, C.oliveDark, 0.6, 0.3, 0.55, -0.4, 1.16, -1.12, 0, 0.1, 0, 0.07);
  addBox(b, C.gunmetal, 0.5, 0.26, 0.5, 0.38, 1.15, -1.1, 0, -0.1, 0, 0.06);
  addBox(b, C.glassDark, 1.08, 0.27, 0.06, 0, 1.14, 0.91, -0.22, 0, 0, 0.02);
  for (const s of [-1, 1]) addBox(b, C.glassDark, 0.05, 0.24, 0.74, s * 0.66, 1.14, 0.32, 0, 0, 0, 0.02);
  addBox(b, C.darkest, 1.82, 0.24, 0.24, 0, 0.62, 1.66, 0, 0, 0, 0.06);
  addBox(b, C.gunmetal, 1.5, 0.09, 0.09, 0, 0.96, 1.76);
  for (const s of [-1, 1]) addBox(b, C.gunmetal, 0.09, 0.46, 0.09, s * 0.56, 0.8, 1.76);
  addCyl(b, C.dark, 0.22, 0.28, 0.2, 10, 0, 1.38, 0.0);
  addBox(b, C.gunmetal, 0.36, 0.22, 0.5, 0, 1.55, 0.05, 0, 0, 0, 0.05);
  addCyl(b, C.darkest, 0.045, 0.055, 0.82, 8, 0, 1.56, 0.65, Math.PI / 2, 0, 0);
  addCyl(b, C.tire, 0.36, 0.36, 0.2, 14, 0, 1.06, -1.56, 0, 0, Math.PI / 2);
  addCyl(b, C.darkest, 0.014, 0.02, 1.3, 5, -0.52, 1.82, -0.95, 0.08, 0, 0.08);
  const wr = 0.46;
  for (const s of [-1, 1]) for (const z of [-1.08, 1.08]) addWheel(b, s * 0.86, wr, z, wr, 0.3);
  for (const s of [-1, 1]) {
    addBox(b, C.dark, 0.12, 0.14, 1.3, s * 0.9, 0.76, 0, 0, 0, 0, 0.04);
    addBox(b, C.oliveDark, 0.2, 0.15, 1.05, s * 0.84, 0.98, 1.08, 0, 0, 0, 0.05);
    addBox(b, C.oliveDark, 0.2, 0.15, 1.05, s * 0.84, 0.98, -1.08, 0, 0, 0, 0.05);
  }
  for (const s of [-1, 1]) addBox(g, HDR.red, 0.24, 0.11, 0.05, s * 0.58, 0.86, 1.61);
  addBox(g, HDR.red, 0.32, 0.06, 0.05, 0, 1.44, -1.5);
  addBox(g, HDR.orange, 0.1, 0.06, 0.05, 0, 1.66, 0.34);
  return { bodyGeo: b.build(), bodyGlowGeo: g.build(), turretGeo: null, turretGlowGeo: null, barY: 2.35 };
}

function buildAPC() {
  const b = new Merger(), g = new Merger();
  addBox(b, C.oliveDark, 2.05, 0.62, 4.15, 0, 0.88, 0, 0, 0, 0, 0.14);
  addBox(b, C.olive, 1.98, 0.66, 3.5, 0, 1.36, -0.15, 0, 0, 0, 0.15);
  addBox(b, C.olive, 1.76, 0.5, 0.92, 0, 1.15, 1.72, 0.36, 0, 0, 0.12);
  addBox(b, C.oliveDark, 1.72, 0.12, 3.05, 0, 1.73, -0.3, 0, 0, 0, 0.05);
  for (const s of [-1, 1]) {
    addBox(b, C.oliveDark, 0.12, 0.66, 2.95, s * 1.08, 1.05, 0.2, 0, 0, 0, 0.05);
    addBox(b, C.gunmetal, 0.16, 0.5, 1.25, s * 1.13, 1.32, -0.35, 0, 0, 0, 0.04);
    addBox(b, C.dark, 0.14, 0.16, 1.5, s * 1.13, 0.7, 0.15, 0, 0, 0, 0.03);
    addBox(b, C.tire, 0.26, 0.56, 2.5, s * 0.96, 0.86, 0.1, 0, 0, 0, 0.12);
    addBox(b, C.olive, 0.2, 0.18, 0.9, s * 1.04, 2.0, -0.8, 0, 0, 0, 0.04);
  }
  addBox(b, C.gunmetal, 1.3, 0.08, 0.52, 0, 1.24, 2.1, 0.52, 0, 0, 0.02);
  for (const s of [-1, 0, 1]) addBox(b, C.glassDark, 0.28, 0.14, 0.08, s * 0.42, 1.5, 1.73, 0.2, 0, 0, 0.02);
  addBox(b, C.darkest, 1.42, 0.34, 0.18, 0, 0.78, 2.1, 0, 0, 0, 0.04);
  addCyl(b, C.gunmetal, 0.38, 0.38, 0.09, 12, -0.45, 1.83, 0.35);
  addCyl(b, C.gunmetal, 0.34, 0.34, 0.09, 12, 0.52, 1.83, -0.65);
  addCyl(b, C.dark, 0.32, 0.38, 0.22, 12, 0.22, 1.9, -0.1);
  addBox(b, C.gunmetal, 0.54, 0.34, 0.72, 0.22, 2.2, -0.05, 0, 0, 0, 0.07);
  addCyl(b, C.darkest, 0.055, 0.07, 1.25, 8, 0.22, 2.2, 0.82, Math.PI / 2, 0, 0);
  addCyl(b, C.steel, 0.095, 0.095, 0.26, 8, 0.22, 2.2, 1.34, Math.PI / 2, 0, 0);
  addBox(b, C.dark, 0.24, 0.2, 0.3, 0.22, 2.44, -0.1, 0, 0, 0, 0.04);
  addBox(g, HDR.cyan, 0.14, 0.06, 0.03, 0.22, 2.45, 0.055);
  addBox(b, C.oliveDark, 1.66, 1.25, 0.15, 0, 1.2, -2.08, -0.12, 0, 0, 0.06);
  addBox(b, C.darkest, 0.2, 0.3, 0.22, -1.06, 1.65, -1.5, 0, 0, 0, 0.04);
  addCyl(b, C.darkest, 0.015, 0.022, 1.5, 5, -0.62, 2.6, -1.25, 0.05, 0, 0.06);
  addCyl(b, C.darkest, 0.015, 0.022, 1.1, 5, 0.65, 2.4, -1.4, -0.06, 0, -0.04);
  for (const s of [-1, 1]) for (const z of [-1.45, 0.05, 1.5]) addWheel(b, s * 1.06, 0.58, z, 0.58, 0.38);
  for (const s of [-1, 1]) {
    addBox(g, HDR.red, 0.28, 0.12, 0.06, s * 0.66, 0.98, 2.13);
    addBox(g, HDR.red, 0.1, 0.2, 0.06, s * 0.79, 1.34, -2.16);
  }
  addBox(g, HDR.red, 0.48, 0.06, 0.05, 0, 1.84, -1.88);
  addBox(g, HDR.orange, 0.14, 0.08, 0.05, 0.22, 2.3, 0.32);
  return { bodyGeo: b.build(), bodyGlowGeo: g.build(), turretGeo: null, turretGlowGeo: null, barY: 3.2 };
}

function buildTank() {
  const hull = new Merger(), hullGlow = new Merger();
  addBox(hull, C.oliveDark, 2.25, 0.72, 5.25, 0, 0.86, 0, 0, 0, 0, 0.14);
  addBox(hull, C.olive, 2.42, 0.56, 4.55, 0, 1.38, -0.18, 0, 0, 0, 0.14);
  addBox(hull, C.olive, 2.34, 0.52, 1.25, 0, 1.14, 2.15, 0.46, 0, 0, 0.12);
  addBox(hull, C.olive, 2.1, 0.3, 0.9, 0, 1.0, 2.72, 0.8, 0, 0, 0.1);
  addBox(hull, C.oliveDark, 1.95, 0.16, 1.35, 0, 1.72, -1.72, 0, 0, 0, 0.06);
  for (let i = 0; i < 5; i++) addBox(hull, C.darkest, 1.3, 0.06, 0.12, 0, 1.82, -2.2 + i * 0.2);
  for (const s of [-1, 1]) {
    addBox(hull, C.gunmetal, 0.58, 1.05, 5.35, s * 1.32, 0.68, 0, 0, 0, 0, 0.22);
    addBox(hull, C.darkest, 0.62, 0.28, 4.9, s * 1.34, 0.18, 0, 0, 0, 0, 0.1);
    for (let k = 0; k < 5; k++) {
      addBox(hull, C.oliveDark, 0.16, 0.62, 0.9, s * 1.62, 1.02, -1.95 + k * 0.98, 0, 0, s * -0.06, 0.045);
      addBox(hull, C.olive, 0.11, 0.3, 0.84, s * 1.68, 1.08, -1.95 + k * 0.98, 0, 0, s * -0.06, 0.035);
    }
    for (let k = 0; k < 6; k++) addCyl(hull, C.dark, 0.34, 0.34, 0.18, 12, s * 1.63, 0.42, -2.05 + k * 0.82, 0, 0, Math.PI / 2);
    addBox(hull, C.gunmetal, 0.36, 0.3, 0.8, s * 1.42, 1.86, -1.25, 0, 0, 0, 0.06);
    addBox(hull, C.oliveDark, 0.3, 0.26, 0.6, s * 1.36, 1.84, -0.35, 0, 0, 0, 0.05);
    for (let i = 0; i < 3; i++) addBox(hull, C.oliveDark, 0.46, 0.22, 0.25, s * 0.55, 1.64, 1.62 + i * 0.32, 0.44, 0, 0, 0.035);
  }
  addBox(hull, C.gunmetal, 2.9, 0.16, 0.26, 0, 0.52, 2.68, 0, 0, 0, 0.05);
  addBox(hull, C.gunmetal, 2.75, 0.18, 0.32, 0, 1.42, 2.74, 0.55, 0, 0, 0.05);
  for (const s of [-1, 1]) {
    addBox(hull, C.dark, 0.16, 0.3, 0.3, s * 0.86, 0.86, 2.78, 0.2, 0, 0, 0.04);
    addBox(hullGlow, HDR.red, 0.3, 0.13, 0.06, s * 0.9, 1.42, 2.47, 0.44, 0, 0);
  }
  addCyl(hull, C.darkest, 0.02, 0.028, 2.0, 5, -0.9, 2.35, -2.0, -0.12, 0, -0.08);

  const tur = new Merger(), turGlow = new Merger();
  addCyl(tur, C.dark, 1.04, 1.18, 0.22, 18, 0, 0.04, -0.1);
  addBox(tur, C.olive, 2.25, 0.62, 2.75, 0, 0.42, -0.18, 0, 0, 0, 0.2);
  addBox(tur, C.oliveDark, 2.52, 0.34, 1.65, 0, 0.36, -0.72, 0, 0, 0, 0.14);
  addBox(tur, C.olive, 1.72, 0.38, 0.82, 0, 0.4, 1.02, 0, 0, 0, 0.16);
  for (const s of [-1, 1]) {
    addBox(tur, C.oliveDark, 0.28, 0.56, 1.45, s * 1.12, 0.4, 0.42, 0, s * 0.2, 0, 0.07);
    for (let k = 0; k < 3; k++) addBox(tur, C.oliveLight, 0.36, 0.24, 0.32, s * 1.2, 0.42, -0.05 + k * 0.38, 0, s * 0.2, 0, 0.04);
    addBox(tur, C.gunmetal, 0.3, 0.28, 0.86, s * 1.18, 0.45, -0.95, 0, 0, 0, 0.06);
    for (let k = 0; k < 3; k++) addCyl(tur, C.darkest, 0.075, 0.095, 0.34, 8, s * 1.34, 0.5, 0.72 + k * 0.05, 0.75, 0, s * -0.5);
  }
  addBox(tur, C.dark, 1.8, 0.3, 0.78, 0, 0.46, -1.72, 0, 0, 0, 0.07);
  addBox(tur, C.gunmetal, 0.7, 0.34, 0.56, -0.5, 0.62, -1.78, 0, 0, 0, 0.06);
  addBox(tur, C.oliveDark, 0.62, 0.3, 0.52, 0.38, 0.6, -1.76, 0, 0, 0, 0.06);
  addCyl(tur, C.gunmetal, 0.42, 0.48, 0.24, 14, 0.44, 0.84, -0.28);
  addCyl(tur, C.dark, 0.34, 0.34, 0.1, 14, 0.44, 1.0, -0.28);
  addBox(tur, C.dark, 0.34, 0.32, 0.4, -0.55, 0.92, 0.0, 0, 0, 0, 0.05);
  addBox(turGlow, HDR.cyan, 0.17, 0.09, 0.04, -0.55, 0.95, 0.22);
  addCyl(tur, C.darkest, 0.04, 0.05, 0.9, 7, 0.44, 1.2, 0.22, Math.PI / 2 - 0.1, 0, 0);
  addBox(tur, C.gunmetal, 0.16, 0.22, 0.5, 0.44, 1.1, -0.1, 0, 0, 0, 0.04);
  addBox(tur, C.gunmetal, 1.1, 0.58, 0.52, 0, 0.4, 1.42, 0, 0, 0, 0.14);
  addCyl(tur, C.dark, 0.17, 0.2, 1.1, 14, 0, 0.4, 1.95, Math.PI / 2, 0, 0);
  addCyl(tur, C.gunmetal, 0.11, 0.135, 3.3, 14, 0, 0.4, 3.95, Math.PI / 2, 0, 0);
  addCyl(tur, C.steel, 0.17, 0.17, 0.42, 14, 0, 0.4, 5.25, Math.PI / 2, 0, 0);
  addBox(tur, C.dark, 0.5, 0.2, 0.34, 0, 0.4, 5.52, 0, 0, 0, 0.05);
  for (const z of [2.8, 3.5, 4.2]) addCyl(tur, C.oliveDark, 0.155, 0.155, 0.2, 12, 0, 0.4, z, Math.PI / 2, 0, 0);
  addBox(tur, C.oliveLight, 0.9, 0.09, 0.7, -0.3, 0.74, -0.7, 0, 0, 0, 0.03);
  addBox(tur, C.dark, 0.42, 0.16, 0.5, 0.62, 0.8, -1.05, 0, 0, 0, 0.04);
  addBox(turGlow, HDR.red, 0.2, 0.05, 0.04, 0.62, 0.82, -0.79);
  addCyl(tur, C.darkest, 0.018, 0.024, 1.6, 5, -0.82, 1.42, -1.1, -0.12, 0, 0.1);
  return {
    bodyGeo: hull.build(), bodyGlowGeo: hullGlow.build(), turretGeo: tur.build(), turretGlowGeo: turGlow.build(),
    turretY: 1.7, barY: 3.7,
  };
}

function buildDrone() {
  const b = new Merger(), g = new Merger();
  addBox(b, C.gunmetal, 0.72, 0.44, 1.55, 0, 0.0, 0.05, 0, 0, 0, 0.18);
  addBox(b, C.dark, 0.56, 0.3, 0.7, 0, 0.08, 0.92, 0.2, 0, 0, 0.12);
  addCyl(b, C.steelLight, 0.24, 0.34, 0.46, 12, 0, 0.0, 1.28, Math.PI / 2, 0, 0);
  addCyl(b, C.darkest, 0.07, 0.1, 0.9, 8, 0, 0.0, 1.85, Math.PI / 2, 0, 0);
  addSphere(b, C.dark, 0.26, 0, -0.25, 0.62, 1, 1, 1, true);
  addSphere(g, HDR.red, 0.11, 0, -0.34, 0.76, 1, 1, 1, true);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const ang = Math.atan2(sx * 0.82, sz * 0.95);
    addBox(b, C.gunmetal, 0.16, 0.12, 1.65, sx * 0.65, 0.02, sz * 0.65, 0, ang, 0, 0.04);
    const rx = sx * 1.12, rz = sz * 1.12;
    addCyl(b, C.dark, 0.2, 0.25, 0.28, 12, rx, -0.02, rz);
    addCyl(b, 0x2a2f36, 0.62, 0.62, 0.035, 20, rx, 0.16, rz);
    addCyl(b, C.steelLight, 0.2, 0.2, 0.05, 12, rx, 0.2, rz);
    addTorus(b, C.steelLight, 0.6, 0.035, rx, 0.15, rz, Math.PI / 2, 0, 0, 5, 24);
    addCyl(b, C.orangePaint, 0.07, 0.07, 0.36, 8, rx, -0.18, rz + 0.1, 0, 0, Math.PI / 2);
  }
  for (const s of [-1, 1]) {
    addBox(b, C.oliveDark, 0.95, 0.1, 0.52, s * 0.72, -0.06, 0.12, 0, 0, s * 0.08, 0.04);
    addCyl(b, C.steelLight, 0.07, 0.07, 0.55, 8, s * 0.92, -0.18, 0.24, Math.PI / 2, 0, 0);
    addCyl(b, C.redPaint, 0.07, 0.01, 0.18, 8, s * 0.92, -0.18, 0.6, Math.PI / 2, 0, 0);
  }
  addBox(b, C.oliveDark, 0.1, 0.56, 0.46, 0, 0.32, -0.62, 0.3, 0, 0, 0.03);
  for (const s of [-1, 1]) addBox(b, C.olive, 0.07, 0.36, 0.5, s * 0.44, 0.06, -0.62, 0, 0, s * -0.2, 0.03);
  for (const s of [-1, 1]) addBox(g, HDR.red, 0.08, 0.08, 0.14, s * 1.12, 0.0, 1.34);
  addBox(g, HDR.red, 0.2, 0.05, 0.2, 0, 0.29, -0.15);
  addBox(g, HDR.cyan, 0.1, 0.05, 0.06, 0, 0.17, 1.12);
  return { bodyGeo: b.build(), bodyGlowGeo: g.build(), turretGeo: null, turretGlowGeo: null, barY: 1.25 };
}

function buildBoss() {
  const hull = new Merger(), hullGlow = new Merger();
  addBox(hull, C.gunmetal, 3.6, 1.25, 8.6, 0, 1.45, 0, 0, 0, 0, 0.28);
  addBox(hull, C.oliveDark, 3.9, 0.82, 7.4, 0, 2.25, -0.3, 0, 0, 0, 0.22);
  addBox(hull, C.olive, 3.4, 1.0, 1.8, 0, 1.72, 4.35, 0.42, 0, 0, 0.18);
  addBox(hull, C.steel, 3.2, 0.7, 0.7, 0, 1.22, 5.25, 0.25, 0, 0, 0.12);
  for (const s of [-1, 1]) {
    addBox(hull, C.steelLight, 0.38, 0.62, 1.35, s * 1.25, 1.35, 5.55, 0.15, s * 0.12, 0, 0.08);
    addBox(hull, C.dark, 0.28, 0.42, 0.6, s * 1.25, 1.3, 6.25, 0.15, s * 0.12, 0, 0.04);
  }
  for (const s of [-1, 1]) {
    addBox(hull, C.oliveDark, 0.4, 1.65, 8.0, s * 2.1, 1.38, -0.1, 0, 0, 0, 0.12);
    for (const z of [-3.15, -1.05, 1.05, 3.15]) {
      addWheel(hull, s * 2.28, 0.95, z, 0.98, 0.62);
      addCyl(hull, C.olive, 1.08, 1.08, 0.16, 16, s * 2.33, 1.0, z, 0, 0, Math.PI / 2);
      addBox(hull, C.oliveDark, 0.32, 0.36, 1.5, s * 2.34, 2.1, z, 0, 0, 0, 0.08);
      addBox(hull, C.gunmetal, 0.42, 0.3, 1.52, s * 2.38, 1.36, z, 0, 0, 0, 0.06);
    }
    for (let k = 0; k < 4; k++) {
      addBox(hull, C.olive, 0.3, 0.9, 1.65, s * 2.12, 2.25, -3.0 + k * 1.95, 0, 0, 0, 0.09);
      addBox(hull, C.steel, 0.34, 0.2, 0.8, s * 2.15, 2.2, -3.0 + k * 1.95, 0, 0, 0, 0.04);
    }
    addBox(hull, C.gunmetal, 0.72, 0.62, 1.3, s * 2.42, 2.88, 1.25, 0, 0, 0, 0.12);
    addCyl(hull, C.darkest, 0.1, 0.12, 1.4, 8, s * 2.42, 2.9, 2.45, Math.PI / 2, 0, 0);
    addBox(hull, C.dark, 0.68, 0.52, 0.9, s * 2.4, 2.82, -2.25, 0, 0, 0, 0.1);
    for (let k = 0; k < 3; k++) addCyl(hull, C.redPaint, 0.11, 0.11, 0.15, 10, s * 2.4, 2.9 + 0, -2.56, Math.PI / 2, 0, 0);
  }
  addBox(hull, C.olive, 2.4, 0.52, 3.0, 0, 2.9, -1.35, 0, 0, 0, 0.15);
  addBox(hull, C.dark, 1.35, 0.62, 1.55, 0, 3.12, -2.55, 0, 0, 0, 0.14);
  addBox(hullGlow, HDR.red, 0.86, 0.09, 0.06, 0, 3.04, -3.34);
  for (let i = 0; i < 3; i++) addBox(hull, C.steel, 0.95, 0.08, 1.7, 0, 2.96 + i * 0.17, -2.55);
  for (const s of [-1, 1]) {
    addCyl(hull, C.darkest, 0.2, 0.24, 0.95, 12, s * 1.05, 3.1, -3.5);
    addCyl(hull, C.gunmetal, 0.25, 0.25, 0.18, 12, s * 1.05, 3.58, -3.5);
  }
  for (const s of [-1, 1]) {
    addBox(hullGlow, HDR.red, 0.42, 0.14, 0.08, s * 1.2, 2.0, 5.05, 0.25, 0, 0);
    addBox(hullGlow, HDR.red, 0.08, 0.24, 0.9, s * 1.97, 2.38, 3.3);
  }
  addBox(hullGlow, HDR.orange, 0.9, 0.12, 0.06, 0, 1.55, 5.54, 0.15, 0, 0);

  const tur = new Merger(), turGlow = new Merger();
  addCyl(tur, C.dark, 1.25, 1.55, 0.36, 20, 0, 0.08, 0);
  addBox(tur, C.olive, 2.75, 0.8, 3.1, 0, 0.6, -0.1, 0, 0, 0, 0.22);
  addBox(tur, C.oliveDark, 2.25, 0.6, 1.2, 0, 0.62, 1.45, 0, 0, 0, 0.16);
  for (const s of [-1, 1]) {
    addBox(tur, C.oliveDark, 0.42, 0.74, 2.1, s * 1.42, 0.6, 0.45, 0, s * 0.22, 0, 0.08);
    for (let k = 0; k < 4; k++) addBox(tur, C.oliveLight, 0.5, 0.28, 0.34, s * 1.52, 0.62, 0.0 + k * 0.42, 0, s * 0.22, 0, 0.045);
    addBox(tur, C.gunmetal, 0.46, 0.42, 0.75, s * 1.62, 0.74, 1.18, 0, 0, 0, 0.08);
    addCyl(tur, C.darkest, 0.075, 0.095, 1.65, 10, s * 1.62, 0.74, 2.3, Math.PI / 2, 0, 0);
    addCyl(tur, C.steel, 0.12, 0.12, 0.3, 10, s * 1.62, 0.74, 3.0, Math.PI / 2, 0, 0);
  }
  addBox(tur, C.gunmetal, 2.2, 0.52, 0.96, 0, 0.62, -1.95, 0, 0, 0, 0.1);
  addBox(tur, C.oliveDark, 0.8, 0.46, 0.72, -0.62, 0.84, -1.98, 0, 0, 0, 0.08);
  addBox(tur, C.steel, 0.72, 0.42, 0.68, 0.58, 0.82, -1.98, 0, 0, 0, 0.08);
  addBox(tur, C.gunmetal, 1.35, 0.8, 0.78, 0, 0.62, 1.85, 0, 0, 0, 0.17);
  addCyl(tur, C.dark, 0.24, 0.3, 1.25, 16, 0, 0.62, 2.55, Math.PI / 2, 0, 0);
  addBox(tur, C.oliveDark, 0.6, 0.58, 3.2, -0.2, 0.62, 4.3, 0, 0, 0, 0.12);
  addBox(tur, C.oliveDark, 0.6, 0.58, 3.2, 0.2, 0.62, 4.3, 0, 0, 0, 0.12);
  addBox(turGlow, HDR.red, 0.1, 0.12, 2.5, 0, 0.62, 4.2);
  addBox(tur, C.steel, 1.15, 0.95, 0.5, 0, 0.62, 5.95, 0, 0, 0, 0.12);
  for (const s of [-1, 1]) addBox(tur, C.steelLight, 0.3, 0.72, 0.62, s * 0.5, 0.62, 6.2, 0, 0, 0, 0.08);
  for (const z of [3.3, 4.3, 5.2]) addBox(tur, C.steel, 1.25, 0.82, 0.3, 0, 0.62, z, 0, 0, 0, 0.07);
  addCyl(tur, C.gunmetal, 0.62, 0.76, 0.42, 14, 0.32, 1.16, -0.45);
  addCyl(tur, C.dark, 0.48, 0.52, 0.2, 14, 0.32, 1.42, -0.45);
  addBox(tur, C.dark, 0.48, 0.44, 0.56, -0.72, 1.28, 0.25, 0, 0, 0, 0.07);
  addBox(turGlow, HDR.cyan, 0.26, 0.1, 0.05, -0.72, 1.32, 0.54);
  addBox(turGlow, HDR.red, 1.2, 0.08, 0.08, 0, 1.06, -1.5);
  addCyl(tur, C.darkest, 0.025, 0.035, 2.8, 5, -1.2, 2.4, -2.25, -0.15, 0, -0.1);
  addCyl(tur, C.darkest, 0.025, 0.035, 2.4, 5, 1.2, 2.2, -2.25, -0.15, 0, 0.08);
  return {
    bodyGeo: hull.build(), bodyGlowGeo: hullGlow.build(), turretGeo: tur.build(), turretGlowGeo: turGlow.build(),
    turretY: 2.65, barY: 6.1,
  };
}

const enemyTemplateCache = new Map();
export function getEnemyTemplate(type) {
  if (enemyTemplateCache.has(type)) return enemyTemplateCache.get(type);
  let tpl;
  if (type === 'scout') tpl = buildScout();
  else if (type === 'apc') tpl = buildAPC();
  else if (type === 'tank') tpl = buildTank();
  else if (type === 'drone') tpl = buildDrone();
  else tpl = buildBoss();
  enemyTemplateCache.set(type, tpl);
  return tpl;
}