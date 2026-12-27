// Pooled snow spray. One Points object, fixed buffers, no per-frame allocation.
import * as THREE from './three.js';

export class Spray {
  constructor(scene, n = 360) {
    this.n = n; this.next = 0;
    this.pos = new Float32Array(n * 3).fill(-1e5);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.geo = new THREE.BufferGeometry();
    this.attr = new THREE.BufferAttribute(this.pos, 3);
    this.attr.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.attr);
    // Soft round sprite, generated on a canvas (no image files).
    const cv = document.createElement('canvas'); cv.width = cv.height = 32;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(16, 16, 2, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    this.points = new THREE.Points(this.geo, new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(cv), color: 0xffffff, size: 0.5, transparent: true, opacity: 0.85,
      depthWrite: false }));
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(p, vx, vy, vz, spread, life) {
    const i = this.next; this.next = (i + 1) % this.n;
    const o = i * 3;
    this.pos[o] = p.x; this.pos[o + 1] = p.y + 0.1; this.pos[o + 2] = p.z;
    this.vel[o] = vx + (Math.random() - 0.5) * spread;
    this.vel[o + 1] = vy + Math.random() * spread * 0.6;
    this.vel[o + 2] = vz + (Math.random() - 0.5) * spread;
    this.life[i] = life * (0.6 + Math.random() * 0.4);
  }

  burst(p, count, power) {
    for (let k = 0; k < count; k++) this.emit(p, 0, power * 0.5, 0, power, 0.8);
  }

  update(dt) {
    const pos = this.pos, vel = this.vel, life = this.life;
    for (let i = 0; i < this.n; i++) {
      if (life[i] <= 0) continue;
      const o = i * 3;
      life[i] -= dt;
      if (life[i] <= 0) { pos[o + 1] = -1e5; continue; }
      vel[o + 1] -= 9 * dt;
      pos[o] += vel[o] * dt; pos[o + 1] += vel[o + 1] * dt; pos[o + 2] += vel[o + 2] * dt;
    }
    this.attr.needsUpdate = true;
  }
}
