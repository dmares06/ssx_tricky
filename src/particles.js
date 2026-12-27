// Particles + snow marks. Everything is pooled in fixed typed arrays; the
// flurries and wind streaks are animated entirely in the vertex shader.
import * as THREE from './three.js';
import { SUN_DIR, uTime } from './sky.js';

// ---------------------------------------------------------------------------
// Snow spray: rooster tails, landing bursts, lip spray, crash clouds, tree puffs.
// Backlit spray glows (goes HDR so bloom picks it up).
// ---------------------------------------------------------------------------
export class Spray {
  constructor(scene, n = 900) {
    this.n = n; this.next = 0;
    this.pos = new Float32Array(n * 3).fill(-1e5);
    this.vel = new Float32Array(n * 3);
    this.dat = new Float32Array(n * 2);  // size, alpha
    this.life = new Float32Array(n); this.max = new Float32Array(n); this.size = new Float32Array(n);
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3); this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aDat = new THREE.BufferAttribute(this.dat, 2); this.aDat.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos); geo.setAttribute('aDat', this.aDat);
    this.uni = { uScale: { value: 600 }, uGlow: { value: 0 } };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.uni, transparent: true, depthWrite: false,
      vertexShader: `attribute vec2 aDat; uniform float uScale; varying float vA;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vA = aDat.y;
          gl_PointSize = min(110.0, aDat.x * uScale / max(0.5, -mv.z)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uGlow; varying float vA;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.15, r) * vA;
          vec3 c = mix(vec3(0.80, 0.86, 1.0), vec3(1.0, 0.93, 0.82), 0.55) * (1.0 + uGlow * 1.6);
          gl_FragColor = vec4(c, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    this.points.frustumCulled = false; this.points.renderOrder = 5;
    scene.add(this.points);
    this._f = new THREE.Vector3();
  }

  emit(x, y, z, vx, vy, vz, spread, life, size) {
    const i = this.next; this.next = (i + 1) % this.n;
    const o = i * 3;
    this.pos[o] = x; this.pos[o + 1] = y + 0.1; this.pos[o + 2] = z;
    this.vel[o] = vx + (Math.random() - 0.5) * spread;
    this.vel[o + 1] = vy + Math.random() * spread * 0.6;
    this.vel[o + 2] = vz + (Math.random() - 0.5) * spread;
    this.life[i] = this.max[i] = life * (0.6 + Math.random() * 0.5);
    this.size[i] = size * (0.6 + Math.random() * 0.8);
  }

  burst(p, count, power) {
    for (let k = 0; k < count; k++) this.emit(p.x, p.y, p.z, 0, power * 0.45, 0, power, 1.0, 0.5 + power * 0.06);
  }

  puff(x, y, z) { // powder sliding off a bough
    for (let k = 0; k < 16; k++) this.emit(x, y - Math.random() * 3, z, 0, -1.5, 0, 1.6, 1.8, 0.9);
  }

  update(dt, camera) {
    const pos = this.pos, vel = this.vel, life = this.life, dat = this.dat;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) continue;
      const o = i * 3;
      life[i] -= dt;
      if (life[i] <= 0) { pos[o + 1] = -1e5; dat[i * 2 + 1] = 0; continue; }
      const t = life[i] / this.max[i];
      vel[o + 1] -= 6.5 * dt;
      const drag = 1 - 1.4 * dt;
      vel[o] *= drag; vel[o + 2] *= drag;
      pos[o] += vel[o] * dt; pos[o + 1] += vel[o + 1] * dt; pos[o + 2] += vel[o + 2] * dt;
      dat[i * 2] = this.size[i] * (1.9 - t);      // puffs grow as they hang
      dat[i * 2 + 1] = Math.min(1, t * 1.6) * 0.6;
    }
    this.aPos.needsUpdate = true; this.aDat.needsUpdate = true;
    camera.getWorldDirection(this._f);
    this.uni.uGlow.value = Math.max(0, this._f.dot(SUN_DIR));
    this.uni.uScale.value = innerHeight * Math.min(devicePixelRatio || 1, 2) * 0.9;
  }
}

// ---------------------------------------------------------------------------
// Flurries / diamond dust around the camera + wind streaks at speed.
// ---------------------------------------------------------------------------
export class Air {
  constructor(scene, n = 700) {
    const B = 46;
    const base = new Float32Array(n * 3);
    for (let i = 0; i < base.length; i++) base[i] = Math.random() * B;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(base, 3));
    this.uni = { uTime, uCam: { value: new THREE.Vector3() }, uScale: { value: 600 } };
    this.flakes = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.uni, transparent: true, depthWrite: false,
      vertexShader: `uniform float uTime; uniform vec3 uCam; uniform float uScale; varying float vA;
        void main() { vec3 p = position + vec3(uTime * 1.6, -uTime * 1.3, uTime * 0.7);
          p.x += sin(uTime * 0.7 + position.y) * 0.8;
          p = uCam + mod(p - uCam, ${B}.0) - ${B / 2}.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float tw = sin(uTime * 6.0 + position.x * 12.0);           // diamond-dust twinkle
          vA = (0.35 + 0.65 * smoothstep(0.75, 1.0, tw) * 3.0) * smoothstep(${B / 2}.0, ${B / 2 - 8}.0, -mv.z) * smoothstep(0.6, 2.5, -mv.z);
          gl_PointSize = min(9.0, 0.055 * uScale / max(0.5, -mv.z)); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA;
        void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.97, 0.92) * (0.9 + vA), smoothstep(1.0, 0.2, r) * min(1.0, vA) * 0.85);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` }));
    this.flakes.frustumCulled = false; this.flakes.renderOrder = 6;
    scene.add(this.flakes);

    const NL = 70, LB = 26;
    const lp = new Float32Array(NL * 6), le = new Float32Array(NL * 2);
    for (let i = 0; i < NL; i++) {
      const x = Math.random() * LB, y = Math.random() * LB, z = Math.random() * LB;
      lp.set([x, y, z, x, y, z], i * 6); le[i * 2 + 1] = 1;
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    lg.setAttribute('aEnd', new THREE.BufferAttribute(le, 1));
    this.lUni = { uCam: this.uni.uCam, uVel: { value: new THREE.Vector3() }, uAlpha: { value: 0 } };
    this.lines = new THREE.LineSegments(lg, new THREE.ShaderMaterial({
      uniforms: this.lUni, transparent: true, depthWrite: false,
      vertexShader: `attribute float aEnd; uniform vec3 uCam; uniform vec3 uVel; varying float vE;
        void main() { vec3 p = uCam + mod(position - uCam, ${LB}.0) - ${LB / 2}.0 - uVel * 0.085 * aEnd; vE = aEnd;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform float uAlpha; varying float vE; void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, uAlpha * (1.0 - vE)); }` }));
    this.lines.frustumCulled = false; this.lines.renderOrder = 6;
    scene.add(this.lines);
  }

  update(dt, camera, ph) {
    this.uni.uCam.value.copy(camera.position);
    this.uni.uScale.value = innerHeight * Math.min(devicePixelRatio || 1, 2) * 0.9;
    this.lUni.uVel.value.copy(ph.vel);
    const a = Math.min(0.55, Math.max(0, (ph.speed - 30) / 22)) + (ph.boosting ? 0.25 : 0);
    this.lUni.uAlpha.value += (a - this.lUni.uAlpha.value) * Math.min(1, dt * 5);
    this.lines.visible = this.lUni.uAlpha.value > 0.01;
  }
}

// ---------------------------------------------------------------------------
// Board track: a persistent trench ribbon pressed into the snow behind the board.
// ---------------------------------------------------------------------------
export class Trail {
  constructor(scene, n = 520) {
    this.n = n; this.head = 0;
    this.pos = new Float32Array(n * 18).fill(-1e5);
    this.attr = new THREE.BufferAttribute(this.pos, 3); this.attr.setUsage(THREE.DynamicDrawUsage);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', this.attr);
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(0.30, 0.40, 0.68), transparent: true,
      opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.has = false; this.l = new THREE.Vector3(); this.r = new THREE.Vector3(); this.last = new THREE.Vector3();
  }

  reset() { this.pos.fill(-1e5); this.attr.needsUpdate = true; this.has = false; }

  // Call every frame; lays a quad each ~0.45 m of grounded travel. Wider + deeper when carving.
  update(ph) {
    if (!ph.grounded) { this.has = false; return; }
    const p = ph.pos;
    if (this.has && p.distanceToSquared(this.last) < 0.2) return;
    const w = 0.13 + Math.abs(ph.steer) * 0.32;
    const rx = -Math.cos(ph.yaw) * w, rz = Math.sin(ph.yaw) * w, y = p.y + 0.05;
    const lx = p.x - rx, lz = p.z - rz, qx = p.x + rx, qz = p.z + rz;
    if (this.has && p.distanceToSquared(this.last) < 9) {
      const o = this.head * 18, a = this.pos, L = this.l, R = this.r;
      a[o] = L.x; a[o + 1] = L.y; a[o + 2] = L.z; a[o + 3] = R.x; a[o + 4] = R.y; a[o + 5] = R.z; a[o + 6] = lx; a[o + 7] = y; a[o + 8] = lz;
      a[o + 9] = R.x; a[o + 10] = R.y; a[o + 11] = R.z; a[o + 12] = qx; a[o + 13] = y; a[o + 14] = qz; a[o + 15] = lx; a[o + 16] = y; a[o + 17] = lz;
      this.head = (this.head + 1) % this.n;
      this.attr.needsUpdate = true;
    }
    this.l.set(lx, y, lz); this.r.set(qx, y, qz); this.last.copy(p); this.has = true;
  }
}

// ---------------------------------------------------------------------------
// Snow specks that hit the lens in heavy spray and melt away (DOM, pooled).
// ---------------------------------------------------------------------------
export class LensSpecks {
  constructor(n = 12) {
    this.els = []; this.i = 0;
    for (let k = 0; k < n; k++) {
      const el = document.createElement('div');
      el.className = 'speck';
      document.body.appendChild(el);
      this.els.push(el);
    }
  }
  splash(count) {
    for (let k = 0; k < count; k++) {
      const el = this.els[this.i]; this.i = (this.i + 1) % this.els.length;
      const size = 10 + Math.random() * 34;
      el.style.cssText = `left:${Math.random() * 100}%;top:${20 + Math.random() * 75}%;width:${size}px;height:${size * (0.7 + Math.random() * 0.6)}px`;
      el.classList.remove('go'); void el.offsetWidth; el.classList.add('go');
    }
  }
}
