// Lightweight verification of the packaged IRONVEIL-TD.exe via WebView2 remote debugging (CDP).
// Usage: set IRONVEIL_DEBUG_PORT=9333 then start IRONVEIL-TD.exe, then: node verify-exe.mjs
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'release', 'shots');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

const KEY_GROUPED = '5WEQE-6RXR8-G2K51-DKXFX-DFFMQ-2DQ5G-538ZJ-SDJ4S-RPE92-HTM8F';
const port = process.env.IRONVEIL_DEBUG_PORT || '9333';
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
let exitCode = 0;
try {
  let page = null;
  for (let i = 0; i < 40 && !page; i++) {
    for (const c of browser.contexts()) for (const p of c.pages()) if (p.url().includes('ironveil.local')) page = p;
    if (!page) await sleep(500);
  }
  if (!page) throw new Error('ironveil.local page not found via CDP');
  console.log('page url:', page.url());
  // Reload with the test hook enabled (same virtual host, allowed by host navigation whitelist)
  await page.goto('https://ironveil.local/index.html?test=1', { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 40000 });
  await sleep(1800);
  const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, gpu: window.__TD_TEST__?.rig?.info?.renderer ?? null }));
  console.log('viewport:', JSON.stringify(vp));
  check('EXE page boot ready', await page.evaluate(() => window.__TD_READY__ === true && document.getElementById('boot-error').classList.contains('hidden')));
  await page.screenshot({ path: path.join(outDir, 'exe-01-menu.png') });

  // Start a run
  await page.click('#btn-start');
  await sleep(2500);
  const st1 = await page.evaluate(() => { const a = window.__TD_TEST__.app; return { gs: a.game.state, mode: document.body.className }; });
  check('start run enters playing state', st1.gs === 'playing', JSON.stringify(st1));
  await page.screenshot({ path: path.join(outDir, 'exe-02-play.png') });

  // Developer mode: paste the grouped key into the input (tests full paste path)
  await page.evaluate(() => { const a = window.__TD_TEST__.app; if (a.state !== 'menu') a.returnToMenu(); });
  await sleep(800);
  const menuOpen = await page.evaluate(() => window.__TD_TEST__.app.state === 'menu' && !document.getElementById('start-screen').classList.contains('hidden'));
  check('returned to main menu', menuOpen);
  await page.click('#btn-dev-start');
  await sleep(500);
  check('dev modal opens', await page.evaluate(() => !document.getElementById('dev-modal').classList.contains('hidden')));
  await page.fill('#dev-key-input', KEY_GROUPED);
  await sleep(200);
  const meta = await page.evaluate(() => ({ n: document.getElementById('dev-char-count').textContent.trim(), vlen: document.getElementById('dev-key-input').value.length }));
  check('grouped key pasted & normalized to 50', meta.n === '50 / 50', JSON.stringify(meta));
  await page.click('#btn-dev-unlock');
  await page.waitForFunction(() => window.__TD_TEST__.game.dev.unlocked === true, null, { timeout: 20000 }).catch(() => {});
  await sleep(600);
  const st2 = await page.evaluate(() => { const a = window.__TD_TEST__.app; return { unlocked: a.game.dev.unlocked, modalHidden: document.getElementById('dev-modal').classList.contains('hidden'), panelOpen: !document.getElementById('dev-panel').classList.contains('hidden'), devMode: document.body.classList.contains('dev-mode') }; });
  check('250-bit key unlocks developer mode', st2.unlocked && st2.modalHidden && st2.panelOpen && st2.devMode, JSON.stringify(st2));
  await page.screenshot({ path: path.join(outDir, 'exe-03-dev-panel.png') });

  // Relock and confirm
  if (st2.panelOpen) await page.click('#dev-relock');
  await sleep(400);
  const st3 = await page.evaluate(() => { const a = window.__TD_TEST__.app; return { unlocked: a.game.dev.unlocked, devMode: document.body.classList.contains('dev-mode') }; });
  check('relock clears developer mode', !st3.unlocked && !st3.devMode, JSON.stringify(st3));

  const failed = results.filter((r) => !r.ok).length;
  console.log(`SUMMARY: ${results.length - failed}/${results.length} passed`);
  if (failed) exitCode = 1;
} catch (err) {
  console.error('VERIFY ERROR:', err?.message || err);
  exitCode = 1;
} finally {
  // Do NOT call browser.close(): that would kill the WebView2 browser. Just exit; EXE stays open.
  process.exit(exitCode);
}