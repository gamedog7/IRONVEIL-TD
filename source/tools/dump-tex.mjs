// Dev inspection: dump baked GPU render-target textures to PNG. node tools/dump-tex.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--disable-features=CalculateNativeWinOcclusion'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto('http://127.0.0.1:8765/index.html?test=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForFunction('window.__TD_READY__ === true', null, { timeout: 150000 });
await page.waitForTimeout(500);
const outDir = 'release/shots/texgen';
fs.mkdirSync(outDir, { recursive: true });
const items = await page.evaluate(() => {
  const T = window.__TD_TEST__;
  const r = T.app.renderer, w = T.app.world;
  const skyMesh = w.scene.children.find((c) => c.material && c.material.isMeshBasicMaterial && c.material.side === 1);
  const list = [
    ['ground_albedo', w.groundTex.map],
    ['ground_normal', w.groundTex.normalMap],
    ['asphalt_albedo', w.asphaltTex.map],
    ['asphalt_normal', w.asphaltTex.normalMap],
    ['concrete_albedo', w.concreteTex.map],
    ['metal_normal', w.noiseNormal],
    ['sky', skyMesh.material.map],
  ];
  const res = [];
  for (const [name, tex] of list) {
    const rtObj = tex.userData.rt;
    if (!rtObj) { res.push({ name, err: 'no rt' }); continue; }
    const wd = rtObj.width, ht = rtObj.height;
    const buf = new Uint8Array(wd * ht * 4);
    try {
      r.readRenderTargetPixels(rtObj, 0, 0, wd, ht, buf);
      const c = document.createElement('canvas'); c.width = wd; c.height = ht;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(wd, ht);
      for (let y = 0; y < ht; y++) {
        const sy = ht - 1 - y;
        img.data.set(buf.subarray(sy * wd * 4, (sy + 1) * wd * 4), y * wd * 4);
      }
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      ctx.putImageData(img, 0, 0);
      res.push({ name, w: wd, h: ht, url: c.toDataURL('image/png') });
    } catch (e) { res.push({ name, err: String(e) }); }
  }
  return res;
});
for (const it of items) {
  if (it.url) {
    fs.writeFileSync(`${outDir}/${it.name}.png`, Buffer.from(it.url.split(',')[1], 'base64'));
    console.log(it.name, it.w + 'x' + it.h);
  } else console.log(it.name, 'ERR', it.err);
}
await browser.close();