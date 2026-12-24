import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: false,
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-zero-copy',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--window-size=1440,900', '--force-device-scale-factor=1', '--hide-scrollbars', '--mute-audio'],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 40000 });
const snap = async (label) => {
  const s = await page.evaluate(() => {
    const a = window.__TD_TEST__.app;
    return { q: a.quality.qualityKey, auto: a.settings.quality, fps: +a.perf.fps.toFixed(1), ms: +a.perf.frameMs.toFixed(1), low: +a.perf.low1.toFixed(1), dpr: +a.perf.dpr.toFixed(2), res: a.perf.resW + 'x' + a.perf.resH, calls: a.perf.calls, tris: a.perf.tris, bloom: a.perf.bloomOn, msaa: a.perf.msaa, dyn: +a.quality.autoDyn.toFixed(2), steer: a.quality.lastGovernorAction };
  });
  console.log(label, JSON.stringify(s));
};
await page.waitForTimeout(1500); await snap('t+1.5s');
await page.waitForTimeout(2500); await snap('t+4s');
await page.waitForTimeout(3000); await snap('t+7s');
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.quality.apply('ultra', true); });
await page.waitForTimeout(3000); await snap('manual ultra');
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.quality.apply('high', true); });
await page.waitForTimeout(3000); await snap('manual high');
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.quality.apply('balanced', true); });
await page.waitForTimeout(3000); await snap('manual balanced');
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.quality.apply('performance', true); });
await page.waitForTimeout(3000); await snap('manual performance');
await page.evaluate(() => { const a = window.__TD_TEST__.app; a.quality.apply('low', true); });
await page.waitForTimeout(3000); await snap('manual low');
await browser.close();
