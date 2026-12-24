import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const outDir = 'C:/Users/ausscc/Doubao/chats/2026-12-20/new-chat/source/release/shots';
fs.mkdirSync(outDir, { recursive: true });
const headful = !process.argv.includes('--headless');
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: !headful,
  args: [
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-zero-copy',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--window-size=1440,900', '--hide-scrollbars', '--mute-audio',
  ],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() !== 'verbose' && m.type() !== 'log') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
page.on('crash', () => logs.push('[CRASH] page crashed'));
const shot = (name) => page.screenshot({ path: path.join(outDir, name) });
const sleep = (ms) => page.waitForTimeout(ms);
const perf = async (label) => {
  const d = await page.evaluate(() => new Promise((resolve) => {
    const arr = []; let last = performance.now(); let n = 0;
    function f(t) { arr.push(t - last); last = t; if (++n < 150) requestAnimationFrame(f); else {
      const a = arr.slice(8).sort((x, y) => x - y); const sum = a.reduce((p, c) => p + c, 0);
      resolve({ fps: +(1000 / (sum / a.length)).toFixed(1), avg: +(sum / a.length).toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1) });
    } }
    requestAnimationFrame(f);
  }));
  const info = await page.evaluate(() => { const a = window.__TD_TEST__.app; return { q: a.quality.qualityKey, dpr: +a.perf.dpr.toFixed(2), res: a.perf.resW + 'x' + a.perf.resH, calls: a.perf.calls, tris: a.perf.tris, enemies: a.game.enemies.length, towers: a.game.towers.length }; });
  console.log('PERF', label.padEnd(22), JSON.stringify({ ...d, ...info }));
};

await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 40000 });
await sleep(2500);
await perf('menu');
await shot('01-menu.png');

// ---- start game
await page.click('#btn-start');
await sleep(1600);
await perf('game prep');
await shot('02-game-start.png');
console.log('state after start:', await page.evaluate(() => { const a = window.__TD_TEST__.app; return JSON.stringify({ state: a.state, gs: a.game.state, phase: a.game.phase, credits: a.game.credits, wave: a.game.wave, startOff: document.getElementById('start-screen').className, hud: document.getElementById('hud').className }); }));

// ---- find valid build spots adjacent to path
const spots = await page.evaluate(() => {
  const { app } = window.__TD_TEST__; const g = app.game; const out = [];
  for (let x = -34; x <= 34; x += 1.5) for (let z = -19; z <= 19; z += 1.5) {
    if (!g.canPlace('vulcan', x, z).ok) continue;
    const pd = app.world.pathDistance(x, z).dist;
    if (pd > 9) continue;
    const u = app.world.pathDistance(x, z).u ?? 0.5;
    if (u < 0.08 || u > 0.93) continue;
    const p = app.projectPoint(x, app.world.terrainHeight(x, z), z);
    if (!p.visible || p.x < 380 || p.x > 1380 || p.y < 120 || p.y > 760) continue;
    out.push({ x, z, pd: +pd.toFixed(1), u: +u.toFixed(2), sx: Math.round(p.x), sy: Math.round(p.y) });
  }
  out.sort((a, b) => a.pd - b.pd);
  // keep spaced spots
  const pick = [];
  for (const s of out) { if (pick.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 5.2)) pick.push(s); if (pick.length >= 14) break; }
  return pick;
});
console.log('build spots:', JSON.stringify(spots));

// ---- select vulcan via build card click (real UI)
await page.click('#build-bar [data-type="vulcan"]');
await sleep(200);
const sp0 = spots[0];
await page.mouse.move(sp0.sx, sp0.sy);
await sleep(450);
await shot('03-build-ghost.png');
console.log('hover ghost:', await page.evaluate(() => { const a = window.__TD_TEST__.app; return JSON.stringify({ vis: a.ghostGroup.visible, valid: a.hover.valid, reason: a.hover.reason, ring: a.rangeRing.visible }); }));
await page.mouse.click(sp0.sx, sp0.sy);
await sleep(600);
console.log('after build click:', await page.evaluate(() => { const a = window.__TD_TEST__.app; return JSON.stringify({ towers: a.game.towers.length, credits: a.game.credits, buildType: a.game.buildType }); }));

// build more mixed towers via game API for speed
const built = await page.evaluate((spots) => {
  const { app } = window.__TD_TEST__; const g = app.game; const types = ['mortar', 'railgun', 'missile', 'tesla', 'vulcan', 'missile', 'mortar', 'tesla', 'vulcan', 'railgun'];
  const res = [];
  for (let i = 1; i < Math.min(spots.length, 9); i++) {
    const r = g.tryBuild(types[i - 1], spots[i].x, spots[i].z);
    res.push(r.ok ? types[i - 1] : ('FAIL:' + r.reason));
  }
  return { res, towers: g.towers.length, credits: Math.floor(g.credits) };
}, spots);
console.log('built:', JSON.stringify(built));
await sleep(700);
await shot('04-first-towers.png');
await perf('menu idle 9 towers');

// cleanup for later interactions
console.log('LOGS:\n' + logs.join('\n'));
await browser.close();