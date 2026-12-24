import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-zero-copy',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--window-size=1440,900', '--force-device-scale-factor=1', '--hide-scrollbars', '--mute-audio'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('crash', () => console.log('[CRASH]'));
try {
await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 40000 });
const measure = async (label) => {
  await page.waitForTimeout(900);
  const d = await page.evaluate(() => new Promise((resolve) => {
    const arr = []; let last = performance.now(); let n = 0; const t0 = last;
    function f(t) { arr.push(t - last); last = t; if (++n < 120 && t - t0 < 4000) requestAnimationFrame(f); else {
      const a = arr.slice(6).sort((x, y) => x - y); const sum = a.reduce((p, c) => p + c, 0);
      const app = window.__TD_TEST__.app;
      resolve({ fps: +(1000 / (sum / a.length)).toFixed(1), avg: +(sum / a.length).toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), q: app.quality.qualityKey, dpr: +app.perf.dpr.toFixed(2), res: app.perf.resW + 'x' + app.perf.resH, calls: app.perf.calls, tris: app.perf.tris, enemies: app.game.enemies.length, towers: app.game.towers.length });
    } }
    requestAnimationFrame(f);
  }));
  console.log(label.padEnd(30), JSON.stringify(d));
};
await page.waitForTimeout(1500);
await measure('menu (auto default)');
await measure('menu (auto +1.5s)');
const setQ = async (q) => { await page.evaluate((q) => { const a = window.__TD_TEST__.app; a.settings.quality = q; a.quality.apply(q, true); }, q); };
await setQ('high'); await measure('menu manual high');
await setQ('performance'); await measure('menu manual performance');
await setQ('balanced');
await page.click('#btn-start');
await measure('game prep (balanced)');
await page.evaluate(() => {
  const a = window.__TD_TEST__.app, g = a.game;
  g.setInfiniteCredits(true);
  const spots = [[-23.5,-13],[-17.5,14],[30.5,12.5],[32,-13],[-23.5,-7],[-23.5,-1],[-5.5,14],[-4,-11.5],[0.5,11],[24.5,-19],[26,3.5],[-14.5,6.5],[-7,6.5],[3.5,-10]];
  const types = ['vulcan','mortar','railgun','missile','tesla','vulcan','mortar','missile','tesla','railgun','missile','tesla','mortar','vulcan'];
  for (let i = 0; i < spots.length; i++) { const r = g.tryBuild(types[i], spots[i][0], spots[i][1]); if (r.ok) { g.upgradeTower(g.towers[g.towers.length-1]); g.upgradeTower(g.towers[g.towers.length-1]); } }
  g.setInfiniteCredits(false);
});
await measure('14 towers L3 (balanced)');
await page.evaluate(() => { const g = window.__TD_TEST__.app.game; g.dev.unlocked = true; g.dev.coreInvincible = true; let guard = 0; while (g.state === 'playing' && g.wave < 12 && guard++ < 50) g.devNextWave(); g.setSpeed(8); });
await page.waitForFunction(() => { const g = window.__TD_TEST__.game; const b = g.getBoss(); return b && b.u > 0.05; }, null, { timeout: 30000 }).catch(() => {});
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.game.setSpeed(1); a.game.dev.unlocked = false; });
await measure('wave 12 boss + 14 towers L3');
await page.evaluate(() => { const g = window.__TD_TEST__.app.game; for (let i = 0; i < 8; i++) g.devSpawn(['tank','apc','drone','scout'][i % 4]); });
await measure('wave 12 boss + 8 spawned');
const variants = [['ultra', 'ultra'], ['high', 'high'], ['performance', 'performance'], ['low', 'low']];
for (const [k] of variants) { await setQ(k); await measure('wave12 manual ' + k); }
} catch (e) { console.log('ERR', e.message); } finally { await browser.close(); }