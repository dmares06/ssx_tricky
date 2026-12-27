// Course dressing, all code-built: instanced pines and granite, safety nets,
// banners, start gate, finish arch with crowd + camera flashes, a chairlift,
// a village and frozen lake in the valley, and a few birds.
import * as THREE from './three.js';
import { noise2 } from './track.js';
import { uTime } from './sky.js';

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// Merge geometries into one non-indexed geometry with per-vertex colours.
function merge(parts) {
  const P = [], N = [], C = [];
  const col = [0, 0, 0];
  for (const [geo, colorFn] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i));
      colorFn(p.getX(i), p.getY(i), p.getZ(i), n.getY(i), col);
      C.push(col[0], col[1], col[2]);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return out;
}
const flat = (r, g, b) => (x, y, z, ny, c) => { c[0] = r; c[1] = g; c[2] = b; };

function pineGeometry() {
  const parts = [[new THREE.CylinderGeometry(0.16, 0.26, 1.8, 6).translate(0, 0.9, 0), flat(0.19, 0.12, 0.08)]];
  for (let i = 0; i < 4; i++) {
    const r = 2.1 - i * 0.45, h = 2.7 - i * 0.2, y0 = 1.3 + i * 1.45;
    const g = new THREE.ConeGeometry(r, h, 7, 1).rotateY(i * 0.7).translate(0, y0 + h / 2, 0);
    // boughs: dark green at the skirt, loaded with snow toward the top of each tier
    parts.push([g, (x, y, z, ny, c) => {
      const t = (y - y0) / h, snow = t > 0.25 ? 1 : 0;
      c[0] = 0.05 + 0.87 * snow; c[1] = 0.13 + 0.80 * snow; c[2] = 0.08 + 0.90 * snow;
    }]);
  }
  return merge(parts);
}

function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.72 + 0.5 * noise2(x * 2.3 + y * 1.7 + 5, z * 2.1 - y);
    p.setXYZ(i, x * k * 1.25, y * k * 0.75, z * k);
  }
  return merge([[g, (x, y, z, ny, c) => { // snow cap on up-facing faces, granite elsewhere
    if (ny > 0.45) { c[0] = 0.92; c[1] = 0.93; c[2] = 0.97; } else { const v = 0.3 + 0.12 * noise2(x * 3, z * 3); c[0] = v; c[1] = v; c[2] = v + 0.03; }
  }]]);
}

function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

