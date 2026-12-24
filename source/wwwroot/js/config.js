// IRONVEIL // 钢铁防线 — gameplay configuration

export const WORLD = Object.freeze({
  terrainSize: 210,
  terrainSegments: 190,
  buildBounds: { minX: -37.5, maxX: 37.5, minZ: -21.2, maxZ: 20.8 },
  pathHalfWidth: 2.45,
  pathClearance: 3.55,
  pathY: 0.62,
  towerSpacing: 3.25,
  corePos: { x: 41.2, y: 0.5, z: 12 },
  coreStopDistance: 4.0,
  startingCredits: 680,
  coreHp: 100,
  prepFirst: 16,
  prepNext: 9,
  totalWaves: 12,
});

// Catmull-Rom control points (x, z); y is derived from the path elevation.
export const PATH_POINTS = [
  [-51, -18.5], [-44, -18.5], [-37, -18.5], [-30.2, -18.0], [-27.4, -14.6],
  [-27.2, -8.0], [-27.2, 0.0], [-26.4, 6.8], [-22.4, 10.1], [-14.0, 10.3],
  [-6.0, 10.3], [-1.9, 8.2], [-0.6, 4.0], [-0.6, -3.5], [-0.6, -9.8],
  [1.2, -14.2], [5.6, -15.7], [14.0, -15.7], [22.5, -15.7], [27.6, -13.5],
  [29.4, -8.5], [29.4, 0.0], [30.6, 7.2], [34.2, 10.6], [39.5, 12.0], [48, 12.0],
];

export const ENEMIES = {
  scout: {
    id: 'scout', name: '沙狐侦察车', short: '侦察车', hp: 62, speed: 4.6, armor: 0,
    reward: 10, coreDamage: 4, radius: 1.35, flying: false, barWidth: 46, barY: 2.2,
    explosion: 1.0, smokeAt: 0.5, score: 10, desc: '高速轻型侦察车，装甲薄弱。',
  },
  apc: {
    id: 'apc', name: '铁壁装甲车', short: '装甲车', hp: 225, speed: 2.95, armor: 0.12,
    reward: 17, coreDamage: 8, radius: 1.55, flying: false, barWidth: 54, barY: 2.75,
    explosion: 1.35, smokeAt: 0.5, score: 20, desc: '六轮装甲输送车，具备一定防护。',
  },
  tank: {
    id: 'tank', name: '重锤主战坦克', short: '主战坦克', hp: 760, speed: 1.95, armor: 0.28,
    reward: 36, coreDamage: 16, radius: 1.9, flying: false, barWidth: 66, barY: 3.25,
    explosion: 1.9, smokeAt: 0.55, score: 45, desc: '重型复合装甲，建议使用电磁炮或导弹。',
  },
  drone: {
    id: 'drone', name: '蜂刺无人机', short: '无人机', hp: 128, speed: 3.5, armor: 0,
    reward: 15, coreDamage: 6, radius: 1.35, flying: true, barWidth: 46, barY: 1.65,
    explosion: 1.15, smokeAt: 0.45, score: 18, desc: '低空突防的武装无人机，迫击炮无法命中。',
  },
  boss: {
    id: 'boss', name: '利维坦', short: '陆行要塞', hp: 5600, speed: 1.22, armor: 0.32,
    reward: 240, coreDamage: 46, radius: 2.7, flying: false, barWidth: 120, barY: 5.6,
    explosion: 3.4, smokeAt: 0.6, score: 200, desc: '超重型陆行要塞，拥有厚重装甲与巨大结构。',
  },
};

