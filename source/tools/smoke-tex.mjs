// Pre-build dev check: boot the page in headless Chrome (SwiftShader) and confirm the GPU texture baker compiles
// and produces render-target PBR maps. Usage: node tools/smoke-tex.mjs
import { chromium } from 'playwright-core';

const url = process.argv[2] || 'http://127.0.0.1:8765/index.html?test=1';
const shot = process.argv[3] || 'release/shots/tex-check-01.png';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const logs = [];
page.on('console', (m) => { const t = m.text(); if (/error|warn|shader|webgl|glsl|THREE/i.test(t) || m.type() === 'error') logs.push(`[${m.type()}] ${t.slice(0, 1200)}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
const t0 = Date.now();
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
let ready = false;
try {
  await page.waitForFunction('window.__TD_READY__ === true', null, { timeout: 150000 });
  ready = true;
} catch (e) { logs.push('READY TIMEOUT'); }
const bootMs = Date.now() - t0;
let info = null;
try {
  info = await page.evaluate(() => {
    const T = window.__TD_TEST__;
    if (!T) return { noTest: true, ready: !!window.__TD_READY__, bootErr: document.getElementById('boot-error')?.textContent || '' };
    const w = T.app.world;
    const d = (tx) => tx ? { rt: !!tx.isRenderTargetTexture, w: tx.image?.width ?? tx.source?.data?.width, h: tx.image?.height ?? tx.source?.data?.height, cs: tx.colorSpace, fmt: tx.format, mips: tx.generateMipmaps } : null;
    return {
      ready: !!window.__TD_READY__,
      gpu: T.app.gpuName,
      texRes: w.texRes,
      perfTexRes: T.app.perf.texRes,
      ground: { map: d(w.groundTex.map), normal: d(w.groundTex.normalMap), rough: d(w.groundTex.roughnessMap) },
      asphalt: { map: d(w.asphaltTex.map), normal: d(w.asphaltTex.normalMap), rough: d(w.asphaltTex.roughnessMap) },
      concrete: { map: d(w.concreteTex.map), hard: d(w.concreteTex.normalMap), rough: d(w.concreteTex.roughnessMap) },
      metal: { normal: d(w.noiseNormal), rough: d(w.env.metalRough) },
      sky: d(w.scene.getObjectByProperty('material', w.scene.children.find((c) => c.material?.map?.isRenderTargetTexture && c.material?.side === 1)?.material)?.material?.map),
      pmQ: document.getElementById('pm-q')?.textContent,
      glErr: T.app.renderer.getContext().getError(),
    };
  });
} catch (e) { logs.push('eval fail: ' + e.message); }
console.log(JSON.stringify({ ready, bootMs, info }, null, 1));
console.log('--- logs ---\n' + logs.join('\n'));
try { if (ready) await page.screenshot({ path: shot }); } catch (e) {}
await browser.close();