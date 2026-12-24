// Dev screenshot: boot, start campaign, run a few seconds, capture. node tools/shot-tex.mjs
import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 400)); });
await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__TD_READY__ === true', null, { timeout: 150000 });
await page.waitForTimeout(800);
await page.click('#btn-start');
await page.waitForTimeout(2500);
await page.screenshot({ path: 'release/shots/tex-check-02-battle.png' });
// force a wave so units + towers show
await page.evaluate(() => {
  const T = window.__TD_TEST__; const g = T.game;
  try { g.startWave && g.startWave(); } catch (e) {}
});
await page.waitForTimeout(4000);
await page.screenshot({ path: 'release/shots/tex-check-03-wave.png' });
console.log('errs:', JSON.stringify(errs));
await browser.close();