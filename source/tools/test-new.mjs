// Functional verification for the 4 new towers (cryo / flame / emp / laser), new HUD layout and rewritten audio.
// Usage: node test-new.mjs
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

const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion', '--no-first-run'],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', (e) => { errors.push('PAGEERROR: ' + (e?.stack || e?.message || e)); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
  await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 40000 });
  await page.screenshot({ path: path.join(outDir, 'n01-menu.png'), timeout: 60000 }).catch(() => {});

  await page.click('#btn-start');
  await sleep(1500);
  const cardInfo = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#build-bar .tower-card')];
    return cards.map((c) => ({ type: c.dataset.type, short: c.querySelector('.tc-top b').textContent, rect: c.getBoundingClientRect().toJSON() }));
  });
  check('9 tower cards rendered', cardInfo.length === 9, cardInfo.map((c) => c.short).join(' '));
  const bar = await page.evaluate(() => document.getElementById('build-bar').getBoundingClientRect().toJSON());
  const sb = await page.evaluate(() => document.getElementById('speed-controls').getBoundingClientRect().toJSON());
  const overlap = !(bar.right < sb.left || bar.left > sb.right || bar.bottom < sb.top || bar.top > sb.bottom);
  check('build bar single row, clear of speed box @1440', !overlap && bar.height < 100, JSON.stringify({ bar: [bar.left, bar.top, bar.right, bar.bottom].map(Math.round), sb: [sb.left, sb.top, sb.right, sb.bottom].map(Math.round) }));

  // ---- phase 1: only the 4 new towers, clustered near the route start
  const builtNew = await page.evaluate(() => {
    const { game, ui } = window.__TD_TEST__;
    game.addCredits(500000);
    ui.setInfiniteCredits?.(true);
    game.setInfiniteCredits(true);
    const anchors = { cryo: [-33, -13.5], flame: [-31, -12], emp: [-36, -11.5], laser: [-37.5, -9] };
    const cand = [];
    for (let x = -37; x <= 36; x += 1) for (let z = -20.5; z <= 20; z += 1) cand.push([x, z]);
    const out = {};
    for (const t of Object.keys(anchors)) {
      const a = anchors[t];
      const order = cand.slice().sort((p, q) => ((p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2) - ((q[0] - a[0]) ** 2 + (q[1] - a[1]) ** 2));
      for (const [x, z] of order) {
        if (!game.canPlace(t, x, z).ok) continue;
        const res = game.tryBuild(t, x, z);
        if (res && res.ok) { out[t] = [x, z]; break; }
      }
    }
    return out;
  });
  check('built 4 new towers', Object.keys(builtNew).length === 4, JSON.stringify(builtNew));

  // audio engine check
  const audioInfo = await page.evaluate(async () => {
    const { app } = window.__TD_TEST__;
    app.ensureAudio();
    const a = app.audio;
    if (!a.ctx) return { ok: false, reason: 'no ctx' };
    if (a.ctx.state === 'suspended') await a.ctx.resume();
    const names = ['vulcan', 'mortarFire', 'explosion', 'explosionBig', 'railgun', 'missile', 'missileHit', 'tesla', 'cryo', 'flame', 'emp', 'laser', 'impact', 'enemyDie', 'coreHit', 'build', 'upgrade', 'sell', 'ui', 'error', 'waveStart', 'boss', 'waveClear', 'victory', 'defeat'];
    const failed = [];
    for (const n of names) { try { a.play(n, 1); await new Promise((r) => setTimeout(r, 32)); } catch (e) { failed.push(n + ': ' + e.message); } }
    return { ok: true, state: a.ctx.state, failed, hasReverb: !!a.reverb, phase: a.musicPhase, fireStreams: !!app.vfx.fireStreams };
  });
  check('audio engine running, all 25 cues dispatch without error', audioInfo.ok && audioInfo.state === 'running' && audioInfo.failed.length === 0, JSON.stringify(audioInfo));

  // spawn a mixed assault and fast-forward
  const seenNew = await page.evaluate(() => {
    const { game } = window.__TD_TEST__;
    game.startWave();
    for (let i = 0; i < 5; i++) { game.spawnEnemy('scout'); game.spawnEnemy('apc'); game.spawnEnemy('drone'); }
    game.spawnEnemy('tank'); game.spawnEnemy('tank'); game.spawnEnemy('boss');
    const k0 = game.stats.kills;
    const seen = { burn: 0, stun: 0, shred: 0, slow: 0, laserLockMax: 0, fired: {}, steps: 0, ended: false };
    for (let i = 0; i < 700; i++) {
      game.update(1 / 30); seen.steps++;
      for (const e of game.enemies) {
        if (e.dead) continue;
        if (e.burnTime > 0) seen.burn++;
        if (e.stunTime > 0) seen.stun++;
        if (e.armorShred > 0) seen.shred++;
        if (e.slowTime > 0) seen.slow++;
      }
      for (const t of game.towers) {
        if (t.heat > 0 || t.fireAnim > 0) seen.fired[t.type] = (seen.fired[t.type] || 0) + 1;
        if (t.type === 'laser' && t.lockTime > seen.laserLockMax) seen.laserLockMax = t.lockTime;
      }
      if (game.state !== 'playing') { seen.ended = true; break; }
    }
    seen.kills = game.stats.kills - k0;
    seen.time = +game.time.toFixed(1);
    seen.left = game.enemies.length;
    return seen;
  });
  console.log('  new-tower combat:', JSON.stringify(seenNew));
  check('cryo/emp slow applied', seenNew.slow > 0);
  check('flame burn DoT applied', seenNew.burn > 0);
  check('emp stun + armor shred applied', seenNew.stun > 0 && seenNew.shred > 0);
  check('laser locked and ramped on target', seenNew.laserLockMax > 0.4, `lock=${seenNew.laserLockMax.toFixed(2)}s`);
  check('all 4 new tower types fired', ['cryo', 'flame', 'emp', 'laser'].every((t) => (seenNew.fired[t] || 0) > 0), JSON.stringify(seenNew.fired));
  check('new towers destroyed enemies', seenNew.kills > 0, `kills=${seenNew.kills}`);
  await page.screenshot({ path: path.join(outDir, 'n02-battle.png'), timeout: 60000 }).catch(() => {});

  // ---- phase 2: add the 5 classic towers, upgrade everything to Lv.III (exercises all 27 templates)
  const builtAll = await page.evaluate(() => {
    const { game } = window.__TD_TEST__;
    const anchors = { vulcan: [-31, -17], mortar: [-29.5, -12], railgun: [-27.5, -18], missile: [-25, -15], tesla: [-26, -12] };
    const cand = [];
    for (let x = -37; x <= 36; x += 1) for (let z = -20.5; z <= 20; z += 1) cand.push([x, z]);
    for (const t of Object.keys(anchors)) {
      const a = anchors[t];
      const order = cand.slice().sort((p, q) => ((p[0] - a[0]) ** 2 + (p[1] - a[1]) ** 2) - ((q[0] - a[0]) ** 2 + (q[1] - a[1]) ** 2));
      for (const [x, z] of order) {
        if (!game.canPlace(t, x, z).ok) continue;
        const res = game.tryBuild(t, x, z);
        if (res && res.ok) break;
      }
    }
    let upgraded = 0;
    for (const tw of game.towers) {
      while (tw.level < 3) { const r = game.upgradeTower(tw); if (!r || !r.ok) break; upgraded++; }
    }
    return { types: [...new Set(game.towers.map((t) => t.type))], count: game.towers.length, maxed: game.towers.filter((t) => t.level === 3).length, upgraded };
  });
  check('all 9 tower types built, all maxed to Lv.III', builtAll.types.length === 9 && builtAll.count === 9 && builtAll.maxed === 9, JSON.stringify(builtAll));

  // side panel for each new tower
  const panelInfo = await page.evaluate(() => {
    const { game, ui } = window.__TD_TEST__;
    const out = {};
    for (const t of game.towers) {
      if (!['cryo', 'flame', 'emp', 'laser'].includes(t.type)) continue;
      ui.syncSelection(t, null);
      const txt = document.getElementById('side-panel').innerText.replace(/\s+/g, ' ');
      out[t.type] = txt.slice(0, 90);
    }
    ui.clearPreview(); ui.syncSelection(null, null);
    return out;
  });
  check('side panel renders stats for all 4 new towers', Object.keys(panelInfo).length === 4 && Object.values(panelInfo).every((s) => s.length > 20), Object.keys(panelInfo).join(','));

  const seenAll = await page.evaluate(() => {
    const { game } = window.__TD_TEST__;
    for (let i = 0; i < 4; i++) { game.spawnEnemy('scout'); game.spawnEnemy('apc'); game.spawnEnemy('drone'); }
    game.spawnEnemy('tank'); game.spawnEnemy('boss');
    const k0 = game.stats.kills;
    const fired = {};
    let steps = 0;
    for (let i = 0; i < 520; i++) {
      game.update(1 / 30); steps++;
      for (const t of game.towers) if (t.heat > 0 || t.fireAnim > 0 || t.lockTime > 0) fired[t.type] = (fired[t.type] || 0) + 1;
      if (game.state !== 'playing') break;
    }
    return { fired, kills: game.stats.kills - k0, steps, state: game.state, coreHp: game.coreHp };
  });
  console.log('  full-arsenal combat:', JSON.stringify(seenAll));
  check('all 9 tower types fired in the same battle', Object.keys(seenAll.fired).length === 9, Object.keys(seenAll.fired).join(','));
  check('no runtime errors across both battles', errors.length === 0, errors.slice(0, 2).join(' || '));

  // freeze a frame for a screenshot of the battle
  await page.evaluate(() => { const { app } = window.__TD_TEST__; app.setPaused?.(true); });
  await sleep(600);
  await page.screenshot({ path: path.join(outDir, 'n03-late.png'), timeout: 60000 }).catch(() => {});

  const failed = results.filter((r) => !r.ok).length;
  console.log(`SUMMARY: ${results.length - failed}/${results.length} passed, errors=${errors.length}`);
  if (errors.length) console.log(errors.slice(0, 8).join('\n'));
  process.exitCode = failed ? 1 : 0;
} catch (err) {
  console.error('TEST ERROR:', err?.stack || err);
  if (errors.length) console.log('captured errors:\n' + errors.slice(0, 8).join('\n'));
  process.exitCode = 1;
} finally {
  await browser.close();
}