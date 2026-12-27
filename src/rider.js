// Procedural low-poly rider rig. No external models: boxes posed in code.
// Local axes: +Z = board nose (travel direction), +Y = up, -X = rider's right.
import * as THREE from './three.js';

// Pose channels: hipY, legs tuck (lowerX/lowerZ = board tweak), torso bend,
// arm swing [front x, front z, back x, back z].
const POSES = {
  ride:   { hipY: 0.62, lowX: 0, lowZ: 0, torX: 0, torZ: 0.15, fa: [-0.9, 0.5], ba: [0.9, 0.5] },
  crouch: { hipY: 0.38, lowX: 0, lowZ: 0, torX: 0, torZ: 0.75, fa: [-0.5, 0.3], ba: [0.5, 0.3] },
  air:    { hipY: 0.5, lowX: 0, lowZ: 0.15, torX: 0, torZ: 0.25, fa: [-1.3, 1.1], ba: [1.3, 1.1] },
  // Nose Grab: nose pulled up, front hand on the nose, back arm thrown out.
  grab1:  { hipY: 0.4, lowX: -0.75, lowZ: 0, torX: 0.55, torZ: 0.3, fa: [-0.55, 0.0], ba: [1.9, 1.3] },
  // Tail Grab: tail pulled up, back hand on the tail.
  grab2:  { hipY: 0.4, lowX: 0.75, lowZ: 0, torX: -0.55, torZ: 0.3, fa: [-1.9, 1.3], ba: [0.55, 0.0] },
  // Method: board kicked out to the heel side, back arched, front hand on the heel edge.
  grab3:  { hipY: 0.42, lowX: 0.15, lowZ: -1.05, torX: 0, torZ: -0.45, fa: [-0.2, -0.9], ba: [1.4, 1.7] },
  crash:  { hipY: 0.45, lowX: 0.6, lowZ: 0.5, torX: 0.4, torZ: 0.9, fa: [-2.4, 1.5], ba: [2.0, 0.4] },
};

const box = (w, h, d, color) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
  new THREE.MeshLambertMaterial({ color, flatShading: true }));

export class RiderRig {
  constructor(colors = { jacket: 0xe8452c, pants: 0x2b2f3a, board: 0xf2c230, skin: 0xe9b58c }) {
    this.root = new THREE.Group();
    this.root.scale.setScalar(1.3); // arcade-sized so the rider reads at speed
    this.lean = new THREE.Group();    // carve lean / wobble
    this.root.add(this.lean);

    // Lower body pivots at the hips so board tweaks look like tucked knees.
    this.lower = new THREE.Group();
    this.lean.add(this.lower);
    this.board = box(0.3, 0.05, 1.55, colors.board);
    this.lower.add(this.board);
    this.legF = box(0.16, 1, 0.18, colors.pants);
    this.legB = box(0.16, 1, 0.18, colors.pants);
    this.lower.add(this.legF, this.legB);

    this.torso = new THREE.Group();
    this.lean.add(this.torso);
    const chest = box(0.3, 0.52, 0.44, colors.jacket);
    chest.position.y = 0.3;
    const head = box(0.24, 0.24, 0.24, colors.skin);
    head.position.set(0, 0.72, 0.03);
    const helmet = box(0.27, 0.12, 0.27, colors.pants);
    helmet.position.set(0, 0.84, 0.03);
    this.torso.add(chest, head, helmet);

    const arm = (z) => {
      const g = new THREE.Group();
      g.position.set(0, 0.5, z);
      const m = box(0.12, 0.52, 0.12, colors.jacket);
      m.position.y = -0.26;
      const hand = box(0.13, 0.12, 0.13, colors.pants);
      hand.position.y = -0.56;
      g.add(m, hand);
      this.torso.add(g);
      return g;
    };
    this.armF = arm(0.26);
    this.armB = arm(-0.26);

    // Blob shadow so you can read your height above the snow.
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 12),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2;