export const TOWERS = {
  vulcan: {
    id: 'vulcan', name: '火神近防炮', short: '火神', code: 'VULCAN', tag: '速射 / 对空对地',
    cost: 120, upgrades: [105, 185], accent: '#ff9c3c', accentHex: 0xff9c3c,
    targetsAir: true, description: '六管旋转机炮，以密集弹幕撕碎轻型目标，可有效拦截无人机。',
    levels: [
      { damage: 9, interval: 0.10, range: 15.5, crit: 0.08 },
      { damage: 14, interval: 0.092, range: 16.8, crit: 0.12 },
      { damage: 21, interval: 0.082, range: 18.2, crit: 0.18 },
    ],
  },
  mortar: {
    id: 'mortar', name: '震雷迫击炮', short: '震雷', code: 'THUNDER', tag: '范围爆破 / 仅对地',
    cost: 190, upgrades: [155, 265], accent: '#ffd15c', accentHex: 0xffd15c,
    targetsAir: false, description: '重型高爆迫击炮，对密集地面集群造成大范围溅射伤害。',
    levels: [
      { damage: 62, interval: 2.35, range: 26, splash: 4.1 },
      { damage: 98, interval: 2.15, range: 27.5, splash: 4.6 },
      { damage: 150, interval: 1.95, range: 29, splash: 5.2 },
    ],
  },
  railgun: {
    id: 'railgun', name: '雷矛电磁炮', short: '雷矛', code: 'RAILGUN', tag: '穿透 / 反装甲',
    cost: 270, upgrades: [225, 345], accent: '#55b9ff', accentHex: 0x55b9ff,
    targetsAir: true, description: '超高速电磁弹丸贯穿直线上的多个目标，并忽视大部分装甲。',
    levels: [
      { damage: 195, interval: 2.2, range: 36, pierceCount: 3, armorPierce: 0.72, width: 1.15 },
      { damage: 325, interval: 2.0, range: 37.5, pierceCount: 4, armorPierce: 0.86, width: 1.3 },
      { damage: 530, interval: 1.82, range: 39, pierceCount: 6, armorPierce: 1.0, width: 1.5 },
    ],
  },
  missile: {
    id: 'missile', name: '蜂群导弹阵地', short: '蜂群', code: 'SWARM', tag: '追踪 / 对空强化',
    cost: 210, upgrades: [175, 285], accent: '#ff6a4d', accentHex: 0xff6a4d,
    targetsAir: true, description: '齐射制导导弹追踪目标，对空中单位造成额外伤害并附带小范围爆炸。',
    levels: [
      { damage: 60, interval: 2.0, range: 28, missiles: 2, splash: 1.9, airMult: 1.4 },
      { damage: 86, interval: 1.9, range: 29.5, missiles: 3, splash: 2.1, airMult: 1.5 },
      { damage: 122, interval: 1.8, range: 31, missiles: 4, splash: 2.3, airMult: 1.6 },
    ],
  },
  tesla: {
    id: 'tesla', name: '雷霆电弧塔', short: '雷霆', code: 'ARC', tag: '连锁 / 减速',
    cost: 170, upgrades: [145, 235], accent: '#b08cff', accentHex: 0xb08cff,
    targetsAir: true, description: '释放高压电弧在多个目标间跳跃，并使目标短暂减速。',
    levels: [
      { damage: 27, interval: 0.7, range: 11.5, chain: 3, slow: 0.25, slowTime: 1.4 },
      { damage: 41, interval: 0.64, range: 12.5, chain: 4, slow: 0.30, slowTime: 1.6 },
      { damage: 64, interval: 0.58, range: 13.5, chain: 5, slow: 0.36, slowTime: 1.8 },
    ],
  },
  cryo: {
    id: 'cryo', name: '霜环冰封塔', short: '霜环', code: 'CRYO', tag: '范围冻结 / 强减速',
    cost: 150, upgrades: [125, 205], accent: '#62e2ff', accentHex: 0x62e2ff,
    targetsAir: true, description: '周期性释放低温冲击波，对范围内全部敌军（含空中）造成伤害并施加强力减速，为首领战争取输出时间。',
    levels: [
      { damage: 16, interval: 1.15, range: 10.5, slow: 0.40, slowTime: 2.2 },
      { damage: 26, interval: 1.05, range: 11.2, slow: 0.46, slowTime: 2.5 },
      { damage: 42, interval: 0.95, range: 12.0, slow: 0.52, slowTime: 2.8 },
    ],
  },
  flame: {
    id: 'flame', name: '熔炉喷火塔', short: '熔炉', code: 'PYRO', tag: '扇形灼烧 / 持续燃烧',
    cost: 140, upgrades: [120, 200], accent: '#ff5a2e', accentHex: 0xff5a2e,
    targetsAir: false, description: '近距离向扇形区域持续喷射高温燃油，命中即点燃目标并造成持续燃烧伤害。仅能攻击地面单位。',
    levels: [
      { damage: 7, interval: 0.12, range: 8.6, cone: 0.42, burnDps: 16, burnTime: 2.4 },
      { damage: 10, interval: 0.11, range: 9.4, cone: 0.45, burnDps: 26, burnTime: 2.8 },
      { damage: 14, interval: 0.10, range: 10.3, cone: 0.48, burnDps: 40, burnTime: 3.2 },
    ],
  },
  emp: {
    id: 'emp', name: '脉冲震荡塔', short: '脉冲', code: 'PULSE', tag: '群体眩晕 / 削弱装甲',
    cost: 220, upgrades: [185, 290], accent: '#a6ff4a', accentHex: 0xa6ff4a,
    targetsAir: true, description: '蓄能后释放全域电磁脉冲，使范围内所有敌军短暂瘫痪，并永久削弱其装甲值。对首领眩晕效果衰减。',
    levels: [
      { damage: 30, interval: 5.2, range: 9.6, stun: 0.85, bossStun: 0.28, armorShred: 0.14 },
      { damage: 48, interval: 4.8, range: 10.4, stun: 1.05, bossStun: 0.34, armorShred: 0.20 },
      { damage: 74, interval: 4.4, range: 11.2, stun: 1.30, bossStun: 0.40, armorShred: 0.28 },
    ],
  },
  laser: {
    id: 'laser', name: '天穹光矛', short: '天穹', code: 'HELIOS', tag: '持续激光 / 首领克星',
    cost: 290, upgrades: [240, 370], accent: '#ff5fc8', accentHex: 0xff5fc8,
    targetsAir: true, description: '锁定单一目标持续照射高能光束，照射时间越长输出越高（最高 2.4 倍），适合熔穿重装甲与首领。',
    levels: [
      { dps: 36, range: 30, rampTime: 2.2, rampMax: 2.4, armorPierce: 0.35 },
      { dps: 56, range: 32, rampTime: 2.0, rampMax: 2.4, armorPierce: 0.48 },
      { dps: 84, range: 34, rampTime: 1.8, rampMax: 2.4, armorPierce: 0.60 },
    ],
  },
};

