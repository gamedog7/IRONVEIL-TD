// REAL end-to-end LAN test: launches the packaged IRONVEIL-TD.exe (WebView2 + C# LanBridge),
// connects to it via CDP, hosts a room, then a raw Node TCP peer (same JSON-line protocol as LanBridge)
// joins, handshakes and plays: peer -> EXE attack / tower ops, EXE -> peer attack op.
// Usage: node test-exe-lan.mjs [path-to-exe]
import path from 'node:path';
import fs from 'node:fs';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'release', 'shots');
fs.mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EXE = process.argv[2] || 'C:\\Users\\ausscc\\Doubao\\chats\\2026-12-20\\new-chat\\IRONVEIL-TD.exe';
const CDP_PORT = 9333;
const ROOM_PORT = 47100;

const results = [];
const check = (name, ok, extra = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };

let exe = null;
let browser = null;
let sock = null;
const tcpLines = [];
const tcpWaiters = [];

function connectPeer(port) {
  return new Promise((resolve, reject) => {
    const s = net.createConnection({ host: '127.0.0.1', port }, () => resolve(s));
    s.on('error', reject);
    let buf = '';
    s.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).replace(/\r$/, '');
        buf = buf.slice(i + 1);
        if (!line) continue;
        tcpLines.push(line);
        console.log('  [tcp <-] ' + line);
        for (const w of tcpWaiters.slice()) w(line);
      }
    });
  });
}
function sendPeer(obj) {
  const line = JSON.stringify(obj);
  console.log('  [tcp ->] ' + line);
  sock.write(line + '\n');
}
function waitTcp(pred, timeout = 5000) {
  return new Promise((resolve) => {
    const hit = tcpLines.find((l) => { try { return pred(JSON.parse(l)); } catch (e) { return false; } });
    if (hit) return resolve(JSON.parse(hit));
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; resolve(null); } }, timeout);
    const w = (line) => { let o; try { o = JSON.parse(line); } catch (e) { return; } if (!done && pred(o)) { done = true; clearTimeout(timer); resolve(o); } };
    tcpWaiters.push(w);
  });
}

