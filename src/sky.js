// Golden-hour sky: gradient dome with sun disc, glow and procedural clouds,
// layered far mountain ranges (aerial perspective), sun + bounce lights with a
// shadow map that follows the rider, and a DOM lens flare.
import * as THREE from './three.js';

export const SUN_DIR = new THREE.Vector3(0.5, 0.27, 0.82).normalize(); // low, ahead-left of the start
export const HAZE = new THREE.Color().setRGB(0.80, 0.66, 0.62);         // horizon / fog colour
export const uTime = { value: 0 };

const SKY_FS = `
uniform vec3 uSun; uniform vec3 uHaze; uniform float uTime;
varying vec3 vDir;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.0);
  float sd = max(dot(d, uSun), 0.0);
  vec3 col = mix(uHaze, vec3(0.30, 0.47, 0.80), smoothstep(0.0, 0.24, h));
  col = mix(col, vec3(0.09, 0.20, 0.50), smoothstep(0.18, 0.95, h));
  col += vec3(1.0, 0.50, 0.20) * pow(sd, 5.0) * 0.55 * (1.0 - 0.6 * h);
  col += vec3(1.0, 0.78, 0.50) * pow(sd, 48.0) * 0.9;
  // wispy cirrus, stretched along the wind, lit warm near the sun
  vec2 p = d.xz / (d.y + 0.14);
  float c = fbm(p * vec2(0.9, 2.6) + vec2(uTime * 0.006, 0.0));
  c = smoothstep(0.50, 0.82, c) * smoothstep(0.03, 0.3, d.y);
  vec3 cc = mix(vec3(0.93, 0.70, 0.66), vec3(1.25, 1.0, 0.78), pow(sd, 2.5));
  col = mix(col, cc, c * 0.7);
  col += vec3(1.0, 0.93, 0.82) * smoothstep(0.99955, 0.9998, sd) * 40.0; // sun disc (HDR -> bloom)
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(scene, camera, quality) {
    this.camera = camera;
    scene.fog = new THREE.FogExp2(HAZE, 0.00105);

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(3400, 32, 16), new THREE.ShaderMaterial({
      uniforms: { uSun: { value: SUN_DIR }, uHaze: { value: HAZE }, uTime },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false, fog: false }));
    scene.background = null;
    this.dome.renderOrder = 20; this.dome.frustumCulled = false; // drawn after all opaque geometry: only uncovered pixels pay for clouds
    scene.add(this.dome);

    this.ranges = this.buildRanges();
    scene.add(this.ranges);

    // Warm key light, blue bounce: lit snow is gold, shadows are blue.
    this.hemi = new THREE.HemisphereLight(new THREE.Color().setRGB(0.50, 0.66, 1.0), new THREE.Color().setRGB(0.62, 0.56, 0.66), 1.7);
    this.sun = new THREE.DirectionalLight(new THREE.Color().setRGB(1.0, 0.72, 0.44), 6.2);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -75; sc.right = 75; sc.top = 75; sc.bottom = -75; sc.near = 1; sc.far = 420;
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.6;
    scene.add(this.hemi, this.sun, this.sun.target);
    this.setQuality(quality);

    // Lens flare ghosts (DOM, screen-blended).
    this.flare = [];
    const spec = [[1.0, 300, 'rgba(255,214,150,.38)'], [0.45, 70, 'rgba(255,170,110,.35)'], [-0.25, 120, 'rgba(140,190,255,.22)'],
      [-0.6, 56, 'rgba(255,220,170,.3)'], [-0.95, 190, 'rgba(255,150,120,.16)']];
    for (const [k, size, color] of spec) {
      const el = document.createElement('div');
      el.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;border-radius:50%;` +
        `pointer-events:none;mix-blend-mode:screen;will-change:transform,opacity;background:radial-gradient(circle,${color} 0%,rgba(255,255,255,0) 68%);opacity:0;z-index:1`;
      document.body.appendChild(el);
      this.flare.push({ el, k });
    }
    this._v = new THREE.Vector3(); this._f = new THREE.Vector3();
    this.sunFacing = 0;
  }

  setQuality(q) {
    const size = q >= 2 ? 2048 : 1024;
    this.sun.castShadow = q >= 1;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
  }

  buildRanges() {
    const g = new THREE.Group();
    const rnd = (a, b) => { const t = Math.sin(a * 91.7 + b * 47.3) * 43758.5453; return t - Math.floor(t); };
    const ridge = (a, seed) => { // ridged multi-octave profile around the ring
      let amp = 1, f = 5, s = 0, tot = 0;
      for (let o = 0; o < 5; o++) {
        const x = a * f + seed * 13.1, i = Math.floor(x), t = x - i, u = t * t * (3 - 2 * t);
        const n = rnd(i, seed + o) * (1 - u) + rnd(i + 1, seed + o) * u;
        s += amp * (1 - Math.abs(n * 2 - 1)); tot += amp; amp *= 0.5; f *= 2.1;
      }
      return s / tot;
    };
    const layers = [ // radius, min/max peak height, haze mix
      { R: 1500, h0: 190, h1: 520, haze: 0.30 }, { R: 2200, h0: 330, h1: 820, haze: 0.52 }, { R: 3000, h0: 520, h1: 1250, haze: 0.72 }];
    const far = new THREE.Color().setRGB(0.52, 0.55, 0.80); // blue-purple distance tint
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }); // lighting is baked into the vertex colours
    layers.forEach((L, li) => {
      const N = 150, ROWS = 5;
      const pos = new Float32Array(N * ROWS * 3), col = new Float32Array(N * ROWS * 3), idx = [];
      const c = new THREE.Color();
      for (let i = 0; i < N; i++) {
        const a = i / N * Math.PI * 2, r = ridge(i / N, li + 1);
        const H = L.h0 + (L.h1 - L.h0) * r * r;
        const lvl = [[0.72, -520], [0.80, -260], [0.90, H * 0.42], [0.96, H * 0.78], [1.0, H]];
        for (let k = 0; k < ROWS; k++) {
          const jit = k > 1 ? (rnd(i, k + li * 7) - 0.5) * 0.05 : 0;
          const rad = L.R * (lvl[k][0] + jit), o = (i * ROWS + k) * 3;
          pos[o] = Math.sin(a) * rad; pos[o + 1] = lvl[k][1] + (k > 1 ? (rnd(i + 3, k) - 0.5) * H * 0.12 : 0); pos[o + 2] = Math.cos(a) * rad;
          if (k === 0) c.copy(HAZE);
          else if (k === 1) c.setRGB(0.16, 0.22, 0.26);                       // forested foot
          else if (k === 2) c.setRGB(0.36, 0.34, 0.38).lerp(c.clone().setRGB(0.9, 0.9, 0.95), rnd(i, 9) * 0.6); // rock + chutes
          else c.setRGB(0.93, 0.93, 0.97);                                     // snow cap
          c.lerp(far, L.haze * 0.75).lerp(HAZE, k < 2 ? 0.55 + L.haze * 0.4 : L.haze * 0.45);
          col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
        }
      }
      for (let i = 0; i < N; i++) for (let k = 0; k < ROWS - 1; k++) {
        const a = i * ROWS + k, b = ((i + 1) % N) * ROWS + k;
        idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(idx); geo.computeVertexNormals();
      // Bake sun + sky light into the colours (these never move relative to the sun).
      const nrm = geo.attributes.normal;
      for (let i = 0; i < nrm.count; i++) {
        const nl = Math.max(0, nrm.getX(i) * SUN_DIR.x + nrm.getY(i) * SUN_DIR.y + nrm.getZ(i) * SUN_DIR.z);
        const o = i * 3, k = i % ROWS, amb = 0.5, sunK = 1.15 * (1 - L.haze * 0.5);
        if (k < 2) { col[o] = HAZE.r * 0.78; col[o + 1] = HAZE.g * 0.8; col[o + 2] = HAZE.b * 0.9; continue; } // feet dissolve into valley haze
        col[o] = col[o] * (amb * 0.86 + nl * sunK * 1.0); col[o + 1] = col[o + 1] * (amb * 0.95 + nl * sunK * 0.80); col[o + 2] = col[o + 2] * (amb * 1.12 + nl * sunK * 0.58);
      }
      const m = new THREE.Mesh(geo, mat);
      m.frustumCulled = false; m.renderOrder = 10 + li; // after the course, nearest range first
      g.add(m);
    });
    return g;
  }

  // focus = rider position (shadow map follows it)
  update(dt, focus, renderer) {
    uTime.value += dt;
    const cp = this.camera.position;
    this.dome.position.copy(cp);
    this.ranges.position.set(cp.x, cp.y - 40, cp.z);

    // Shadow frustum follows the rider, snapped to texels so shadows don't swim.
    const snap = 150 / this.sun.shadow.mapSize.x * 4;
    const fx = Math.round(focus.x / snap) * snap, fy = Math.round(focus.y / snap) * snap, fz = Math.round(focus.z / snap) * snap;
    this.sun.target.position.set(fx, fy, fz);
    this.sun.position.set(fx + SUN_DIR.x * 200, fy + SUN_DIR.y * 200, fz + SUN_DIR.z * 200);

    // Lens flare + exposure: both react to how directly we look at the sun.
    this.camera.getWorldDirection(this._f);
    const facing = Math.max(0, this._f.dot(SUN_DIR));
    this.sunFacing += (facing - this.sunFacing) * Math.min(1, dt * 3);
    renderer.toneMappingExposure = 0.86 - 0.2 * this.sunFacing * this.sunFacing; // eye adapts to glare
    const v = this._v.copy(cp).addScaledVector(SUN_DIR, 1000).project(this.camera);
    const on = facing > 0.2 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15 && v.z < 1;
    const w = innerWidth, h = innerHeight;
    const vis = on ? Math.min(1, (facing - 0.2) * 2.2) : 0;
    for (const f of this.flare) {
      if (vis <= 0.01) { if (f.on) { f.el.style.opacity = 0; f.on = false; } continue; }
      f.on = true;
      f.el.style.opacity = vis;
      f.el.style.transform = `translate(${(v.x * f.k * 0.5 + 0.5) * w}px,${(-v.y * f.k * 0.5 + 0.5) * h}px)`;
    }
  }
}
