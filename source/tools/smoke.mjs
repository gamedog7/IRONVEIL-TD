import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const outDir = 'C:/Users/ausscc/Doubao/chats/2026-12-20/new-chat/source/release/shots';
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: [
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-zero-copy',
    '--window-size=1440,900', '--force-device-scale-factor=1', '--hide-scrollbars', '--mute-audio',
  ],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'load' });
await page.waitForFunction(() => window.__TD_READY__ === true || !document.getElementById('boot-error').classList.contains('hidden'), null, { timeout: 40000 }).catch((e) => logs.push('[wait timeout] ' + e.message));
await page.waitForTimeout(2500);
const info = await page.evaluate(() => ({
  ready: window.__TD_READY__,
  error: document.getElementById('boot-error').innerText,
  gpu: window.__TD_TEST__?.app.gpuName,
  perf: window.__TD_TEST__?.app.perf,
  quality: window.__TD_TEST__?.app.quality?.qualityKey,
  software: window.__TD_TEST__?.app.quality?.isSoftware,
  displayHz: window.__TD_TEST__?.app.quality?.displayHz,
  cam: window.__TD_TEST__?.app.camera.position.toArray(),
  bodyClasses: document.body.className,
}));
console.log(JSON.stringify(info, null, 2));
console.log(logs.join('\n'));
await page.screenshot({ path: path.join(outDir, 'menu-01.png') });
await browser.close();