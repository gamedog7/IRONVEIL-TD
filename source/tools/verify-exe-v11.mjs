// Smoke verification of the BUILD 1.1.0 EXE via WebView2 CDP: boot, endless mode entry, 9 tower cards, dev key unlock/relock.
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
  for (let i = 0; i < 160 && !page; i++) {
    for (const c of browser.contexts()) for (const p of c.pages()) if (p.url().includes('ironveil.local')) page = p;
    if (!page) await sleep(500);
  }
  if (!page) throw new Error('ironveil.local page not found via CDP');
  console.log('page url:', page.url());
  await page.goto('https://ironveil.local/index.html?test=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 60000 });
  await sleep(1500);
  const boot = await page.evaluate(() => ({ ready: window.__TD_READY__ === true, err: document.getElementById('boot-error').classList.contains('hidden'), ver: document.querySelector('.start-version')?.textContent || '', endlessBtn: !!document.getElementById('btn-start-endless') }));
  check('EXE boot ready, payload is BUILD 1.1.0', boot.ready && boot.err && boot.ver.includes('1.1.0') && boot.endlessBtn, JSON.stringify(boot));
  await page.screenshot({ path: path.join(outDir, 'exe11-01-menu.png'), timeout: 60000 }).catch(() => {});

  await page.evaluate(() => { window.__clicks = []; document.addEventListener('click', (e) => { window.__clicks.push((e.target.id || e.target.tagName) + '<' + (e.target.closest('button')?.id || '') + '>'); }, true); });
  await page.click('#btn-start-endless');
  await sleep(2500);
  const e1 = await page.evaluate(() => { const { app } = window.__TD_TEST__; return { mode: app.game.mode, state: app.game.state, clicks: window.__clicks, waveLabel: document.getElementById('wave-label').textContent, cards: document.querySelectorAll('#build-bar .tower-card').length, keys: [...document.querySelectorAll('#build-bar .tower-card')].map((c) => c.querySelector('.tc-name')?.textContent || c.title).join(',') }; });
  check('endless mode launches from EXE menu', e1.mode === 'endless' && e1.state === 'playing' && e1.waveLabel.includes('无尽'), JSON.stringify(e1));
  check('all 9 tower cards present in build bar', e1.cards === 9, e1.keys);
  await sleep(800);
  await page.screenshot({ path: path.join(outDir, 'exe11-02-endless.png'), timeout: 60000 }).catch(() => {});

  await page.evaluate(() => { const { app } = window.__TD_TEST__; app.restartGame(); });
  await sleep(600);
  const keep = await page.evaluate(() => window.__TD_TEST__.app.game.mode);
  check('restart keeps endless mode', keep === 'endless', keep);

  await page.evaluate(() => { const { app } = window.__TD_TEST__; app.returnToMenu(); });
  await sleep(600);
  await page.click('#btn-dev-start');
  await sleep(400);
  await page.fill('#dev-key-input', KEY_GROUPED);
  await sleep(200);
  await page.click('#btn-dev-unlock');
  await page.waitForFunction(() => window.__TD_TEST__.game.dev.unlocked === true, null, { timeout: 20000 }).catch(() => {});
  await sleep(500);
  const st2 = await page.evaluate(() => { const a = window.__TD_TEST__.app; return { unlocked: a.game.dev.unlocked, panelOpen: !document.getElementById('dev-panel').classList.contains('hidden'), devMode: document.body.classList.contains('dev-mode') }; });
  check('250-bit developer key unlocks in EXE', st2.unlocked && st2.panelOpen && st2.devMode, JSON.stringify(st2));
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
  process.exit(exitCode);
}