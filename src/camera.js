// Chase camera: behind and above, lags in carves, pulls back and looks at the
// landing in the air, FOV kicks with speed and boost, never dips into the snow.
import * as THREE from './three.js';

export const CAM = {
  dist: 4.6, height: 2.1,
  distPerSpeed: 0.03,     // extra distance per m/s
  airDist: -0.7, airHeight: -0.55, // big air: camera drops lower and closer
  lookAhead: 7,           // m ahead of the rider the camera aims at
  airLookDown: 1.2,        // m the aim point drops in the air (landing bias)
  yawLag: 4.5,            // 1/s; lower = more swing in carves
  fovBase: 60, fovPerSpeed: 0.32, fovBoost: 10, fovMax: 96,
  minGround: 1.6,         // m the camera keeps above the snow
};

const wrapPi = (a) => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };

export class ChaseCamera {
  constructor(camera, track) {
    this.cam = camera; this.track = track;
    this.loc = track.newLoc();
    this.yaw = 0; this.air = 0; this.shakeAmt = 0; this.fov = CAM.fovBase;
    this.look = new THREE.Vector3(); this.want = new THREE.Vector3();
    this.shakeScale = 1;
  }

  snap(ph) {
    this.yaw = ph.heading; this.air = 0; this.loc.i = ph.loc.i;
    this.update(1, ph);
  }

  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }

  update(dt, ph) {
    const k = (r) => 1 - Math.exp(-r * dt);
    this.yaw += wrapPi(ph.heading - this.yaw) * k(CAM.yawLag);
    this.air += ((ph.grounded ? 0 : 1) - this.air) * k(ph.grounded ? 5 : 2.5);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const dist = CAM.dist + ph.speed * CAM.distPerSpeed + this.air * CAM.airDist;
    const p = ph.pos;

    this.want.set(p.x - fx * dist, p.y + CAM.height + this.air * CAM.airHeight, p.z - fz * dist);
    this.loc.i = ph.loc.i;
    const g = this.track.heightAt(this.want.x, this.want.z, this.loc) + CAM.minGround;
    if (this.want.y < g) this.want.y = g;
    this.cam.position.lerp(this.want, k(14));
    if (this.cam.position.y < g) this.cam.position.y = g;

    this.want.set(p.x + fx * CAM.lookAhead, p.y + 1.1 - this.air * CAM.airLookDown, p.z + fz * CAM.lookAhead);
    this.look.lerp(this.want, k(12));

    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt * this.shakeScale;
      this.cam.position.x += (Math.random() - 0.5) * s;
      this.cam.position.y += (Math.random() - 0.5) * s;
      this.shakeAmt *= Math.exp(-7 * dt);
    }
    this.cam.lookAt(this.look);

    const fov = Math.min(CAM.fovMax, CAM.fovBase + ph.speed * CAM.fovPerSpeed + (ph.boosting ? CAM.fovBoost : 0));
    this.fov += (fov - this.fov) * k(4);
    if (Math.abs(this.cam.fov - this.fov) > 0.05) { this.cam.fov = this.fov; this.cam.updateProjectionMatrix(); }
  }
}
