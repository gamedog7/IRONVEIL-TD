// Single-window LAN logic verification with a mocked WebView2 bridge (no sockets).
// host room -> peer connects + hello -> host sends hello+start & enters match -> incoming attack spawns enemy ->
// deploy attack car sends op + deducts credits -> hit updates core -> F1 hotkey -> peer tower sync? -> peer leave = victory.
// Usage: node test-lan.mjs   (expects static server on 127.0.0.1:8765; set LAN_TEST_PORT to override)
import { chromium } from 'playwright-core';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = Number(process.env.LAN_TEST_PORT || 8765);
const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion', '--no-first-run'],
});
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  page.on('pageerror', (e) => { errors.push('PAGEERROR: ' + (e?.stack || e?.message || e)); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE: ' + m.text()); });
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {});
    try { localStorage.setItem('ironveil-settings-v1', JSON.stringify({ quality: 'low', targetFps: 60, bloom: false, showPerfHud: false, shake: false, sound: false, volume: 0 })); } catch (e) {}
    const listeners = [];
    window.__lanSent = [];
    window.chrome = window.chrome || {};
    window.chrome.webview = {
      postMessage: (m) => { try { window.__lanSent.push(JSON.parse(JSON.stringify(m))); } catch (e) { window.__lanSent.push(m); } },
      addEventListener: (t, fn) => { if (t === 'message') listeners.push(fn); },
      removeEventListener: () => {},
    };
    window.__lanPush = (obj) => { const ev = { data: obj }; for (const fn of listeners.slice()) { fn(ev); } };
    window.__lanPushRaw = (raw) => window.__lanPush({ type: 'lan', ev: 'message', raw });
  });
  console.log('loading page...');
  await page.goto(`http://127.0.0.1:${PORT}/index.html?test=1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 180000 });
  console.log('page ready');

  // 1) open LAN modal
  await page.click('#btn-start-lan');
  await sleep(400);
  let st = await page.evaluate(() => ({
    open: !document.getElementById('lan-modal').classList.contains('hidden'),
    sent: window.__lanSent.slice(),
    unavailable: !document.getElementById('lan-unavailable').classList.contains('hidden'),
  }));
  check('LAN modal opens from start menu', st.open, JSON.stringify(st.sent));
  check('webview bridge detected (no unavailable banner)', st.unavailable === false);
  check('opening modal auto-sends lanDiscover', st.sent.some((m) => m && m.type === 'lanDiscover'));

  // 2) host room
  await page.fill('#lan-name', '指挥官-A');
  await page.fill('#lan-room-name', '测试房间');
  await page.fill('#lan-port', '47100');
  await page.click('#btn-lan-host');
  await sleep(200);
  st = await page.evaluate(() => ({ sent: window.__lanSent.slice(-2), state: window.__TD_TEST__.app.lan.state, role: window.__TD_TEST__.app.lan.role }));
  check('click 创建房间 posts lanHost{port,name}', !!st.sent.find((m) => m && m.type === 'lanHost' && m.port === 47100));

  // 3) hosting + firewall events
  st = await page.evaluate(() => {
    window.__lanPush({ type: 'lan', ev: 'hosting', port: 47100, name: '测试房间', addresses: ['192.168.1.50', '10.0.0.8'] });
    window.__lanPush({ type: 'lan', ev: 'firewall', status: 'allowed', message: 'ok' });
    return { addr: document.getElementById('lan-host-addr').textContent, fw: document.getElementById('lan-fw-status').textContent };
  });
  check('host info shows LAN address:port', /192\.168\.1\.50:47100/.test(st.addr), st.addr);
  check('firewall status reflects auto-allow', /自动放行/.test(st.fw), st.fw);

  // 4) peer connects + hello -> host sends hello + start, match begins (capture exceptions!)
  st = await page.evaluate(async () => {
    const errs = [];
    try { window.__lanPush({ type: 'lan', ev: 'peerConnected' }); } catch (e) { errs.push('peerConnected: ' + (e.stack || e)); }
    try { window.__lanPushRaw(JSON.stringify({ op: 'hello', name: '指挥官-B', ver: 2 })); } catch (e) { errs.push('hello: ' + (e.stack || e)); }
    await new Promise((r) => setTimeout(r, 800));
    const { app, game } = window.__TD_TEST__;
    return {
      errs, sent: window.__lanSent.slice(-6),
      mode: game.mode, gstate: game.state, appState: app.state, inMatch: app.lan.inMatch, connected: app.lan.connected, peerName: app.lan.peerName,
      modalHidden: document.getElementById('lan-modal').classList.contains('hidden'),
      lanPanelHidden: document.getElementById('lan-panel').classList.contains('hidden'),
      wcLanHidden: document.getElementById('wc-lan').classList.contains('hidden'),
      core: game.coreHp, credits: game.credits,
      unitBtns: document.querySelectorAll('#lan-units .lp-unit').length,
    };
  });
  console.log('  after hello:', JSON.stringify({ errs: st.errs, mode: st.mode, gstate: st.gstate, appState: st.appState, inMatch: st.inMatch, connected: st.connected, peerName: st.peerName, modalHidden: st.modalHidden, lanPanelHidden: st.lanPanelHidden, wcLanHidden: st.wcLanHidden }));
  check('no exception during peerConnected/hello handling', st.errs.length === 0, st.errs.join(' || ').slice(0, 600));
  check('host sends hello to guest', st.sent.some((m) => m && m.type === 'lanSend' && m.data && m.data.op === 'hello'));
  check('host sends start and enters LAN match', st.mode === 'lan' && st.gstate === 'playing' && st.inMatch === true, JSON.stringify({ mode: st.mode, gstate: st.gstate, appState: st.appState, inMatch: st.inMatch }));
  check('LAN HUD visible during match', st.lanPanelHidden === false && st.wcLanHidden === false, JSON.stringify({ p: st.lanPanelHidden, w: st.wcLanHidden }));
  check('LAN starts with 200 core / 900 credits', st.core === 200 && st.credits === 900, `core=${st.core} credits=${st.credits}`);
  check('5 attack-car unit buttons rendered in #lan-units', st.unitBtns === 5, 'n=' + st.unitBtns);

  // 5) incoming attack message spawns enemy on my road (+ ack sent back)
  st = await page.evaluate(async () => {
    const before = window.__TD_TEST__.game.enemies.length;
    window.__lanSent.length = 0;
    let err = null;
    try { window.__lanPushRaw(JSON.stringify({ op: 'attack', unit: 'tank', n: 1, aid: 41 })); } catch (e) { err = (e.stack || String(e)); }
    await new Promise((r) => setTimeout(r, 400));
    const { game } = window.__TD_TEST__;
    const e = game.enemies[game.enemies.length - 1];
    return { err, before, after: game.enemies.length, type: e && e.type, name: e && e.name, inScene: !!(e && e.group && e.group.parent), progress: e && e.progress, x: e && e.group.position.x, sent: window.__lanSent.slice() };
  });
  console.log('  incoming attack =>', JSON.stringify(st));
  check('incoming attack spawns an enemy on my road', st.after === st.before + 1 && st.type === 'tank' && st.inScene === true, JSON.stringify(st));
  check('attack ack (attackAck aid=41) sent back to attacker', st.sent.some((m) => m && m.type === 'lanSend' && m.data && m.data.op === 'attackAck' && m.data.aid === 41), JSON.stringify(st.sent));
  // duplicate of same aid must NOT spawn a second enemy but must re-ack
  st = await page.evaluate(async () => {
    window.__lanSent.length = 0;
    window.__lanPushRaw(JSON.stringify({ op: 'attack', unit: 'tank', n: 1, aid: 41 }));
    await new Promise((r) => setTimeout(r, 150));
    return { n: window.__TD_TEST__.game.enemies.length, ack: window.__lanSent.some((m) => m && m.type === 'lanSend' && m.data && m.data.op === 'attackAck' && m.data.aid === 41) };
  });
  check('duplicate attack (same aid) is deduped and re-acked', st.n === 1 && st.ack === true, JSON.stringify(st));
  await sleep(1200);
  st = await page.evaluate(() => { const { game } = window.__TD_TEST__; const e = game.enemies[game.enemies.length - 1]; return { after: game.enemies.length, progress: e && e.progress, hp: e && e.hp, name: e && e.name }; });
  console.log('  incoming after 1.2s =>', JSON.stringify(st));
  check('incoming enemy advances (progress > 0)', st.after === 1 && st.progress > 0, JSON.stringify(st));

  // 6) I deploy a car by clicking the HUD button: op attack sent + credits deducted + attack counter = 1
  st = await page.evaluate(async () => {
    const { app, game } = window.__TD_TEST__;
    window.__lanSent.length = 0;
    const before = game.credits;
    document.querySelector('#lan-units .lp-unit[data-unit="scout"]').click();
    await new Promise((r) => setTimeout(r, 150));
    const sent = window.__lanSent.slice(-4);
    app.ui.updateLanHud();
    return { sent, spent: before - game.credits, attacksSent: app.lan.attacksSent, acked: app.lan.attacksAcked, hudSent: document.getElementById('lp-sent').textContent };
  });
  const atk = st.sent.find((m) => m && m.type === 'lanSend' && m.data && m.data.op === 'attack');
  console.log('  deploy =>', JSON.stringify({ atk, spent: st.spent, n: st.attacksSent, hud: st.hudSent }));
  check('click deploy sends {op:attack, unit:scout, aid:1}', !!atk && atk.data.unit === 'scout' && atk.data.n === 1 && atk.data.aid === 1, JSON.stringify(atk));
  check('deploy deducts 60 credits and counts attacksSent=1', st.spent === 60 && st.attacksSent === 1 && st.hudSent === '1', `spent=${st.spent} sent=${st.attacksSent} hud=${st.hudSent}`);

  // 6b) attackAck from peer marks the attack delivered
  st = await page.evaluate(async () => {
    const { app } = window.__TD_TEST__;
    window.__lanPushRaw(JSON.stringify({ op: 'attackAck', aid: 1 }));
    await new Promise((r) => setTimeout(r, 120));
    app.ui.updateLanHud();
    return { acked: app.lan.attacksAcked, pending: app.lan._pendingAcks.size, hud: document.getElementById('lp-acked').textContent };
  });
  check('attackAck clears pending attack and updates 抵达 counter', st.acked === 1 && st.pending === 0 && st.hud === '1', JSON.stringify(st));

  // 7) hit report updates opponent core + grants bonus
  st = await page.evaluate(async () => {
    const { app, game } = window.__TD_TEST__;
    const before = game.credits;
    window.__lanPushRaw(JSON.stringify({ op: 'hit', dmg: 16, hp: 184 }));
    await new Promise((r) => setTimeout(r, 300));
    app.ui.updateWaveControl(performance.now());
    return { bonus: game.credits - before, oppHp: app.lan.opponentCoreHp, wcHp: document.getElementById('wc-lan-hp').textContent, lpOpp: document.getElementById('lp-opp-hp').textContent, fill: document.getElementById('wc-lan-fill').style.width };
  });
  console.log('  hit =>', JSON.stringify(st));
  check('hit grants dmg*4 bonus and updates opponent core HUD', Math.abs(st.bonus - 64) <= 4 && st.oppHp === 184 && /184/.test(st.wcHp) && /184/.test(st.lpOpp), JSON.stringify(st));

  // 8) keyboard F1 deploys via real key event
  st = await page.evaluate(async () => {
    const { app, game } = window.__TD_TEST__;
    game.credits = 500;
    const before = app.lan.attacksSent;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', code: 'F1', bubbles: true }));
    await new Promise((r) => setTimeout(r, 100));
    return { delta: app.lan.attacksSent - before };
  });
  check('F1 hotkey deploys attack car', st.delta === 1, JSON.stringify(st));

  // 8b) peer tower sync: build -> ghost appears; upgrade -> level 3; sell -> removed
  st = await page.evaluate(async () => {
    const { game } = window.__TD_TEST__;
    const out = {};
    window.__lanPushRaw(JSON.stringify({ op: 'tower', act: 'build', tid: 7, type: 'vulcan', gx: 6, gz: -14, level: 1 }));
    await new Promise((r) => setTimeout(r, 80));
    let g = game.ghostTowers[0];
    out.build = { n: game.ghostTowers.length, type: g && g.type, level: g && g.level, inScene: !!(g && g.group && g.group.parent), extra: g && g._ghostExtra ? g._ghostExtra.length : 0, x: g && Math.round(g.x), isGhost: !!(g && g.isGhost) };
    window.__lanPushRaw(JSON.stringify({ op: 'tower', act: 'upgrade', tid: 7, level: 3 }));
    await new Promise((r) => setTimeout(r, 80));
    g = game.ghostTowers[0];
    out.upg = { level: g && g.level, n: game.ghostTowers.length };
    window.__lanPushRaw(JSON.stringify({ op: 'tower', act: 'sell', tid: 7 }));
    await new Promise((r) => setTimeout(r, 80));
    out.sell = { n: game.ghostTowers.length, inScene: game.scene.children.includes(g.group) };
    return out;
  });
  console.log('  peer tower sync =>', JSON.stringify(st));
  check('peer tower build -> red ghost tower rendered on my map', st.build.n === 1 && st.build.type === 'vulcan' && st.build.inScene === true && st.build.extra === 2 && st.build.isGhost === true, JSON.stringify(st.build));
  check('peer tower upgrade -> ghost level updated to 3', st.upg.level === 3 && st.upg.n === 1, JSON.stringify(st.upg));
  check('peer tower sell -> ghost removed from scene', st.sell.n === 0 && st.sell.inScene === false, JSON.stringify(st.sell));

  // 8c) my own tower build/upgrade/sell posts tower ops to the peer
  st = await page.evaluate(async () => {
    const { game } = window.__TD_TEST__;
    window.__lanSent.length = 0;
    let spot = null;
    outer: for (let x = -40; x <= 40; x += 2) for (let z = -22; z <= 24; z += 2) { const c = game.canPlace('vulcan', x, z); if (c.ok) { spot = { x, z }; break outer; } }
    if (!spot) return { err: 'no spot' };
    game.credits = 900;
    const r = game.tryBuild('vulcan', spot.x, spot.z);
    if (r.ok) game.upgradeTower(r.tower);
    if (r.ok) game.sellTower(r.tower);
    await new Promise((res) => setTimeout(res, 100));
    return { spot, ok: r.ok, sent: window.__lanSent.filter((m) => m && m.type === 'lanSend' && m.data && m.data.op === 'tower').map((m) => m.data) };
  });
  const ta = st.sent || [];
  check('local build/upgrade/sell posts 3 tower ops to peer', st.ok === true && ta.length === 3 && ta[0].act === 'build' && ta[1].act === 'upgrade' && ta[2].act === 'sell', JSON.stringify(st).slice(0, 400));

  // 9) peer leave -> victory by leave
  st = await page.evaluate(async () => {
    window.__lanPush({ type: 'lan', ev: 'peerLeft' });
    await new Promise((r) => setTimeout(r, 400));
    const { game } = window.__TD_TEST__;
    return { gstate: game.state, title: document.getElementById('result-title').textContent, resultHidden: document.getElementById('result-screen').classList.contains('hidden') };
  });
  console.log('  peerLeft =>', JSON.stringify(st));
  check('peer leaving mid-match awards victory', st.gstate === 'won' && st.resultHidden === false && /对手撤离/.test(st.title), JSON.stringify(st));

  check('no runtime errors', errors.length === 0, errors.slice(0, 4).join(' || ').slice(0, 800));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`SUMMARY: ${results.length - failed}/${results.length} passed, errors=${errors.length}`);
  if (errors.length) console.log(errors.slice(0, 8).join('\n').slice(0, 1500));
  process.exitCode = failed ? 1 : 0;
} catch (err) {
  console.error('TEST ERROR:', err?.stack || err);
  if (errors.length) console.log('captured errors:\n' + errors.slice(0, 8).join('\n').slice(0, 1500));
  process.exitCode = 1;
} finally {
  await browser.close().catch(() => {});
}