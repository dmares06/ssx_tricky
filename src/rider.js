// Procedural human rider. No external models: capsules/spheres built in code,
// legs and arms solved with two-bone IK so knees really bend, boots stay locked
// in the bindings and hands actually reach the board in grabs.
// Local axes: +Z = board nose (travel direction), +Y = up, -X = toe side (chest).
import * as THREE from './three.js';

const THIGH = 0.42, SHIN = 0.42, UARM = 0.29, FARM = 0.27;

// Pose channels. hf/hb = hand targets: 'f' free offset from the shoulder, 'b' a point on the board.
const POSES = {
  ride:   { hipY: 0.74, lowX: 0, lowZ: 0, torX: 0, torZ: 0.3, hf: ['f', -0.16, -0.4, 0.2], hb: ['f', -0.16, -0.4, -0.2] },
  crouch: { hipY: 0.5, lowX: 0, lowZ: 0, torX: 0, torZ: 0.72, hf: ['f', -0.3, -0.3, 0.12], hb: ['f', -0.3, -0.3, -0.12] },
  air:    { hipY: 0.6, lowX: 0, lowZ: 0.12, torX: 0, torZ: 0.3, hf: ['f', -0.05, 0.08, 0.5], hb: ['f', -0.05, 0.08, -0.5] },
  // Nose Grab: nose pulled up to the front hand, back arm thrown high.
  grab1:  { hipY: 0.5, lowX: -0.7, lowZ: 0, torX: 0.5, torZ: 0.35, hf: ['b', 0, 0.05, 0.7], hb: ['f', 0.1, 0.34, -0.4] },
  // Tail Grab: mirror image.
  grab2:  { hipY: 0.5, lowX: 0.7, lowZ: 0, torX: -0.5, torZ: 0.35, hf: ['f', 0.1, 0.34, 0.4], hb: ['b', 0, 0.05, -0.7] },
  // Method: board kicked up behind, back arched, front hand on the heel edge.
  grab3:  { hipY: 0.5, lowX: 0.12, lowZ: 1.0, torX: 0.1, torZ: -0.62, hf: ['b', 0.16, 0.04, 0.1], hb: ['f', -0.15, 0.4, -0.35] },
  crash:  { hipY: 0.55, lowX: 0.5, lowZ: 0.5, torX: 0.4, torZ: 0.9, hf: ['f', 0, 0.3, 0.5], hb: ['f', 0, 0.3, -0.5] },
};

function fabric(dark) { // woven noise + stitched seams, generated on a canvas
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const v = 205 + ((x ^ y) & 1) * 14 + Math.random() * 34;
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 1, 1);
  }
  g.strokeStyle = dark; g.lineWidth = 1.5;
  for (const x of [8, 40]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
  g.beginPath(); g.moveTo(0, 30); g.lineTo(64, 30); g.stroke();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2);
  return t;
}

function boardGeometry() {
  const L = 0.79, W = 0.148, sh = new THREE.Shape();
  sh.moveTo(-W, -L + W);
  sh.lineTo(-W, L - W); sh.absarc(0, L - W, W, Math.PI, 0, true);
  sh.lineTo(W, -L + W); sh.absarc(0, -L + W, W, 0, Math.PI, true);
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.022, bevelEnabled: false, curveSegments: 10, steps: 1 });
  g.rotateX(-Math.PI / 2); // length along Z, thickness up
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { // upturned nose + tail
    const t = Math.max(0, Math.abs(p.getZ(i)) - 0.56);
    p.setY(i, p.getY(i) + t * t * 2.6);
  }
  g.computeVertexNormals();
  return g;
}

function topSheet(c1, c2) { // board graphic
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 256;
  const g = cv.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, c1); gr.addColorStop(1, c2);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  g.fillStyle = 'rgba(255,255,255,.9)';
  for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(0, 60 + k * 34); g.lineTo(64, 30 + k * 34); g.lineTo(64, 42 + k * 34); g.lineTo(0, 72 + k * 34); g.fill(); }
  g.fillStyle = '#10141c'; g.font = '900 20px Arial Black, Arial'; g.save(); g.translate(40, 128); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.fillText('FROSTLINE', 0, 0); g.restore();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / 0.296, 1 / 1.58); t.offset.set(0.5, 0.5);
  return t;
}

