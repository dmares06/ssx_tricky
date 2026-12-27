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
        y += BERM_K * e * e;
        if (edge > BERM_MAX) { // valley wall beyond the bank (the rider never gets here)
          const x = edge - BERM_MAX, side = d > 0 ? 31.7 : 0;
          y += x * (0.3 + 0.5 * noise2(s / 110, side)) + (noise2(s / 28, d / 28 + side) - 0.5) * 14 * Math.min(1, x / 30);
        }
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
    hwS(s) { return hw[Math.max(0, Math.min(N - 1, Math.floor(s / DS)))]; },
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

// Cheap 2D value noise (0..1), shared by terrain and scenery.
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (a, b) => { const t = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return t - Math.floor(t); };
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}

// ---------------------------------------------------------------------------
// Snow material: lit standard material + corduroy grooming on the run,
// wind ripples off it, and view-dependent glitter that twinkles as you move.
// ---------------------------------------------------------------------------
export function makeSnowMaterial() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true }); // snow is diffuse: Lambert is far cheaper per pixel than PBR
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aTrk;\nvarying vec3 vTrk;\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrk = aTrk;\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vTrk; varying vec3 vWPos;
float sHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float sNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = sHash(vec3(i, 1.0)), b = sHash(vec3(i + vec2(1, 0), 1.0)), c = sHash(vec3(i + vec2(0, 1), 1.0)), d = sHash(vec3(i + vec2(1, 1), 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  float camD = length(vViewPosition);
  float nearF = 1.0 - smoothstep(25.0, 90.0, camD);
  float groom = 1.0 - vTrk.z;                      // 1 on the groomed run, 0 off-course
  float cord = sin(vTrk.x * 17.0) * 0.5 + 0.5;     // corduroy lines run down the hill
  diffuseColor.rgb *= 1.0 - 0.10 * cord * groom * nearF;
  float rip = sNoise(vec2(vTrk.y * 0.9 + vTrk.x * 0.25, vTrk.x * 0.16));
  diffuseColor.rgb *= 1.0 - 0.14 * rip * vTrk.z * nearF; // sastrugi ripples off-course
  diffuseColor.rgb *= 0.94 + 0.06 * sNoise(vWPos.xz * 0.07);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { // glitter: sparse cells that light up only at certain view angles
    vec3 cell = floor(vWPos * 9.0);
    float h = sHash(cell);
    vec3 vd = normalize(vViewPosition);
    float tw = fract(h * 43.0 + dot(vd, vec3(7.3, 11.1, 5.7)) * 5.0 + vWPos.x * 0.05);
    float sp = step(0.985, h) * smoothstep(0.82, 1.0, tw) * (1.0 - smoothstep(6.0, 55.0, camD));
    totalEmissiveRadiance += vec3(1.0, 0.93, 0.8) * sp * 5.0;
  }`);
  };
  return mat;
}

// ---------------------------------------------------------------------------
// Terrain meshes: groomed run + banks (fine grid, chunked for culling) and the
// valley walls either side (coarse grid). Dressing lives in scenery.js.
// ---------------------------------------------------------------------------
function buildMeshes(track, hw) {
  const group = new THREE.Group();
  const COLS = 37, EXTRA = BERM_MAX + 1;
  const mat = makeSnowMaterial();
  track.snowMaterial = mat;
  const v = new THREE.Vector3();

  const rows = [];
  for (let s = 0; s <= track.total - DS; s += DS) rows.push(s);
  for (const f of track.features) if (f.type === 'kicker') rows.push(f.s1 - 0.02, f.s1 + 0.02);
  rows.sort((a, b) => a - b);

  // dOf(c, h) gives the lateral coordinate of column c for half-width h.
  const makeChunk = (rowS, nCols, dOf, colorOf, casts) => {
    const nr = rowS.length;
    const pos = new Float32Array(nr * nCols * 3), col = new Float32Array(nr * nCols * 3), trk = new Float32Array(nr * nCols * 3);
    const idx = [];
    const c3 = [0, 0, 0];
    for (let r = 0; r < nr; r++) {
      const s = rowS[r];
      const h = hw[Math.min(track.N - 1, Math.floor(s / DS))];
      for (let c = 0; c < nCols; c++) {
        const d = dOf(c, h);
        track.pointAt(s, d, v);
        const o = (r * nCols + c) * 3;
        pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
        const off = Math.min(1, Math.max(0, (Math.abs(d) - h) / 2));
        trk[o] = d; trk[o + 1] = s; trk[o + 2] = off;
        colorOf(s, d, h, c3);
        col[o] = c3[0]; col[o + 1] = c3[1]; col[o + 2] = c3[2];
      }
    }
    for (let r = 0; r < nr - 1; r++) for (let c = 0; c < nCols - 1; c++) {
      const a = r * nCols + c, b = a + 1, e = a + nCols, f = e + 1;
      idx.push(a, b, e, b, f, e);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aTrk', new THREE.BufferAttribute(trk, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true; m.castShadow = casts;
    group.add(m);
  };

  // Run colours: clean snow, churned landing zones, painted lip lines, finish line.
  const runColor = (s, d, h, c) => {
    let w = 0.9, b = 0.93;
    for (const f of track.features) { // churned-up snow where people land
      if (f.type !== 'kicker') continue;
      if (s > f.s1 + 18 && s < f.s1 + 85 && Math.abs(d - f.d) < f.w / 2 + 3) {
        const n = noise2(s * 0.9, d * 0.9); w -= 0.07 * n; b -= 0.04 * n;
      }
      if (s > f.s1 - 1.2 && s <= f.s1 && Math.abs(d - f.d) < f.w / 2) { c[0] = 0.1; c[1] = 0.35; c[2] = 0.85; return; }
    }
    if (s > track.finishS && s < track.finishS + 3) { c[0] = 0.8; c[1] = 0.08; c[2] = 0.1; return; }
    c[0] = w; c[1] = w + 0.01; c[2] = b;
  };
  const CHUNK = 60;
  for (let r0 = 0; r0 < rows.length - 1; r0 += CHUNK) {
    makeChunk(rows.slice(r0, Math.min(rows.length, r0 + CHUNK + 1)), COLS,
      (c, h) => ((c / (COLS - 1)) * 2 - 1) * (h + EXTRA), runColor, true);
  }

  // Valley walls: snow with granite showing through on the steep, rough parts.
  const OFFS = [EXTRA, EXTRA + 9, 26, 46, 78, 125, 190];
  const wallColor = (s, d, h, c) => {
    const rock = Math.max(0, noise2(s / 40 + 9, d / 40) - 0.62) * 3.2;
    const w = 0.9 - 0.5 * Math.min(1, rock);
    c[0] = w; c[1] = w + 0.01; c[2] = w + 0.05;
  };
  const SK = 6, SKCH = 40;
  const srows = [];
  for (let s = 0; s <= track.total - DS; s += SK) srows.push(s);
  for (const side of [-1, 1]) {
    for (let r0 = 0; r0 < srows.length - 1; r0 += SKCH) {
      makeChunk(srows.slice(r0, Math.min(srows.length, r0 + SKCH + 1)), OFFS.length,
        side > 0 ? (c, h) => h + OFFS[c] : (c, h) => -(h + OFFS[OFFS.length - 1 - c]), wallColor, false);
    }
  }
  return group;
}
