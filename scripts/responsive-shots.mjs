import { chromium } from 'playwright';
const VPS = [[320,568],[375,812],[430,932],[768,1024],[1024,768],[1366,768],[1440,900],[1920,1080]];
const out = process.argv[2] || '/tmp/m/audit';
const b = await chromium.launch();
const base = process.env.BASE_URL ?? 'http://127.0.0.1:4190'; // run 'npx vite preview --port 4190' first
const report = [];
const overflow = (p) => p.evaluate(() => {
  const w = document.documentElement.clientWidth;
  const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width && (r.right > w + 1 || r.left < -1) && getComputedStyle(el).position !== 'fixed') {
      let p = el.parentElement, clipped = false;
      while (p) { const s = getComputedStyle(p); if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) { clipped = true; break; } p = p.parentElement; }
      if (!clipped) bad.push((el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 30));
    }
  }
  return { docW: document.documentElement.scrollWidth, w, bad: bad.slice(0, 5) };
});
for (const [w, h] of VPS) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: w < 1024, isMobile: w < 768 });
  const p = await ctx.newPage();
  await p.goto(base + '/app'); await p.waitForTimeout(600);
  await p.screenshot({ path: `${out}/${w}-dash.png` });
  report.push([w, 'dash', await overflow(p)]);
  await p.getByTestId('start-files').setInputFiles(['tests/fixtures/sample-vp9.webm','tests/fixtures/music.ogg']);
  await p.waitForURL(/editor/); await p.waitForTimeout(2000);
  await p.screenshot({ path: `${out}/${w}-editor.png` });
  report.push([w, 'editor', await overflow(p)]);
  await p.getByRole('button', { name: 'Export', exact: true }).click(); await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/${w}-export.png` });
  report.push([w, 'export', await overflow(p)]);
  await ctx.close();
}
console.log(JSON.stringify(report));
await b.close();
