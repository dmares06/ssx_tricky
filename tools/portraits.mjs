// Close-up portraits of all four riders (front three-quarter view, mid-air so the whole body shows).
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 420, height: 560 }, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://localhost:8123/index.html?q=2');
await p.waitForFunction(() => window.__game);
await p.addStyleTag({ content: '.hud,#overlay,#vignette{display:none!important}' });
for (let r = 0; r < 4; r++) {
  await p.evaluate((r) => { const g = window.__game; g.setRider(r);
    g.CAM.dist = 2.3; g.CAM.height = 1.0; g.CAM.airDist = 0; g.CAM.airHeight = 0; g.CAM.airLookDown = 0.15; g.CAM.lookAhead = 0.01; g.CAM.fovBase = 38;
    g.ph.place(260, 0, 0); g.ph.pos.y += 2.2; g.ph.grounded = false; g.ph.air.heading = g.ph.yaw; g.ph.air.spin = 150; g.ph.air.grab = 0; g.cam.snap(g.ph); }, r);
  await p.waitForTimeout(1200);
  await p.screenshot({ path: `shots/rider-${r}.png` });
}
console.log('errors', errs.length ? errs.slice(0, 5) : 0);
await b.close();