export const TOWER_ORDER = ['vulcan', 'mortar', 'railgun', 'missile', 'tesla', 'cryo', 'flame', 'emp', 'laser'];

export const WAVE_HP_GROWTH = 0.105;
export const WAVE_HP_QUAD = 0.0105;

export function hpMultiplier(wave) {
  const n = Math.max(0, wave - 1);
  return 1 + WAVE_HP_GROWTH * n + WAVE_HP_QUAD * n * n;
}

export function rewardMultiplier(wave) {
  return 1 + 0.035 * Math.max(0, wave - 1);
}

export const WAVES = [
  {
    name: '侦察前哨', sub: '沙狐侦察车试探防线', clearBonus: 85,
    groups: [{ type: 'scout', count: 6, interval: 1.25, delay: 0 }],
  },
  {
    name: '装甲斥候', sub: '轻型装甲车混编推进', clearBonus: 95,
    groups: [
      { type: 'scout', count: 8, interval: 1.05, delay: 0 },
      { type: 'apc', count: 2, interval: 2.6, delay: 5.0 },
    ],
  },
  {
    name: '铁壁纵队', sub: '六轮装甲车集群', clearBonus: 105,
    groups: [
      { type: 'apc', count: 6, interval: 2.0, delay: 0 },
      { type: 'scout', count: 6, interval: 0.9, delay: 6.5 },
    ],
  },
  {
    name: '重锤登场', sub: '主战坦克首次投入战场', clearBonus: 120,
    groups: [
      { type: 'tank', count: 2, interval: 5.0, delay: 0.5 },
      { type: 'scout', count: 7, interval: 0.95, delay: 2.5 },
      { type: 'drone', count: 4, interval: 1.3, delay: 11.0 },
    ],
  },
  {
    name: '蜂群突袭', sub: '无人机低空突防，注意防空', clearBonus: 130,
    groups: [
      { type: 'drone', count: 7, interval: 1.0, delay: 0 },
      { type: 'scout', count: 8, interval: 0.8, delay: 2.5 },
      { type: 'apc', count: 4, interval: 2.2, delay: 9.0 },
    ],
  },
  {
    name: '利维坦', sub: '首领 · 陆行要塞逼近', clearBonus: 190, boss: '利维坦',
    groups: [
      { type: 'apc', count: 6, interval: 1.8, delay: 0 },
      { type: 'scout', count: 6, interval: 0.9, delay: 4.0 },
      { type: 'boss', count: 1, interval: 1, delay: 12.0, hpScale: 0.92 },
    ],
  },
  {
    name: '钢铁洪流', sub: '重型装甲编队碾压而来', clearBonus: 155,
    groups: [
      { type: 'tank', count: 4, interval: 4.2, delay: 0.5 },
      { type: 'drone', count: 6, interval: 1.1, delay: 4.0 },
      { type: 'scout', count: 6, interval: 0.85, delay: 9.0 },
    ],
  },
  {
    name: '天幕蜂群', sub: '大规模无人机空袭', clearBonus: 165,
    groups: [
      { type: 'drone', count: 12, interval: 0.8, delay: 0 },
      { type: 'apc', count: 8, interval: 1.7, delay: 3.0 },
    ],
  },
  {
    name: '破阵者', sub: '坦克与侦察车协同突击', clearBonus: 175,
    groups: [
      { type: 'tank', count: 5, interval: 3.8, delay: 0.5 },
      { type: 'scout', count: 10, interval: 0.7, delay: 3.0 },
      { type: 'apc', count: 4, interval: 2.0, delay: 10.0 },
    ],
  },
  {
    name: '联合打击群', sub: '空地一体混编纵队', clearBonus: 185,
    groups: [
      { type: 'tank', count: 4, interval: 4.4, delay: 0.5 },
      { type: 'drone', count: 9, interval: 0.9, delay: 2.5 },
      { type: 'apc', count: 8, interval: 1.6, delay: 6.0 },
    ],
  },
  {
    name: '最后屏障', sub: '精英装甲集群', clearBonus: 205,
    groups: [
      { type: 'tank', count: 6, interval: 3.6, delay: 0.5 },
      { type: 'drone', count: 10, interval: 0.85, delay: 4.0 },
      { type: 'apc', count: 6, interval: 1.8, delay: 10.0 },
    ],
  },
  {
    name: '最终决战', sub: '首领 · 天谴级要塞降临', clearBonus: 400, boss: '天谴',
    groups: [
      { type: 'apc', count: 6, interval: 1.7, delay: 0 },
      { type: 'tank', count: 4, interval: 4.0, delay: 3.0 },
      { type: 'scout', count: 6, interval: 0.8, delay: 8.0 },
      { type: 'boss', count: 1, interval: 1, delay: 14.0, hpScale: 1.9, name: '天谴 · 终极要塞', scale: 1.28 },
    ],
  },
];

