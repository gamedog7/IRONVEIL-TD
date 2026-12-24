// Endless mode verification: entry, procedural waves, boss milestone, best record, result screen, restart keeps mode.
// Usage: node test-endless.mjs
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
  await page.evaluate(() => { try { localStorage.removeItem('ironveil.endlessBest'); } catch (e) {} });
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 90000 });
  const meta0 = await page.evaluate(() => document.getElementById('endless-best')?.textContent || '');
  check('start screen shows endless button + badge', meta0.length > 0, meta0);
  await page.screenshot({ path: path.join(outDir, 'e01-menu.png'), timeout: 60000 }).catch(() => {});

  // enter endless mode via the UI button
  await page.click('#btn-start-endless');
  await sleep(1600);
  const st0 = await page.evaluate(() => {
    const { app, game } = window.__TD_TEST__;
    return { mode: game.mode, state: game.state, waveLabel: document.getElementById('wave-label').textContent, banner: document.getElementById('banner-title').textContent, prepLabel: document.getElementById('wc-prep-label').textContent, nextName: document.getElementById('wc-prep-name').textContent };
  });
  check('endless mode starts from the menu button', st0.mode === 'endless' && st0.state === 'playing', JSON.stringify(st0));
  check('HUD shows endless wave label', st0.waveLabel.includes('无尽'), st0.waveLabel);

  // procedural wave table sanity (no need for rendering): inspect generated configs for waves 1..40
  const table = await page.evaluate(async () => {
    const cfg = await import('./js/config.js');
    const out = [];
    for (const w of [1, 2, 3, 4, 5, 10, 15, 20, 25, 30, 40]) {
      const c = cfg.endlessWaveConfig(w);
      const q = cfg.buildSpawnQueue(w, 'endless');
      const bosses = c.groups.filter((g) => g.type === 'boss').reduce((a, g) => a + g.count, 0);
      out.push({ w, name: c.name, boss: !!c.boss, bosses, total: q.length, duration: +Math.max(...q.map((s) => s.time)).toFixed(1), bonus: c.clearBonus });
    }
    return out;
  });
  console.log('  endless table:', JSON.stringify(table));
  check('waves 5/10/15/20/25/30 are boss waves', table.filter((r) => r.w % 5 === 0).every((r) => r.boss && r.bosses >= 1) && table.filter((r) => r.w % 5 !== 0).every((r) => !r.boss));
  check('enemy counts & clear bonus grow with wave number', table[0].total < table[table.length - 1].total && table[0].bonus < table[table.length - 1].bonus, `${table[0].total}→${table[table.length - 1].total}`);

  // clear 6 waves quickly through the real wave pipeline (dev next wave + fast forward)
  const prog = await page.evaluate(async () => {
    const { app, game } = window.__TD_TEST__;
    const log = [];
    game.setInfiniteCredits(true);
    game.setDamageMult(50);
    // two maxed laser towers near start
    const spots = [];
    for (let x = -37; x <= 36 && spots.length < 2; x += 1) for (let z = -20.5; z <= 20 && spots.length < 2; z += 1) {
      if (Math.abs(x + 33) + Math.abs(z + 12) > 7) continue;
      if (!game.canPlace('laser', x, z).ok) continue;
      const r = game.tryBuild('laser', x, z);
      if (r && r.ok) { for (let k = 0; k < 2; k++) game.upgradeTower(r.tower); spots.push([x, z]); }
    }
    for (let w = 1; w <= 6; w++) {
      if (game.phase === 'prep') { game.prepTimer = 0; }
      game.update(1 / 30);
      const cfg = (await import('./js/config.js')).getWaveConfig('endless', game.wave);
      const waveShown = { wave: game.wave, phase: game.phase, queue: game.queue.length, boss: !!(cfg && cfg.boss), name: cfg && cfg.name };
      // run the wave; if boss wave, let towers fight for a while, else just simulate
      let guard = 0;
      while (game.phase === 'wave' && game.state === 'playing' && guard < 6000) { game.update(1 / 30); guard++; }
      if (game.state !== 'playing') break;
      // after clearing, force prep timer to 0 to trigger next wave
      waveShown.cleared = game.stats.wavesCleared;
      waveShown.best = game.endlessBest;
      log.push(waveShown);
      if (game.phase === 'prep') game.prepTimer = 0;
    }
    return { log, wave: game.wave, best: game.endlessBest, cleared: game.stats.wavesCleared, state: game.state, phase: game.phase, credits: game.credits, spots };
  });
  console.log('  wave log:', JSON.stringify(prog.log));
  check('cleared 6 endless waves through the wave pipeline', prog.cleared >= 6 && prog.state === 'playing', `cleared=${prog.cleared} wave=${prog.wave}`);
  check('boss wave (wave 5) was generated & beaten', prog.log.some((l) => l.wave === 5 && l.boss && l.cleared >= 5));
  check('endless best record updated', prog.best >= 6, `best=${prog.best}`);

  // wave-control panel while in prep for wave 7
  const wc = await page.evaluate(() => {
    const { ui } = window.__TD_TEST__;
    ui.syncHud(); ui.updateWaveControl(performance.now());
    return { label: document.getElementById('wc-prep-label').textContent, name: document.getElementById('wc-prep-name').textContent, waveLabel: document.getElementById('wave-label').textContent };
  });
  check('wave-control shows next endless wave', wc.label.includes('第 07 波') && wc.name.includes('无尽'), JSON.stringify(wc));
  await page.screenshot({ path: path.join(outDir, 'e02-endless.png'), timeout: 60000 }).catch(() => {});

  // restart from pause keeps endless mode
  const restartMode = await page.evaluate(() => {
    const { app } = window.__TD_TEST__;
    app.restartGame();
    return { mode: app.game.mode, wave: app.game.wave, state: app.game.state };
  });
  check('restart keeps endless mode', restartMode.mode === 'endless' && restartMode.wave === 0 && restartMode.state === 'playing', JSON.stringify(restartMode));

  // simulate defeat in endless -> result screen
  const result = await page.evaluate(async () => {
    const { game } = window.__TD_TEST__;
    game.dev.coreInvincible = false;
    game.coreHp = 5;
    game.wave = 8; game.phase = 'wave';
    const e = game.spawnEnemy('tank', { wave: 8 });
    // shove the enemy to the end of the route so it reaches the core
    e.progress = game.pathStopDist + 1;
    for (let i = 0; i < 400 && game.state === 'playing'; i++) game.update(1 / 30);
    return { state: game.state, wave: game.wave, best: game.endlessBest, cleared: game.stats.wavesCleared, title: document.getElementById('result-title').textContent, eyebrow: document.getElementById('result-eyebrow').textContent, sub: document.getElementById('result-sub').textContent, stats: document.getElementById('result-stats').innerText.replace(/\s+/g, ' ').slice(0, 160) };
  });
  console.log('  result:', JSON.stringify(result));
  check('endless defeat shows endless result screen', result.state === 'lost' && result.title.includes('坚守至第') && result.eyebrow.includes('ENDLESS'), JSON.stringify({ title: result.title, eyebrow: result.eyebrow }));
  await page.screenshot({ path: path.join(outDir, 'e03-result.png'), timeout: 60000 }).catch(() => {});

  const menuMeta = await page.evaluate(() => {
    const { app } = window.__TD_TEST__;
    app.returnToMenu();
    return { state: app.state, badge: document.getElementById('endless-best').textContent, cls: document.getElementById('endless-best').className };
  });
  check('start screen badge shows saved record', menuMeta.state === 'menu' && /最佳 \d+ 波/.test(menuMeta.badge) && menuMeta.cls.includes('has-record'), JSON.stringify(menuMeta));

  // campaign still works normally
  await page.click('#btn-start');
  await sleep(900);
  const campaign = await page.evaluate(() => { const { game } = window.__TD_TEST__; return { mode: game.mode, state: game.state, waveLabel: document.getElementById('wave-label').textContent }; });
  check('campaign mode still launches normally', campaign.mode === 'campaign' && campaign.state === 'playing' && campaign.waveLabel.includes('/ 12'), JSON.stringify(campaign));
  check('no runtime errors', errors.length === 0, errors.slice(0, 3).join(' || '));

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