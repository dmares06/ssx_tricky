// Procedural human rider, built entirely in code.
//  - One continuous skinned body: jacket (torso + sleeves) and pants (pelvis +
//    legs) are lofted tubes with blended skin weights, so knees, elbows, waist
//    and shoulders bend smoothly instead of hinging between rigid parts.
//  - Detailed head: sculpted face, helmet or beanie, mirrored goggles, hair.
//  - Motion is spring-driven (overshoot + settle), with layered secondary
//    motion: knee absorption, toe/heel-side carving posture, shoulders and head
//    leading turns and spins, tuck while rotating, reach for the landing,
//    arm follow-through, breathing, wind-blown scarf and ponytail.
// Local axes: +Z = board nose (travel direction), +Y = up, -X = toe side (chest).
import * as THREE from './three.js';
import { uTime } from './sky.js';
import { RIDERS } from './riders.js';

const THIGH = 0.43, SHIN = 0.43, UARM = 0.30, FARM = 0.27, ANKLE = 0.2;
const B = { hips: 0, spine: 1, chest: 2, neck: 3, head: 4, thighF: 5, thighB: 6, shinF: 7, shinB: 8,
  uarmF: 9, uarmB: 10, farmF: 11, farmB: 12, handF: 13, handB: 14 };
const SH_Z = 0.225, HIP_Z = 0.1;

// Pose targets. hipY = hip-joint height above the board; lowX/lowZ = board tweak about the hips;
// torX/torZ/tw = chest bend toward nose / toward toes / twist. hf/hb = hand targets:
// 'f' = free offset from the shoulder, 'b' = a point on the board (the hand really goes there).
export const POSES = {
  ride:   { hipY: 0.84, lowX: 0, lowZ: 0, torX: 0, torZ: 0.34, tw: 0, hf: ['f', -0.14, -0.42, 0.16], hb: ['f', -0.12, -0.44, -0.12] },
  crouch: { hipY: 0.58, lowX: 0, lowZ: 0, torX: 0, torZ: 0.8, tw: 0, hf: ['f', -0.26, -0.34, 0.1], hb: ['f', 0.12, -0.3, -0.2] },
  air:    { hipY: 0.74, lowX: 0, lowZ: 0.1, torX: 0, torZ: 0.34, tw: 0, hf: ['f', -0.08, -0.02, 0.44], hb: ['f', -0.04, 0.02, -0.44] },
  tuck:   { hipY: 0.58, lowX: 0, lowZ: 0.05, torX: 0, torZ: 0.62, tw: 0, hf: ['f', -0.2, -0.22, 0.06], hb: ['f', -0.2, -0.22, -0.06] },
  grab1:  { hipY: 0.5, lowX: -0.78, lowZ: 0, torX: 0.62, torZ: 0.36, tw: 0.15, hf: ['b', 0, 0.07, 0.6], hb: ['f', 0.1, 0.36, -0.36] },   // Nose Grab
  grab2:  { hipY: 0.5, lowX: 0.78, lowZ: 0, torX: -0.62, torZ: 0.36, tw: -0.15, hf: ['f', 0.1, 0.36, 0.36], hb: ['b', 0, 0.07, -0.6] }, // Tail Grab
  grab3:  { hipY: 0.56, lowX: 0.12, lowZ: 1.0, torX: 0.1, torZ: -0.6, tw: 0.25, hf: ['b', 0.16, 0.05, 0.1], hb: ['f', -0.14, 0.42, -0.3] }, // Method
  grab4:  { hipY: 0.54, lowX: -0.1, lowZ: -0.72, torX: -0.1, torZ: 0.62, tw: -0.2, hf: ['f', 0.05, 0.4, 0.34], hb: ['b', -0.16, 0.05, -0.04] }, // Indy
  grab5:  { hipY: 0.56, lowX: 0.25, lowZ: 0.6, torX: -0.2, torZ: -0.34, tw: -0.4, hf: ['f', -0.1, 0.34, 0.4], hb: ['b', 0.16, 0.05, -0.12] }, // Stalefish
  grab6:  { hipY: 0.56, lowX: 0.55, lowZ: 0.1, torX: -0.6, torZ: 0.4, tw: -0.6, hf: ['b', 0, 0.06, -0.62], hb: ['f', 0.1, 0.3, -0.42] }, // Seatbelt
  ultra0: { hipY: 0.52, lowX: 0, lowZ: 0, torX: 0, torZ: 0.2, tw: 0, hf: ['f', -0.05, 0.5, 0.12], hb: ['f', -0.05, 0.5, -0.12] },     // Halo Spin
  ultra1: { hipY: 0.9, lowX: 0, lowZ: 1.25, torX: 0, torZ: -0.75, tw: 0, hf: ['f', 0.1, 0.5, 0.3], hb: ['f', 0.1, 0.5, -0.3] },         // Atlas Press
  ultra2: { hipY: 0.8, lowX: 0.5, lowZ: 0.5, torX: 0.9, torZ: 0.5, tw: 0, hf: ['f', -0.1, 0.25, 0.5], hb: ['f', -0.1, 0.1, 0.45] },      // Comet Dive
  crash:  { hipY: 0.62, lowX: 0.5, lowZ: 0.5, torX: 0.4, torZ: 0.9, tw: 0, hf: ['f', 0, 0.3, 0.45], hb: ['f', 0, 0.3, -0.45] },
};

