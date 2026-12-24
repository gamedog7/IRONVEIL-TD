import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-zero-copy',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--window-size=1440,900', '--hide-scrollbars', '--mute-audio'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 40000 });
await page.waitForTimeout(800);
const measure = async (label) => {
  await page.waitForTimeout(900);
  const s = await page.evaluate(() => new Promise((resolve) => {
    const d = []; let last = performance.now(); let n = 0;
    function f(t) { d.push(t - last); last = t; if (++n < 150) requestAnimationFrame(f); else {
      const a = d.slice(8).sort((x, y) => x - y); const sum = a.reduce((p, c) => p + c, 0);
      const app = window.__TD_TEST__.app;
      resolve({ fps: +(1000 / (sum / a.length)).toFixed(1), avg: +(sum / a.length).toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), q: app.quality.qualityKey, dpr: +app.perf.dpr.toFixed(2), calls: app.perf.calls, tris: app.perf.tris });
    } }
    requestAnimationFrame(f);
  }));
  console.log(label.padEnd(40), JSON.stringify(s));
};
// lock manual balanced
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.settings.quality = 'balanced'; a.quality.apply('balanced', true); });
await measure('menu balanced 0.82');
await page.click('#btn-start');
await measure('game prep balanced 0.82');
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.game.addCredits(5000); const g = a.game;
  const spots = [[-23.5,-13],[-17.5,14],[30.5,12.5],[32,-13],[-23.5,-7],[-23.5,-1],[-5.5,14],[-4,-11.5],[0.5,11],[24.5,-19]];
  window.__spots = spots; window.__types = ['vulcan','mortar','railgun','missile','tesla','vulcan','mortar','missile','tesla','railgun'];
});
for (let i = 0; i < 10; i++) {
  const r = await page.evaluate((i) => { const a = window.__TD_TEST__.app; const r = a.game.tryBuild(window.__types[i], window.__spots[i][0], window.__spots[i][1]); return r.ok ? 'ok' : r.reason; }, i);
  if (r !== 'ok') console.log('build fail', i, r);
  if (i === 0) await measure('game + 1 tower');
  if (i === 2) await measure('game + 3 towers');
  if (i === 4) await measure('game + 5 towers');
  if (i === 9) await measure('game + 10 towers');
}
console.log('tower tri counts:', await page.evaluate(() => { const a = window.__TD_TEST__.app; return a.game.towers.map(t => [t.type, t.headMetal ? Math.round(t.headMetal.geometry.attributes.position.count / 3) : 0, t.baseConcrete ? Math.round(t.baseConcrete.geometry.attributes.position.count / 3) : 0, t.group.children.length]); }));
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.game.buildType = null; a.game.selectedTower = null; a.ui.syncSelection(null, null, null); });
await measure('10 towers, no panel');
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.game.towers.forEach(t => { t.group.visible = false; }); });
await measure('towers hidden (10)');
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.game.towers.forEach(t => { t.group.visible = true; }); a.world.sun.castShadow = false; });
await measure('towers visible, shadow off');
await browser.close();