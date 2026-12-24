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
page.on('crash', () => console.log('[CRASH] page crashed'));
page.on('console', (m) => { if (m.type() === 'error') console.log('[console.error]', m.text()); });
await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 40000 });
await page.waitForTimeout(800);
console.log('initial:', await page.evaluate(() => { const a = window.__TD_TEST__.app; return a.quality.qualityKey + ' / ' + a.quality.currentPreset.label + ' / integrated=' + a.quality.isIntegrated; }));

const test = async (label, cfg) => {
  await page.evaluate(async (cfg) => {
    const a = window.__TD_TEST__.app;
    const mod = await import('./js/quality.js');
    const base = mod.QUALITY_PRESETS.high;
    mod.QUALITY_PRESETS.high = Object.assign({}, base, cfg);
    a.settings.quality = 'high';
    a.quality.apply('high', true);
  }, cfg).catch((e) => console.log('eval err', e.message));
  await page.waitForTimeout(1200);
  const s = await page.evaluate(() => new Promise((resolve) => {
    const d = []; let last = performance.now(); let n = 0;
    function f(t) { d.push(t - last); last = t; if (++n < 180) requestAnimationFrame(f); else {
      const a = d.slice(10).sort((x, y) => x - y); const sum = a.reduce((p, c) => p + c, 0);
      resolve({ fps: +(1000 / (sum / a.length)).toFixed(1), avg: +(sum / a.length).toFixed(2), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), max: +a[a.length - 1].toFixed(1) });
    } }
    requestAnimationFrame(f);
  }));
  console.log(label.padEnd(40), JSON.stringify(s));
};
const b = { shadow: 1024, shadowEvery: 2, bloom: true, msaa: 0 };
await test('balanced 0.86 bloom 1024', { ...b, scale: 0.86 });
await test('high 1.0 bloom 1024', { ...b, scale: 1.0 });
await test('high 1.0 bloom 2048', { ...b, scale: 1.0, shadow: 2048 });
await test('high 1.0 nobloom 1024', { ...b, scale: 1.0, bloom: false });
await test('ultra 1.12 bloom 2048', { ...b, scale: 1.12, shadow: 2048, shadowEvery: 1 });
await browser.close();