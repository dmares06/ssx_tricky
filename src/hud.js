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
      btn: $('startBtn'), pos: $('posV'), posSuf: $('posSuf'), gaps: $('gaps'), combo: $('combo'), ultra: $('ultraTag'),
      cards: $('riderCards'), mute: $('muteBtn'), prog: $('progress') };
    this.dots = [];
    this.c = { speed: -1, boost: -1, timer: -1, score: -1, prog: -1, live: '', fps: -1, full: false, pos: -1, gaps: '', combo: -1 };
  }

  update(ph, raceTime, progress, fps) {
    const e = this.el, c = this.c;
    const kmh = Math.round(ph.speed * 3.6);
    if (kmh !== c.speed) { c.speed = kmh; e.speed.textContent = kmh; }
    const b = Math.round(ph.boost * 100);
    if (b !== c.boost) { c.boost = b; e.boost.style.width = b + '%'; }
    const full = ph.boost >= 0.9;
    if (full !== c.full) { c.full = full; e.boostWrap.classList.toggle('full', full); }
    const t = Math.floor(raceTime * 10);
    if (t !== c.timer) { c.timer = t; e.timer.textContent = fmtTime(raceTime); }
    if (ph.score !== c.score) { c.score = ph.score; e.score.textContent = ph.score; }
    if (ph.combo !== c.combo) { c.combo = ph.combo; e.combo.textContent = ph.combo > 1 ? 'COMBO x' + ph.combo : ''; }
    if (full !== c.ultraShown) { c.ultraShown = full; e.ultra.style.display = full ? 'block' : 'none'; }
    const p = Math.round(progress * 200);
    if (p !== c.prog) { c.prog = p; e.dot.style.left = (p / 2) + '%'; }
    const live = ph.grounded || ph.crashT > 0 ? '' : ph.air.name;
    if (live !== c.live) { c.live = live; e.live.textContent = live; }
    const f = Math.round(fps);
    if (f !== c.fps) { c.fps = f; e.fps.textContent = f + ' FPS'; }
  }

  // Position, gaps to the riders ahead/behind, combo multiplier, rival dots on the progress bar.
  updateRace(race, rivals, track, state) {
    const e = this.el, c = this.c;
    if (race.pos !== c.pos) { c.pos = race.pos; e.pos.textContent = race.pos; e.posSuf.textContent = ['ST', 'ND', 'RD', 'TH', 'TH', 'TH'][race.pos - 1] + ' / 6'; }
    const g = (race.ahead ? '▲ ' + race.ahead.ai.name + ' +' + race.gapA.toFixed(1) + 's' : '▲ leading') + '\n' +
      (race.behind ? '▼ ' + race.behind.ai.name + ' -' + race.gapB.toFixed(1) + 's' : '▼ —');
    if (g !== c.gaps && state === 'race') { c.gaps = g; e.gaps.textContent = g; }
    while (this.dots.length < rivals.length) {
      const d = document.createElement('div'); d.className = 'rdot';
      d.style.background = rivals[this.dots.length].ai.def.look.jacket;
      e.prog.insertBefore(d, e.prog.firstChild); this.dots.push({ d, p: -1 });
    }
    for (let i = 0; i < rivals.length; i++) {
      const p = Math.round(Math.max(0, Math.min(1, (rivals[i].ai.ph.loc.s - track.startS) / (track.finishS - track.startS))) * 200);
      if (p !== this.dots[i].p) { this.dots[i].p = p; this.dots[i].d.style.left = (p / 2) + '%'; }
    }
  }

  // Rider select cards (name, role, stat bars, signature trick).
  showRiders(riders, sel, onPick) {
    const el = this.el.cards;
    if (onPick) this.onPick = onPick;
    el.innerHTML = '';
    riders.forEach((r, i) => {
      const b = document.createElement('button');
      b.className = 'rcard' + (i === sel ? ' sel' : '');
      b.style.setProperty('--c', r.look.jacket);
      const bar = (n, v) => '<i>' + n + '</i><span><em style="width:' + v * 20 + '%"></em></span>';
      b.innerHTML = '<b>' + r.name + '</b><small>' + r.tag + ' · ' + r.ultra.name + '</small>' +
        bar('SPD', r.stats.speed) + bar('AIR', r.stats.air) + bar('TRK', r.stats.tricks) + bar('STB', r.stats.stability);
      b.addEventListener('click', (ev) => { ev.stopPropagation(); this.onPick && this.onPick(i); });
      el.appendChild(b);
    });
    el.style.display = 'flex';
  }
  onMute(fn) { this.el.mute.addEventListener('click', fn); }
  setMuted(m) { this.el.mute.textContent = m ? 'SOUND OFF' : 'SOUND ON'; }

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
  hideOverlay() { this.el.overlay.style.display = 'none'; this.el.cards.style.display = 'none'; }
}