try {
  console.log('launching EXE:', EXE);
  exe = spawn(EXE, [], { env: { ...process.env, IRONVEIL_DEBUG_PORT: String(CDP_PORT) }, stdio: 'ignore', windowsHide: false });

  // wait for CDP endpoint
  let cdpUp = false;
  for (let i = 0; i < 120 && !cdpUp; i++) {
    try { const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`); if (r.ok) cdpUp = true; } catch (e) { /* retry */ }
    if (!cdpUp) await sleep(500);
  }
  console.log('CDP up:', cdpUp, 'after', 'polling');
  if (!cdpUp) throw new Error('CDP endpoint not reachable (EXE did not start WebView2 with debug port)');

  browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`);
  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    for (const c of browser.contexts()) for (const p of c.pages()) if (p.url().includes('ironveil.local')) page = p;
    if (!page) await sleep(500);
  }
  if (!page) throw new Error('ironveil.local page not found via CDP');
  console.log('page url:', page.url());
  page.on('pageerror', (e) => console.log('  [pageerror]', (e?.stack || e?.message || e).slice(0, 300)));
  page.on('console', (m) => { if (m.type() === 'error') console.log('  [console.error]', m.text().slice(0, 300)); });

  await page.goto('https://ironveil.local/index.html?test=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction(() => window.__TD_READY__ === true, null, { timeout: 90000 });
  console.log('page ready; app booted');
  await sleep(800);

  const bridgeInfo = await page.evaluate(() => ({ available: window.__TD_TEST__.app.lan.available, hasWebview: !!(window.chrome && window.chrome.webview) }));
  check('EXE page has chrome.webview bridge (lan.available)', bridgeInfo.available === true, JSON.stringify(bridgeInfo));

  // 1) open LAN modal + host room
  await page.click('#btn-start-lan');
  await sleep(500);
  await page.fill('#lan-name', '指挥官-A');
  await page.fill('#lan-room-name', 'EXE测试房');
  await page.fill('#lan-port', String(ROOM_PORT));
  await page.click('#btn-lan-host');
  await page.waitForFunction(() => { const l = window.__TD_TEST__.app.lan; return l.state === 'hosting' && !!l.hostInfo; }, null, { timeout: 15000 });
  const hostSt = await page.evaluate(() => ({ state: window.__TD_TEST__.app.lan.state, role: window.__TD_TEST__.app.lan.role, port: window.__TD_TEST__.app.lan.hostInfo?.port, addr: document.getElementById('lan-host-addr').textContent, fw: document.getElementById('lan-fw-status').textContent }));
  check('EXE hosts room via C# LanBridge', hostSt.state === 'hosting' && hostSt.port === ROOM_PORT, JSON.stringify(hostSt));
  await sleep(2500);
  console.log('  firewall status:', await page.evaluate(() => document.getElementById('lan-fw-status').textContent));

  // 2) raw TCP peer connects
  sock = await connectPeer(ROOM_PORT);
  sock.setNoDelay(true);
  const helloFromExe = await waitTcp((o) => o.op === 'hello', 6000);
  check('EXE sends hello over real TCP after peer connects', !!helloFromExe && typeof helloFromExe.name === 'string', JSON.stringify(helloFromExe));

  // 3) peer sends hello -> EXE should send start + enter match
  sendPeer({ op: 'hello', name: 'TCP-TEST', ver: 2 });
  const startFromExe = await waitTcp((o) => o.op === 'start', 6000);
  check('EXE sends start over real TCP', !!startFromExe, JSON.stringify(startFromExe));
  await sleep(1500);
  const stAfterStart = await page.evaluate(() => { const { app, game } = window.__TD_TEST__; return { mode: game.mode, gstate: game.state, inMatch: app.lan.inMatch, connected: app.lan.connected, peer: app.lan.peerName, panelHidden: document.getElementById('lan-panel').classList.contains('hidden') }; });
  console.log('  EXE after start:', JSON.stringify(stAfterStart));
  check('EXE is in LAN match', stAfterStart.mode === 'lan' && stAfterStart.gstate === 'playing' && stAfterStart.inMatch === true && stAfterStart.connected === true, JSON.stringify(stAfterStart));
  await page.screenshot({ path: path.join(outDir, 'exe-lan-01-start.png') }).catch(() => {});

  // 4) peer sends attack -> enemy must appear & move on EXE page
  const before = await page.evaluate(() => window.__TD_TEST__.game.enemies.length);
  sendPeer({ op: 'attack', unit: 'tank', n: 1 });
  await sleep(1200);
  const afterAtk = await page.evaluate(() => {
    const { game } = window.__TD_TEST__;
    const e = game.enemies[game.enemies.length - 1];
    return { n: game.enemies.length, type: e && e.type, inScene: !!(e && e.group && e.group.parent), visible: e && e.group.visible, x: e && e.group.position.x, z: e && e.group.position.z, progress: e && e.progress, hpUI: !!(e && e.hpUI) };
  });
  console.log('  EXE after peer attack:', JSON.stringify(afterAtk));
  check('peer attack -> enemy spawns on EXE road', afterAtk.n === before + 1 && afterAtk.type === 'tank' && afterAtk.inScene === true, JSON.stringify(afterAtk));
  await sleep(1500);
  const afterMove = await page.evaluate(() => { const { game } = window.__TD_TEST__; const e = game.enemies[game.enemies.length - 1]; return { n: game.enemies.length, progress: e && e.progress, x: e && e.group.position.x, z: e && e.group.position.z }; });
  console.log('  EXE after 1.5s:', JSON.stringify(afterMove));
  check('incoming enemy moves on EXE road', afterMove.progress > (afterAtk.progress || 0), JSON.stringify(afterMove));
  await page.screenshot({ path: path.join(outDir, 'exe-lan-02-incoming.png') }).catch(() => {});

  // 5) EXE deploys attack car (click HUD unit button) -> peer must receive op attack over real TCP
  const creditsBefore = await page.evaluate(() => window.__TD_TEST__.game.credits);
  const tcpBefore = tcpLines.length;
  await page.click('#lan-units .lp-unit[data-unit="scout"]');
  const atkOut = await waitTcp((o) => o.op === 'attack' && o.unit === 'scout', 6000);
  const creditsAfter = await page.evaluate(() => window.__TD_TEST__.game.credits);
  check('EXE deploy -> attack op received by peer over real TCP', !!atkOut, JSON.stringify(atkOut));
  check('EXE credits deducted for deploy', creditsBefore - creditsAfter === 60, `${creditsBefore} -> ${creditsAfter}`);

  // 6) peer sends tower build -> must be visible as ghost tower on EXE (v2.1.0 feature; may FAIL on old builds)
  sendPeer({ op: 'tower', act: 'build', tid: 7, type: 'vulcan', gx: 8, gz: -20, level: 1 });
  await sleep(800);
  const ghost = await page.evaluate(() => { const g = window.__TD_TEST__.game; return { ghosts: (g.ghostTowers || []).length, sceneHas: (g.ghostTowers || []).filter((t) => t.group && t.group.parent).length }; });
  console.log('  EXE ghost towers after peer tower build:', JSON.stringify(ghost));
  check('peer tower build -> ghost tower visible on EXE', ghost.ghosts === 1 && ghost.sceneHas === 1, JSON.stringify(ghost));

  await page.screenshot({ path: path.join(outDir, 'exe-lan-03-final.png') }).catch(() => {});
  const failed = results.filter((r) => !r.ok).length;
  console.log(`SUMMARY: ${results.length - failed}/${results.length} passed`);
  process.exitCode = failed ? 1 : 0;
} catch (err) {
  console.error('TEST ERROR:', err?.stack || err);
  process.exitCode = 1;
} finally {
  try { sock?.destroy(); } catch (e) { /* ignore */ }
  try { exe?.kill(); } catch (e) { /* ignore */ }
  try { if (exe?.pid) execFileSync('powershell', ['-NoProfile', '-Command', `Stop-Process -Id ${exe.pid} -Force -ErrorAction SilentlyContinue`], { stdio: 'ignore' }); } catch (e) { /* ignore */ }
  // do not browser.close() (would close WebView2); just exit
  process.exit(process.exitCode || 0);
}