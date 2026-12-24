// Measure real rAF frame rate + visibility inside the running IRONVEIL-TD.exe (WebView2 via CDP).
import { chromium } from 'playwright-core';
const port = process.env.IRONVEIL_DEBUG_PORT || '9333';
const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`);
try {
  let page = null;
  for (const c of browser.contexts()) for (const p of c.pages()) if (p.url().includes('ironveil.local')) page = p;
  if (!page) throw new Error('page not found');
  const info = await page.evaluate(async () => {
    const vis = { hidden: document.hidden, state: document.visibilityState, hasFocus: document.hasFocus() };
    let n = 0; const t0 = performance.now();
    await new Promise((res) => { const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else res(); }; requestAnimationFrame(tick); });
    const q = window.__TD_TEST__?.quality;
    const qs = q ? { preset: q.presetKey ?? q.preset?.key ?? null, scale: q.scale ?? q.renderScale ?? null, fps: q.fps ?? null } : null;
    return { vis, rafFps: +(n / 3).toFixed(1), qs, state: window.__TD_TEST__?.app?.state ?? null };
  });
  console.log(JSON.stringify(info));
} catch (e) { console.error('probe error', e?.message || e); }
process.exit(0);