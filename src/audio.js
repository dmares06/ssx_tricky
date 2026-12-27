// All audio is synthesised with Tone.js (no audio files). Starts only after
// the first user interaction. If Tone is unavailable the game runs silently.
const T = () => window.Tone;
const SCALE = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'D6', 'E6', 'G6', 'A6', 'C7'];

export class GameAudio {
  constructor() { this.ready = false; this.muted = false; this.spins = 0; this.intense = 0; this.last = {}; }

  async start() {
    const Tone = T();
    if (this.ready || !Tone) return;
    try { await Tone.start(); } catch (e) { return; }
    if (this.ready) return;
    this.ready = true;
    const out = this.out = new Tone.Gain(0.8).toDestination();
    const sfx = this.sfx = new Tone.Gain(0.9).connect(out);
    const mus = this.mus = new Tone.Gain(0.5).connect(out);
    // --- continuous layers ---
    const loop = (type, filterType, freq, q) => {
      const g = new Tone.Gain(0).connect(sfx), f = new Tone.Filter(freq, filterType).connect(g);
      f.Q.value = q || 1; new Tone.Noise(type).connect(f).start();
      return { g, f };
    };
    this.wind = loop('pink', 'bandpass', 500, 0.7);      // wind: louder + brighter with speed
    this.carve = loop('white', 'highpass', 2800);         // edge scrape in carves
    this.roar = loop('brown', 'lowpass', 420);            // boost roar
    // --- one-shots ---
    this.whoosh = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.02, decay: 0.3, sustain: 0 } });
    this.whooshF = new Tone.Filter(900, 'bandpass').connect(sfx); this.whoosh.connect(this.whooshF);
    this.thud = new Tone.MembraneSynth({ pitchDecay: 0.06, octaves: 5, envelope: { attack: 0.001, decay: 0.35, sustain: 0 } }).connect(sfx);
    this.puff = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.005, decay: 0.45, sustain: 0 } }).connect(sfx);
    this.chime = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'triangle' }, envelope: { attack: 0.005, decay: 0.25, sustain: 0, release: 0.2 } }).connect(sfx);
    this.chime.volume.value = -8;
    this.pad = new Tone.PolySynth(Tone.Synth, { oscillator: { type: 'sine' }, envelope: { attack: 0.25, decay: 0.5, sustain: 0.3, release: 0.9 } }).connect(sfx);
    this.pad.volume.value = -10;
    this.blip = new Tone.Synth({ oscillator: { type: 'square' }, envelope: { attack: 0.005, decay: 0.16, sustain: 0, release: 0.05 } }).connect(sfx);
    this.blip.volume.value = -12;
    // --- music: driving synthwave loop; hats + lead join in when you lead or boost ---
    const kick = new Tone.MembraneSynth({ pitchDecay: 0.03, octaves: 6, envelope: { attack: 0.001, decay: 0.28, sustain: 0 } }).connect(mus);
    const bass = new Tone.MonoSynth({ oscillator: { type: 'sawtooth' }, filter: { Q: 2, type: 'lowpass' }, envelope: { attack: 0.005, decay: 0.18, sustain: 0.2, release: 0.1 },
      filterEnvelope: { attack: 0.005, decay: 0.12, sustain: 0.2, baseFrequency: 110, octaves: 2.6 } }).connect(mus);
    bass.volume.value = -9;
    this.hatG = new Tone.Gain(0).connect(mus);
    const hat = new Tone.NoiseSynth({ noise: { type: 'white' }, envelope: { attack: 0.001, decay: 0.05, sustain: 0 } }).connect(new Tone.Filter(7000, 'highpass').connect(this.hatG));
    this.leadG = new Tone.Gain(0).connect(mus);
    const lead = new Tone.Synth({ oscillator: { type: 'square' }, envelope: { attack: 0.01, decay: 0.12, sustain: 0.1, release: 0.1 } }).connect(this.leadG);
    lead.volume.value = -14;
    const roots = ['A1', 'A1', 'F1', 'F1', 'C2', 'C2', 'G1', 'G1'], arps = [['A4', 'C5', 'E5', 'A5'], ['F4', 'A4', 'C5', 'F5'], ['C5', 'E5', 'G5', 'C6'], ['G4', 'B4', 'D5', 'G5']];
    let step = 0;
    Tone.Transport.bpm.value = 132;
    let hatT = 0;
    Tone.Transport.scheduleRepeat((time) => {
      try { // if the page stalls, late ticks can collapse onto the same instant: skip rather than throw
        const bar = Math.floor(step / 16) % 8, s16 = step % 16;
        if (s16 % 4 === 0) kick.triggerAttackRelease('C1', '8n', time);
        if (s16 % 2 === 0) bass.triggerAttackRelease(roots[bar], '16n', time, s16 % 4 === 0 ? 0.9 : 0.6);
        if (s16 % 2 === 1 && time > hatT + 0.08) { hatT = time; hat.triggerAttackRelease(0.03, time, 0.5); }
        lead.triggerAttackRelease(arps[Math.floor(bar / 2)][(s16 * 3) % 4], '32n', time, 0.6);
      } catch (e) { /* skip this tick */ }
      step++;
    }, '16n');
    Tone.Transport.start();
    this.applyMute();
  }

  // Mono synths reject two triggers at the same instant: hand out strictly increasing times per synth.
  at(key) { const now = T().now(), t = Math.max(now, (this.last[key] || 0) + 0.6); this.last[key] = t; return t > now + 0.05 ? -1 : t; }

  applyMute() { if (this.ready) this.out.gain.rampTo(this.muted ? 0 : 0.8, 0.1); }
  toggleMute() { this.muted = !this.muted; this.applyMute(); if (!this.muted) this.start(); return this.muted; }

  beep(go) { if (this.ready) try { this.blip.triggerAttackRelease(go ? 'C6' : 'C5', go ? 0.4 : 0.12); } catch (e) { /* ignore */ } }
  fanfare(win) {
    if (!this.ready) return;
    const now = T().now(), notes = win ? ['C5', 'E5', 'G5', 'C6', 'E6', 'G6'] : ['C5', 'E5', 'G5', 'C6'];
    notes.forEach((n, i) => this.chime.triggerAttackRelease(n, 0.3, now + i * 0.11));
    this.pad.triggerAttackRelease(win ? ['C4', 'E4', 'G4', 'C5'] : ['A3', 'C4', 'E4'], 1.6, now + 0.3);
  }

  event(type, d, ph) {
    if (!this.ready) return;
    try { this._event(type, d); } catch (e) { /* never let audio break the game */ }
  }
  _event(type, d) {
    const now = T().now();
    if (type === 'jump') { this.whooshF.frequency.rampTo(2400, 0.25); { const t = this.at('whoosh'); if (t >= 0) this.whoosh.triggerAttackRelease(0.3, t, d.perfect ? 0.9 : 0.5); }
      if (d.perfect) this.chime.triggerAttackRelease(['E6', 'A6'], 0.2, now); this.spins = 0; }
    else if (type === 'ultra') this.pad.triggerAttackRelease(['E4', 'A4', 'C#5', 'E5'], 1.4, now);
    else if (type === 'land') {
      const v = Math.min(1, 0.25 + d.impact / 30);
      this.thud.triggerAttackRelease(d.quality === 'crash' ? 'A0' : 'E1', 0.3, now, v);
      { const t = this.at('puff'); if (t >= 0) this.puff.triggerAttackRelease(0.4, t, v * (d.quality === 'crash' ? 1 : 0.5)); }
      if (d.quality === 'clean' && d.points >= 2500) this.pad.triggerAttackRelease(['C4', 'G4', 'C5', 'E5'], 0.9, now + 0.05); // crowd-style "ooh" swell
      else if (d.quality === 'clean' && d.points > 0) this.chime.triggerAttackRelease(['C6', 'G6'], 0.2, now);
      this.spins = 0;
    } else if (type === 'bump') this.thud.triggerAttackRelease('G1', 0.2, now, 0.5);
  }

  // Called every frame: continuous layers follow the ride; rotation chimes rise per 180.
  update(dt, ph, racing, intense) {
    if (!this.ready) return;
    try { this._update(dt, ph, racing, intense); } catch (e) { /* never let audio break the game */ }
  }
  _update(dt, ph, racing, intense) {
    const sp = Math.min(1, ph.speed / 55), g = racing ? 1 : 0.3;
    this.wind.g.gain.rampTo((0.03 + sp * sp * 0.4 + (ph.grounded ? 0 : 0.12)) * g, 0.1);
    this.wind.f.frequency.rampTo(350 + sp * 1500, 0.1);
    this.carve.g.gain.rampTo(ph.grounded && ph.crashT <= 0 ? Math.abs(ph.steer) * sp * 0.22 * g : 0, 0.06);
    this.roar.g.gain.rampTo(ph.boosting ? 0.6 : 0, 0.12);
    if (!ph.grounded && ph.crashT <= 0) {
      const n = Math.floor((Math.abs(ph.air.spin) + 30) / 180) + Math.floor((Math.abs(ph.air.flip) + 45) / 360) * 2;
      if (n > this.spins) { this.spins = n; this.chime.triggerAttackRelease(SCALE[Math.min(SCALE.length - 1, n - 1)], 0.15); }
    }
    this.intense += ((intense && racing ? 1 : 0) - this.intense) * Math.min(1, dt * 2);
    this.hatG.gain.rampTo(0.25 + this.intense * 0.5, 0.2);
    this.leadG.gain.rampTo(this.intense, 0.3);
    this.mus.gain.rampTo(racing ? 0.5 : 0.28, 0.4);
  }
}