// Material that ripples in the wind (nets, banners).
function windy(mat, amp) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
  float ph = 0.0;
  #ifdef USE_INSTANCING
    ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.21;
  #endif
  transformed.z += sin(position.x * 1.4 + uTime * 5.0 + ph) * ${amp.toFixed(3)} * (0.35 + uv.y);`);
  };
  return mat;
}

export class Scenery {
  constructor(scene, track, quality) {
    this.track = track;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.puffs = []; // tree tops near the course that occasionally dump powder
    this._v = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3();
    this.buildForest(quality);
    this.buildRocks();
    this.buildNets();
    this.buildBanners();
    this.buildGates();
    this.buildLift();
    this.buildValley();
    this.buildBirds();
    this.puffT = 2;
  }

  setQuality(q) { this.far2 = q >= 1 ? 1150 * 1150 : 600 * 600; }

  // Place something at track coordinate (s, d); returns world pos in this._v.
  at(s, d) { return this.track.pointAt(s, d, this._v); }

  buildForest(quality) {
    const tr = this.track, geo = pineGeometry();
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const SPAN = 260, n = Math.ceil(tr.total / SPAN);
    const lists = Array.from({ length: n }, () => []);
    this.forest = [];
    const total = quality >= 1 ? 3000 : 1500;
    const e3 = new THREE.Euler();
    for (let k = 0; k < total; k++) {
      const s = 4 + rnd() * (tr.total - 8), side = rnd() < 0.5 ? -1 : 1;
      const r = rnd(), e = 10.5 + r * r * 150;
      const summit = s < 380 ? 1 - s / 380 : 0;            // krummholz: sparse + stunted near the top
      if (rnd() < summit * 0.8) continue;
      if (noise2(s / 70 + 40, side * 9 + e / 60) < 0.28) continue; // clearings
      const d = side * (tr.hwS(s) + e);
      this.at(s, d);
      const sc = (0.75 + rnd() * 1.1) * (1 - 0.6 * summit);
      this._q.setFromEuler(e3.set((rnd() - 0.5) * 0.08, rnd() * 6.28, (rnd() - 0.5) * 0.08));
      this._m.compose(this._v, this._q, this._s.set(sc, sc * (0.9 + rnd() * 0.35), sc));
      lists[Math.min(n - 1, Math.floor(s / SPAN))].push(this._m.clone());
      if (e < 26 && this.puffs.length < 500) this.puffs.push({ s, x: this._v.x, y: this._v.y + 6 * sc, z: this._v.z });
    }
    for (const list of lists) {
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = true; im.receiveShadow = false;
      im.computeBoundingSphere();
      this.forest.push(im);
      this.group.add(im);
    }
    this.puffs.sort((a, b) => a.s - b.s);
  }

  buildRocks() {
    const tr = this.track, count = 260;
    const im = new THREE.InstancedMesh(rockGeometry(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), count);
    const e3 = new THREE.Euler();
    for (let k = 0; k < count; k++) {
      const s = 10 + rnd() * (tr.total - 20), side = rnd() < 0.5 ? -1 : 1;
      const e = 9.5 + rnd() * rnd() * 70;
      this.at(s, side * (tr.hwS(s) + e));
      const sc = 0.8 + rnd() * rnd() * 4.5;
      this._v.y += sc * 0.25;
      this._q.setFromEuler(e3.set(rnd() * 0.5, rnd() * 6.28, rnd() * 0.5));
      this._m.compose(this._v, this._q, this._s.set(sc, sc, sc));
      im.setMatrixAt(k, this._m);
    }
    im.castShadow = true; im.receiveShadow = true;
    im.frustumCulled = false;
    this.group.add(im);
  }

  buildNets() {
    const tr = this.track;
    const tex = canvasTex(128, 32, (g, w, h) => { // orange safety mesh with posts
      g.clearRect(0, 0, w, h);
      g.strokeStyle = '#ff6a1a'; g.lineWidth = 1.6;
      for (let x = -h; x < w + h; x += 6) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke(); g.beginPath(); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke(); }
      g.fillStyle = '#ff6a1a'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
      g.fillStyle = '#1c2230'; g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h);
    });
    const mat = windy(new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.4, side: THREE.DoubleSide }), 0.1);
    const spots = [];
    for (let s = 40; s < tr.total - 60; s += 10) {
      if (Math.floor(s / 150) % 2) continue; // netting comes in stretches
      for (const side of [-1, 1]) spots.push([s, side]);
    }
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(10.2, 1.5, 10, 1), mat, spots.length);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
    spots.forEach(([s, side], i) => {
      const d = side * (tr.hwS(s) + 1.4);
      tr.pointAt(s - 5, d, a); tr.pointAt(s + 5, d, b);
      X.subVectors(b, a).normalize(); Y.set(0, 1, 0); Z.crossVectors(X, Y).normalize(); Y.crossVectors(Z, X);
      this._m.makeBasis(X, Y, Z).setPosition((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.85, (a.z + b.z) / 2);
      im.setMatrixAt(i, this._m);
    });
    im.frustumCulled = false; im.castShadow = true;
    this.group.add(im);
  }

  banner(text, bg, fg) {
    return canvasTex(512, 96, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.fillStyle = fg; g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7);
      g.font = 'italic 900 58px "Arial Black", Impact, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2 + 3);
    });
  }

  // A banner strung between two posts at (s, d0..d1), `lift` metres above the snow.
  hang(tex, s, d0, d1, lift, height) {
    const tr = this.track, a = new THREE.Vector3(), b = new THREE.Vector3();
    tr.pointAt(s, d0, a); tr.pointAt(s, d1, b);
    const top = Math.max(a.y, b.y) + lift, len = Math.hypot(b.x - a.x, b.z - a.z);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.6, metalness: 0.4 });
    for (const p of [a, b]) {
      const hgt = top + height / 2 - p.y + 0.5;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, hgt, 8), postMat);
      post.position.set(p.x, p.y + hgt / 2 - 0.5, p.z); post.castShadow = true;
      this.group.add(post);
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, height, 16, 1),
      windy(new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }), 0.09));
    m.position.set((a.x + b.x) / 2, top, (a.z + b.z) / 2);
    const t0 = new THREE.Vector3(), t1 = new THREE.Vector3();
    tr.pointAt(s - 1, 0, t0); tr.pointAt(s + 1, 0, t1);
    m.rotation.y = Math.atan2(t1.x - t0.x, t1.z - t0.z) + Math.PI; // always faces riders coming down the hill
    m.castShadow = true;
    this.group.add(m);
    return m;
  }

  buildBanners() {
    const tr = this.track;
    const texs = [this.banner('FROSTLINE', '#10203f', '#ffd23c'), this.banner('PEAK AIR', '#d4321e', '#ffffff'),
      this.banner('NORTHWIND', '#f4f1ea', '#10203f'), this.banner('SUMMIT CO.', '#ffd23c', '#1c2230')];
    let k = 0;
    for (let s = 150; s < tr.finishS - 120; s += 210) {
      const side = k % 2 ? 1 : -1, h = tr.hwS(s);
      this.hang(texs[k % 4], s, side * (h + 2.5), side * (h + 9.5), 2.6, 1.5);
      k++;
    }
  }

  buildGates() {
    const tr = this.track;
    const sS = tr.startS + 12, hS = tr.hwS(sS);
    this.hang(this.banner('START', '#10203f', '#ffd23c'), sS, -hS - 0.5, hS + 0.5, 6.2, 1.9);
    const hut = new THREE.Mesh(new THREE.BoxGeometry(5, 3.2, 4), new THREE.MeshStandardMaterial({ color: 0x5a3b28, roughness: 0.9 }));
    this.at(tr.startS - 6, -hS + 1); hut.position.copy(this._v); hut.position.y += 1.5; hut.castShadow = true;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(6, 0.5, 5), new THREE.MeshStandardMaterial({ color: 0xf2f4fa, roughness: 0.95 }));
    roof.position.copy(hut.position); roof.position.y += 1.85; roof.castShadow = true;
    this.group.add(hut, roof);

    const sF = tr.finishS, hF = tr.hwS(sF);
    this.hang(this.banner('FINISH', '#d4321e', '#ffffff'), sF, -hF - 0.5, hF + 0.5, 7, 2.4);

    // Grandstands with a crowd and camera flashes.
    const crowd = canvasTex(512, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const cols = ['#d4321e', '#ffd23c', '#2f6fe0', '#f4f1ea', '#1c2230', '#3aa66b', '#8a4fd1', '#ff8a3c'];
      for (let row = 0; row < 3; row++) for (let x = 4; x < w; x += 9) {
        const y = 18 + row * 15 + ((x * 7) % 5), c = cols[(x * 13 + row * 5) % cols.length];
        g.fillStyle = c; g.fillRect(x - 3.5, y, 7, 16);
        g.fillStyle = (x + row) % 3 ? '#e9b58c' : '#8a5a3c'; g.beginPath(); g.arc(x, y - 2, 3, 0, 7); g.fill();
      }
    });
    const standMat = new THREE.MeshStandardMaterial({ color: 0x39404f, roughness: 0.8 });
    const crowdMat = new THREE.MeshLambertMaterial({ map: crowd, alphaTest: 0.5, side: THREE.DoubleSide });
    this.flashPts = [];
    for (const side of [-1, 1]) {
      const a = new THREE.Vector3(), b = new THREE.Vector3();
      tr.pointAt(sF - 45, side * (hF + 6), a); tr.pointAt(sF + 45, side * (hF + 6), b);
      const len = a.distanceTo(b), yaw = Math.atan2(b.x - a.x, b.z - a.z);
      for (let step = 0; step < 3; step++) {
        const off = step * 2.2, y = Math.min(a.y, b.y) + 1 + step * 1.5;
        const cx = (a.x + b.x) / 2 - Math.cos(yaw) * side * off, cz = (a.z + b.z) / 2 + Math.sin(yaw) * side * off; // steps climb away from the run
        const st = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3 + step * 3, len), standMat);
        st.position.set(cx, y - 1.5, cz); st.rotation.y = yaw; st.castShadow = true; st.receiveShadow = true;
        const cr = new THREE.Mesh(new THREE.PlaneGeometry(len, 2.6), crowdMat);
        cr.position.set(cx, y + 1.3 + step * 1.5, cz); cr.rotation.y = yaw + side * Math.PI / 2;
        this.group.add(st, cr);
        for (let k = 0; k < 14; k++) {
          const t = rnd();
          this.flashPts.push(a.x + (b.x - a.x) * t + (cx - (a.x + b.x) / 2), y + 2 + step * 1.5, a.z + (b.z - a.z) * t + (cz - (a.z + b.z) / 2));
        }
      }
    }
    const NF = 10;
    this.flashGeo = new THREE.BufferGeometry();
    this.flashGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NF * 3).fill(-1e5), 3));
    const flash = new THREE.Points(this.flashGeo, new THREE.PointsMaterial({ color: new THREE.Color(6, 6, 7), size: 1.6,
      map: canvasTex(32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }),
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    flash.frustumCulled = false;
    this.group.add(flash);
    this.flashT = 0;
  }

  buildLift() {
    const tr = this.track, s = 1230, h = tr.hwS(s);
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    tr.pointAt(s, -(h + 40), a); tr.pointAt(s + 40, h + 40, b);
    a.y += 17; b.y += 17;
    const steel = new THREE.MeshStandardMaterial({ color: 0x4b5361, roughness: 0.5, metalness: 0.6 });
    const pad = new THREE.MeshStandardMaterial({ color: 0xe0b020, roughness: 0.9 });
    for (const t of [0.12, 0.88]) { // padded towers either side of the run
      const p = new THREE.Vector3().lerpVectors(a, b, t);
      const g = tr.heightAt(p.x, p.z, tr.newLoc()) ;
      const hgt = p.y - g + 1;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, hgt, 8), steel);
      tower.position.set(p.x, g + hgt / 2 - 1, p.z); tower.castShadow = true;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(5, 0.4, 0.5), steel);
      arm.position.set(p.x, p.y + 0.3, p.z); arm.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      const padM = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 2.4, 10), pad);
      padM.position.set(p.x, g + 1.2, p.z);
      this.group.add(tower, arm, padM);
    }
    const len = a.distanceTo(b), yaw = Math.atan2(b.x - a.x, b.z - a.z), pitch = Math.asin((b.y - a.y) / len);
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    for (const k of [-1.6, 1.6]) {
      const cable = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, len), steel);
      cable.position.lerpVectors(a, b, 0.5).addScaledVector(side, k);
      cable.rotation.set(-pitch, yaw, 0, 'YXZ');
      this.group.add(cable);
    }
    const chairGeo = merge([
      [new THREE.BoxGeometry(0.07, 2.4, 0.07).translate(0, -1.2, 0), flat(0.25, 0.27, 0.32)],
      [new THREE.BoxGeometry(1.9, 0.12, 0.6).translate(0, -2.4, 0), flat(0.12, 0.13, 0.17)],
      [new THREE.BoxGeometry(1.9, 0.7, 0.1).translate(0, -2.0, -0.3), flat(0.12, 0.13, 0.17)],
      [new THREE.BoxGeometry(0.42, 0.75, 0.4).translate(-0.45, -1.9, 0), flat(0.8, 0.2, 0.15)],
      [new THREE.BoxGeometry(0.42, 0.75, 0.4).translate(0.4, -1.9, 0), flat(0.15, 0.4, 0.8)],
      [new THREE.BoxGeometry(0.26, 0.26, 0.26).translate(-0.45, -1.4, 0), flat(0.1, 0.1, 0.12)],
      [new THREE.BoxGeometry(0.26, 0.26, 0.26).translate(0.4, -1.4, 0), flat(0.9, 0.85, 0.3)]]);
    this.chairs = new THREE.InstancedMesh(chairGeo, new THREE.MeshLambertMaterial({ vertexColors: true }), 12);
    this.chairs.frustumCulled = false; this.chairs.castShadow = true;
    this.group.add(this.chairs);
    this.lift = { a, b, side, yaw, t: 0 };
  }

  buildValley() {
    const tr = this.track;
    const end = new THREE.Vector3(), prev = new THREE.Vector3();
    tr.pointAt(tr.total - 4, 0, end); tr.pointAt(tr.total - 40, 0, prev);
    const dir = end.clone().sub(prev).setY(0).normalize(), right = new THREE.Vector3(-dir.z, 0, dir.x);
    const y = end.y - 7;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1500, 40), new THREE.MeshStandardMaterial({ color: 0xe9ecf5, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2; floor.position.copy(end).addScaledVector(dir, 900); floor.position.y = y;
    floor.receiveShadow = true;
    const lake = new THREE.Mesh(new THREE.CircleGeometry(170, 28), new THREE.MeshStandardMaterial({
      color: new THREE.Color().setRGB(0.55, 0.72, 0.9), roughness: 0.07, metalness: 0.55 }));
    lake.rotation.x = -Math.PI / 2; lake.scale.set(1.6, 1, 1);
    lake.position.copy(end).addScaledVector(dir, 620).addScaledVector(right, -260); lake.position.y = y + 0.3;
    this.group.add(floor, lake);

    const win = canvasTex(64, 64, (g) => { // warm lit windows on dark timber
      g.fillStyle = '#3b2a20'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#ffd58a';
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) if ((r * 3 + c) % 5 !== 4) g.fillRect(8 + c * 18, 12 + r * 24, 10, 12);
    });
    const N = 46;
    const houses = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: win, emissiveMap: win,
      emissive: new THREE.Color(2.2, 1.5, 0.8), roughness: 0.9 }), N);
    const roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(0.82, 0.6, 4).rotateY(Math.PI / 4), new THREE.MeshStandardMaterial({ color: 0xf3f5fb, roughness: 0.95 }), N);
    const centre = end.clone().addScaledVector(dir, 520).addScaledVector(right, 180);
    this.smoke = [];
    const smokeTex = canvasTex(32, 128, (g) => { const r = g.createLinearGradient(0, 128, 0, 0); r.addColorStop(0, 'rgba(235,225,225,.75)'); r.addColorStop(1, 'rgba(235,225,225,0)'); g.fillStyle = r; g.fillRect(8, 0, 16, 128); });
    for (let k = 0; k < N; k++) {
      const ang = rnd() * 6.28, rad = 20 + rnd() * rnd() * 230;
      const w = 9 + rnd() * 9, hgt = 6 + rnd() * 7, dp = 8 + rnd() * 8, rot = rnd() * 3;
      this._v.set(centre.x + Math.cos(ang) * rad, y + hgt / 2, centre.z + Math.sin(ang) * rad * 0.7);
      this._q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rot);
      houses.setMatrixAt(k, this._m.compose(this._v, this._q, this._s.set(w, hgt, dp)));
      this._v.y = y + hgt + 2.2;
      roofs.setMatrixAt(k, this._m.compose(this._v, this._q, this._s.set(w * 1.05, 8, dp * 1.05)));
      if (k % 5 === 0) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0.6 }));
        sp.scale.set(14, 70, 1); sp.position.set(this._v.x + 3, y + hgt + 36, this._v.z);
        this.group.add(sp); this.smoke.push(sp);
      }
    }
    houses.frustumCulled = false; roofs.frustumCulled = false;
    this.group.add(houses, roofs);
  }

  buildBirds() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.25, -0.9, 0.25, -0.2, 0, 0, -0.2, 0, 0, 0.25, 0, 0, -0.2, 0.9, 0.25, -0.2], 3));
    this.birds = [];
    const mat = new THREE.MeshBasicMaterial({ color: 0x1a1c22, side: THREE.DoubleSide });
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(g, mat);
      m.frustumCulled = false;
      this.group.add(m);
      this.birds.push({ m, ox: (i % 3 - 1) * 5 + rnd() * 2, oy: rnd() * 3, oz: -Math.abs(i - 3) * 4, ph: rnd() * 6 });
    }
    this.birdT = 0;
  }

  // focus: rider physics (pos, loc.s, heading); spray: particle system for powder puffs
  update(dt, ph, spray, camera) {
    // distance-cull forest chunks and terrain chunks the haze has swallowed
    if ((this.cullN = (this.cullN | 0) + 1) % 12 === 1) {
      const p = ph.pos, far2 = this.far2 || 1150 * 1150;
      for (const im of this.forest) im.visible = im.boundingSphere.center.distanceToSquared(p) < far2;
      for (const m of this.track.group.children) m.visible = m.geometry.boundingSphere.center.distanceToSquared(p) < 1150 * 1150 * 1.6;
    }
    // chairlift
    const L = this.lift;
    L.t = (L.t + dt * 0.012) % 1;
    for (let i = 0; i < 12; i++) {
      const fwd = i % 2 === 0, u = (L.t + Math.floor(i / 2) / 6) % 1, t = fwd ? u : 1 - u;
      this._v.lerpVectors(L.a, L.b, t).addScaledVector(L.side, fwd ? 1.6 : -1.6);
      this._q.setFromEuler(_e.set(Math.sin(uTime.value * 1.3 + i) * 0.06, L.yaw + (fwd ? 0 : Math.PI), Math.sin(uTime.value * 0.9 + i * 2) * 0.05));
      this.chairs.setMatrixAt(i, this._m.compose(this._v, this._q, this._s.set(1, 1, 1)));
    }
    this.chairs.instanceMatrix.needsUpdate = true;

    // birds drift across the sky ahead of the camera
    this.birdT += dt;
    const cx = camera.position.x + Math.sin(ph.heading + 0.5) * 140, cz = camera.position.z + Math.cos(ph.heading + 0.5) * 140;
    const drift = Math.sin(this.birdT * 0.11) * 90;
    for (const b of this.birds) {
      b.m.position.set(cx + b.ox + drift, camera.position.y + 34 + b.oy + Math.sin(this.birdT * 0.6 + b.ph) * 2, cz + b.oz - drift * 0.4);
      b.m.rotation.y = 1.2;
      b.m.scale.set(1.6, 1.6 + Math.sin(this.birdT * 9 + b.ph) * 2.6, 1.6);
    }

    // snow-loaded boughs dump powder now and then
    this.puffT -= dt;
    if (this.puffT <= 0 && this.puffs.length) {
      this.puffT = 0.7 + Math.random() * 1.4;
      for (let k = 0; k < 24; k++) {
        const p = this.puffs[(Math.random() * this.puffs.length) | 0];
        if (p.s > ph.loc.s + 25 && p.s < ph.loc.s + 170) { spray.puff(p.x, p.y, p.z); break; }
      }
    }

    // camera flashes in the finish stands
    if (ph.loc.s > this.track.finishS - 320) {
      const pos = this.flashGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        if (Math.random() < 0.22) {
          const k = ((Math.random() * this.flashPts.length / 3) | 0) * 3;
          if (Math.random() < 0.5) pos.setXYZ(i, this.flashPts[k], this.flashPts[k + 1], this.flashPts[k + 2]); else pos.setY(i, -1e5);
        }
      }
      pos.needsUpdate = true;
    }
  }
}
const _e = new THREE.Euler();
