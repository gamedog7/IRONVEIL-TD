import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

const outDir = 'C:/Users/ausscc/Doubao/chats/2026-12-20/new-chat/source/release/shots';
fs.mkdirSync(outDir, { recursive: true });
const KEY = '5WEQE-6RXR8-G2K51-DKXFX-DFFMQ-2DQ5G-538ZJ-SDJ4S-RPE92-HTM8F';
const headful = !process.argv.includes('--headless');
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: !headful,
  args: [
    '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--enable-zero-copy',
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
    '--disable-features=CalculateNativeWinOcclusion,IntensiveWakeUpThrottling,FreezeUserAgent',
    '--window-size=1440,900', '--hide-scrollbars', '--mute-audio',
  ],
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const page = await ctx.newPage();
const logs = [];
page.on('console', (m) => { if (m.type() === 'error') logs.push(`[console.error] ${m.text()}`); });
page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message)));
page.on('crash', () => logs.push('[CRASH] page crashed'));
const shot = (name) => page.screenshot({ path: path.join(outDir, name) });
const sleep = (ms) => page.waitForTimeout(ms);
const results = [];
const check = (name, cond, detail = '') => { results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`); };
const A = (fn, arg) => page.evaluate(fn, arg);
const perf = async (label) => {
  await page.bringToFront();
  const d = await page.evaluate(() => new Promise((resolve) => {
    const arr = []; let last = performance.now(); let n = 0; const t0 = last;
    function f(t) { arr.push(t - last); last = t; if (++n < 150 && t - t0 < 3500) requestAnimationFrame(f); else {
      const a = arr.slice(8).sort((x, y) => x - y); const sum = a.reduce((p, c) => p + c, 0);
      resolve({ frames: a.length, fps: +(1000 / (sum / a.length)).toFixed(1), avg: +(sum / a.length).toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1) });
    } }
    requestAnimationFrame(f);
  }));
  const info = await A(() => { const a = window.__TD_TEST__.app; return { q: a.quality.qualityKey, dpr: +a.perf.dpr.toFixed(2), res: a.perf.resW + 'x' + a.perf.resH, calls: a.perf.calls, tris: a.perf.tris, enemies: a.game.enemies.length, towers: a.game.towers.length, wave: a.game.wave, phase: a.game.phase, core: Math.round(a.game.coreHp), credits: Math.round(a.game.credits) }; });
  console.log('PERF', label.padEnd(24), JSON.stringify({ ...d, ...info }));
  return { ...d, ...info };
};

try {
await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'load' });
await page.bringToFront();
await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 40000 });
await sleep(2200);
check('boot ready', await A(() => window.__TD_READY__ === true && document.getElementById('boot-error').classList.contains('hidden')));
check('auto tier for Iris Xe = balanced', await A(() => window.__TD_TEST__.app.quality.qualityKey === 'balanced'), await A(() => window.__TD_TEST__.app.quality.qualityKey));
await perf('menu');
await shot('01-menu.png');

// ---------- 1. start
await page.click('#btn-start');
await sleep(1400);
let st = await A(() => { const a = window.__TD_TEST__.app; return { state: a.state, gs: a.game.state, phase: a.game.phase, wave: a.game.wave, credits: a.game.credits, hud: document.getElementById('hud').className, start: document.getElementById('start-screen').className }; });
check('start -> playing, prep phase', st.gs === 'playing' && st.phase === 'prep' && st.wave === 0 && st.credits === 680, JSON.stringify(st));
await shot('02-game-start.png');

// ---------- 2. build via real UI click
const spots = [[-23.5, -13], [-17.5, 14], [30.5, 12.5], [32, -13], [-23.5, -7], [-23.5, -1], [-5.5, 14], [-4, -11.5], [0.5, 11], [24.5, -19], [26, 3.5], [-14.5, 6.5], [-7, 6.5], [3.5, -10], [10, -8.5], [-12, -8.5]];
const screenAt = (x, z) => A(([x, z]) => { const a = window.__TD_TEST__.app; const p = a.projectPoint(x, a.world.terrainHeight(x, z), z); return { x: p.x, y: p.y, vis: p.visible }; }, [x, z]);
await page.click('#build-bar [data-type="vulcan"]');
let pt = await A(([x, z]) => { const a = window.__TD_TEST__.app; const p = a.projectPoint(x, a.world.terrainHeight(x, z), z); return { x: p.x, y: p.y }; }, spots[0]);
await page.mouse.move(pt.x, pt.y);
await sleep(400);
const hov = await A(() => { const a = window.__TD_TEST__.app; return { vis: a.ghostGroup.visible, valid: a.hover.valid, ring: a.rangeRing.visible, side: !document.getElementById('side-panel').classList.contains('hidden') }; });
check('ghost preview + range ring + side panel on hover', hov.vis && hov.valid && hov.ring && hov.side, JSON.stringify(hov));
await shot('03-build-ghost.png');
await page.mouse.click(pt.x, pt.y);
await sleep(500);
st = await A(() => { const a = window.__TD_TEST__.app; return { towers: a.game.towers.length, credits: a.game.credits, type: a.game.towers[0]?.type, hover: a.hover, drag: a.drag, build: a.game.buildType, toasts: document.getElementById('toasts').innerText }; });
check('mouse click builds vulcan, deducts 120', st.towers === 1 && st.type === 'vulcan' && st.credits === 560, JSON.stringify(st));

// ---------- 3. select tower (click on it) -> upgrade -> sell
await page.keyboard.press('Escape'); // cancel build mode
await sleep(150);
pt = await A(() => { const a = window.__TD_TEST__.app; const t = a.game.towers[0]; const p = a.projectPoint(t.x, t.y + 1.4, t.z); return { x: p.x, y: p.y, vis: p.visible }; });
await page.mouse.click(pt.x, pt.y);
await sleep(350);
st = await A(() => { const a = window.__TD_TEST__.app; return { sel: a.game.selectedTower ? a.game.selectedTower.type : null, build: a.game.buildType, panel: !document.getElementById('side-panel').classList.contains('hidden') }; });
check('click tower selects it and opens panel', st.sel === 'vulcan' && st.build === null && st.panel, JSON.stringify(st));
await page.keyboard.press('u');
await sleep(450);
st = await A(() => { const a = window.__TD_TEST__.app; return { lvl: a.game.selectedTower?.level, credits: a.game.credits, wf: a.wireframeOn }; });
check('U upgrades selected tower to Mk II (cost 105)', st.lvl === 2 && st.credits === 455, JSON.stringify(st));
await page.keyboard.press('x');
await sleep(450);
st = await A(() => { const a = window.__TD_TEST__.app; return { towers: a.game.towers.length, credits: a.game.credits, sel: a.game.selectedTower }; });
check('X sells selected tower (refund 70% of 225 = 157)', st.towers === 0 && Math.abs(st.credits - 612) < 1, JSON.stringify(st));

// rebuild starter set: vulcan, mortar, tesla using real UI clicks where possible
await page.click('#build-bar [data-type="vulcan"]'); pt = await screenAt(spots[0][0], spots[0][1]); await page.mouse.move(pt.x, pt.y); await sleep(150); await page.mouse.click(pt.x, pt.y); await sleep(250);
await page.click('#build-bar [data-type="mortar"]'); pt = await screenAt(spots[1][0], spots[1][1]); await page.mouse.click(pt.x, pt.y); await sleep(250);
await page.click('#build-bar [data-type="tesla"]'); pt = await screenAt(spots[6][0], spots[6][1]); await page.mouse.click(pt.x, pt.y); await sleep(250);
await page.keyboard.press('Escape');
st = await A(() => { const a = window.__TD_TEST__.app; return { towers: a.game.towers.map(t => t.type), credits: a.game.credits }; });
check('built vulcan + mortar + tesla via map clicks', st.towers.join(',') === 'vulcan,mortar,tesla' && Math.abs(st.credits - 132) < 1, JSON.stringify(st));
await sleep(600);
await shot('04-first-towers.png');

// ---------- 4. wave 1 real gameplay
await page.keyboard.press('Enter');
await sleep(500);
st = await A(() => { const a = window.__TD_TEST__.app; return { phase: a.game.phase, wave: a.game.wave, queue: a.game.queue.length, speed: a.game.speed }; });
check('Enter starts wave 1', st.phase === 'wave' && st.wave === 1 && st.queue >= 6, JSON.stringify(st));
await page.keyboard.press('t'); // 1x -> 2x
await sleep(200);
check('T cycles speed to 2x', await A(() => window.__TD_TEST__.app.game.speed === 2));
// wait until enemies visible & some combat happening
let midShot = false;
for (let i = 0; i < 40; i++) {
  const s = await A(() => { const a = window.__TD_TEST__.app; return { n: a.game.enemies.length, kills: a.game.stats.kills, phase: a.game.phase, wave: a.game.wave, core: a.game.coreHp, tr: a.vfx.tracers.length, bars: document.querySelectorAll('#health-layer .hbar').length }; });
  if (!midShot && s.n >= 3 && (s.tr > 0 || s.kills > 0)) {
    midShot = true; console.log('mid-wave snapshot', JSON.stringify(s)); await shot('05-combat-wave1.png'); await perf('combat w1');
  }
  if (s.phase === 'prep' && s.wave >= 1) break;
  await sleep(400);
}
st = await A(() => { const a = window.__TD_TEST__.app; return { phase: a.game.phase, wave: a.game.wave, kills: a.game.stats.kills, core: a.game.coreHp, credits: Math.round(a.game.credits), leak: a.game.stats.leaks, towers: a.game.towers.length }; });
check('wave 1 cleared by towers (real-time play)', st.phase === 'prep' && st.wave === 1 && st.kills >= 1, JSON.stringify(st));
check('mid-wave screenshot captured with combat', midShot);
await page.keyboard.press('t'); await page.keyboard.press('t'); // back to 1x

// ---------- 5. pause / resume
await page.keyboard.press('Space');
await sleep(350);
st = await A(() => { const a = window.__TD_TEST__.app; return { paused: a.paused, shown: !document.getElementById('pause-screen').classList.contains('hidden') }; });
check('Space pauses and shows pause screen', st.paused && st.shown, JSON.stringify(st));
await shot('06-pause.png');
await page.click('#btn-resume');
await sleep(350);
check('Resume button resumes game', await A(() => { const a = window.__TD_TEST__.app; return !a.paused && document.getElementById('pause-screen').classList.contains('hidden'); }));

// ---------- 6. settings modal
await page.click('#btn-settings');
await sleep(350);
check('settings modal opens', await A(() => !document.getElementById('settings-modal').classList.contains('hidden')));
await page.selectOption('#set-quality', 'high');
await sleep(500);
st = await A(() => { const a = window.__TD_TEST__.app; return { sq: a.settings.quality, q: a.quality.qualityKey, auto: a.perf.auto }; });
check('quality manual high applied', st.sq === 'high' && st.q === 'high' && st.auto === false, JSON.stringify(st));
await page.click('#set-bloom');
await sleep(300);
check('bloom toggle off removes composer', await A(() => { const a = window.__TD_TEST__.app; return a.settings.bloom === false && a.perf.bloomOn === false && a.quality.composer === null; }));
await page.click('#set-bloom'); await sleep(200);
await page.selectOption('#set-quality', 'auto'); await sleep(500);
st = await A(() => { const a = window.__TD_TEST__.app; return { sq: a.settings.quality, q: a.quality.qualityKey, auto: a.perf.auto }; });
check('quality back to auto -> balanced on this GPU', st.sq === 'auto' && st.q === 'balanced' && st.auto === true, JSON.stringify(st));
await page.selectOption('#set-fps', '120'); await sleep(200);
check('target fps selector updates setting', await A(() => window.__TD_TEST__.app.settings.targetFps === 120));
await page.selectOption('#set-fps', '60'); await sleep(200);
await page.click('#settings-modal .dialog-close[data-close="settings-modal"]');
await sleep(300);
check('settings modal closes', await A(() => document.getElementById('settings-modal').classList.contains('hidden') && !window.__TD_TEST__.ui.modalOpen()));

// ---------- 7. developer auth: wrong key then correct key
await page.click('#btn-dev');
await sleep(350);
check('dev modal opens', await A(() => !document.getElementById('dev-modal').classList.contains('hidden')));
await page.fill('#dev-key-input', 'A'.repeat(50));
await sleep(120);
check('key input shows 50/50', (await page.textContent('#dev-char-count')).trim() === '50 / 50');
await page.click('#btn-dev-unlock');
await sleep(1200);
let err = (await page.textContent('#dev-error')).trim();
check('wrong key rejected', err.includes('无效') && await A(() => !window.__TD_TEST__.game.dev.unlocked), err);
await page.fill('#dev-key-input', KEY);
await sleep(150);
st = await A(() => ({ v: document.getElementById('dev-key-input').value, n: document.getElementById('dev-char-count').textContent }));
check('hyphen-grouped key normalised to 50 chars', st.v.length === 50 && st.n.trim() === '50 / 50', JSON.stringify(st));
await shot('07-dev-modal.png');
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__TD_TEST__.game.dev.unlocked === true, null, { timeout: 20000 }).catch(() => {});
await sleep(500);
st = await A(() => { const a = window.__TD_TEST__.app; return { unlocked: a.game.dev.unlocked, modal: document.getElementById('dev-modal').classList.contains('hidden'), panel: !document.getElementById('dev-panel').classList.contains('hidden'), cls: document.body.classList.contains('dev-mode'), ribbon: !document.getElementById('dev-ribbon').classList.contains('hidden') }; });
check('250-bit key unlocks developer mode', st.unlocked && st.modal && st.panel && st.cls && st.ribbon, JSON.stringify(st));
await sleep(700);
await shot('08-dev-panel.png');

// ---------- 8. dev cheats
await page.click('#dev-inf-credits');
await sleep(200);
check('infinite credits on', await A(() => window.__TD_TEST__.game.dev.infiniteCredits === true));
await page.click('#dev-core-inv'); await sleep(150);
check('core invincible on', await A(() => window.__TD_TEST__.game.dev.coreInvincible === true));
await page.click('#dev-dmg-seg button[data-dmg="5"]'); await sleep(150);
check('damage x5 set', await A(() => window.__TD_TEST__.game.dev.damageMult === 5));
await page.click('#dev-wireframe'); await sleep(300);
check('wireframe toggles world materials', await A(() => window.__TD_TEST__.app.wireframeOn === true && window.__TD_TEST__.app.world.mats.metalVC.wireframe === true));
await page.click('#dev-wireframe'); await sleep(200);
await page.selectOption('#dev-spawn-type', 'tank');
await page.click('#dev-spawn-btn'); await sleep(300);
check('dev spawn tank', await A(() => window.__TD_TEST__.game.enemies.some(e => e.type === 'tank')));
await page.click('#dev-kill-all'); await sleep(300);
check('dev kill all clears enemies', await A(() => window.__TD_TEST__.game.enemies.length === 0));
await page.click('#dev-speed-seg button[data-dspeed="3"]'); await sleep(150);
check('dev speed 3x', await A(() => window.__TD_TEST__.app.game.speed === 3));
const c0 = await A(() => window.__TD_TEST__.game.credits);
await page.click('#dev-add-credits'); await sleep(200);
check('dev +10000 credits', await A((c0) => window.__TD_TEST__.game.credits >= c0 + 10000, c0));

// build a full defense with infinite credits for boss/victory tests
await A((spots) => {
  const a = window.__TD_TEST__.app; const g = a.game;
  const types = ['railgun', 'missile', 'mortar', 'tesla', 'railgun', 'missile', 'tesla', 'mortar', 'railgun', 'missile', 'tesla', 'mortar'];
  for (let i = 0; i < Math.min(spots.length, types.length); i++) {
    if (g.tryBuild(types[i], spots[i][0], spots[i][1]).ok) {
      const t = g.towers[g.towers.length - 1];
      g.upgradeTower(t); g.upgradeTower(t);
      if (i === 2) g.upgradeTower(t);
    }
  }
  g.setInfiniteCredits(false);
  g.setDamageMult(1);
  g.setSpeed(1);
  return g.towers.length;
}, spots).then((n) => check('full defense built & upgraded', n >= 12, 'towers=' + n));

// jump to wave 6 (Leviathan boss)
await A(() => { const g = window.__TD_TEST__.game; let guard = 0; while (g.state === 'playing' && g.wave < 6 && guard++ < 30) g.devNextWave(); g.setSpeed(8); });
await page.waitForFunction(() => { const g = window.__TD_TEST__.game; return g.getBoss() != null && g.getBoss().u > 0.03; }, null, { timeout: 25000 }).catch(() => {});
await A(() => { const a = window.__TD_TEST__.app; a.game.setSpeed(1); });
await sleep(900);
st = await A(() => { const a = window.__TD_TEST__.app; const b = a.game.getBoss(); return { wave: a.game.wave, phase: a.game.phase, boss: b ? { name: b.name, hp: Math.round(b.hp), maxHp: Math.round(b.maxHp), u: +b.u.toFixed(3) } : null, bossBar: !document.getElementById('boss-bar').classList.contains('hidden'), bossName: document.getElementById('boss-name').textContent }; });
check('wave 6 boss Leviathan spawned with boss bar', st.wave === 6 && st.boss && st.bossBar && st.boss.name.includes('利维坦'), JSON.stringify(st));
await shot('09-boss-leviathan.png');
await perf('boss wave 6');

// jump to wave 12 final boss
await A(() => { const g = window.__TD_TEST__.game; let guard = 0; while (g.state === 'playing' && g.wave < 12 && guard++ < 40) g.devNextWave(); g.setSpeed(8); });
await page.waitForFunction(() => { const g = window.__TD_TEST__.game; const b = g.getBoss(); return b != null && b.u > 0.04; }, null, { timeout: 30000 }).catch(() => {});
await A(() => { const a = window.__TD_TEST__.app; a.game.setSpeed(1); });
await sleep(900);
st = await A(() => { const a = window.__TD_TEST__.app; const b = a.game.getBoss(); return { wave: a.game.wave, phase: a.game.phase, boss: b ? { name: b.name, hp: Math.round(b.hp), maxHp: Math.round(b.maxHp), scale: b.scale, u: +b.u.toFixed(3) } : null, bossName: document.getElementById('boss-name').textContent, bossBar: !document.getElementById('boss-bar').classList.contains('hidden') }; });
check('wave 12 final boss 天谴 spawned', st.wave === 12 && st.boss && st.boss.name.includes('天谴'), JSON.stringify(st));
await shot('10-boss-final.png');
await perf('boss wave 12');

// finish all waves -> victory
await A(() => { const g = window.__TD_TEST__.game; let guard = 0; while (g.state === 'playing' && guard++ < 60) g.devNextWave(); });
await sleep(900);
st = await A(() => { const a = window.__TD_TEST__.app; return { gs: a.game.state, state: a.state, res: !document.getElementById('result-screen').classList.contains('hidden'), title: document.getElementById('result-title').textContent, grade: document.getElementById('result-grade').querySelector('b').textContent, stats: document.getElementById('result-stats').innerText.replace(/\s+/g, ' ').slice(0, 200) }; });
check('victory after wave 12 -> result screen shown', st.gs === 'won' && st.res, JSON.stringify(st));
await shot('11-victory.png');

// ---------- 9. restart then defeat flow
await page.click('#btn-again');
await sleep(900);
st = await A(() => { const a = window.__TD_TEST__.app; return { gs: a.game.state, wave: a.game.wave, towers: a.game.towers.length, res: document.getElementById('result-screen').classList.contains('hidden'), unlocked: a.game.dev.unlocked, inf: a.game.dev.infiniteCredits, mult: a.game.dev.damageMult, speed: a.game.speed }; });
check('restart resets run (wave 0, no towers, cheats reset, dev stays unlocked)', st.gs === 'playing' && st.wave === 0 && st.towers === 0 && st.res && st.unlocked && !st.inf && st.mult === 1 && st.speed === 1, JSON.stringify(st));

// force defeat via a real leak: 1 hp core + scout at 8x
await A(() => { const a = window.__TD_TEST__.app; const g = a.game; g.dev.coreInvincible = false; g.coreHp = 1; g.setSpeed(8); g.devSpawn('scout'); });
await page.waitForFunction(() => window.__TD_TEST__.game.state === 'lost', null, { timeout: 25000 }).catch(() => {});
await sleep(900);
st = await A(() => { const a = window.__TD_TEST__.app; return { gs: a.game.state, state: a.state, res: !document.getElementById('result-screen').classList.contains('hidden'), title: document.getElementById('result-title').textContent, eyebrow: document.getElementById('result-eyebrow').textContent, core: a.game.coreHp }; });
check('core destroyed -> defeat result screen', st.gs === 'lost' && st.res && st.core <= 0, JSON.stringify(st));
await shot('12-defeat.png');

// ---------- 10. relock from result (return to menu -> unlock -> relock)
await page.click('#btn-menu-result');
await sleep(600);
check('return to menu from result', await A(() => window.__TD_TEST__.app.state === 'menu' && !document.getElementById('start-screen').classList.contains('off')));
await page.click('#btn-dev-start');
await sleep(400);
await A(() => window.__TD_TEST__.ui.toggleDevPanel(true));
await sleep(300);
if (await A(() => !document.getElementById('dev-panel').classList.contains('hidden'))) {
  await page.click('#dev-relock');
  await sleep(400);
}
st = await A(() => { const a = window.__TD_TEST__.app; return { unlocked: a.game.dev.unlocked, panel: document.getElementById('dev-panel').classList.contains('hidden'), cls: document.body.classList.contains('dev-mode'), ribbon: document.getElementById('dev-ribbon').classList.contains('hidden') }; });
check('relock clears dev mode', !st.unlocked && st.panel && !st.cls && st.ribbon, JSON.stringify(st));
await shot('13-menu-relocked.png');

console.log('\n===== SUMMARY =====');
console.log(results.join('\n'));
console.log('FAILS:', results.filter(r => r.startsWith('FAIL')).length);
console.log('LOGS (' + logs.length + '):\n' + logs.slice(0, 30).join('\n'));
} catch (err) {
  console.log('E2E ABORTED:', err && err.stack || err);
  console.log('LOGS (' + logs.length + '):\n' + logs.slice(0, 30).join('\n'));
  try { await shot('e2e-abort.png'); } catch (e) { /* ignore */ }
} finally {
  await browser.close();
}