const Y = new THREE.Vector3(0, 1, 0);

export class RiderRig {
  constructor(colors = { jacket: 0xd8401f, pants: 0x25303f, board1: '#ffcf2e', board2: '#ff5a1f', skin: 0xe2b08a, helmet: 0xf2f2f2 }) {
    this.root = new THREE.Group();
    this.root.scale.setScalar(1.12);
    this.lean = new THREE.Group();
    this.root.add(this.lean);
    const std = (o) => new THREE.MeshStandardMaterial(o);
    this.matJacket = std({ color: colors.jacket, map: fabric('#5a1808'), roughness: 0.85 });
    this.matPants = std({ color: colors.pants, map: fabric('#0b0f16'), roughness: 0.9 });
    this.cJacket = new THREE.Color(colors.jacket); this.cPants = new THREE.Color(colors.pants); this.cSnow = new THREE.Color(0xf4f6fb);
    const matDark = std({ color: 0x14171d, roughness: 0.6 });
    const matSkin = std({ color: colors.skin, roughness: 0.7 });
    const add = (parent, geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; parent.add(m); return m; };

    // --- lower body: board + boots pivot at the hips (so tweaks tuck the knees) ---
    this.lower = new THREE.Group();
    this.lean.add(this.lower);
    this.boardG = new THREE.Group();
    this.lower.add(this.boardG);
    add(this.boardG, boardGeometry(), [
      std({ map: topSheet(colors.board1, colors.board2), roughness: 0.35, metalness: 0.1 }),
      std({ color: 0xcfd6e0, roughness: 0.25, metalness: 0.9 })]); // steel edges
    for (const z of [0.27, -0.27]) {
      const bind = add(this.boardG, new THREE.BoxGeometry(0.3, 0.035, 0.17), matDark); bind.position.set(0, 0.04, z);
      const strap = add(this.boardG, new THREE.BoxGeometry(0.2, 0.05, 0.19), matDark); strap.position.set(-0.03, 0.15, z);
      const boot = add(this.boardG, new THREE.CapsuleGeometry(0.075, 0.15, 3, 8).rotateZ(Math.PI / 2), matDark); boot.position.set(-0.03, 0.12, z);
      const cuff = add(this.boardG, new THREE.CylinderGeometry(0.075, 0.085, 0.16, 8), matDark); cuff.position.set(0.05, 0.2, z);
    }
    const limb = (r, len, mat) => { const m = add(this.lean, new THREE.CapsuleGeometry(r, len - r * 2, 3, 8), mat); m.userData.len = len; return m; };
    this.thighF = limb(0.095, THIGH, this.matPants); this.thighB = limb(0.095, THIGH, this.matPants);
    this.shinF = limb(0.08, SHIN, this.matPants); this.shinB = limb(0.08, SHIN, this.matPants);
    this.pelvis = add(this.lean, new THREE.SphereGeometry(0.17, 10, 8).scale(0.9, 0.75, 1.15), this.matPants);

    // --- upper body ---
    this.torso = new THREE.Group();
    this.lean.add(this.torso);
    const chest = add(this.torso, new THREE.CapsuleGeometry(0.19, 0.24, 4, 10).scale(0.92, 1, 1.2), this.matJacket); chest.position.y = 0.3;
    this.hem = add(this.torso, new THREE.CylinderGeometry(0.19, 0.235, 0.16, 10, 1, true).scale(0.92, 1, 1.2), this.matJacket); this.hem.position.y = 0.05;
    const collar = add(this.torso, new THREE.CylinderGeometry(0.085, 0.12, 0.09, 8), this.matJacket); collar.position.y = 0.55;
    for (const z of [0.21, -0.21]) { const sh = add(this.torso, new THREE.SphereGeometry(0.095, 8, 6), this.matJacket); sh.position.set(0, 0.47, z); }
    this.head = new THREE.Group(); this.head.position.set(-0.02, 0.69, 0.02);
    this.torso.add(this.head);
    add(this.head, new THREE.SphereGeometry(0.105, 12, 10), matSkin);
    const helmet = add(this.head, new THREE.SphereGeometry(0.128, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), std({ color: colors.helmet, roughness: 0.25, metalness: 0.1 }));
    helmet.position.y = 0.012;
    const strap = add(this.head, new THREE.CylinderGeometry(0.118, 0.118, 0.045, 14, 1, true), matDark); strap.position.y = 0.02;
    const lens = add(this.head, new THREE.SphereGeometry(0.1, 12, 6, -0.75, 1.5, 1.15, 0.55), std({ color: 0xff9a2e, roughness: 0.08, metalness: 1.0,
      emissive: new THREE.Color(0.5, 0.2, 0.03) })); // mirrored goggle lens
    lens.rotation.y = Math.PI / 2; lens.position.set(0, 0.0, 0.02); lens.scale.setScalar(1.12);
    this.uarmF = limb(0.07, UARM, this.matJacket); this.uarmB = limb(0.07, UARM, this.matJacket);
    this.farmF = limb(0.06, FARM, this.matJacket); this.farmB = limb(0.06, FARM, this.matJacket);
    this.gloveF = add(this.lean, new THREE.SphereGeometry(0.068, 8, 6), matDark);
    this.gloveB = add(this.lean, new THREE.SphereGeometry(0.068, 8, 6), matDark);

    // Soft contact blob: real shadows are long at golden hour, this marks the spot under you.
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.8, 14),
      new THREE.MeshBasicMaterial({ color: 0x10203a, transparent: true, opacity: 0.2, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.renderOrder = 2;

    this.p = { hipY: 0.74, lowX: 0, lowZ: 0, torX: 0, torZ: 0.3 };
    this.handF = new THREE.Vector3(-0.16, 0.8, 0.4); this.handB = new THREE.Vector3(-0.16, 0.8, -0.4);
    this.comp = 0; this.dust = 0; this.tumble = 0; this.time = 0;
    this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._m = new THREE.Matrix4();
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._z = new THREE.Vector3(); this._e = new THREE.Euler();
    this._a = new THREE.Vector3(); this._b = new THREE.Vector3(); this._j = new THREE.Vector3(); this._t = new THREE.Vector3();
    this._d = new THREE.Vector3(); this._pole = new THREE.Vector3();
  }

  onLand(impact) { this.comp = Math.min(0.26, impact * 0.013); }   // knees soak up the hit
  onCrash() { this.dust = 1; }                                      // snow sticks to the outerwear

  seg(mesh, a, b) { // stretch a limb capsule between two points
    this._d.subVectors(b, a);
    const len = Math.max(0.02, this._d.length());
    mesh.position.addVectors(a, b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(Y, this._d.divideScalar(len));
    mesh.scale.y = len / mesh.userData.len;
  }

  // Two-bone IK from a to target; writes the middle joint to this._j and the reached end to this._t.
  ik(a, target, l1, l2, pole) {
    const dir = this._d.subVectors(target, a);
    const dist = dir.length() || 1e-4;
    dir.divideScalar(dist);
    const d = Math.min(Math.max(dist, 0.08), l1 + l2 - 0.002);
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    this._pole.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (this._pole.lengthSq() < 1e-6) this._pole.set(1, 0, 0);
    this._pole.normalize();
    this._j.copy(a).addScaledVector(dir, x).addScaledVector(this._pole, h);
    this._t.copy(a).addScaledVector(dir, d);
  }

  update(dt, ph, groundY) {
    this.time += dt;
    const k = 1 - Math.exp(-13 * dt), p = this.p;
    let pose = POSES.ride;
    if (ph.crashT > 0) pose = POSES.crash;
    else if (!ph.grounded) pose = ph.air.grab ? POSES['grab' + ph.air.grab] : POSES.air;
    else if (ph.crouching) pose = POSES.crouch;
    this.comp *= Math.exp(-7 * dt);
    p.hipY += (pose.hipY - this.comp - p.hipY) * k; p.lowX += (pose.lowX - p.lowX) * k; p.lowZ += (pose.lowZ - p.lowZ) * k;
    p.torX += (pose.torX - p.torX) * k; p.torZ += (pose.torZ + this.comp * 1.2 - p.torZ) * k;

    // --- skeleton, all in `lean` space ---
    this.lower.position.set(0, p.hipY, 0); this.lower.rotation.set(p.lowX, 0, p.lowZ);
    this.boardG.position.y = -p.hipY;
    this.lower.updateMatrix();
    this.pelvis.position.set(0, p.hipY, 0);
    this.torso.position.set(0, p.hipY + 0.02, 0);
    this.torso.rotation.set(p.torX, ph.grounded ? -ph.steer * 0.35 : 0, p.torZ); // shoulders counter-rotate in carves
    this.torso.updateMatrix();
    this.hem.rotation.x = Math.sin(this.time * 23) * 0.05 * Math.min(1, ph.speed / 30); // jacket hem flutters with speed

    const flail = ph.crashT > 0 ? 1 : 0;
    for (let i = 0; i < 2; i++) {
      const front = i === 0, zs = front ? 1 : -1;
      // leg: hip joint -> ankle (boot is fixed to the board)
      this._a.set(0, p.hipY - 0.03, 0.1 * zs);
      this._b.set(0.02, -p.hipY + 0.24, 0.27 * zs).applyMatrix4(this.lower.matrix);
      this.ik(this._a, this._b, THIGH, SHIN, this._x.set(-1, 0.15, 0.3 * zs));
      this.seg(front ? this.thighF : this.thighB, this._a, this._j);
      this.seg(front ? this.shinF : this.shinB, this._j, this._t);
      // arm: shoulder -> hand target
      const hs = front ? pose.hf : pose.hb, hand = front ? this.handF : this.handB;
      this._a.set(0, 0.47, 0.21 * zs).applyMatrix4(this.torso.matrix);
      if (hs[0] === 'b') this._b.set(hs[1], -p.hipY + hs[2], hs[3]).applyMatrix4(this.lower.matrix);
      else {
        this._b.set(this._a.x + hs[1], this._a.y + hs[2], this._a.z + hs[3]);
        if (flail) this._b.y += Math.sin(this.time * 17 + i * 2) * 0.3, this._b.x += Math.cos(this.time * 13 + i) * 0.3;
      }
      hand.lerp(this._b, k);
      this.ik(this._a, hand, UARM, FARM, this._x.set(0.5, -1, -0.2 * zs));
      this.seg(front ? this.uarmF : this.uarmB, this._a, this._j);
      this.seg(front ? this.farmF : this.farmB, this._j, this._t);
      (front ? this.gloveF : this.gloveB).position.copy(this._t);
    }
    this.head.rotation.set(-p.torX * 0.6, 0, -p.torZ * 0.55); // keep the eyes level, looking down the hill

    // snow dusting after a crash slowly shakes off
    if (ph.crashT > 0) this.dust = 1;
    if (this.dust > 0.001) {
      this.dust = Math.max(0, this.dust - dt * 0.07);
      this.matJacket.color.copy(this.cJacket).lerp(this.cSnow, this.dust * 0.6);
      this.matPants.color.copy(this.cPants).lerp(this.cSnow, this.dust * 0.7);
    }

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
    if (ph.crashT > 0) { // rag-doll tumble that settles into a slide
      this.tumble += dt * (2 + ph.speed * 0.55);
      q.multiply(this._q2.setFromEuler(this._e.set(this.tumble, this.tumble * 0.6, Math.sin(this.tumble) * 0.8)));
      this.root.quaternion.copy(q);
    } else {
      this.tumble = 0;
      this.root.quaternion.slerp(q, ph.grounded ? 1 - Math.exp(-18 * dt) : 1);
    }
    this.root.position.copy(ph.pos);
    if (ph.crashT > 0) this.root.position.y += 0.45;

    let lean = ph.grounded ? ph.steer * 0.52 : 0;
    if (ph.wobble > 0) lean += Math.sin(ph.wobble * 30) * 0.35 * ph.wobble;
    this.lean.rotation.z += (lean - this.lean.rotation.z) * k;

    this.shadow.position.set(ph.pos.x, groundY + 0.07, ph.pos.z);
    const hgt = Math.max(0, ph.pos.y - groundY), sc = 1 + hgt * 0.07;
    this.shadow.scale.set(sc, sc, sc);
    this.shadow.material.opacity = Math.max(0.07, 0.22 - hgt * 0.008);
  }
}
