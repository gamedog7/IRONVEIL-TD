// Two-window LAN 1v1 logic verification with a mocked WebView2 bridge + in-process TCP relay.
// Host window (A) opens room -> guest window (B) discovers & joins -> match starts on both ->
// A deploys attack car via HUD button -> enemy must spawn & move on B's road;
// B deploys via F3 hotkey -> enemy must spawn & move on A's road.
// Usage: node test-lan2.mjs   (expects a static server on 127.0.0.1:8765, or LAN_TEST_PORT)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'release', 'shots');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = Number(process.env.LAN_TEST_PORT || 8765);
const URL = `http://127.0.0.1:${PORT}/index.html?test=1`;

const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

const pages = { host: null, guest: null };
const log = [];
let room = null;           // { name, port }
let connected = false;

async function pushTo(role, obj) {
  const pg = pages[role];
  if (!pg || pg.isClosed()) return;
  try {
    await pg.evaluate((o) => { const ev = { data: o }; for (const fn of (window.__lanListeners || []).slice()) fn(ev); }, obj);
  } catch (e) { log.push(`pushTo(${role}) failed: ${e.message}`); }
}

async function relay(from, msg) {
  if (!msg || typeof msg !== 'object') return;
  log.push(`${from} -> bridge: ${JSON.stringify(msg)}`);
  const other = from === 'host' ? 'guest' : 'host';
  switch (msg.type) {
    case 'lanDiscover':
      await pushTo(from, { type: 'lan', ev: 'discovered', rooms: room ? [{ ip: '192.168.1.50', port: room.port, name: room.name, host: 'TESTPC' }] : [] });
      break;
    case 'lanHost':
      room = { name: msg.name || '房间', port: Number(msg.port) || 47100 };
      await pushTo(from, { type: 'lan', ev: 'hosting', port: room.port, name: room.name, addresses: ['192.168.1.50'] });
      await pushTo(from, { type: 'lan', ev: 'firewall', status: 'allowed', message: 'ok' });
      break;
    case 'lanJoin':
      connected = true;
      await pushTo('guest', { type: 'lan', ev: 'joined', host: msg.ip, port: msg.port });
      await pushTo('host', { type: 'lan', ev: 'peerConnected' });
      break;
    case 'lanSend':
      await pushTo(other, { type: 'lan', ev: 'message', raw: JSON.stringify(msg.data) });
      break;
    case 'lanClose':
      connected = false;
      await pushTo(other, { type: 'lan', ev: 'peerLeft' });
      break;
    default:
      break;
  }
}