    this.p = { hipY: 0.62, lowX: 0, lowZ: 0, torX: 0, torZ: 0.15, fa0: -0.9, fa1: 0.5, ba0: 0.9, ba1: 0.5 };
    this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion();
    this._m = new THREE.Matrix4();
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3();
    this._e = new THREE.Euler();
    this.tumble = 0;
    this.applyPose();
  }

  applyPose() {
    const p = this.p;
    this.lower.position.y = p.hipY;
    this.lower.rotation.set(p.lowX, 0, p.lowZ);
    const legLen = p.hipY - 0.05;
    this.board.position.y = -p.hipY + 0.025;
    this.legF.scale.y = legLen; this.legF.position.set(0, -legLen / 2, 0.3);
    this.legB.scale.y = legLen; this.legB.position.set(0, -legLen / 2, -0.3);
    this.torso.position.y = p.hipY;
    this.torso.rotation.set(p.torX, 0, p.torZ);
    this.armF.rotation.set(p.fa0, 0, p.fa1);
    this.armB.rotation.set(p.ba0, 0, p.ba1);
  }

  // ph = RiderPhysics. groundY = snow height under the rider (for the shadow).
  update(dt, ph, groundY) {
    const k = 1 - Math.exp(-14 * dt);
    let pose = POSES.ride;
    if (ph.crashT > 0) pose = POSES.crash;
    else if (!ph.grounded) pose = ph.air.grab ? POSES['grab' + ph.air.grab] : POSES.air;
    else if (ph.crouching) pose = POSES.crouch;
    const p = this.p;
    p.hipY += (pose.hipY - p.hipY) * k; p.lowX += (pose.lowX - p.lowX) * k; p.lowZ += (pose.lowZ - p.lowZ) * k;
    p.torX += (pose.torX - p.torX) * k; p.torZ += (pose.torZ - p.torZ) * k;
    p.fa0 += (pose.fa[0] - p.fa0) * k; p.fa1 += (pose.fa[1] - p.fa1) * k;
    p.ba0 += (pose.ba[0] - p.ba0) * k; p.ba1 += (pose.ba[1] - p.ba1) * k;
    this.applyPose();

    // --- orientation ---
    const q = this._q;
    if (ph.grounded) {
      this._y.copy(ph.normal);
      this._z.copy(ph.fwd).addScaledVector(this._y, -ph.fwd.dot(this._y)).normalize();
      this._x.crossVectors(this._y, this._z);
      q.setFromRotationMatrix(this._m.makeBasis(this._x, this._y, this._z));
    } else {
      const D2R = Math.PI / 180;
      q.setFromEuler(this._e.set(0, ph.air.heading, 0));
      q.multiply(this._q2.setFromEuler(this._e.set(ph.air.flip * D2R, 0, 0)));
      q.multiply(this._q2.setFromEuler(this._e.set(0, ph.air.spin * D2R, 0)));
    }
    if (ph.crashT > 0) { // ragdoll-ish tumble
      this.tumble += dt * (4 + ph.speed * 0.5);
      q.multiply(this._q2.setFromEuler(this._e.set(this.tumble, this.tumble * 0.6, Math.sin(this.tumble) * 0.8)));
      this.root.quaternion.copy(q);
    } else {
      this.tumble = 0;
      this.root.quaternion.slerp(q, ph.grounded ? 1 - Math.exp(-18 * dt) : 1);
    }
    this.root.position.copy(ph.pos);
    if (ph.crashT > 0) this.root.position.y += 0.5;

    // Carve lean (into the turn) + sketchy-landing wobble.
    let lean = ph.grounded ? ph.steer * 0.5 : 0;
    if (ph.wobble > 0) lean += Math.sin(ph.wobble * 30) * 0.35 * ph.wobble;
    this.lean.rotation.z += (lean - this.lean.rotation.z) * k;
    this.torso.rotation.y = -ph.steer * 0.3; // slight counter-rotation

    this.shadow.position.set(ph.pos.x, groundY + 0.06, ph.pos.z);
    const hgt = Math.max(0, ph.pos.y - groundY);
    const sc = 1 + hgt * 0.06;
    this.shadow.scale.set(sc, sc, sc);
    this.shadow.material.opacity = Math.max(0.12, 0.38 - hgt * 0.012);
  }
}