// ---------------------------------------------------------------------------
// Canvas-generated textures
// ---------------------------------------------------------------------------
function tex(w, h, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  return t;
}
const weave = (g, w, h, amt) => { // subtle fabric grain
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(id, 0, 0);
};
// Jacket: u wraps the body (front zip at u = 0.5), v runs hem/cuff (0) -> collar/shoulder (1).
function jacketTex(L) {
  return tex(256, 256, (g, w, h) => {
    const Y = (v) => (1 - v) * h;
    g.fillStyle = L.jacket; g.fillRect(0, 0, w, h);
    g.fillStyle = L.yoke; g.fillRect(0, 0, w, Y(0.74));                       // shoulder yoke + collar
    g.fillStyle = L.stripe; g.fillRect(0, Y(0.74), w, 7);                      // piping under the yoke
    g.fillStyle = L.stripe; g.fillRect(0, Y(0.06), w, 5);                      // hem / cuff trim
    g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(w / 2 - 2, 0, 4, h);            // zipper
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(w / 2 + 2, 0, 1, h);
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2;                        // hand pockets + chest pocket
    for (const u of [0.36, 0.64]) { g.beginPath(); g.moveTo(u * w - 9, Y(0.3)); g.lineTo(u * w + 9, Y(0.2)); g.stroke(); }
    g.strokeRect(0.58 * w, Y(0.62), 20, 16);
    g.fillStyle = L.stripe; g.fillRect(0.39 * w, Y(0.64), 14, 14);              // chest logo patch
    g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 1;                         // side seams
    for (const u of [0.25, 0.75, 0.0]) { g.beginPath(); g.moveTo(u * w + 1, 0); g.lineTo(u * w + 1, h); g.stroke(); }
    weave(g, w, h, 16);
  });
}
function pantsTex(L) {
  return tex(128, 256, (g, w, h) => {
    g.fillStyle = L.pants; g.fillRect(0, 0, w, h);
    g.fillStyle = L.pantStripe; g.fillRect(0.72 * w, 0, 7, h);                 // outer-leg stripe
    g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 2;
    g.strokeRect(0.66 * w, h * 0.3, 26, 30);                                    // cargo pocket
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, h * 0.5, w, 26);             // reinforced knee
    g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(0, h - 12, w, 12);               // cuff
    weave(g, w, h, 14);
  });
}
// Bump map: horizontal creases so cloth looks rumpled, not moulded.
function clothBump() {
  return tex(128, 128, (g, w, h) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 46; k++) {
      const y = Math.random() * h, x = Math.random() * w, len = 20 + Math.random() * 60;
      g.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.28)' : 'rgba(0,0,0,.3)';
      g.lineWidth = 1 + Math.random() * 3;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + len / 2, y + (Math.random() - 0.5) * 10, x + len, y + (Math.random() - 0.5) * 6); g.stroke();
    }
  }, false);
}
// Face: mouth, nose shadow, cheeks, optional beard. The face centre sits at u = 0.25 on a three.js sphere.
function faceTex(L) {
  return tex(256, 128, (g, w, h) => {
    g.fillStyle = L.skin; g.fillRect(0, 0, w, h);
    const cx = w * 0.25;
    g.fillStyle = 'rgba(214,92,80,.28)';
    for (const dx of [-17, 17]) { g.beginPath(); g.ellipse(cx + dx, h * 0.6, 8, 6, 0, 0, 7); g.fill(); } // cold cheeks
    g.fillStyle = 'rgba(205,80,70,.25)'; g.beginPath(); g.ellipse(cx, h * 0.55, 5, 5, 0, 0, 7); g.fill();   // cold nose
    if (L.beard) { g.fillStyle = 'rgba(60,38,24,.82)'; g.beginPath(); g.ellipse(cx, h * 0.76, 30, 20, 0, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(120,45,40,.9)'; g.lineWidth = 2.2; g.lineCap = 'round';
    g.beginPath(); g.moveTo(cx - 8, h * 0.68); g.quadraticCurveTo(cx, h * 0.705, cx + 8, h * 0.68); g.stroke();  // mouth
    g.strokeStyle = 'rgba(60,35,25,.8)'; g.lineWidth = 2.5;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 6, h * 0.36); g.lineTo(cx + s * 17, h * 0.345); g.stroke(); } // brows
    g.fillStyle = '#1b1410';
    for (const s of [-1, 1]) { g.beginPath(); g.ellipse(cx + s * 11, h * 0.42, 3, 2.4, 0, 0, 7); g.fill(); }       // eyes (under the goggles)
  });
}
// Goggle lens: a baked "reflection" of sky, sun and snowline so it reads as mirrored.
function lensTex(c) {
  return tex(128, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, c[1]); gr.addColorStop(0.5, c[0]); gr.addColorStop(0.58, '#ffe9c0'); gr.addColorStop(0.66, c[0]); gr.addColorStop(1, c[1]);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const s = g.createRadialGradient(w * 0.3, h * 0.36, 0, w * 0.3, h * 0.36, 16);
    s.addColorStop(0, 'rgba(255,255,255,1)'); s.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = s; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(20,30,50,.5)'; g.beginPath(); g.moveTo(0, h * 0.62); g.lineTo(w * 0.3, h * 0.5); g.lineTo(w * 0.55, h * 0.6); g.lineTo(w * 0.8, h * 0.47); g.lineTo(w, h * 0.6); g.lineTo(w, h * 0.66); g.lineTo(0, h * 0.66); g.fill(); // ridge line
  });
}
function topSheet(c) {
  const t = tex(64, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
    g.fillStyle = 'rgba(255,255,255,.9)';
    for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(0, 60 + k * 34); g.lineTo(64, 30 + k * 34); g.lineTo(64, 42 + k * 34); g.lineTo(0, 72 + k * 34); g.fill(); }
    g.fillStyle = '#10141c'; g.font = '900 20px Arial Black, Arial'; g.save(); g.translate(40, 128); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText('FROSTLINE', 0, 0); g.restore();
  });
  t.repeat.set(1 / 0.296, 1 / 1.58); t.offset.set(0.5, 0.5);
  return t;
}

