// Game shell: scene setup, fixed-step loop, start/countdown/race/finish flow.
import * as THREE from './three.js';
import { buildTrack, COURSE_1 } from './track.js';
import { RiderPhysics, TUNING } from './physics.js';
import { RiderRig } from './rider.js';
import { RIDERS } from './riders.js';
import { ChaseCamera, CAM } from './camera.js';
import { Input } from './input.js';
import { Hud, fmtTime } from './hud.js';
import { Spray, Air, Trail, LensSpecks } from './particles.js';
import { Sky } from './sky.js';
import { Scenery } from './scenery.js';
import { EffectComposer } from '../vendor/post/EffectComposer.js';
import { RenderPass } from '../vendor/post/RenderPass.js';
import { UnrealBloomPass } from '../vendor/post/UnrealBloomPass.js';
import { OutputPass } from '../vendor/post/OutputPass.js';

const params = new URLSearchParams(location.search);
const AUTO = params.has('auto'); // debug: autopilot steering (used by the Playwright playtest)

const isTouch = matchMedia('(pointer: coarse)').matches;
const qParam = params.get('q');
// Quality: 2 = bloom + 2k shadows, 1 = 1k shadows no bloom, 0 = no shadows, fewer pixels.
let quality = qParam !== null ? Math.max(0, Math.min(2, +qParam)) : (isTouch ? 1 : 2);
const QUALITY_LOCKED = qParam !== null;
let lowRes = false; // last resort below quality 0: render at 70% resolution

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true,
  powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = quality >= 2 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CAM.fovBase, 1, 0.3, 4200);
const sky = new Sky(scene, camera, quality);

const track = buildTrack(COURSE_1);
scene.add(track.group);
const scenery = new Scenery(scene, track, quality);

// Post: HDR target -> bloom (sun, glitter, backlit spray) -> tone map.
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.28, 0.55, 2.2);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function applyQuality() {
  sky.setQuality(quality);
  renderer.setPixelRatio(lowRes ? 0.7 : Math.min(devicePixelRatio || 1, [1, 1.5, 2][quality]));
  scenery.setQuality(quality);
  resize();
}

const hud = new Hud();
const input = new Input(document.getElementById('touch'));
const spray = new Spray(scene);
const air = new Air(scene);
const trail = new Trail(scene);
const specks = new LensSpecks();
let rig = null, riderIndex = 0;
function setRider(i) { // swap the on-screen rider (looks + stats)
  if (rig) scene.remove(rig.root, rig.shadow);
  riderIndex = i;
  rig = new RiderRig(RIDERS[i]);
  scene.add(rig.root, rig.shadow);
}
setRider(0);

let state = 'title'; // title | countdown | race | finished
let raceTime = 0, countT = 0, countN = 0;
const BEST_KEY = 'frostline.greybox.best';
const loadBest = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) { return {}; } };
const saveBest = (b) => { try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch (e) { /* storage may be blocked */ } };

const CALLOUT = { clean: 'CLEAN!', sketchy: 'SKETCHY!', crash: 'WIPEOUT!' };
const ph = new RiderPhysics(track, (type, d) => {
  if (type === 'jump') {
    if (d.perfect) hud.pop('PERFECT!', 'lip release', 'perfect');
    spray.burst(ph.pos, 14, 4); // spray off the lip
    rig.onJump();
  } else if (type === 'land') {
    if (d.quality === 'crash') {
      hud.pop(CALLOUT.crash, 'trick lost · boost emptied', 'crash'); cam.shake(1.4);
      rig.onCrash(); specks.splash(7);
    } else if (d.quality !== 'none') {
      const title = d.quality === 'clean' && d.points >= 1500 ? 'HUGE!' : CALLOUT[d.quality];
      hud.pop(title, d.points ? d.name + '  +' + d.points : '', d.quality);
    }
    rig.onLand(d.impact);
    cam.shake(Math.min(1, d.impact / 30));
    const rough = d.quality === 'sketchy' || d.quality === 'crash' ? 1.7 : 1; // sketchy landings throw more snow
    spray.burst(ph.pos, Math.min(110, (10 + d.impact * 3.5) * rough), 3 + d.impact * 0.28);
    if (d.impact > 13) specks.splash(Math.min(6, Math.round(d.impact / 5)));
  } else if (type === 'bump') { cam.shake(0.5); spray.burst(ph.pos, 20, 4); }
  else if (type === 'respawn') cam.snap(ph);
  else if (type === 'finish') finish();
});
const cam = new ChaseCamera(camera, track);
cam.snap(ph);