const chromePath = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion', '--no-first-run'],
});
const errors = [];
async function makePage(role) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => { errors.push(`[${role}] PAGEERROR: ${e?.stack || e?.message || e}`); });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${role}] CONSOLE: ${m.text()}`); });
  await page.addInitScript(() => {
    window.__lanListeners = [];
    window.chrome = window.chrome || {};
    window.chrome.webview = {
      postMessage: (m) => { try { window.__lanPost(JSON.parse(JSON.stringify(m))); } catch (e) { /* ignore */ } },
      addEventListener: (t, fn) => { if (t === 'message') window.__lanListeners.push(fn); },
      removeEventListener: () => {},
    };
  });
  await page.exposeFunction('__lanPost', (msg) => relay(role, msg));
  await page.goto(URL, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 180000 });
  return page;
}

try {
  console.log('loading host page...');
  pages.host = await makePage('host');
  console.log('host page ready; loading guest page...');
  pages.guest = await makePage('guest');
  console.log('guest page ready');

  // ---------- 1) host opens room via UI
  await pages.host.click('#btn-start-lan');
  await sleep(300);
  await pages.host.fill('#lan-name', '指挥官-A');
  await pages.host.fill('#lan-room-name', '测试房间');
  await pages.host.click('#btn-lan-host');
  await sleep(300);
  let st = await pages.host.evaluate(() => ({ state: window.__TD_TEST__.app.lan.state, role: window.__TD_TEST__.app.lan.role, addr: document.getElementById('lan-host-addr').textContent }));
  check('host room created (hosting)', st.state === 'hosting' && st.role === 'host', JSON.stringify(st));
  check('host address shown', /192\.168\.1\.50:47100/.test(st.addr), st.addr);

  // ---------- 2) guest opens modal, discovers room, clicks to join
  await pages.guest.click('#btn-start-lan');
  await sleep(500);
  st = await pages.guest.evaluate(() => ({ rooms: document.querySelectorAll('#lan-rooms .lan-room').length, txt: document.getElementById('lan-rooms').innerText.trim().slice(0, 80) }));
  check('guest discovers host room in list', st.rooms === 1, JSON.stringify(st));
  await pages.guest.click('#lan-rooms .lan-room');
  await sleep(2500);

  // ---------- 3) both sides should now be in the LAN match
  const snap = async (pg) => pg.evaluate(() => {
    const { app, game } = window.__TD_TEST__;
    const out = { mode: game.mode, gstate: game.state, appState: app.state, inMatch: app.lan.inMatch, connected: app.lan.connected, role: app.lan.role, peer: app.lan.peerName, enemies: game.enemies.length, lanPanelHidden: document.getElementById('lan-panel').classList.contains('hidden'), modalHidden: document.getElementById('lan-modal').classList.contains('hidden') };
    if (app.lastErr) out.lastErr = app.lastErr;
    return out;
  });
  const sh = await snap(pages.host), sg = await snap(pages.guest);
  console.log('  host state:', JSON.stringify(sh));
  console.log('  guest state:', JSON.stringify(sg));
  check('host in LAN match', sh.mode === 'lan' && sh.gstate === 'playing' && sh.inMatch === true && sh.connected === true, JSON.stringify(sh));
  check('guest in LAN match', sg.mode === 'lan' && sg.gstate === 'playing' && sg.inMatch === true && sg.connected === true, JSON.stringify(sg));
  check('both know peer name', sh.peer === '指挥官-B' && sg.peer === '指挥官-A', `host.peer=${sh.peer} guest.peer=${sg.peer}`);

  // ---------- 4) host deploys scout by clicking the HUD unit button
  const beforeG = await snap(pages.guest);
  await pages.host.click('#lan-units .lp-unit[data-unit="scout"]');
  await sleep(800);
  let gs = await pages.guest.evaluate(() => {
    const { game } = window.__TD_TEST__;
    const e = game.enemies[game.enemies.length - 1];
    return {
      n: game.enemies.length,
      type: e && e.type, dead: e && e.dead,
      inScene: !!(e && e.group && e.group.parent), visible: e && e.group.visible,
      x: e && e.group.position.x, z: e && e.group.position.z, y: e && e.group.position.y,
      progress: e && e.progress, hpUI: !!(e && e.hpUI),
    };
  });
  console.log('  guest after host deploy:', JSON.stringify(gs));
  check('host click deploy -> scout spawns on guest road', gs.n === beforeG.enemies + 1 && gs.type === 'scout' && gs.inScene === true, JSON.stringify(gs));
  await sleep(1500);
  const gs2 = await pages.guest.evaluate(() => {
    const { game } = window.__TD_TEST__;
    const e = game.enemies[game.enemies.length - 1];
    return { n: game.enemies.length, progress: e && e.progress, x: e && e.group.position.x, z: e && e.group.position.z };
  });
  console.log('  guest after 1.5s:', JSON.stringify(gs2));
  check('incoming scout moves along the road', gs2.progress > (gs.progress || 0) && (gs2.x !== gs.x || gs2.z !== gs.z), JSON.stringify(gs2));

  // ---------- 5) guest deploys tank via keyboard hotkey F3
  const beforeH = await snap(pages.host);
  await pages.guest.evaluate(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F3', code: 'F3', bubbles: true })); });
  await sleep(800);
  const hs = await pages.host.evaluate(() => {
    const { game } = window.__TD_TEST__;
    const e = game.enemies[game.enemies.length - 1];
    return { n: game.enemies.length, type: e && e.type, inScene: !!(e && e.group && e.group.parent), visible: e && e.group.visible, x: e && e.group.position.x, progress: e && e.progress };
  });
  console.log('  host after guest F3:', JSON.stringify(hs));
  check('guest F3 deploy -> tank spawns on host road', hs.n === beforeH.enemies + 1 && hs.type === 'tank' && hs.inScene === true, JSON.stringify(hs));

  await pages.host.screenshot({ path: path.join(outDir, 'lan2-host.png') }).catch(() => {});
  await pages.guest.screenshot({ path: path.join(outDir, 'lan2-guest.png') }).catch(() => {});

  console.log('--- relay log tail ---');
  for (const l of log.slice(-24)) console.log('  ' + l);
  check('no runtime errors', errors.length === 0, errors.slice(0, 6).join(' || '));
  const failed = results.filter((r) => !r.ok).length;
  console.log(`SUMMARY: ${results.length - failed}/${results.length} passed, errors=${errors.length}`);
  if (errors.length) console.log(errors.slice(0, 10).join('\n'));
  process.exitCode = failed ? 1 : 0;
} catch (err) {
  console.error('TEST ERROR:', err?.stack || err);
  if (errors.length) console.log('captured errors:\n' + errors.slice(0, 10).join('\n'));
  for (const l of log.slice(-20)) console.log('  ' + l);
  process.exitCode = 1;
} finally {
  try { await browser.close(); } catch (e) { /* ignore */ }
}