// Game shell: scene setup, fixed-step loop, start/countdown/race/finish flow.
import * as THREE from './three.js';
import { buildTrack, COURSE_1 } from './track.js';
import { RiderPhysics, TUNING } from './physics.js';
import { RiderRig } from './rider.js';
import { RIDERS } from './riders.js';
import { AIRider, RIVALS } from './ai.js';
import { SCORING } from './tricks.js';
import { GameAudio } from './audio.js';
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
function setRider(i) { // swap the on-screen rider (looks + stats + signature trick)
  if (rig) scene.remove(rig.root, rig.shadow);
  riderIndex = i;
  rig = new RiderRig(RIDERS[i]);
  scene.add(rig.root, rig.shadow);
  ph.setStats(RIDERS[i].stats);
  ph.air.ultraName = RIDERS[i].ultra.name;
  try { localStorage.setItem('frostline.rider', String(i)); } catch (e) { /* ignore */ }
}
const audio = new GameAudio();

let state = 'title'; // title | countdown | race | finished
let raceTime = 0, countT = 0, countN = 0;
const BEST_KEY = 'frostline.c1.best';
const MEDALS = [['GOLD', 112], ['SILVER', 122], ['BRONZE', 134]]; // target times (s)
const loadBest = () => { try { return JSON.parse(localStorage.getItem(BEST_KEY)) || {}; } catch (e) { return {}; } };
const saveBest = (b) => { try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch (e) { /* storage may be blocked */ } };

