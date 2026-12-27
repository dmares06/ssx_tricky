// Spline-driven track generator. A course is DATA (segments + features); this
// module turns it into (a) a height function the physics rides on and
// (b) greybox meshes. New courses = new data objects, no new code.
import * as THREE from './three.js';

const DS = 2;            // metres between centreline samples
const BERM_MAX = 9;      // how far past the trail edge the bank extends
const BERM_K = 0.11;     // bank steepness (y = k * x^2)
const SIDE_FADE = 2;     // metres over which a feature fades out sideways

// ---------------------------------------------------------------------------
// COURSE 1 (greybox). Segment: len (m), turn (deg, + = right), pitch (deg
// downhill), width (m). Features are placed `at` metres into their segment;
// d = lateral offset of the feature centre (+ = right), w = feature width.
// ---------------------------------------------------------------------------
export const COURSE_1 = {
  name: 'FROSTLINE // GREYBOX',
  segments: [
    { len: 160, turn: 0, pitch: 21, width: 30, features: [
      { type: 'kicker', at: 62, len: 14, h: 2.0, d: 0, w: 16 },
    ] },
    { len: 260, turn: 28, pitch: 16, width: 36, features: [
      { type: 'kicker', at: 70, len: 20, h: 3.4, d: -7, w: 13 },
      { type: 'kicker', at: 76, len: 10, h: 1.2, d: 9, w: 10 },
      { type: 'roller', at: 190, len: 26, h: 1.6 },
    ] },
    { len: 300, turn: -45, pitch: 15, width: 36, features: [
      { type: 'kicker', at: 80, len: 16, h: 2.4, d: 6, w: 14 },
      { type: 'roller', at: 200, len: 24, h: 1.4 },
      { type: 'roller', at: 236, len: 24, h: 1.4 },
    ] },
    // --- big-air jump park ---
    { len: 620, turn: 0, pitch: 19, width: 46, features: [
      { type: 'kicker', at: 60, len: 22, h: 4.0, d: -10, w: 16 },
      { type: 'kicker', at: 66, len: 12, h: 1.6, d: 12, w: 12 },
      { type: 'kicker', at: 200, len: 22, h: 4.0, d: 10, w: 16 },
      { type: 'kicker', at: 206, len: 12, h: 1.6, d: -12, w: 12 },
      { type: 'kicker', at: 340, len: 26, h: 5.0, d: 0, w: 20 },
      { type: 'kicker', at: 490, len: 18, h: 3.0, d: -8, w: 14 },
      { type: 'kicker', at: 490, len: 18, h: 3.0, d: 8, w: 14 },
    ] },
    { len: 320, turn: 50, pitch: 13, width: 32, features: [
      { type: 'roller', at: 120, len: 26, h: 1.5 },
      { type: 'kicker', at: 230, len: 14, h: 2.0, d: -5, w: 12 },
    ] },
    // --- narrow canyon: the berms are the banked walls ---
    { len: 420, turn: -35, pitch: 17, width: 15, features: [
      { type: 'kicker', at: 180, len: 14, h: 2.0, d: 0, w: 9 },
      { type: 'kicker', at: 340, len: 14, h: 2.2, d: 0, w: 9 },
    ] },
    // --- steep fast pitch ---
    { len: 380, turn: 25, pitch: 24, width: 34, features: [
      { type: 'kicker', at: 150, len: 20, h: 3.2, d: 7, w: 14 },
      { type: 'roller', at: 280, len: 30, h: 2.0 },
    ] },
    { len: 420, turn: -40, pitch: 15, width: 36, features: [
      { type: 'kicker', at: 90, len: 16, h: 2.4, d: -8, w: 13 },
      { type: 'kicker', at: 210, len: 16, h: 2.4, d: 8, w: 13 },
      { type: 'roller', at: 320, len: 24, h: 1.5 },
      { type: 'roller', at: 352, len: 24, h: 1.5 },
    ] },
    { len: 460, turn: 35, pitch: 18, width: 38, features: [
      { type: 'kicker', at: 110, len: 22, h: 3.8, d: 0, w: 16 },
      { type: 'kicker', at: 290, len: 18, h: 2.8, d: -9, w: 13 },
      { type: 'kicker', at: 296, len: 10, h: 1.3, d: 9, w: 11 },
    ] },
    // --- final approach: the monster jump into the finish bowl ---
    { len: 340, turn: 0, pitch: 21, width: 44, features: [
      { type: 'roller', at: 70, len: 28, h: 1.8 },
      { type: 'kicker', at: 250, len: 30, h: 6.5, d: 0, w: 26 },
    ] },
    { len: 200, turn: 0, pitch: 25, width: 48, features: [] },
    { len: 240, turn: 0, pitch: 3, width: 56, features: [] },
  ],
  finishFromEnd: 150, // finish line this many metres before the end of the spline
};

