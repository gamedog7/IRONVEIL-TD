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
await page.waitForTimeout(500);
const test = async (label, cfg) => {
  await page.evaluate(async (cfg) => {
    const a = window.__TD_TEST__.app;
    const mod = await import('./js/quality.js');
    const base = mod.QUALITY_PRESETS.high;
    mod.QUALITY_PRESETS.high = Object.assign({}, base, cfg);
    a.settings.quality = 'high';
    a.quality.apply('high', true);
  }, cfg);
  await page.waitForTimeout(cfg.wait || 3200);
  const s = await page.evaluate(() => {
    const a = window.__TD_TEST__.app;
    return { fps: +a.perf.fps.toFixed(1), ms: +a.perf.frameMs.toFixed(1), low: +a.perf.low1.toFixed(1), res: a.perf.resW + 'x' + a.perf.resH, calls: a.perf.calls, tris: a.perf.tris, bloom: a.perf.bloomOn, msaa: a.perf.msaa };
  });
  console.log(label.padEnd(42), JSON.stringify(s));
};
await test('scale1.0 shadow2048 bloom msaa2 (orig high)', { scale: 1.0, shadow: 2048, bloom: true, msaa: 2 });
await test('scale1.0 shadow2048 bloom msaa0', { scale: 1.0, shadow: 2048, bloom: true, msaa: 0 });
await test('scale1.0 shadow1024 bloom msaa0', { scale: 1.0, shadow: 1024, bloom: true, msaa: 0 });
await test('scale1.0 shadow2048 nobloom msaa0', { scale: 1.0, shadow: 2048, bloom: false, msaa: 0 });
await test('scale1.0 shadow1024 nobloom msaa0', { scale: 1.0, shadow: 1024, bloom: false, msaa: 0 });
await test('scale1.0 shadow0 bloom msaa0', { scale: 1.0, shadow: 0, bloom: true, msaa: 0 });
await test('scale1.12 shadow2048 bloom msaa0', { scale: 1.12, shadow: 2048, bloom: true, msaa: 0 });
await test('scale0.86 shadow1024 bloom msaa0 (bal)', { scale: 0.86, shadow: 1024, bloom: true, msaa: 0 });
await browser.close();