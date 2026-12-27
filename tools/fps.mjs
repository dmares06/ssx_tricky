// FPS per quality level: node tools/fps.mjs [desktop|mobile] [extra query]
import { createRequire } from 'module';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const dev = process.argv[2] || 'desktop', extra = process.argv[3] || '';
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const q of [0, 1, 2]) {
  const ctx = await b.newContext(dev === 'mobile' ? { ...devices['iPhone 13 landscape'] } : { viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  await p.goto(`http://localhost:8123/index.html?auto=1&q=${q}${extra}`);
  await p.waitForFunction(() => window.__game);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => window.__game.state === 'race', null, { timeout: 120000 });
  const r = await p.evaluate(() => new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 > 9000) res(n / 9); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
  console.log(`${dev} q=${q} ${extra}: ${r.toFixed(1)} fps`);
  await ctx.close();
}
await b.close();
