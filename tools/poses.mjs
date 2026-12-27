// Close-up pose sheet: freezes the rider in the air and shoots each pose from the side and behind.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 520, height: 420 } });
await p.goto('http://localhost:8123/index.html?q=2');
await p.waitForFunction(() => window.__game);
await p.evaluate(() => { document.getElementById('overlay').style.display = 'none';
  const g = window.__game; g.CAM.dist = 2.6; g.CAM.height = 0.9; g.CAM.airDist = 0; g.CAM.airHeight = 0; g.CAM.airLookDown = 0; g.CAM.lookAhead = 0.01;
  g.ph.place(200, 0, 0); g.ph.pos.y += 2.5; g.ph.grounded = false; g.ph.air.heading = g.ph.yaw; g.cam.snap(g.ph); });
for (const [name, grab, spin] of [['air-side', 0, 90], ['nose-side', 1, 90], ['nose-back', 1, 0], ['tail-side', 2, 90], ['method-side', 3, 90], ['method-back', 3, 0], ['method-front', 3, 180]]) {
  await p.evaluate(([grab, spin]) => { const a = window.__game.ph.air; a.grab = grab; a.spin = spin; }, [grab, spin]);
  await p.waitForTimeout(700);
  await p.screenshot({ path: `shots/pose-${name}.png` });
}
await p.evaluate(() => { const g = window.__game; g.ph.place(200, 0, 0); g.cam.snap(g.ph); });
await p.waitForTimeout(500); await p.screenshot({ path: 'shots/pose-ride-back.png' });
await b.close();
