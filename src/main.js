// Game shell: scene setup, fixed-step loop, start/countdown/race/finish flow.
import * as THREE from './three.js';
import { buildTrack, COURSE_1 } from './track.js';
import { RiderPhysics, TUNING } from './physics.js';
import { RiderRig } from './rider.js';
import { ChaseCamera, CAM } from './camera.js';
import { Input } from './input.js';
import { Hud, fmtTime } from './hud.js';
import { Spray } from './particles.js';

const params = new URLSearchParams(location.search);
const AUTO = params.has('auto'); // debug: autopilot steering (used by the Playwright playtest)

const SKY = 0x86b4e6;
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true,
  powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 180, 680);
const camera = new THREE.PerspectiveCamera(CAM.fovBase, 1, 0.3, 700);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9fb4d6, 2.1));
const sun = new THREE.DirectionalLight(0xfff1dd, 2.2);
sun.position.set(-0.6, 0.7, -0.5);
scene.add(sun);

const track = buildTrack(COURSE_1);
scene.add(track.group);

const hud = new Hud();
const input = new Input(document.getElementById('touch'));
const spray = new Spray(scene);
const rig = new RiderRig();
scene.add(rig.root, rig.shadow);

let state = 'title'; // title | countdown | race | finished
let raceTime = 0, countT = 0, countN = 0;
const BEST_KEY = 'frostline.greybox.best';
const loadBest = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) { return {}; } };
const saveBest = (b) => { try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch (e) { /* storage may be blocked */ } };

const CALLOUT = { clean: 'CLEAN!', sketchy: 'SKETCHY!', crash: 'WIPEOUT!' };
const ph = new RiderPhysics(track, (type, d) => {
  if (type === 'jump' && d.perfect) hud.pop('PERFECT!', 'lip release', 'perfect');
  else if (type === 'land') {
    if (d.quality === 'crash') { hud.pop(CALLOUT.crash, 'trick lost · boost emptied', 'crash'); cam.shake(1.4); }
    else if (d.quality !== 'none') {
      const title = d.quality === 'clean' && d.points >= 1500 ? 'HUGE!' : CALLOUT[d.quality];
      hud.pop(title, d.points ? d.name + '  +' + d.points : '', d.quality);
    }
    cam.shake(Math.min(1, d.impact / 30));
    spray.burst(ph.pos, Math.min(60, 8 + d.impact * 2.5), 3 + d.impact * 0.25);
  } else if (type === 'bump') cam.shake(0.5);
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
  hud.showOverlay('FROSTLINE', 'STAGE 1 · GREYBOX FUN TEST',
    b.time ? 'Best time ' + fmtTime(b.time) + ' · Best score ' + b.score : '', HELP, 'START');
}

function startRun() {
  ph.reset();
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
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// --- main loop: fixed 120 Hz physics, rendered every frame ---
const STEP = 1 / 120;
let last = performance.now(), acc = 0, fps = 60, sprayAcc = 0;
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

    // Carve spray off the board edge.
    if (ph.grounded && ph.speed > 6) {
      sprayAcc += dt * (Math.abs(ph.steer) * 70 + (ph.boosting ? 30 : 6));
      while (sprayAcc >= 1) {
        sprayAcc -= 1;
        const side = ph.steer >= 0 ? 1 : -1;
        spray.emit(ph.pos, ph.vel.x * 0.3 + Math.cos(ph.yaw) * side * 3, 2,
          ph.vel.z * 0.3 - Math.sin(ph.yaw) * side * 3, 2.5, 0.6);
      }
    }
  }

  gLoc.i = ph.loc.i;
  const groundY = track.heightAt(ph.pos.x, ph.pos.z, gLoc);
  rig.update(dt, ph, groundY);
  spray.update(dt);
  cam.update(dt, ph);
  hud.update(ph, raceTime, Math.min(1, (ph.loc.s - track.startS) / (track.finishS - track.startS)), fps);
  renderer.render(scene, camera);
}

showTitle();
requestAnimationFrame(frame);

// Debug / playtest handle.
window.__game = {
  ph, track, input, TUNING, CAM, cam, renderer,
  get state() { return state; }, get fps() { return fps; }, get raceTime() { return raceTime; },
  start: startRun,
};