// ---------------------------------------------------------------------------
// Geometry builders
// ---------------------------------------------------------------------------
// Lofts a tube through rings [y, rx, rz, boneA, boneB, weightB] centred on (cx, cz); returns skinned geometry data.
class Loft {
  constructor(seg = 14) { this.seg = seg; this.p = []; this.uv = []; this.si = []; this.sw = []; this.idx = []; }
  tube(rings, cx, cz, bulk) {
    const S = this.seg, base = this.p.length / 3, n = rings.length;
    for (let r = 0; r < n; r++) {
      const [y, rx, rz, a, b, wb] = rings[r];
      for (let i = 0; i <= S; i++) {
        const ang = i / S * Math.PI * 2;
        this.p.push(cx + Math.cos(ang) * rx * bulk, y, cz + Math.sin(ang) * rz * bulk);
        this.uv.push(i / S, r / (n - 1));
        this.si.push(a, b === undefined ? a : b, 0, 0);
        this.sw.push(1 - (wb || 0), wb || 0, 0, 0);
      }
    }
    for (let r = 0; r < n - 1; r++) for (let i = 0; i < S; i++) {
      const a = base + r * (S + 1) + i, b = a + 1, c = a + S + 1, d = c + 1;
      this.idx.push(a, c, b, b, c, d);
    }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    const nrm = g.attributes.normal, S = this.seg; // weld the normals along each tube's seam
    for (let v = 0; v < nrm.count; v += S + 1) {
      const x = (nrm.getX(v) + nrm.getX(v + S)) / 2, y = (nrm.getY(v) + nrm.getY(v + S)) / 2, z = (nrm.getZ(v) + nrm.getZ(v + S)) / 2;
      nrm.setXYZ(v, x, y, z); nrm.setXYZ(v + S, x, y, z);
    }
    return g;
  }
}

function jacketGeometry(bulk) {
  const { hips: H, spine: S, chest: C, neck: N } = B, L = new Loft();
  L.tube([ // torso, hem -> collar
    [0.88, 0.172, 0.212, H], [0.93, 0.168, 0.208, H, S, 0.2], [1.0, 0.158, 0.198, H, S, 0.55], [1.08, 0.152, 0.192, S],
    [1.16, 0.156, 0.198, S, C, 0.4], [1.24, 0.166, 0.21, C], [1.32, 0.17, 0.218, C], [1.39, 0.158, 0.22, C],
    [1.44, 0.118, 0.15, C], [1.48, 0.086, 0.094, C, N, 0.5], [1.53, 0.078, 0.084, N], [1.555, 0.082, 0.088, N]], 0, 0, bulk);
  for (const s of [1, -1]) {
    const U = s > 0 ? B.uarmF : B.uarmB, F = s > 0 ? B.farmF : B.farmB;
    L.tube([ // sleeve, cuff -> shoulder (so the yoke colour lands on the shoulders)
      [0.845, 0.058, 0.058, F], [0.87, 0.062, 0.062, F], [0.93, 0.06, 0.06, F], [1.02, 0.064, 0.064, F],
      [1.09, 0.066, 0.066, F, U, 0.3], [1.12, 0.067, 0.067, F, U, 0.5], [1.15, 0.068, 0.068, F, U, 0.7],
      [1.22, 0.074, 0.074, U], [1.31, 0.082, 0.082, U], [1.38, 0.088, 0.088, U, C, 0.45], [1.43, 0.08, 0.08, C], [1.455, 0.04, 0.04, C]], 0, s * SH_Z, bulk);
  }
  return L.build();
}

function pantsGeometry(bulk) {
  const { hips: H, spine: S } = B, L = new Loft();
  L.tube([[0.8, 0.02, 0.03, H], [0.82, 0.09, 0.13, H], [0.87, 0.128, 0.168, H], [0.94, 0.136, 0.176, H], [1.01, 0.128, 0.165, H, S, 0.4], [1.07, 0.12, 0.156, S]], 0, 0, bulk);
  for (const s of [1, -1]) {
    const T = s > 0 ? B.thighF : B.thighB, K = s > 0 ? B.shinF : B.shinB;
    L.tube([ // leg, cuff -> hip. Baggy snow pants: wide through the thigh, bunched at the boot.
      [0.07, 0.086, 0.09, K], [0.1, 0.084, 0.088, K], [0.2, 0.078, 0.08, K], [0.33, 0.08, 0.082, K],
      [0.43, 0.082, 0.084, K, T, 0.3], [0.47, 0.084, 0.086, K, T, 0.5], [0.51, 0.086, 0.088, K, T, 0.7],
      [0.62, 0.094, 0.096, T], [0.76, 0.102, 0.102, T], [0.86, 0.104, 0.102, T, H, 0.5], [0.93, 0.09, 0.09, H]], 0, s * HIP_Z, bulk);
  }
  return L.build();
}

