// DOM HUD. Values are cached so the DOM is only touched when something changes.
const $ = (id) => document.getElementById(id);

export function fmtTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

export class Hud {
  constructor() {
    this.el = { speed: $('speedV'), boost: $('boostBar'), boostWrap: $('boostWrap'), timer: $('timerV'),
      score: $('scoreV'), dot: $('progDot'), live: $('live'), pop: $('pop'), big: $('big'), fps: $('fps'),
      overlay: $('overlay'), ovTitle: $('ovTitle'), ovSub: $('ovSub'), ovStats: $('ovStats'), ovHelp: $('ovHelp'),
      btn: $('startBtn') };
    this.c = { speed: -1, boost: -1, timer: -1, score: -1, prog: -1, live: '', fps: -1, full: false };
  }

  update(ph, raceTime, progress, fps) {
    const e = this.el, c = this.c;
    const kmh = Math.round(ph.speed * 3.6);
    if (kmh !== c.speed) { c.speed = kmh; e.speed.textContent = kmh; }
    const b = Math.round(ph.boost * 100);
    if (b !== c.boost) { c.boost = b; e.boost.style.width = b + '%'; }
    const full = ph.boost >= 0.999;
    if (full !== c.full) { c.full = full; e.boostWrap.classList.toggle('full', full); }
    const t = Math.floor(raceTime * 10);
    if (t !== c.timer) { c.timer = t; e.timer.textContent = fmtTime(raceTime); }
    if (ph.score !== c.score) { c.score = ph.score; e.score.textContent = ph.score; }
    const p = Math.round(progress * 200);
    if (p !== c.prog) { c.prog = p; e.dot.style.left = (p / 2) + '%'; }
    const live = ph.grounded || ph.crashT > 0 ? '' : ph.air.name;
    if (live !== c.live) { c.live = live; e.live.textContent = live; }
    const f = Math.round(fps);
    if (f !== c.fps) { c.fps = f; e.fps.textContent = f + ' FPS'; }
  }

  pop(title, sub, cls) {
    const e = this.el.pop;
    e.className = 'hud';
    e.innerHTML = '<b></b><span></span>';
    e.firstChild.textContent = title;
    e.lastChild.textContent = sub || '';
    void e.offsetWidth; // restart the animation
    e.className = 'hud show ' + (cls || '');
  }

  big(text) {
    this.el.big.style.display = text ? 'block' : 'none';
    this.el.big.textContent = text || '';
  }

  showOverlay(title, sub, stats, help, btn) {
    const e = this.el;
    e.ovTitle.textContent = title; e.ovSub.textContent = sub;
    e.ovStats.innerHTML = stats || ''; e.ovHelp.innerHTML = help || '';
    e.btn.textContent = btn;
    e.overlay.style.display = 'flex';
  }
  hideOverlay() { this.el.overlay.style.display = 'none'; }
}
