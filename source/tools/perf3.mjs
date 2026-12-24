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
await page.waitForTimeout(600);

const test = async (label, cfg) => {
  await page.evaluate(async (cfg) => {
    const a = window.__TD_TEST__.app;
    const mod = await import('./js/quality.js');
    const base = mod.QUALITY_PRESETS.high;
    mod.QUALITY_PRESETS.high = Object.assign({}, base, cfg.preset || {});
    a.settings.quality = 'high';
    a.quality.apply('high', true);
    if (cfg.env === 'off') { a.__env = a.scene.environment; a.scene.environment = null; a.scene.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); } }); }
    else if (cfg.env === 'on' && a.__env !== undefined) { a.scene.environment = a.__env; a.scene.traverse(o => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); } }); }
    if (cfg.hide && !a.__hidden) { a.__hidden = []; a.scene.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position && o.geometry.attributes.position.count > 20000) { a.__hidden.push(o); } }); a.__hidden.forEach(o => o.visible = cfg.hide !== 'all'); }
    if (cfg.hide === 'none' && a.__hidden) a.__hidden.forEach(o => o.visible = true);
  }, cfg);
  await page.waitForTimeout(1500);
  const s = await page.evaluate(() => new Promise((resolve) => {
    const d = []; let last = performance.now(); let n = 0;
    function f(t) { d.push(t - last); last = t; if (++n < 200) requestAnimationFrame(f); else {
      const a = d.slice(10).sort((x, y) => x - y); const sum = a.reduce((p, c) => p + c, 0);
      resolve({ fps: +(1000 / (sum / a.length)).toFixed(1), avg: +(sum / a.length).toFixed(2), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), max: +a[a.length - 1].toFixed(1) });
    } }
    requestAnimationFrame(f);
  }));
  console.log(label.padEnd(46), JSON.stringify(s));
};
const base = { scale: 1.0, shadow: 1024, shadowEvery: 2, bloom: true, msaa: 0 };
await test('baseline high s1.0 1024 sh every2', { preset: base, env: 'on' });
await test('env OFF', { preset: base, env: 'off', hide: 'none' });
await test('env ON again', { preset: base, env: 'on', hide: 'none' });
await test('s0.86 env ON', { preset: { ...base, scale: 0.86 }, env: 'on' });
await test('s0.86 env OFF', { preset: { ...base, scale: 0.86 }, env: 'off' });
await test('s0.86 env ON bloom off', { preset: { ...base, scale: 0.86, bloom: false }, env: 'on' });
await test('s0.86 env ON bloom off shadow off', { preset: { ...base, scale: 0.86, bloom: false, shadow: 0, shadowEvery: 1 }, env: 'on' });
await browser.close();