function smooth(arr, radius, passes) {
  const n = arr.length;
  let a = arr, b = new Float32Array(n);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < n; i++) {
      let sum = 0, c = 0;
      for (let j = Math.max(0, i - radius); j <= Math.min(n - 1, i + radius); j++) { sum += a[j]; c++; }
      b[i] = sum / c;
    }
    const t = a; a = b; b = (t === arr) ? new Float32Array(n) : t;
  }
  return a;
}

export function buildTrack(course) {
  let total = 0;
  for (const seg of course.segments) total += seg.len;
  const N = Math.floor(total / DS) + 1;

  let pitch = new Float32Array(N), curv = new Float32Array(N), hw = new Float32Array(N);
  const features = [];
  let s0 = 0;
  for (const seg of course.segments) {
    const i0 = Math.floor(s0 / DS), i1 = Math.min(N, Math.floor((s0 + seg.len) / DS) + 1);
    for (let i = i0; i < i1; i++) {
      pitch[i] = seg.pitch * Math.PI / 180;
      curv[i] = (seg.turn * Math.PI / 180) / seg.len;
      hw[i] = seg.width / 2;
    }
    for (const f of seg.features || []) {
      features.push({ type: f.type, s0: s0 + f.at, s1: s0 + f.at + f.len, h: f.h,
        d: f.d || 0, w: f.w || 1e6 });
    }
    s0 += seg.len;
  }
  features.sort((a, b) => a.s0 - b.s0);
  pitch = smooth(pitch, 12, 2); curv = smooth(curv, 14, 2); hw = smooth(hw, 14, 2);

  const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N);
  const yaw = new Float32Array(N), tx = new Float32Array(N), tz = new Float32Array(N);
  const rx = new Float32Array(N), rz = new Float32Array(N);
  let x = 0, y = 0, z = 0, yw = 0;
  for (let i = 0; i < N; i++) {
    px[i] = x; py[i] = y; pz[i] = z; yaw[i] = yw;
    tx[i] = Math.sin(yw); tz[i] = Math.cos(yw);
    rx[i] = -Math.cos(yw); rz[i] = Math.sin(yw);
    x += tx[i] * DS; z += tz[i] * DS; y -= Math.tan(pitch[i]) * DS;
    yw -= curv[i] * DS; // + turn = right = yaw decreases
  }

  const track = {
    course, total, N, ds: DS, features,
    startS: 14, finishS: total - course.finishFromEnd,
    edgeLimit: BERM_MAX - 0.5,

    newLoc() { return { i: 0, s: 0, d: 0 }; },

    // Project a world xz onto the spline, starting from the hint in loc.i.
    locate(x, z, loc) {
      // Continuous projection: tangent/right are interpolated inside each
      // sample span, so (s, d) never jumps at span boundaries on curves.
      let i = loc.i, t = 0, cx = 0, cz = 0, dir = 0;
      for (let k = 0; k < 400; k++) {
        t = ((x - px[i]) * tx[i] + (z - pz[i]) * tz[i]) / DS;
        for (let it = 0; it < 3; it++) {
          cx = px[i] + (px[i + 1] - px[i]) * t; cz = pz[i] + (pz[i + 1] - pz[i]) * t;
          const ax = tx[i] + (tx[i + 1] - tx[i]) * t, az = tz[i] + (tz[i + 1] - tz[i]) * t;
          t += ((x - cx) * ax + (z - cz) * az) / DS;
        }
        if (t > 1 && i < N - 2 && dir >= 0) { i++; dir = 1; }
        else if (t < 0 && i > 0 && dir <= 0) { i--; dir = -1; }
        else break;
      }
      cx = px[i] + (px[i + 1] - px[i]) * t; cz = pz[i] + (pz[i + 1] - pz[i]) * t;
      loc.i = i;
      loc.s = (i + t) * DS;
      loc.d = (x - cx) * (rx[i] + (rx[i + 1] - rx[i]) * t) + (z - cz) * (rz[i] + (rz[i + 1] - rz[i]) * t);
      return loc;
    },

    featureHeight(s, d) {
      let y = 0;
      for (let k = 0; k < features.length; k++) {
        const f = features[k];
        if (s < f.s0) break;
        if (s > f.s1) continue;
        const u = (s - f.s0) / (f.s1 - f.s0);
        const lat = Math.abs(d - f.d) - f.w / 2;
        if (lat > SIDE_FADE) continue;
        const m = lat <= 0 ? 1 : 1 - lat / SIDE_FADE;
        if (f.type === 'kicker') y += f.h * u * u * m;
        else if (f.type === 'roller') { const sn = Math.sin(Math.PI * u); y += f.h * sn * sn * m; }
      }
      return y;
    },

    heightSD(s, d) {
      const fi = s / DS;
      let i = Math.floor(fi);
      if (i < 0) i = 0; else if (i > N - 2) i = N - 2;
      const t = fi - i;
      let y = py[i] + (py[i + 1] - py[i]) * t;
      const edge = Math.abs(d) - (hw[i] + (hw[i + 1] - hw[i]) * t);
      if (edge > 0) {
        const e = Math.min(edge, BERM_MAX);
        y += BERM_K * e * e + (edge - e) * 2 * BERM_K * BERM_MAX;
      }
      return y + this.featureHeight(s, d);
    },

    heightAt(x, z, loc) {
      this.locate(x, z, loc);
      return this.heightSD(loc.s, loc.d);
    },

    yawAt(loc) {
      const i = loc.i, t = Math.min(1, Math.max(0, (loc.s - i * DS) / DS));
      return yaw[i] + (yaw[Math.min(N - 1, i + 1)] - yaw[i]) * t;
    },
    hwAt(loc) { return hw[loc.i]; },
    rightX(loc) { return rx[loc.i]; },
    rightZ(loc) { return rz[loc.i]; },

    // World position of track coordinate (s, d), written into out (Vector3).
    pointAt(s, d, out) {
      const fi = s / DS;
      let i = Math.floor(fi);
      if (i < 0) i = 0; else if (i > N - 2) i = N - 2;
      const t = fi - i;
      const cx = px[i] + (px[i + 1] - px[i]) * t, cz = pz[i] + (pz[i + 1] - pz[i]) * t;
      const ax = rx[i] + (rx[i + 1] - rx[i]) * t, az = rz[i] + (rz[i + 1] - rz[i]) * t;
      out.set(cx + ax * d, this.heightSD(s, d), cz + az * d);
      return out;
    },

    // Distance (m) to the next kicker lip in the rider's lane, or Infinity.
    nextLipDist(s, d) {
      let best = Infinity;
      for (let k = 0; k < features.length; k++) {
        const f = features[k];
        if (f.type !== 'kicker') continue;
        if (f.s0 > s + 60) break;
        if (f.s1 < s) continue;
        if (Math.abs(d - f.d) > f.w / 2 + 1) continue;
        if (f.s1 - s < best) best = f.s1 - s;
      }
      return best;
    },
  };

  track.group = buildMeshes(track, hw);
  return track;
}