const CALLOUT = { clean: 'CLEAN!', sketchy: 'SKETCHY!', crash: 'WIPEOUT!' };
const ph = new RiderPhysics(track, (type, d) => {
  audio.event(type, d, ph);
  if (type === 'jump') {
    if (d.perfect) hud.pop('PERFECT!', 'lip release', 'perfect');
    spray.burst(ph.pos, 14, 4); // spray off the lip
    rig.onJump();
  } else if (type === 'ultra') {
    hud.pop(ph.air.ultraName.toUpperCase() + '!', 'signature trick · land it to refill boost', 'ultra');
    document.body.classList.add('ultra');
  } else if (type === 'land') {
    document.body.classList.remove('ultra');
    if (d.quality === 'crash') {
      hud.pop(CALLOUT.crash, 'trick lost · boost emptied', 'crash'); cam.shake(1.4);
      rig.onCrash(); specks.splash(7);
    } else if (d.quality !== 'none') {
      const title = d.ultra ? 'ULTRA!' : d.quality === 'clean' && d.points >= 4000 ? 'HUGE!' : CALLOUT[d.quality];
      hud.pop(title, d.points ? d.name + '  +' + d.points + (d.combo > 1 ? '  (x' + d.combo + ')' : '') + (d.decayed ? '  · repeat' : '') : '', d.ultra ? 'ultra' : d.quality);
      if (d.quality === 'clean' && d.points >= 4000) hitStop = 0.06; // micro-pause on huge clean landings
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
setRider(Math.max(0, Math.min(3, +(function () { try { return localStorage.getItem('frostline.rider'); } catch (e) { return 0; } })() || 0)));

// --- rivals: same physics, their own rigs ---
const GRID = [-10, -6, -2, 6, 10], PLAYER_LANE = 2;
const rivals = RIVALS.map((def, i) => {
  const ai = new AIRider(track, def, RIDERS[def.rider].stats, GRID[i]);
  const r = new RiderRig(RIDERS[def.rider], def.look);
  scene.add(r.root, r.shadow);
  return { ai, rig: r, loc: track.newLoc(), near: false };
});
function gridUp() {
  ph.reset(); ph.place(track.startS, PLAYER_LANE, 0);
  rivals.forEach((r, i) => r.ai.reset(track.startS + (i % 2) * 1.5, GRID[i]));
}
const race = { pos: 1, ahead: null, behind: null, gapA: 0, gapB: 0 };
function updateStandings() {
  let pos = 1, a = null, b = null, da = 1e9, db = 1e9;
  for (const r of rivals) {
    const o = r.ai.ph;
    const lead = ph.finished ? (o.finished && o.finishTime < ph.finishTime) : (o.finished || o.loc.s > ph.loc.s);
    if (lead) pos++;
    const ds = o.loc.s - ph.loc.s;
    if (ds > 0 && ds < da) { da = ds; a = r; } else if (ds <= 0 && -ds < db) { db = -ds; b = r; }
  }
  race.pos = pos; race.ahead = a; race.behind = b;
  race.gapA = a ? da / Math.max(12, a.ai.ph.speed) : 0; race.gapB = b ? db / Math.max(12, ph.speed) : 0;
}
const cam = new ChaseCamera(camera, track);
gridUp();
cam.snap(ph);

const HELP = '<b>Keyboard:</b> ←/→ carve · hold <b>Space</b> to crouch, release to jump (at a lip = PERFECT, on GO = launch boost) · ' +
  'air: ←/→ spin, ↑/↓ flip, <b>J K L U I O</b> grabs (hold to tweak) · <b>Shift</b> boost · <b>E</b> signature trick on a full meter · ' +
  '<b>R</b> respawn · <b>M</b> mute · <b>Enter</b> restart';

function showTitle() {
  state = 'title';
  const b = loadBest();
  hud.showOverlay('FROSTLINE', 'CHOOSE YOUR RIDER',
    b.time ? 'Best ' + fmtTime(b.time) + (b.medal ? ' · ' + b.medal : '') + ' · Best score ' + b.score : '', HELP, 'START');
  hud.showRiders(RIDERS, riderIndex, (i) => { setRider(i); hud.showRiders(RIDERS, i); });
}

function startRun() {
  audio.start();
  gridUp();
  trail.reset();
  cam.snap(ph);
  raceTime = 0; countT = 0; countN = 3; launchT = 0; relAge = 9;
  state = 'countdown';
  document.body.classList.remove('ultra');
  hud.hideOverlay();
  hud.big('3');
  audio.beep(false);
}

function finish() {
  state = 'finished';
  ph.finishTime = raceTime;
  updateStandings();
  const b = loadBest();
  const newTime = !b.time || raceTime < b.time, newScore = !b.score || ph.score > b.score;
  const medal = (MEDALS.find((m) => raceTime <= m[1]) || [''])[0];
  if (newTime) { b.time = Math.round(raceTime * 100) / 100; b.medal = medal; }
  if (newScore) b.score = ph.score;
  saveBest(b);
  cam.shake(0.6);
  audio.fanfare(race.pos === 1);
  const place = ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH'][race.pos - 1];
  setTimeout(() => {
    if (state !== 'finished') return;
    hud.showOverlay(place + ' PLACE', (medal ? medal + ' MEDAL' : 'NO MEDAL') + (newTime ? ' · NEW BEST TIME' : ''),
      'Time ' + fmtTime(raceTime) + (newTime ? ' ★' : '') + '<br>Trick score ' + ph.score + (newScore ? ' ★' : '') +
      '<br>Best trick ' + (ph.bestTrick ? ph.bestTrickName + ' (' + ph.bestTrick + ')' : '—') + ' · Best combo x' + ph.bestCombo +
      '<br>Top speed ' + Math.round(ph.topSpeed * 3.6) + ' km/h · Crashes ' + ph.crashes,
      'Medal times: gold ' + fmtTime(MEDALS[0][1]) + ' · silver ' + fmtTime(MEDALS[1][1]) + ' · bronze ' + fmtTime(MEDALS[2][1]) +
      '<br>Best ' + fmtTime(b.time) + ' · Best score ' + b.score, 'RACE AGAIN');
    hud.showRiders(RIDERS, riderIndex, (i) => { setRider(i); hud.showRiders(RIDERS, i); });
  }, 1800);
}

input.onStart = (fromJump) => {
  if (fromJump && state !== 'title') return; // Space only starts from the title
  if (state === 'title' || state === 'finished' || !fromJump) startRun();
};
input.onRespawn = () => { if (state === 'race' && !ph.finished) ph.respawn(); };
input.onMute = () => hud.setMuted(audio.toggleMute());
hud.onMute(() => hud.setMuted(audio.toggleMute()));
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
let hitStop = 0, launchT = 0, relAge = 9, prevHeld = false, orbit = 0.6;
const gLoc = track.newLoc();
const autoInp = { steer: 0, flip: 0, jumpHeld: false, crouch: false, boost: false, grab: 0, ultra: false };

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
      if (countN > 0) { hud.big(String(countN)); audio.beep(false); }
      else {
        hud.big('GO!');
        state = 'race';
        audio.beep(true);
        ph.speed = TUNING.startSpeed;
        for (const r of rivals) r.ai.ph.speed = TUNING.startSpeed * (0.9 + Math.random() * 0.25);
        launchT = 0.3;
        setTimeout(() => hud.big(''), 600);
      }
    }
  }

  // Launch boost: release the crouch within 0.3 s of GO.
  relAge += dt;
  if (prevHeld && !input.jumpHeld) relAge = 0;
  prevHeld = input.jumpHeld;
  if (launchT > 0) {
    if (relAge < 0.3) { ph.speed += 9; ph.boost = Math.min(1, ph.boost + 0.15); hud.pop('LAUNCH BOOST!', 'perfect start', 'perfect'); launchT = 0; relAge = 9; }
    else launchT -= dt;
  }

  if (state === 'race' || state === 'finished') {
    for (const r of rivals) r.ai.think(dt, ph);
    let inp = input;
    if (AUTO || ph.finished) { // autopilot: steer back to the centre line
      const rel = ph.yaw - track.yawAt(ph.loc);
      autoInp.steer = ph.grounded ? Math.max(-1, Math.min(1, rel * 2.5 - ph.loc.d * 0.06)) : input.steer;
      autoInp.flip = input.flip; autoInp.jumpHeld = input.jumpHeld; autoInp.crouch = input.crouch;
      autoInp.boost = input.boost; autoInp.grab = input.grab; autoInp.ultra = input.ultra;
      inp = autoInp;
    }
    if (hitStop > 0) hitStop -= dt; else acc += dt;
    let n = 0;
    while (acc >= STEP && n < 12) {
      ph.step(STEP, inp);
      for (const r of rivals) { const o = r.ai.ph; if (!o.finished) { o.step(STEP, r.ai.inp); if (o.finished) o.finishTime = raceTime; } else o.step(STEP, r.ai.inp); }
      if (state === 'race') raceTime += STEP;
      acc -= STEP; n++;
    }
    if (n === 12) acc = 0;
    updateStandings();
    // Near miss: buzzing a rival at speed pays out boost.
    for (const r of rivals) {
      const close = r.ai.ph.pos.distanceToSquared(ph.pos) < 7 && Math.abs(r.ai.ph.speed - ph.speed) > 3;
      if (close && !r.near && state === 'race' && ph.crashT <= 0) { ph.boost = Math.min(1, ph.boost + TUNING.boostNearMiss); hud.pop('NEAR MISS', '+boost', 'perfect'); }
      r.near = close;
    }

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
  for (const r of rivals) { // rivals only animate when they are close enough to see
    const o = r.ai.ph, vis = o.pos.distanceToSquared(camera.position) < 260 * 260;
    r.rig.root.visible = r.rig.shadow.visible = vis;
    if (vis) { r.loc.i = o.loc.i; r.rig.update(dt, o, track.heightAt(o.pos.x, o.pos.z, r.loc)); }
  }
  trail.update(ph);
  spray.update(dt, camera);
  if (state === 'title') { // rider select: slow orbit around the chosen rider
    orbit += dt * 0.4;
    camera.position.set(ph.pos.x + Math.sin(orbit) * 3.3, ph.pos.y + 1.25, ph.pos.z + Math.cos(orbit) * 3.3);
    camera.lookAt(ph.pos.x, ph.pos.y + 0.95, ph.pos.z);
    if (camera.fov !== 42) { camera.fov = 42; camera.updateProjectionMatrix(); }
  } else cam.update(dt, ph);
  audio.update(dt, ph, state === 'race', race.pos === 1 || ph.boosting);
  air.update(dt, camera, ph);
  scenery.update(dt, ph, spray, camera);
  sky.update(dt, ph.pos, renderer);
  hud.update(ph, raceTime, Math.min(1, (ph.loc.s - track.startS) / (track.finishS - track.startS)), fps);
  hud.updateRace(race, rivals, track, state);
  if (quality >= 2) composer.render(dt); else renderer.render(scene, camera);
}

showTitle();
requestAnimationFrame(frame);

// Debug / playtest handle.
window.__game = {
  ph, track, input, TUNING, CAM, cam, renderer, sky, scene, scenery, THREE, setRider, RIDERS,
  get rig() { return rig; }, rivals, race, audio,
  get quality() { return quality; }, setQuality(q) { quality = q; applyQuality(); },
  get state() { return state; }, get fps() { return fps; }, get raceTime() { return raceTime; },
  start: startRun,
};