const HELP = '<b>Keyboard:</b> ←/→ or A/D carve · hold <b>Space</b> to crouch, release to jump (release right at a lip = PERFECT) · ' +
  'in the air: ←/→ spin, ↑/↓ flip, <b>J K L</b> grabs · <b>Shift</b> boost · <b>R</b> respawn · <b>Enter</b> restart<br>' +
  '<b>Touch:</b> drag on the left to carve / spin / flip · JUMP (hold + release) · BOOST · grab buttons';

function showTitle() {
  state = 'title';
  const b = loadBest();
  hud.showOverlay('FROSTLINE', 'STAGE 1 · FUN TEST',
    b.time ? 'Best time ' + fmtTime(b.time) + ' · Best score ' + b.score : '', HELP, 'START');
}

function startRun() {
  ph.reset();
  trail.reset();
  cam.snap(ph);
  raceTime = 0; countT = 0; countN = 3;
  state = 'countdown';
  hud.hideOverlay();
  hud.big('3');
}

function finish() {
  state = 'finished';
  const b = loadBest();
  const newTime = !b.time || raceTime < b.time, newScore = !b.score || ph.score > b.score;
  if (newTime) b.time = Math.round(raceTime * 100) / 100;
  if (newScore) b.score = ph.score;
  saveBest(b);
  cam.shake(0.6);
  setTimeout(() => {
    if (state !== 'finished') return;
    hud.showOverlay('FINISH', newTime ? 'NEW BEST TIME' : 'RUN COMPLETE',
      'Time ' + fmtTime(raceTime) + (newTime ? ' ★' : '') + '<br>Trick score ' + ph.score + (newScore ? ' ★' : '') +
      '<br>Best trick ' + (ph.bestTrick ? ph.bestTrickName + ' (' + ph.bestTrick + ')' : '—') +
      '<br>Top speed ' + Math.round(ph.topSpeed * 3.6) + ' km/h · Crashes ' + ph.crashes,
      'Best time ' + fmtTime(b.time) + ' · Best score ' + b.score, 'RESTART');
  }, 1800);
}

input.onStart = (fromJump) => {
  if (fromJump && state !== 'title') return; // Space only starts from the title
  if (state === 'title' || state === 'finished' || !fromJump) startRun();
};
input.onRespawn = () => { if (state === 'race' && !ph.finished) ph.respawn(); };
hud.el.btn.addEventListener('click', () => startRun());
addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') document.body.classList.add('touch'); },
  { capture: true });

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  composer.setPixelRatio(renderer.getPixelRatio());
  bloom.resolution.set(w / 2, h / 2);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
applyQuality();

// --- main loop: fixed 120 Hz physics, rendered every frame ---
const STEP = 1 / 120;
let last = performance.now(), acc = 0, fps = 60, sprayAcc = 0, breathT = 1, qT = 0, qN = 0;
const gLoc = track.newLoc();
const autoInp = { steer: 0, flip: 0, jumpHeld: false, crouch: false, boost: false, grab: 0 };