function boardGeometry() {
  const L = 0.79, W = 0.148, sh = new THREE.Shape();
  sh.moveTo(-W, -L + W);
  sh.lineTo(-W, L - W); sh.absarc(0, L - W, W, Math.PI, 0, true);
  sh.lineTo(W, -L + W); sh.absarc(0, -L + W, W, 0, Math.PI, true);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false, curveSegments: 10, steps: 1 });
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = Math.max(0, Math.abs(p.getZ(i)) - 0.56); p.setY(i, p.getY(i) + t * t * 2.6); }
  g.computeVertexNormals();
  return g;
}

// Sculpted head: a sphere pushed into a skull shape (narrow jaw, chin, brow), facing +Z.
function headGeometry() {
  const g = new THREE.SphereGeometry(0.1, 22, 18);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const low = Math.max(0, -y / 0.1);
    x *= 0.9 - 0.3 * low * low;                                // jaw narrows toward the chin
    if (z > 0) z *= 1.0 + 0.1 * low * (1 - low) * 4 * 0.5;     // mouth/chin pushed forward a touch
    else z *= 1.06;                                            // back of the skull
    y *= 1.14;
    p.setXYZ(i, x, y - 0.01, z);
  }
  g.computeVertexNormals();
  return g;
}

const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
// Damped spring with implicit damping: stable at any frame rate.
const spring = (s, target, w, z, dt) => { s.v = (s.v + w * w * (target - s.x) * dt) / (1 + 2 * z * w * dt + w * w * dt * dt); s.x += s.v * dt; return s.x; };
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export class RiderRig {
  constructor(def = RIDERS[0], lookOverride = null) {
    const L = lookOverride ? Object.assign({}, def.look, lookOverride) : def.look;
    this.def = def;
    this.root = new THREE.Group();
    this.lean = new THREE.Group();
    this.root.add(this.lean);
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const add = (parent, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; parent.add(m); return m; };
    const bump = clothBump();
    this.matJacket = std({ map: jacketTex(L), bumpMap: bump, bumpScale: 1.6, roughness: 0.82, side: THREE.DoubleSide });
    this.matPants = std({ map: pantsTex(L), bumpMap: bump, bumpScale: 1.8, roughness: 0.9, side: THREE.DoubleSide });
    this.cWhite = new THREE.Color(1, 1, 1); this.cSnow = new THREE.Color(2.2, 2.25, 2.4); // tint > 1 washes the cloth toward white
    const matDark = std({ color: 0x15181e, roughness: 0.55 });
    const matGlove = std({ color: L.glove, roughness: 0.7 });
    const matSkin = std({ map: faceTex(L), roughness: 0.62 });

    // --- skeleton: flat list of bones, each posed directly in rig space ---
    const bind = [[0, 0.94, 0], [0, 1.08, 0], [0, 1.24, 0], [0, 1.48, 0], [0, 1.57, 0],
      [0, 0.9, HIP_Z], [0, 0.9, -HIP_Z], [0, 0.47, HIP_Z], [0, 0.47, -HIP_Z],
      [0, 1.42, SH_Z], [0, 1.42, -SH_Z], [0, 1.12, SH_Z], [0, 1.12, -SH_Z], [0, 0.85, SH_Z], [0, 0.85, -SH_Z]];
    this.bones = bind.map((p) => { const b = new THREE.Bone(); b.position.set(p[0], p[1], p[2]); this.lean.add(b); return b; });
    this.lean.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
    for (const [geo, mat] of [[jacketGeometry(L.bulk), this.matJacket], [pantsGeometry(L.bulk), this.matPants]]) {
      const m = new THREE.SkinnedMesh(geo, mat);
      m.castShadow = true; m.frustumCulled = false;
      this.lean.add(m);
      m.bind(this.skeleton);
    }

    // --- board, bindings, boots: rigid, pivoting at the hips so tweaks tuck the knees ---
    this.lower = new THREE.Group();
    this.lean.add(this.lower);
    this.boardG = new THREE.Group();
    this.lower.add(this.boardG);
    add(this.boardG, boardGeometry(), [std({ map: topSheet(L.board), roughness: 0.32, metalness: 0.1 }),
      std({ color: 0xcfd6e0, roughness: 0.22, metalness: 0.9 })]);
    for (const z of [0.27, -0.27]) {
      add(this.boardG, new THREE.BoxGeometry(0.31, 0.03, 0.18), matDark).position.set(0, 0.038, z);                       // binding base
      add(this.boardG, new THREE.BoxGeometry(0.05, 0.2, 0.15), matDark).position.set(0.105, 0.15, z);                     // highback
      add(this.boardG, new THREE.CapsuleGeometry(0.068, 0.17, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.85, 1.05), matDark).position.set(-0.035, 0.105, z); // boot foot
      add(this.boardG, new THREE.CylinderGeometry(0.072, 0.082, 0.17, 12), matDark).position.set(0.035, 0.2, z);          // boot shaft
      add(this.boardG, new THREE.BoxGeometry(0.2, 0.035, 0.2), matGlove).position.set(-0.04, 0.165, z);                    // ankle strap
      add(this.boardG, new THREE.BoxGeometry(0.1, 0.03, 0.2), matGlove).position.set(-0.13, 0.11, z);                      // toe strap
    }

    // --- head (child of the head bone; faces +Z) ---
    const head = this.bones[B.head];
    add(head, headGeometry(), matSkin);
    add(head, new THREE.ConeGeometry(0.017, 0.045, 6).rotateX(Math.PI / 2 - 0.35), std({ color: L.skin, roughness: 0.6 })).position.set(0, -0.022, 0.102); // nose
    add(this.bones[B.neck], new THREE.CylinderGeometry(0.05, 0.058, 0.1, 10), std({ color: L.skin, roughness: 0.65 })).position.y = 0.03;
    const gaiter = add(this.bones[B.neck], new THREE.CylinderGeometry(0.072, 0.082, 0.075, 12, 1, true), std({ color: L.yoke, roughness: 0.9, side: THREE.DoubleSide }));
    gaiter.position.y = 0.045;
    if (L.gear === 'helmet') {
      const hm = std({ color: L.helmet, roughness: 0.22, metalness: 0.15 });
      const shell = add(head, new THREE.SphereGeometry(0.122, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hm);
      shell.scale.set(0.97, 1.04, 1.1); shell.position.set(0, 0.016, -0.012); shell.rotation.x = -0.42; // rim sits above the goggles, wraps low at the back
      add(head, new THREE.BoxGeometry(0.15, 0.014, 0.045), hm).position.set(0, 0.079, 0.112);                                // brim
      for (const x of [0.098, -0.098]) add(head, new THREE.SphereGeometry(0.052, 10, 8).scale(0.45, 1.1, 0.9), matDark).position.set(x, -0.028, -0.005); // ear pads
      for (const x of [-0.04, 0, 0.04]) add(head, new THREE.BoxGeometry(0.012, 0.006, 0.06), matDark).position.set(x, 0.14 - Math.abs(x) * 0.3, -0.03);   // vents
    } else { // beanie with a folded cuff and a pom-pom
      const bm = std({ color: L.helmet, roughness: 0.95, bumpMap: bump, bumpScale: 2 });
      const cap = add(head, new THREE.SphereGeometry(0.112, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), bm);
      cap.scale.set(0.98, 1.2, 1.06); cap.position.y = 0.014;
      add(head, new THREE.TorusGeometry(0.103, 0.022, 8, 20).rotateX(Math.PI / 2), bm).position.y = 0.03;
      add(head, new THREE.SphereGeometry(0.034, 8, 6), std({ color: L.stripe, roughness: 1 })).position.y = 0.158;
    }
    // goggles: strap, foam frame, mirrored lens
    add(head, new THREE.CylinderGeometry(0.127, 0.127, 0.034, 20, 1, true).scale(0.97, 1, 1.08), std({ color: L.stripe, roughness: 0.8, side: THREE.DoubleSide })).position.set(0, 0.022, -0.01);
    const frame = add(head, new THREE.SphereGeometry(0.112, 16, 8, Math.PI / 2 - 0.92, 1.84, 0.98, 0.84), matDark);
    frame.scale.set(0.95, 1, 1.12);
    const lens = add(head, new THREE.SphereGeometry(0.1145, 16, 8, Math.PI / 2 - 0.8, 1.6, 1.05, 0.7), std({ map: lensTex(L.lens), emissiveMap: lensTex(L.lens),
      emissive: new THREE.Color(0.3, 0.3, 0.3), roughness: 0.06, metalness: 0.9 }));
    lens.scale.set(0.95, 1, 1.13);
    if (L.hair) { // ponytail: a tapered tail that streams in the wind
      this.tail = add(this.lean, new THREE.CapsuleGeometry(0.028, 0.2, 3, 8).translate(0, 0.13, 0), std({ color: L.hair, roughness: 0.75 }));
      add(head, new THREE.SphereGeometry(0.05, 8, 6).scale(1, 0.6, 0.7), std({ color: L.hair, roughness: 0.75 })).position.set(0, -0.06, -0.085);
    }
    if (L.scarf) { // scarf tails flapping behind the neck
      const sm = std({ color: L.scarf, roughness: 0.9, side: THREE.DoubleSide });
      sm.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = uTime; sh.uniforms.uFlap = this.uFlap = { value: 0 };
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uFlap;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed.z += sin(uTime * 19.0 + position.y * 16.0 + position.x * 9.0) * 0.045 * uFlap * position.y * 3.0;');
      };
      this.scarf = add(this.lean, new THREE.PlaneGeometry(0.13, 0.36, 2, 8).translate(0, 0.18, 0), sm);
    }
    // hood bunched behind the neck, gloves
    add(this.bones[B.chest], new THREE.SphereGeometry(0.1, 10, 8).scale(0.55, 0.5, 1.1), this.matJacket).position.set(0.135, 0.17, 0);
    for (const hb of [this.bones[B.handF], this.bones[B.handB]]) {
      add(hb, new THREE.CylinderGeometry(0.058, 0.052, 0.06, 10), matGlove).position.y = 0.0;                     // gauntlet cuff
      add(hb, new THREE.SphereGeometry(0.05, 10, 8).scale(0.85, 1.4, 0.62), matGlove).position.y = -0.075;         // mitt
      add(hb, new THREE.SphereGeometry(0.024, 6, 6).scale(1, 1.5, 1), matGlove).position.set(-0.045, -0.05, 0);    // thumb
    }

    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.8, 14),
      new THREE.MeshBasicMaterial({ color: 0x10203a, transparent: true, opacity: 0.2, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.renderOrder = 2;
    this.root.scale.setScalar(L.h * 1.04);

    // --- animation state: every channel is a damped spring ---
    const S = (x) => ({ x, v: 0 });
    this.s = { hipY: S(0.84), lowX: S(0), lowZ: S(0), torX: S(0), torZ: S(0.34), tw: S(0), headYaw: S(0), lean: S(0), shift: S(0), edge: S(0) };
    this.hand = [new THREE.Vector3(-0.14, 0.9, 0.4), new THREE.Vector3(-0.12, 0.9, -0.36)];
    this.handV = [new THREE.Vector3(), new THREE.Vector3()];
    this.dust = 0; this.tumble = 0; this.time = Math.random() * 10; this.prevVy = 0; this.gY = 0; this.wasGrounded = true;
    this.windL = new THREE.Vector3(0, -1, 0);
    const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
    this._q = Q(); this._q2 = Q(); this._qi = Q(); this._m = new THREE.Matrix4(); this._e = new THREE.Euler();
    this._x = V(); this._y = V(); this._z = V(); this._a = V(); this._b = V(); this._j = V(); this._t = V(); this._d = V(); this._pole = V();
    this.qH = Q(); this.qS = Q(); this.qC = Q(); this.qN = Q(); this.qHd = Q();
    this.pH = V(); this.pS = V(); this.pC = V(); this.pN = V();
  }

  onLand(impact) { // knees and spine soak up the hit, then rebound
    const k = Math.min(1, impact / 22);
    this.s.hipY.v -= 2.6 * k; this.s.torZ.v += 3.2 * k;
    for (const v of this.handV) v.y -= 2.5 * k;
  }
  onJump() { // pop: legs extend, arms throw upward
    this.s.hipY.v += 2.4;
    for (const v of this.handV) v.y += 3.2;
  }
  onCrash() { this.dust = 1; }

  // Two-bone IK from a to target; middle joint -> this._j, reached end -> this._t.
  ik(a, target, l1, l2, pole) {
    const dir = this._d.subVectors(target, a);
    const dist = dir.length() || 1e-4;
    dir.divideScalar(dist);
    const d = Math.min(Math.max(dist, 0.1), l1 + l2 - 0.002);
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    this._pole.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (this._pole.lengthSq() < 1e-6) this._pole.set(1, 0, 0);
    this._pole.normalize();
    this._j.copy(a).addScaledVector(dir, x).addScaledVector(this._pole, h);
    this._t.copy(a).addScaledVector(dir, d);
  }
  // Point a limb bone (bind direction: straight down) from a toward b.
  aim(bone, a, b) {
    bone.position.copy(a);
    bone.quaternion.setFromUnitVectors(DOWN, this._d.subVectors(b, a).normalize());
  }

  update(dt, ph, groundY) {
    dt = Math.min(dt, 0.05);
    this.time += dt;
    const s = this.s, T = this.time;
    const air = !ph.grounded, crash = ph.crashT > 0;
    const steer = ph.grounded && !crash ? ph.steer : 0;
    const toe = Math.max(steer, 0), heel = Math.max(-steer, 0);     // +steer = right = toe-side turn (regular stance)
    const spinR = air ? ph.air.spinVel / 430 : 0, flipR = air ? ph.air.flipVel / 330 : 0;
    const rot = sat(Math.abs(spinR) * 0.85 + Math.abs(flipR));
    const hgt = Math.max(0, ph.pos.y - groundY);
    const idle = ph.grounded && ph.speed < 1.5 && !crash ? 1 : 0;

    // Ground reaction: how hard the terrain is pushing the board up (compress) or dropping away (extend).
    if (ph.grounded && this.wasGrounded) this.gY += ((ph.vel.y - this.prevVy) / dt - this.gY) * Math.min(1, dt * 10);
    else this.gY *= 0.8;
    this.prevVy = ph.vel.y; this.wasGrounded = ph.grounded;

    // --- choose the base pose, then layer posture on top ---
    let P = POSES.ride, wPose = 15, zPose = 0.62;
    if (crash) P = POSES.crash;
    else if (air && ph.air.ultra > 0) { P = POSES['ultra' + this.def.ultra.type]; wPose = 20; zPose = 0.7; }
    else if (air && ph.air.grab) { P = POSES['grab' + ph.air.grab]; wPose = 19; zPose = 0.8; }
    else if (air) P = POSES.air;
    else if (ph.crouching) P = POSES.crouch;
    let hipY = P.hipY, torX = P.torX, torZ = P.torZ, tw = P.tw, headYaw = 0, shift = 0, lowX = P.lowX, lowZ = P.lowZ;
    if (ph.grounded && !crash) {
      hipY -= Math.max(-0.07, Math.min(0.16, this.gY * 0.0055));         // knees absorb rollers and transitions
      hipY -= heel * 0.1 + toe * 0.05;                                     // sink into the carve
      if (ph.crouching) hipY -= 0.1 * ph.charge;                           // deeper as the jump charges
      torZ += toe * 0.24 - heel * 0.26 + 0.1 * sat(ph.speed / 45);         // over the toes / sitting back on the heels
      shift = heel * 0.1 - toe * 0.06;                                     // hips move to the inside edge
      tw = -steer * 0.42; headYaw = -steer * 0.55;                         // shoulders and eyes lead the turn
      if (ph.wobble > 0) { torZ += Math.sin(ph.wobble * 26) * 0.3 * ph.wobble; torX += Math.cos(ph.wobble * 21) * 0.25 * ph.wobble; }
      if (idle) { torZ += Math.sin(T * 1.7) * 0.015; headYaw += Math.sin(T * 0.45) * 0.5; hipY += Math.sin(T * 1.7) * 0.006; }
    } else if (air && !crash) {
      if (!ph.air.grab) { // tuck while rotating, open up when the rotation stops
        const K = POSES.tuck;
        hipY += (K.hipY - hipY) * rot; torZ += (K.torZ - torZ) * rot; lowZ += (K.lowZ - lowZ) * rot;
      }
      const dir = Math.sign(spinR);
      tw += dir * 0.5 * Math.abs(spinR); headYaw = dir * 0.75 * Math.abs(spinR); // wind up + spot the landing
      torX += flipR * 0.25;
      if (!ph.air.grab && ph.vel.y < 0 && hgt < 3.2 && rot < 0.3) hipY += 0.12 * (1 - hgt / 3.2); // legs reach for the snow
    }
    spring(s.hipY, hipY, wPose, zPose, dt); spring(s.lowX, lowX, wPose, 0.75, dt); spring(s.lowZ, lowZ, wPose, 0.75, dt);
    spring(s.torX, torX, 13, 0.6, dt); spring(s.torZ, torZ, 13, 0.55, dt); spring(s.tw, tw, 11, 0.6, dt);
    spring(s.headYaw, headYaw, 9, 0.75, dt); spring(s.shift, shift, 12, 0.7, dt);
    let lean = ph.grounded ? ph.steer * 0.5 : 0;
    if (ph.wobble > 0) lean += Math.sin(ph.wobble * 30) * 0.3 * ph.wobble;
    spring(s.lean, lean, 12, 0.6, dt);
    spring(s.edge, steer * 0.22, 14, 0.7, dt);                             // board rolls further onto its edge than the body
    s.hipY.x = Math.max(0.42, Math.min(1.0, s.hipY.x));
    this.lean.rotation.z = s.lean.x;

    // --- spine chain (pelvis -> spine -> chest -> neck -> head), bend spread along it so the back curves ---
    const breathe = Math.sin(T * (1.6 + sat(ph.speed / 30))) * 0.012;
    const e = this._e, tz = s.torZ.x + breathe, bn = this.bones;
    this.qH.setFromEuler(e.set(s.torX.x * 0.25, s.tw.x * 0.15, tz * 0.3 - s.lean.x * 0.25));
    this.qS.setFromEuler(e.set(s.torX.x * 0.6, s.tw.x * 0.55, tz * 0.68 - s.lean.x * 0.4));
    this.qC.setFromEuler(e.set(s.torX.x, s.tw.x, tz - s.lean.x * 0.5));    // upper body stays quieter than the legs (angulation)
    this.qHd.setFromEuler(e.set(-s.torX.x * 0.15 + (ph.crouching ? -0.1 : 0), s.headYaw.x, -s.lean.x * 0.8)); // eyes stay level
    this.qN.copy(this.qC).slerp(this.qHd, 0.55);
    this.pH.set(s.shift.x, s.hipY.x + 0.04, 0);
    this.pS.set(0, 0.14, 0).applyQuaternion(this.qH).add(this.pH);
    this.pC.set(0, 0.16, 0).applyQuaternion(this.qS).add(this.pS);
    this.pN.set(0, 0.24, 0).applyQuaternion(this.qC).add(this.pC);
    bn[B.hips].position.copy(this.pH); bn[B.hips].quaternion.copy(this.qH);
    bn[B.spine].position.copy(this.pS); bn[B.spine].quaternion.copy(this.qS);
    bn[B.chest].position.copy(this.pC); bn[B.chest].quaternion.copy(this.qC);
    bn[B.neck].position.copy(this.pN); bn[B.neck].quaternion.copy(this.qN);
    bn[B.head].position.set(0, 0.09, 0).applyQuaternion(this.qN).add(this.pN); bn[B.head].quaternion.copy(this.qHd);

    // --- board + boots ---
    this.lower.position.set(s.shift.x, s.hipY.x, 0);
    // Signature trick: eased progress drives the showpiece rotation.
    const uT = air && ph.air.ultra > 0 ? sat(ph.air.ultra / 1.7) : 0, uE = uT * uT * (3 - 2 * uT), uType = this.def.ultra.type;
    this.lower.rotation.set(s.lowX.x, uType === 0 ? uE * Math.PI * 6 : 0, s.lowZ.x + s.edge.x); // Halo Spin: board helicopters three times
    this.boardG.position.set(-s.shift.x, -s.hipY.x, 0);
    this.lower.updateMatrix();

    // --- limbs ---
    const grabbing = air && ph.air.grab && !crash;
    for (let i = 0; i < 2; i++) {
      const zs = i === 0 ? 1 : -1;
      // leg: hip socket -> boot cuff (the boot is strapped to the board)
      this._a.set(0, -0.04, HIP_Z * zs).applyQuaternion(this.qH).add(this.pH);
      this._b.set(0.03 - s.shift.x, -s.hipY.x + ANKLE + 0.06, 0.27 * zs).applyMatrix4(this.lower.matrix);
      this.ik(this._a, this._b, THIGH, SHIN, this._x.set(-1, 0.1, 0.42 * zs)); // knees track out over the toes
      this.aim(bn[B.thighF + i], this._a, this._j);
      this.aim(bn[B.shinF + i], this._j, this._t);

      // arm: shoulder -> hand. Hands are springs, so they lag, swing and settle.
      const hs = i === 0 ? P.hf : P.hb, hand = this.hand[i], hv = this.handV[i];
      this._a.set(0, 0.18, SH_Z * zs).applyQuaternion(this.qC).add(this.pC);
      let w = 13, z = 0.5;
      if (hs[0] === 'b') { this._b.set(hs[1] - s.shift.x, -s.hipY.x + hs[2], hs[3]).applyMatrix4(this.lower.matrix); w = 24; z = 0.85; }
      else {
        this._b.set(hs[1], hs[2], hs[3]);
        if (air && !grabbing && !crash) { // pull the arms in while rotating; spread them to balance otherwise
          const K = i === 0 ? POSES.tuck.hf : POSES.tuck.hb;
          this._b.x += (K[1] - this._b.x) * rot; this._b.y += (K[2] - this._b.y) * rot; this._b.z += (K[3] - this._b.z) * rot;
          this._b.y += Math.sin(T * 5 + i * 3) * 0.03 * (1 - rot);
        } else if (ph.grounded && !crash) {
          this._b.z += zs * (0.1 * Math.abs(steer) + 0.06 * sat(ph.speed / 40));          // arms open up for balance in carves
          this._b.y += (i === 0 ? toe : heel) * 0.14 + Math.sin(T * 2.3 + i * 2) * 0.012;  // inside hand drops toward the snow... outside lifts
          this._b.x += heel * -0.16;                                                        // reach forward on heel side
          if (ph.wobble > 0) this._b.y += Math.sin(ph.wobble * 24 + i * 3) * 0.3;            // windmill to save a sketchy landing
          this._b.y -= this.gY * 0.003;
        } else if (crash) { this._b.y += Math.sin(T * 17 + i * 2) * 0.3; this._b.x += Math.cos(T * 13 + i) * 0.3; }
        this._b.applyQuaternion(this.qC).add(this._a);
      }
      this._d.subVectors(this._b, hand);
      hv.addScaledVector(this._d, w * w * dt).multiplyScalar(1 / (1 + 2 * z * w * dt + w * w * dt * dt));
      hand.addScaledVector(hv, dt);
      this.ik(this._a, hand, UARM, FARM, this._x.set(0.55, -1, -0.25 * zs));
      if (hand.distanceToSquared(this._t) > 0.0004) { hand.copy(this._t); }               // never stretch past arm's length
      this.aim(bn[B.uarmF + i], this._a, this._j);
      this.aim(bn[B.farmF + i], this._j, this._t);
      bn[B.handF + i].position.copy(this._t); bn[B.handF + i].quaternion.copy(bn[B.farmF + i].quaternion);
    }

    // --- orientation of the whole rider ---
    const q = this._q;
    if (ph.grounded) {
      this._y.copy(ph.normal);
      this._z.copy(ph.fwd).addScaledVector(this._y, -ph.fwd.dot(this._y)).normalize();
      this._x.crossVectors(this._y, this._z);
      q.setFromRotationMatrix(this._m.makeBasis(this._x, this._y, this._z));
    } else {
      const D2R = Math.PI / 180;
      q.setFromEuler(e.set(0, ph.air.heading, 0));
      q.multiply(this._q2.setFromEuler(e.set(ph.air.flip * D2R, 0, 0)));
      q.multiply(this._q2.setFromEuler(e.set(0, ph.air.spin * D2R, 0)));
    }
    if (uT > 0 && uType === 1) q.multiply(this._q2.setFromEuler(e.set(0, 0, uE * Math.PI * 2)));      // Atlas Press: laid-out barrel roll
    if (uT > 0 && uType === 2) q.multiply(this._q2.setFromEuler(e.set(uE * Math.PI * 2, 0, 0)));      // Comet Dive: superman front flip
    if (crash) { // rag-doll tumble that settles into a slide
      this.tumble += dt * (2 + ph.speed * 0.55);
      q.multiply(this._q2.setFromEuler(e.set(this.tumble, this.tumble * 0.6, Math.sin(this.tumble) * 0.8)));
      this.root.quaternion.copy(q);
    } else {
      this.tumble = 0;
      this.root.quaternion.slerp(q, ph.grounded ? 1 - Math.exp(-18 * dt) : 1);
    }
    this.root.position.copy(ph.pos);
    if (crash) this.root.position.y += 0.45;

    // --- wind-driven bits: ponytail + scarf stream opposite to travel, hang when slow ---
    if (this.tail || this.scarf) {
      const sp = sat(ph.speed / 22);
      this._a.copy(ph.vel).multiplyScalar(-1 / Math.max(1, ph.speed)).multiplyScalar(sp).addScaledVector(DOWN, 1.05 - sp);
      this._qi.copy(this.root.quaternion).invert();
      this._a.applyQuaternion(this._qi).normalize();
      this._a.x += Math.sin(T * 13) * 0.12 * sp; this._a.y += Math.cos(T * 17) * 0.1 * sp;
      this.windL.lerp(this._a, Math.min(1, dt * 9)).normalize();
      if (this.tail) { this.tail.position.set(0, -0.05, -0.1).applyQuaternion(this.qHd).add(bn[B.head].position); this.tail.quaternion.setFromUnitVectors(UP, this.windL); }
      if (this.scarf) {
        this.scarf.position.set(0.07, 0.03, 0).applyQuaternion(this.qN).add(this.pN);
        this.scarf.quaternion.setFromUnitVectors(UP, this.windL);
        if (this.uFlap) this.uFlap.value = 0.25 + sp;
      }
    }

    // snow dusting after a crash slowly shakes off
    if (crash) this.dust = 1;
    if (this.dust > 0) {
      this.dust = Math.max(0, this.dust - dt * 0.07);
      this.matJacket.color.copy(this.cWhite).lerp(this.cSnow, this.dust * 0.5);
      this.matPants.color.copy(this.cWhite).lerp(this.cSnow, this.dust * 0.6);
    }

    this.shadow.position.set(ph.pos.x, groundY + 0.07, ph.pos.z);
    const sc = 1 + hgt * 0.07;
    this.shadow.scale.set(sc, sc, sc);
    this.shadow.material.opacity = Math.max(0.07, 0.22 - hgt * 0.008);
  }
}