// ---------------------------------------------------------------------------
// Greybox meshes: snow ribbon in chunks (for culling), edge poles, cone trees,
// start/finish arches.
// ---------------------------------------------------------------------------
function buildMeshes(track, hw) {
  const group = new THREE.Group();
  const COLS = 37, EXTRA = BERM_MAX + 1;

  // Row s-values: uniform grid + a tight pair at every kicker lip so the lip
  // is a crisp face in the mesh, matching the physics.
  const rows = [];
  for (let s = 0; s <= track.total - DS; s += DS) rows.push(s);
  for (const f of track.features) if (f.type === 'kicker') rows.push(f.s1 - 0.02, f.s1 + 0.02);
  rows.sort((a, b) => a - b);

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const v = new THREE.Vector3();
  const CHUNK = 60;
  for (let r0 = 0; r0 < rows.length - 1; r0 += CHUNK) {
    const r1 = Math.min(rows.length - 1, r0 + CHUNK);
    const nr = r1 - r0 + 1;
    const pos = new Float32Array(nr * COLS * 3), col = new Float32Array(nr * COLS * 3);
    const idx = [];
    for (let r = 0; r < nr; r++) {
      const s = rows[r0 + r];
      const h = hw[Math.min(track.N - 1, Math.floor(s / DS))];
      for (let c = 0; c < COLS; c++) {
        const d = ((c / (COLS - 1)) * 2 - 1) * (h + EXTRA);
        track.pointAt(s, d, v);
        const o = (r * COLS + c) * 3;
        pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
        const band = Math.floor(s / 10) % 2 ? 0.93 : 0.74;
        let cr = band, cg = band + 0.01, cb = band + 0.05;
        const fh = track.featureHeight(s, d);
        if (Math.abs(d) > h) { cr = 0.42; cg = 0.5; cb = 0.64; }
        else if (s > track.finishS && s < track.finishS + 6) { cr = 0.9; cg = 0.15; cb = 0.2; }
        else if (fh > 0.03) {
          const k = Math.min(1, fh / 2);
          cr = 0.95; cg = 0.72 - 0.3 * k; cb = 0.3 - 0.2 * k;
        }
        col[o] = cr; col[o + 1] = cg; col[o + 2] = cb;
      }
    }
    for (let r = 0; r < nr - 1; r++) for (let c = 0; c < COLS - 1; c++) {
      const a = r * COLS + c, b = a + 1, e = a + COLS, f = e + 1;
      idx.push(a, b, e, b, f, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    group.add(new THREE.Mesh(geo, mat));
  }

  // Edge poles: speed reference.
  const m4 = new THREE.Matrix4(), c3 = new THREE.Color();
  const nPoles = Math.floor(track.total / 20) * 2;
  const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 3, 0.3),
    new THREE.MeshLambertMaterial(), nPoles);
  let n = 0;
  for (let s = 10; s < track.total - 10 && n < nPoles - 1; s += 20) {
    const h = hw[Math.floor(s / DS)];
    for (const side of [-1, 1]) {
      track.pointAt(s, side * (h + 0.5), v);
      m4.makeTranslation(v.x, v.y + 1.5, v.z);
      poles.setMatrixAt(n, m4);
      poles.setColorAt(n, c3.set(side < 0 ? 0xe03a3a : 0x2f6fe0));
      n++;
    }
  }
  poles.count = n;
  group.add(poles);

  // Cone "trees" on the berm tops.
  const nTrees = Math.floor(track.total / 6);
  const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(1.8, 7, 5),
    new THREE.MeshLambertMaterial({ color: 0x4a5a52, flatShading: true }), nTrees);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const q = new THREE.Quaternion(), sc = new THREE.Vector3();
  for (let k = 0; k < nTrees; k++) {
    const s = 5 + rnd() * (track.total - 10);
    const h = hw[Math.floor(s / DS)];
    const side = rnd() < 0.5 ? -1 : 1;
    track.pointAt(s, side * (h + 5 + rnd() * 5), v);
    const k2 = 0.7 + rnd() * 0.9;
    sc.set(k2, k2, k2);
    v.y += 3.3 * k2;
    m4.compose(v, q, sc);
    trees.setMatrixAt(k, m4);
  }
  group.add(trees);

  // Start + finish arches.
  const arch = (s, color) => {
    const h = hw[Math.floor(s / DS)];
    const matA = new THREE.MeshLambertMaterial({ color });
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    track.pointAt(s, -h, a); track.pointAt(s, h, b);
    for (const p of [a, b]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(1, 9, 1), matA);
      post.position.set(p.x, p.y + 4.5, p.z);
      group.add(post);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1, 1.6, a.distanceTo(b) + 1), matA);
    beam.position.set((a.x + b.x) / 2, Math.max(a.y, b.y) + 9, (a.z + b.z) / 2);
    beam.lookAt(b.x, beam.position.y, b.z);
    group.add(beam);
  };
  arch(track.startS + 12, 0x2f6fe0);
  arch(track.finishS, 0xe03a3a);

  return group;
}