function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - last) / 1000;
  last = now;
  if (dt > 0) fps += (1 / dt - fps) * 0.05;
  if (dt > 0.1) dt = 0.1;
  input.update();

  if (state === 'countdown') {
    countT += dt;
    if (countT >= 0.75) {
      countT = 0; countN--;
      if (countN > 0) hud.big(String(countN));
      else {
        hud.big('GO!');
        state = 'race';
        ph.speed = TUNING.startSpeed;
        setTimeout(() => hud.big(''), 600);
      }
    }
  }

  if (state === 'race' || state === 'finished') {
    let inp = input;
    if (AUTO || ph.finished) { // autopilot: steer back to the centre line
      const rel = ph.yaw - track.yawAt(ph.loc);
      autoInp.steer = ph.grounded ? Math.max(-1, Math.min(1, rel * 2.5 - ph.loc.d * 0.06)) : input.steer;
      autoInp.flip = input.flip; autoInp.jumpHeld = input.jumpHeld; autoInp.crouch = input.crouch;
      autoInp.boost = input.boost; autoInp.grab = input.grab;
      inp = autoInp;
    }
    acc += dt;
    let n = 0;
    while (acc >= STEP && n < 12) {
      ph.step(STEP, inp);
      if (state === 'race') raceTime += STEP;
      acc -= STEP; n++;
    }
    if (n === 12) acc = 0;

    // Rooster tail off the tail of the board: bigger the harder you carve.
    if (ph.grounded && ph.speed > 6 && ph.crashT <= 0) {
      const carve = Math.abs(ph.steer);
      sprayAcc += dt * (carve * carve * 150 + (ph.boosting ? 40 : 5)) * Math.min(1, ph.speed / 25);
      const fx = Math.sin(ph.yaw), fz = Math.cos(ph.yaw), side = ph.steer >= 0 ? -1 : 1; // spray flies to the outside of the turn
      while (sprayAcc >= 1) {
        sprayAcc -= 1;
        spray.emit(ph.pos.x - fx * 0.7, ph.pos.y, ph.pos.z - fz * 0.7,
          ph.vel.x * 0.35 - fz * side * (2 + carve * 5), 1.5 + carve * 3.5, ph.vel.z * 0.35 + fx * side * (2 + carve * 5), 2.2, 0.75, 0.32 + carve * 0.3);
      }
    } else if (ph.crashT > 0 && ph.grounded) { // powder cloud while tumbling
      sprayAcc += dt * 60;
      while (sprayAcc >= 1) { sprayAcc -= 1; spray.emit(ph.pos.x, ph.pos.y + 0.3, ph.pos.z, ph.vel.x * 0.5, 2, ph.vel.z * 0.5, 4, 1.1, 0.9); }
    }
  }
  // Breath vapour when standing still or sitting in the snow after a crash.
  breathT -= dt;
  if (breathT <= 0 && (ph.speed < 2.5 || ph.crashT > 0)) {
    breathT = 2.4;
    for (let k = 0; k < 4; k++) spray.emit(ph.pos.x, ph.pos.y + 1.7, ph.pos.z, Math.sin(ph.yaw) * 0.6, 0.7, Math.cos(ph.yaw) * 0.6, 0.3, 1.3, 0.22);
  }

  // Adaptive quality: if the frame rate sags, shed bloom, then shadow detail and pixels.
  if (!QUALITY_LOCKED && state === 'race' && !lowRes) {
    qT += dt; qN++;
    if (qT >= 3) {
      const f = qN / qT;
      if (quality > 0 && f < 42) { quality--; applyQuality(); }
      else if (quality === 0 && f < 27) { lowRes = true; applyQuality(); }
      qT = 0; qN = 0;
    }
  }

  gLoc.i = ph.loc.i;
  const groundY = track.heightAt(ph.pos.x, ph.pos.z, gLoc);
  rig.update(dt, ph, groundY);
  trail.update(ph);
  spray.update(dt, camera);
  cam.update(dt, ph);
  air.update(dt, camera, ph);
  scenery.update(dt, ph, spray, camera);
  sky.update(dt, ph.pos, renderer);
  hud.update(ph, raceTime, Math.min(1, (ph.loc.s - track.startS) / (track.finishS - track.startS)), fps);
  if (quality >= 2) composer.render(dt); else renderer.render(scene, camera);
}

showTitle();
requestAnimationFrame(frame);

// Debug / playtest handle.
window.__game = {
  ph, track, input, TUNING, CAM, cam, renderer, sky, scene, scenery, THREE, setRider, RIDERS,
  get rig() { return rig; },
  get quality() { return quality; }, setQuality(q) { quality = q; applyQuality(); },
  get state() { return state; }, get fps() { return fps; }, get raceTime() { return raceTime; },
  start: startRun,
};