// ---------- ENDLESS MODE ----------
// Procedural wave generator: every 5th wave is a boss wave. Enemy HP still scales with hpMultiplier(wave).
export function rewardMultiplierEndless(wave) {
  return 1 + 0.05 * Math.max(0, wave - 1);
}

export function endlessWaveConfig(wave) {
  const n = Math.max(1, wave);
  const isBoss = n % 5 === 0;
  const bossIndex = Math.floor((n - 1) / 5);
  const cycle = (n - 1) % 4;
  const names = ['持续消耗', '装甲洪流', '蜂群压境', '混编突击'];
  const factor = Math.min(3.0, 0.64 + 0.36 * Math.pow(1.085, n - 1));
  const c = (base) => Math.max(1, Math.round(base * factor));
  const iv = (base) => Math.max(0.42, base * Math.pow(0.985, n - 1));
  const groups = [];
  if (isBoss) {
    const twin = bossIndex >= 2 && bossIndex % 2 === 0;
    groups.push({ type: 'apc', count: c(4) + Math.min(6, bossIndex), interval: iv(1.7), delay: 0 });
    groups.push({ type: 'scout', count: c(5), interval: iv(0.9), delay: 3.0 });
    groups.push({ type: 'drone', count: c(4), interval: iv(1.05), delay: 6.5 });
    groups.push({ type: 'tank', count: Math.max(1, c(2)), interval: Math.max(2.6, iv(4.0)), delay: 9.0 });
    groups.push({
      type: 'boss', count: twin ? 2 : 1, interval: 2.6, delay: 14.0,
      hpScale: 0.95 + 0.07 * Math.min(8, bossIndex),
      name: twin ? '双生 · 无尽要塞' : '无尽 · 陆行要塞',
      scale: 1.0 + Math.min(0.28, bossIndex * 0.035),
    });
  } else if (cycle === 0) {
    groups.push({ type: 'scout', count: c(8), interval: iv(0.95), delay: 0 });
    groups.push({ type: 'apc', count: c(4), interval: iv(2.0), delay: 4.0 });
    if (n >= 3) groups.push({ type: 'drone', count: c(4), interval: iv(1.15), delay: 8.5 });
  } else if (cycle === 1) {
    groups.push({ type: 'tank', count: Math.max(2, c(2)), interval: Math.max(2.8, iv(4.4)), delay: 0.5 });
    groups.push({ type: 'apc', count: c(5), interval: iv(1.7), delay: 3.0 });
    groups.push({ type: 'scout', count: c(6), interval: iv(0.8), delay: 8.0 });
  } else if (cycle === 2) {
    groups.push({ type: 'drone', count: c(8), interval: iv(0.85), delay: 0 });
    groups.push({ type: 'scout', count: c(6), interval: iv(0.75), delay: 3.0 });
    if (n >= 4) groups.push({ type: 'tank', count: Math.max(1, c(2)), interval: Math.max(3.0, iv(4.2)), delay: 9.0 });
  } else {
    groups.push({ type: 'tank', count: Math.max(2, c(2)), interval: Math.max(2.8, iv(3.8)), delay: 0.5 });
    groups.push({ type: 'drone', count: c(6), interval: iv(0.9), delay: 3.0 });
    groups.push({ type: 'apc', count: c(5), interval: iv(1.6), delay: 7.0 });
    groups.push({ type: 'scout', count: c(6), interval: iv(0.75), delay: 11.0 });
  }
  return {
    name: isBoss ? `无尽首领 · ${bossIndex + 1} 号` : `无尽 · ${names[cycle]}`,
    sub: isBoss ? '高密度混编护航 · 摧毁陆行要塞' : `第 ${n} 波无尽攻势 · 强度持续攀升`,
    clearBonus: Math.round(95 + n * 12 + (isBoss ? 160 : 0)),
    boss: isBoss ? '无尽要塞' : undefined,
    groups,
  };
}

export function getWaveConfig(mode, wave) {
  if (mode === 'endless') return endlessWaveConfig(wave);
  return WAVES[wave - 1] || null;
}

export function buildSpawnQueue(waveNumber, mode = 'campaign') {
  const wave = mode === 'endless' ? endlessWaveConfig(waveNumber) : WAVES[waveNumber - 1];
  if (!wave) return [];
  const queue = [];
  for (const g of wave.groups) {
    for (let i = 0; i < g.count; i++) {
      queue.push({
        time: g.delay + i * g.interval,
        type: g.type,
        hpScale: g.hpScale || 1,
        name: g.name || null,
        scale: g.scale || 1,
        lane: ((i * 37 + (g.delay * 13 | 0)) % 9 - 4) / 5.2,
      });
    }
  }
  queue.sort((a, b) => a.time - b.time);
  return queue;
}