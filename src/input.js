// Input: keyboard + touch folded into one state object the physics reads.
// (Gamepad arrives in Stage 3.)

const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  Space: 'jump', ShiftLeft: 'boost', ShiftRight: 'boost',
  KeyJ: 'g1', Digit1: 'g1', KeyK: 'g2', Digit2: 'g2', KeyL: 'g3', Digit3: 'g3',
  KeyU: 'g4', Digit4: 'g4', KeyI: 'g5', Digit5: 'g5', KeyO: 'g6', Digit6: 'g6', KeyE: 'ultra', KeyM: 'mute',
  KeyR: 'respawn', Enter: 'start',
};

export class Input {
  constructor(touchRoot) {
    this.k = { left: 0, right: 0, up: 0, down: 0, jump: 0, boost: 0, g1: 0, g2: 0, g3: 0, g4: 0, g5: 0, g6: 0, ultra: 0 };
    this.t = { x: 0, y: 0, jump: 0, boost: 0, g1: 0, g2: 0, g3: 0, g4: 0, g5: 0, g6: 0, ultra: 0 };
    this.ultra = false; this.onMute = null; this.onAny = null;
    this.steer = 0; this.flip = 0; this.jumpHeld = false; this.crouch = false;
    this.boost = false; this.grab = 0;
    this.onStart = null; this.onRespawn = null;
    this.usedTouch = false;

    addEventListener('keydown', (e) => {
      const a = KEYMAP[e.code];
      if (!a) return;
      e.preventDefault();
      if (e.repeat) return;
      if (a === 'start') { this.onStart && this.onStart(); return; }
      if (a === 'respawn') { this.onRespawn && this.onRespawn(); return; }
      if (a === 'mute') { this.onMute && this.onMute(); return; }
      this.onAny && this.onAny();
      this.k[a] = 1;
      if (a === 'jump' && this.onStart) this.onStart(true);
    });
    addEventListener('keyup', (e) => { const a = KEYMAP[e.code]; if (a && a in this.k) this.k[a] = 0; });
    addEventListener('blur', () => { for (const n in this.k) this.k[n] = 0; });
    if (touchRoot) this.bindTouch(touchRoot);
  }

  bindTouch(root) {
    const stick = root.querySelector('#stick'), knob = root.querySelector('#knob');
    const zone = root.querySelector('#steerZone');
    let id = null, ox = 0, oy = 0;
    const R = 56;
    zone.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      this.usedTouch = true;
      id = e.pointerId; ox = e.clientX; oy = e.clientY;
      try { zone.setPointerCapture(id); } catch (err) { /* synthetic pointer */ }
      stick.style.display = 'block';
      stick.style.left = ox + 'px'; stick.style.top = oy + 'px';
      knob.style.transform = 'translate(-50%,-50%)';
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = Math.max(-R, Math.min(R, e.clientX - ox)), dy = Math.max(-R, Math.min(R, e.clientY - oy));
      this.t.x = dx / R; this.t.y = -dy / R;
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null; this.t.x = 0; this.t.y = 0; stick.style.display = 'none';
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);

    for (const b of root.querySelectorAll('[data-act]')) {
      const act = b.dataset.act;
      const set = (v) => (e) => {
        e.preventDefault(); this.usedTouch = true;
        this.t[act] = v; b.classList.toggle('on', !!v);
      };
      b.addEventListener('pointerdown', (e) => {
        try { b.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
        set(1)(e);
      });
      b.addEventListener('pointerup', set(0));
      b.addEventListener('pointercancel', set(0));
    }
  }

  // Called once per frame before physics.
  update() {
    const k = this.k, t = this.t;
    const dz = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
    this.steer = Math.max(-1, Math.min(1, k.right - k.left + dz(t.x)));
    this.flip = Math.max(-1, Math.min(1, k.up - k.down + dz(t.y)));
    this.jumpHeld = !!(k.jump || t.jump);
    this.crouch = !!k.down;
    this.boost = !!(k.boost || t.boost);
    this.grab = (k.g1 || t.g1) ? 1 : (k.g2 || t.g2) ? 2 : (k.g3 || t.g3) ? 3 : (k.g4 || t.g4) ? 4 : (k.g5 || t.g5) ? 5 : (k.g6 || t.g6) ? 6 : 0;
    this.ultra = !!(k.ultra || t.ultra);
  }
}
