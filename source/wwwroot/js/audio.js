// IRONVEIL soundscape — fully synthesized WebAudio engine (no external audio files).
// Layered SFX with convolution reverb, dynamics control, ambient bed and an adaptive tactical music pulse.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.brownBuf = null;
    this.enabled = true;
    this.volume = 0.55;
    this.lastPlayed = new Map();
    this.ambientNodes = null;
    this.sfxBus = null; this.uiBus = null; this.musicBus = null; this.ambBus = null;
    this.reverb = null; this.reverbSend = null;
    this.musicPhase = 'menu';
    this._musicTimer = null; this._musicStep = 0; this._nextNoteT = 0;
    this._throttle = {
      vulcan: 0.048, flame: 0.075, laser: 0.058, impact: 0.05, tesla: 0.068, cryo: 0.09,
      emp: 0.12, explosion: 0.055, explosionBig: 0.1, enemyDie: 0.042, missile: 0.085,
      missileHit: 0.05, mortarFire: 0.08, railgun: 0.075, coreHit: 0.2, build: 0.1,
      upgrade: 0.1, sell: 0.08, ui: 0.03, error: 0.15, waveStart: 0.5, boss: 0.8,
      waveClear: 0.4, victory: 0.5, defeat: 0.5,
    };
  }

  // ------------------------------------------------------------ setup
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      const ctx = this.ctx;

      // master chain: bus mix -> glue compressor -> soft safety -> destination
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -15; comp.knee.value = 20; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
      const preGain = ctx.createGain(); preGain.gain.value = 1.35;
      this.master.connect(preGain); preGain.connect(comp); comp.connect(ctx.destination);

      const bus = (v) => { const g = ctx.createGain(); g.gain.value = v; g.connect(this.master); return g; };
      this.sfxBus = bus(1.0);
      this.uiBus = bus(0.85);
      this.musicBus = bus(0.62);
      this.ambBus = bus(0.9);

      // reverb impulse (stereo, exponentially decaying filtered noise)
      const revLen = Math.floor(ctx.sampleRate * 2.3);
      const ir = ctx.createBuffer(2, revLen, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < revLen; i++) {
          const k = i / revLen;
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, 2.7) * (i < 400 ? i / 400 : 1);
        }
      }
      this.reverb = ctx.createConvolver();
      this.reverb.buffer = ir;
      this.reverbSend = ctx.createGain(); this.reverbSend.gain.value = 0.5;
      this.reverb.connect(this.reverbSend); this.reverbSend.connect(this.master);

      // noise buffers: white + brown-ish
      const wlen = Math.floor(ctx.sampleRate * 2.5);
      this.noiseBuf = ctx.createBuffer(1, wlen, ctx.sampleRate);
      const wd = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < wlen; i++) wd[i] = Math.random() * 2 - 1;
      const blen = Math.floor(ctx.sampleRate * 3.5);
      this.brownBuf = ctx.createBuffer(1, blen, ctx.sampleRate);
      const bd = this.brownBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < blen; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = last * 3.2; }

      this._startAmbient();
      this._startMusic();
      this._nextNoteT = ctx.currentTime + 0.1;
    } catch (e) { this.ctx = null; }
  }

  setEnabled(v) {
    this.enabled = v;
    if (this.master) this.master.gain.setTargetAtTime(v ? this.volume : 0, this.ctx.currentTime, 0.04);
  }
  setVolume(v) {
    this.volume = v;
    if (this.master && this.enabled) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.04);
  }

  // ------------------------------------------------------------ ambient bed
  _startAmbient() {
    const ctx = this.ctx;
    // wind: looping noise through a slowly wandering bandpass
    const wind = ctx.createBufferSource(); wind.buffer = this.noiseBuf; wind.loop = true;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.55;
    const wg = ctx.createGain(); wg.gain.value = 0.05;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoG = ctx.createGain(); lfoG.gain.value = 190;
    lfo.connect(lfoG); lfoG.connect(wf.frequency);
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.11;
    const lfo2G = ctx.createGain(); lfo2G.gain.value = 0.022;
    lfo2.connect(lfo2G); lfo2G.connect(wg.gain);
    wind.connect(wf); wf.connect(wg); wg.connect(this.ambBus);
    // distant air hiss
    const air = ctx.createBufferSource(); air.buffer = this.noiseBuf; air.loop = true; air.playbackRate.value = 1.35;
    const af = ctx.createBiquadFilter(); af.type = 'highpass'; af.frequency.value = 3200;
    const ag = ctx.createGain(); ag.gain.value = 0.0085;
    air.connect(af); af.connect(ag); ag.connect(this.ambBus);
    // low valley rumble
    const rum = ctx.createBufferSource(); rum.buffer = this.brownBuf; rum.loop = true;
    const rf = ctx.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 95;
    const rg = ctx.createGain(); rg.gain.value = 0.075;
    rum.connect(rf); rf.connect(rg); rg.connect(this.ambBus);
    // twin detuned drones
    const droneGain = ctx.createGain(); droneGain.gain.value = 0.018; droneGain.connect(this.ambBus);
    const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 46;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 69.3;
    const o2g = ctx.createGain(); o2g.gain.value = 0.35; o2.connect(o2g); o2g.connect(droneGain);
    o1.connect(droneGain);
    wind.start(); air.start(); rum.start(); lfo.start(); lfo2.start(); o1.start(); o2.start();
    this.ambientNodes = { wind, air, rum, lfo, lfo2, o1, o2 };
  }

  // ------------------------------------------------------------ procedural music pulse
  setMusicPhase(phase) {
    this.musicPhase = phase || 'menu';
    if (this.ctx) this._nextNoteT = Math.max(this._nextNoteT, this.ctx.currentTime + 0.05);
  }

  _startMusic() {
    if (this._musicTimer) return;
    this._musicTimer = setInterval(() => {
      try { this._scheduleMusic(); } catch (e) { /* keep the timer alive */ }
    }, 40);
  }

  _scheduleMusic() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.enabled) return;
    const phase = this.musicPhase;
    if (phase === 'menu' || phase === 'off') { this._nextNoteT = ctx.currentTime + 0.1; return; }
    const stepDur = 0.15625; // 16th notes at 96 BPM
    const now = ctx.currentTime;
    if (this._nextNoteT < now - 0.25) this._nextNoteT = now + 0.04;
    while (this._nextNoteT < now + 0.16) {
      this._musicTick(this._musicStep % 16, Math.floor(this._musicStep / 16) % 4, this._nextNoteT, phase);
      this._nextNoteT += stepDur;
      this._musicStep++;
    }
  }

  _musicTick(step, bar, t, phase) {
    const bus = this.musicBus;
    const bassRoots = [73.42, 73.42, 87.31, 65.41]; // D2 D2 F2 C2 per bar
    const root = bassRoots[bar % 4];
    if (phase === 'prep') {
      if (step === 0) { this._osc(t, { type: 'sine', f0: 72, f1: 46, dur: 0.38, gain: 0.055, dest: bus, attack: 0.02 }); }
      if (step === 8) { this._noise(t, { dur: 0.04, gain: 0.012, type: 'highpass', f0: 5200, dest: bus }); }
      if (step === 0 && bar % 2 === 0) {
        this._osc(t, { type: 'triangle', f0: root * 0.5, f1: root * 0.5, dur: 2.3, gain: 0.04, attack: 0.25, dest: bus, wet: 0.35, lp: 260 });
        this._osc(t, { type: 'sawtooth', f0: root, f1: root, dur: 2.3, gain: 0.012, attack: 0.4, dest: bus, wet: 0.3, lp: 520, detune: 6 });
      }
      return;
    }
    const boss = phase === 'boss';
    // ---- drums
    const kick = (tt, g) => {
      this._osc(tt, { type: 'sine', f0: 128, f1: 40, dur: 0.22, gain: g, dest: bus, attack: 0.003 });
      this._noise(tt, { dur: 0.03, gain: g * 0.4, type: 'lowpass', f0: 380, dest: bus });
    };
    const snare = (tt, g) => {
      this._noise(tt, { dur: 0.13, gain: g, type: 'bandpass', f0: 1750, f1: 900, q: 0.8, dest: bus, wet: 0.18 });
      this._osc(tt, { type: 'triangle', f0: 190, f1: 120, dur: 0.08, gain: g * 0.45, dest: bus });
    };
    const hat = (tt, g, open = false) => {
      this._noise(tt, { dur: open ? 0.1 : 0.032, gain: g, type: 'highpass', f0: 7200, dest: bus, pan: 0.18 });
    };
    if (boss) {
      if (step % 2 === 0) kick(t, step % 4 === 0 ? 0.2 : 0.13);
      if (step === 4 || step === 12) snare(t, 0.11);
      if (step % 2 === 1) hat(t, 0.022, step === 15);
      if (step === 0 && bar % 2 === 0) {
        this._osc(t, { type: 'sawtooth', f0: root * 0.5, f1: root * 0.5, dur: 1.9, gain: 0.06, attack: 0.02, dest: bus, lp: 380, wet: 0.3 });
        this._osc(t, { type: 'sawtooth', f0: root * 0.75, f1: root * 0.75, dur: 1.9, gain: 0.035, attack: 0.02, dest: bus, lp: 420, wet: 0.3, detune: 9 });
      }
    } else {
      if (step === 0 || step === 6 || step === 8) kick(t, step === 6 ? 0.1 : 0.15);
      if (step === 4 || step === 12) snare(t, 0.075);
      if (step % 2 === 0) hat(t, 0.018);
      else if (step % 4 === 3) hat(t, 0.012);
    }
    // ---- bass ostinato (8th notes, with syncopated 16ths)
    const bassPat = boss ? [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15] : [0, 2, 3, 6, 8, 10, 11, 14];
    if (bassPat.includes(step)) {
      const off = boss && step % 4 === 2 ? 2 : (step === 11 || step === 3) ? 1.5 : 1;
      const f = root * (step === 14 ? 1.5 : step === 6 ? 1.189 : 1);
      this._osc(t, { type: 'sawtooth', f0: f * (boss ? 1 : 1), f1: f, dur: 0.2, gain: boss ? 0.075 : 0.055, attack: 0.008, dest: bus, lp: 380 + (boss ? 180 : 0), wet: 0.08, pan: 0 });
      this._osc(t, { type: 'square', f0: f * off, f1: f * off, dur: 0.16, gain: 0.018, dest: bus, lp: 300 });
    }
    // ---- sparse tension pad
    if (step === 8 && bar % 2 === 1) {
      this._osc(t, { type: 'triangle', f0: root * 2, f1: root * 2, dur: 1.2, gain: 0.012, attack: 0.35, dest: bus, wet: 0.45, lp: 900, pan: -0.25 });
      this._osc(t, { type: 'triangle', f0: root * 2 * 1.189, f1: root * 2 * 1.189, dur: 1.2, gain: 0.009, attack: 0.4, dest: bus, wet: 0.45, lp: 1000, pan: 0.25 });
    }
  }

  // ------------------------------------------------------------ synthesis helpers
  _route(gainNode, t, pan, wet, dest) {
    const ctx = this.ctx;
    let last = gainNode;
    if (pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
      last.connect(p); last = p;
    }
    last.connect(dest || this.sfxBus);
    if (wet > 0 && this.reverb) {
      const s = ctx.createGain(); s.gain.value = wet;
      last.connect(s); s.connect(this.reverb);
    }
  }

  // pitched oscillator with optional pitch glide, lowpass shaping, pan & reverb send
  _osc(t, { type = 'sine', f0 = 440, f1 = f0, dur = 0.2, gain = 0.2, attack = 0.005, pan = 0, wet = 0, dest = null, lp = 0, curve = 'exp', detune = 0, vib = 0, vibRate = 30 } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(8, f0), t);
    if (f1 !== f0) {
      if (curve === 'lin') o.frequency.linearRampToValueAtTime(Math.max(8, f1), t + dur);
      else o.frequency.exponentialRampToValueAtTime(Math.max(8, f1), t + dur);
    }
    if (detune) o.detune.value = detune;
    if (vib > 0) {
      const l = ctx.createOscillator(); l.frequency.value = vibRate;
      const lg = ctx.createGain(); lg.gain.value = vib;
      l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.04);
    }
    let node = o;
    if (lp > 0) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(lp, t); f.Q.value = 0.7;
      node.connect(f); node = f;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.max(0.002, Math.min(attack, dur * 0.5)));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g);
    this._route(g, t, pan, wet, dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // filtered noise burst with moving cutoff
  _noise(t, { dur = 0.2, gain = 0.2, type = 'lowpass', f0 = 1000, f1 = 0, q = 0.8, attack = 0.004, pan = 0, wet = 0, dest = null, rate = 1, brown = false, hold = 0 } = {}) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = brown ? this.brownBuf : this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = rate * (0.92 + Math.random() * 0.16);
    let node = src;
    if (type !== 'none') {
      const f = ctx.createBiquadFilter();
      f.type = type; f.frequency.setValueAtTime(Math.max(20, f0), t); f.Q.value = q;
      if (f1) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      node.connect(f); node = f;
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.max(0.002, Math.min(attack, dur * 0.4)));
    if (hold > 0) g.gain.setValueAtTime(Math.max(0.0002, gain), t + Math.min(dur * 0.7, hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(g);
    this._route(g, t, pan, wet, dest);
    src.start(t, Math.random() * 1.4); src.stop(t + dur + 0.05);
  }

  // granular fire/debris crackle
  _crackle(t, dur, gain, count, pan = 0, wet = 0.12) {
    for (let i = 0; i < count; i++) {
      const tt = t + Math.pow(Math.random(), 0.8) * dur;
      this._noise(tt, {
        dur: 0.014 + Math.random() * 0.03, gain: gain * (0.45 + Math.random() * 0.8),
        type: 'bandpass', f0: 1100 + Math.random() * 3200, q: 1.3,
        pan: pan + (Math.random() - 0.5) * 0.7, wet,
      });
    }
  }

  // ------------------------------------------------------------ main SFX dispatcher
  play(name, vol = 1) {
    if (!this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const min = this._throttle[name] ?? 0.03;
    if (now - (this.lastPlayed.get(name) ?? -10) < min) return;
    this.lastPlayed.set(name, now);
    const t = now + 0.004;
    const v = vol;
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pan = (amt = 0.22) => rnd(-amt, amt);
    const ui = this.uiBus;

    switch (name) {
      // ---------- weapons ----------
      case 'vulcan': {
        const p = pan(0.2), pitch = rnd(0.9, 1.12);
        this._noise(t, { dur: 0.045, gain: 0.2 * v, type: 'bandpass', f0: 2100 * pitch, f1: 800, q: 1.0, pan: p });
        this._osc(t, { type: 'square', f0: 185 * pitch, f1: 62, dur: 0.05, gain: 0.1 * v, pan: p });
        this._osc(t, { type: 'sine', f0: 115 * pitch, f1: 55, dur: 0.07, gain: 0.16 * v, pan: p });
        this._noise(t, { dur: 0.016, gain: 0.08 * v, type: 'highpass', f0: 5200, pan: p });
        break;
      }
      case 'mortarFire': {
        const p = pan(0.15);
        this._osc(t, { type: 'sine', f0: 150, f1: 36, dur: 0.38, gain: 0.62 * v, pan: p, wet: 0.25 });
        this._osc(t, { type: 'triangle', f0: 84, f1: 30, dur: 0.3, gain: 0.3 * v, pan: p });
        this._noise(t, { dur: 0.46, gain: 0.42 * v, type: 'lowpass', f0: 1300, f1: 140, q: 0.7, pan: p, wet: 0.3 });
        this._noise(t, { dur: 0.05, gain: 0.22 * v, type: 'bandpass', f0: 900, f1: 500, q: 2.2, pan: p }); // breach clank
        this._noise(t + 0.06, { dur: 0.3, gain: 0.1 * v, type: 'bandpass', f0: 1800, f1: 900, q: 0.8, pan: p }); // shell whoosh
        break;
      }
      case 'explosion': {
        const p = pan(0.3);
        this._osc(t, { type: 'sine', f0: rnd(88, 102), f1: 28, dur: 0.62, gain: 0.72 * v, pan: p, wet: 0.32 });
        this._osc(t, { type: 'triangle', f0: 62, f1: 26, dur: 0.5, gain: 0.36 * v, pan: p });
        this._noise(t, { dur: 0.78, gain: 0.62 * v, type: 'lowpass', f0: rnd(1900, 2400), f1: 110, q: 0.7, pan: p, wet: 0.34 });
        this._noise(t, { dur: 0.12, gain: 0.3 * v, type: 'bandpass', f0: 3400, f1: 700, q: 0.6, pan: p });
        this._crackle(t + 0.05, 0.55, 0.1 * v, 5, p, 0.2);
        break;
      }
      case 'explosionBig': {
        const p = pan(0.2);
        this._osc(t, { type: 'sine', f0: 76, f1: 19, dur: 1.35, gain: 1.0 * v, pan: p, wet: 0.42 });
        this._osc(t + 0.05, { type: 'sine', f0: 118, f1: 32, dur: 0.9, gain: 0.55 * v, pan: p, wet: 0.3 });
        this._osc(t, { type: 'triangle', f0: 48, f1: 22, dur: 1.1, gain: 0.5 * v, pan: p });
        this._noise(t, { dur: 1.65, gain: 0.88 * v, type: 'lowpass', f0: 1700, f1: 70, q: 0.6, pan: p, wet: 0.45 });
        this._noise(t, { dur: 0.22, gain: 0.42 * v, type: 'bandpass', f0: 2600, f1: 420, q: 0.5, pan: p });
        this._noise(t + 0.04, { dur: 0.5, gain: 0.34 * v, type: 'highpass', f0: 2200, f1: 600, pan: p });
        this._crackle(t + 0.1, 1.0, 0.14 * v, 11, p, 0.3);
        break;
      }
      case 'railgun': {
        const p = pan(0.2);
        this._osc(t, { type: 'sawtooth', f0: 2200, f1: 140, dur: 0.22, gain: 0.26 * v, pan: p, wet: 0.3, lp: 5200 });
        this._osc(t + 0.012, { type: 'square', f0: 1300, f1: 180, dur: 0.12, gain: 0.1 * v, pan: p });
        this._osc(t + 0.01, { type: 'sine', f0: 175, f1: 34, dur: 0.46, gain: 0.66 * v, pan: p, wet: 0.3 });
        this._noise(t + 0.005, { dur: 0.3, gain: 0.46 * v, type: 'highpass', f0: 3600, f1: 450, q: 0.8, pan: p, wet: 0.25 });
        this._noise(t, { dur: 0.6, gain: 0.3 * v, type: 'lowpass', f0: 900, f1: 90, pan: p });
        this._osc(t + 0.03, { type: 'sine', f0: 3200, f1: 1400, dur: 0.26, gain: 0.045 * v, pan: p, vib: 180, vibRate: 42 });
        break;
      }
      case 'missile': {
        const p = pan(0.3);
        this._noise(t, { dur: 0.55, gain: 0.3 * v, type: 'bandpass', f0: 340, f1: 2600, q: 1.1, pan: p, wet: 0.15 });
        this._osc(t, { type: 'sawtooth', f0: 150, f1: 460, dur: 0.42, gain: 0.09 * v, pan: p, lp: 900 });
        this._noise(t + 0.05, { dur: 0.4, gain: 0.18 * v, type: 'lowpass', f0: 240, f1: 520, q: 1.2, pan: p });
        break;
      }
      case 'missileHit': {
        const p = pan(0.3);
        this._osc(t, { type: 'sine', f0: 120, f1: 34, dur: 0.34, gain: 0.55 * v, pan: p, wet: 0.25 });
        this._noise(t, { dur: 0.42, gain: 0.46 * v, type: 'lowpass', f0: 2500, f1: 160, pan: p, wet: 0.25 });
        this._noise(t, { dur: 0.07, gain: 0.2 * v, type: 'bandpass', f0: 3800, f1: 1000, pan: p });
        break;
      }
      case 'tesla': {
        const p = pan(0.25);
        this._noise(t, { dur: 0.18, gain: 0.2 * v, type: 'highpass', f0: 2900, f1: 1100, q: 1.1, pan: p, wet: 0.15 });
        this._osc(t, { type: 'sawtooth', f0: rnd(1300, 1800), f1: 190, dur: 0.15, gain: 0.11 * v, pan: p, vib: 420, vibRate: 65, lp: 4200 });
        this._osc(t + 0.02, { type: 'square', f0: 3200, f1: 820, dur: 0.055, gain: 0.06 * v, pan: p });
        this._osc(t + 0.07, { type: 'square', f0: 2500, f1: 640, dur: 0.045, gain: 0.045 * v, pan: p });
        this._osc(t, { type: 'square', f0: 74, f1: 70, dur: 0.1, gain: 0.045 * v, pan: p, lp: 240 });
        break;
      }
      case 'cryo': {
        const p = pan(0.25);
        this._noise(t, { dur: 0.42, gain: 0.22 * v, type: 'highpass', f0: 3600, f1: 6200, q: 0.7, pan: p, wet: 0.3 });
        this._noise(t, { dur: 0.55, gain: 0.26 * v, type: 'bandpass', f0: 700, f1: 2400, q: 2.0, pan: p, wet: 0.35 });
        this._osc(t, { type: 'sine', f0: 1760, f1: 1320, dur: 0.5, gain: 0.09 * v, pan: p, wet: 0.5 });
        this._osc(t + 0.06, { type: 'sine', f0: 2349, f1: 1760, dur: 0.55, gain: 0.065 * v, pan: p - 0.1, wet: 0.55 });
        this._osc(t + 0.12, { type: 'triangle', f0: 880, f1: 660, dur: 0.6, gain: 0.06 * v, pan: p + 0.1, wet: 0.45 });
        this._crackle(t + 0.02, 0.35, 0.06 * v, 6, p, 0.3); // ice crystals
        break;
      }
      case 'flame': {
        const p = pan(0.22);
        this._noise(t, { dur: 0.14, gain: 0.26 * v, type: 'lowpass', f0: 520, f1: 1150, q: 0.9, pan: p, rate: 0.85 });
        this._noise(t + 0.03, { dur: 0.11, gain: 0.14 * v, type: 'bandpass', f0: 900, f1: 620, q: 0.8, pan: p });
        this._osc(t, { type: 'sawtooth', f0: 68, f1: 54, dur: 0.13, gain: 0.075 * v, pan: p, lp: 260 });
        if (Math.random() < 0.5) this._crackle(t, 0.1, 0.07 * v, 2, p, 0.05);
        break;
      }
      case 'emp': {
        const p = pan(0.15);
        this._osc(t, { type: 'sine', f0: 145, f1: 30, dur: 0.62, gain: 0.72 * v, pan: p, wet: 0.3 });
        this._osc(t, { type: 'sawtooth', f0: 420, f1: 2200, dur: 0.12, gain: 0.14 * v, pan: p, lp: 3600 });
        this._osc(t + 0.05, { type: 'sawtooth', f0: 1800, f1: 120, dur: 0.34, gain: 0.16 * v, pan: p, vib: 260, vibRate: 52, lp: 3800, wet: 0.25 });
        this._noise(t + 0.03, { dur: 0.5, gain: 0.36 * v, type: 'highpass', f0: 2600, f1: 420, q: 0.9, pan: p, wet: 0.3 });
        this._noise(t, { dur: 0.7, gain: 0.32 * v, type: 'lowpass', f0: 1000, f1: 80, pan: p });
        this._crackle(t + 0.08, 0.35, 0.08 * v, 5, p, 0.2);
        break;
      }
      case 'laser': {
        const p = pan(0.12);
        this._osc(t, { type: 'sawtooth', f0: rnd(980, 1120), f1: 860, dur: 0.085, gain: 0.055 * v, pan: p, vib: 36, vibRate: 120, lp: 2800 });
        this._osc(t, { type: 'sine', f0: 124, f1: 118, dur: 0.08, gain: 0.075 * v, pan: p });
        this._noise(t, { dur: 0.075, gain: 0.09 * v, type: 'bandpass', f0: rnd(3000, 3800), f1: 4400, q: 4.5, pan: p });
        break;
      }
      case 'impact': {
        const p = pan(0.28);
        this._noise(t, { dur: 0.035, gain: 0.1 * v, type: 'bandpass', f0: 2700, f1: 1100, q: 1.4, pan: p });
        this._osc(t, { type: 'square', f0: 1800, f1: 600, dur: 0.018, gain: 0.035 * v, pan: p });
        break;
      }

      // ---------- units ----------
      case 'enemyDie': {
        const p = pan(0.3);
        this._osc(t, { type: 'sine', f0: 145, f1: 42, dur: 0.26, gain: 0.42 * v, pan: p, wet: 0.2 });
        this._noise(t, { dur: 0.3, gain: 0.34 * v, type: 'lowpass', f0: 1900, f1: 180, pan: p, wet: 0.2 });
        this._osc(t + 0.02, { type: 'triangle', f0: rnd(820, 1050), f1: 480, dur: 0.09, gain: 0.06 * v, pan: p });
        break;
      }
      case 'coreHit': {
        const p = pan(0.1);
        this._osc(t, { type: 'sine', f0: 130, f1: 36, dur: 0.55, gain: 0.72 * v, pan: p, wet: 0.3 });
        this._noise(t, { dur: 0.5, gain: 0.42 * v, type: 'lowpass', f0: 1400, f1: 140, pan: p, wet: 0.25 });
        // two-tone klaxon alarm
        this._osc(t + 0.06, { type: 'sawtooth', f0: 466, f1: 466, dur: 0.2, gain: 0.11 * v, pan: p, lp: 1800, wet: 0.35 });
        this._osc(t + 0.27, { type: 'sawtooth', f0: 349, f1: 349, dur: 0.26, gain: 0.11 * v, pan: p, lp: 1700, wet: 0.35 });
        break;
      }

      // ---------- building & UI ----------
      case 'build': {
        // ratchet clunks -> pneumatic hiss -> lock
        for (let i = 0; i < 3; i++) {
          const tt = t + i * 0.075;
          this._noise(tt, { dur: 0.035, gain: 0.17 * v, type: 'bandpass', f0: 1150 + i * 180, q: 2.4, dest: ui });
          this._osc(tt, { type: 'square', f0: 210 + i * 40, f1: 150 + i * 30, dur: 0.045, gain: 0.06 * v, dest: ui });
        }
        this._noise(t + 0.22, { dur: 0.3, gain: 0.16 * v, type: 'highpass', f0: 3600, f1: 1800, q: 0.7, dest: ui });
        this._osc(t + 0.34, { type: 'sine', f0: 150, f1: 68, dur: 0.16, gain: 0.3 * v, dest: ui, wet: 0.15 });
        break;
      }
      case 'upgrade': {
        this._osc(t, { type: 'sawtooth', f0: 392, f1: 784, dur: 0.28, gain: 0.07 * v, lp: 2600, dest: ui, wet: 0.2 });
        this._osc(t + 0.1, { type: 'triangle', f0: 587, f1: 1175, dur: 0.24, gain: 0.11 * v, dest: ui, wet: 0.3 });
        this._osc(t + 0.2, { type: 'triangle', f0: 988, f1: 1480, dur: 0.32, gain: 0.12 * v, dest: ui, wet: 0.4 });
        this._osc(t + 0.2, { type: 'sine', f0: 1976, f1: 1976, dur: 0.34, gain: 0.05 * v, dest: ui, wet: 0.4 });
        this._noise(t + 0.02, { dur: 0.25, gain: 0.12 * v, type: 'bandpass', f0: 1600, f1: 3200, q: 1.2, dest: ui });
        break;
      }
      case 'sell': {
        this._osc(t, { type: 'triangle', f0: 1318, f1: 1318, dur: 0.1, gain: 0.13 * v, dest: ui, wet: 0.2 });
        this._osc(t + 0.07, { type: 'triangle', f0: 1760, f1: 1760, dur: 0.16, gain: 0.12 * v, dest: ui, wet: 0.25 });
        this._noise(t + 0.02, { dur: 0.2, gain: 0.12 * v, type: 'highpass', f0: 2800, f1: 1200, dest: ui });
        this._osc(t, { type: 'sine', f0: 170, f1: 90, dur: 0.1, gain: 0.14 * v, dest: ui });
        break;
      }
      case 'ui': {
        this._osc(t, { type: 'sine', f0: 760, f1: 900, dur: 0.035, gain: 0.075 * v, dest: ui });
        this._noise(t, { dur: 0.014, gain: 0.05 * v, type: 'highpass', f0: 5200, dest: ui });
        break;
      }
      case 'error': {
        this._osc(t, { type: 'square', f0: 172, f1: 140, dur: 0.1, gain: 0.1 * v, dest: ui, lp: 1100 });
        this._osc(t + 0.11, { type: 'square', f0: 142, f1: 108, dur: 0.14, gain: 0.1 * v, dest: ui, lp: 1000 });
        break;
      }

      // ---------- wave / state stingers ----------
      case 'waveStart': {
        // tactical horn + snare roll
        this._osc(t, { type: 'sawtooth', f0: 146.8, f1: 146.8, dur: 0.62, gain: 0.13 * v, attack: 0.06, lp: 900, wet: 0.4 });
        this._osc(t, { type: 'sawtooth', f0: 220, f1: 220, dur: 0.62, gain: 0.085 * v, attack: 0.06, lp: 1100, wet: 0.4, detune: 8 });
        this._osc(t + 0.44, { type: 'sawtooth', f0: 185, f1: 185, dur: 0.5, gain: 0.11 * v, attack: 0.04, lp: 1000, wet: 0.4 });
        this._osc(t + 0.44, { type: 'sawtooth', f0: 277.2, f1: 277.2, dur: 0.5, gain: 0.075 * v, attack: 0.04, lp: 1200, wet: 0.4, detune: 9 });
        this._osc(t, { type: 'sine', f0: 72, f1: 44, dur: 0.5, gain: 0.4 * v, wet: 0.2 });
        for (let i = 0; i < 6; i++) this._noise(t + 0.3 + i * 0.055, { dur: 0.05, gain: 0.05 + i * 0.014 * v, type: 'bandpass', f0: 1900, q: 0.8, wet: 0.15 });
        break;
      }
      case 'boss': {
        // massive detuned braam + sub drop + metallic screech
        this._osc(t, { type: 'sawtooth', f0: 55, f1: 41.2, dur: 2.4, gain: 0.42 * v, attack: 0.04, lp: 420, wet: 0.5 });
        this._osc(t, { type: 'sawtooth', f0: 82.4, f1: 61.7, dur: 2.2, gain: 0.26 * v, attack: 0.06, lp: 520, wet: 0.5, detune: 14 });
        this._osc(t, { type: 'sawtooth', f0: 110, f1: 82.4, dur: 2.0, gain: 0.16 * v, attack: 0.08, lp: 640, wet: 0.5, detune: -11 });
        this._osc(t, { type: 'sine', f0: 90, f1: 24, dur: 1.5, gain: 0.85 * v, wet: 0.3 });
        this._noise(t, { dur: 2.2, gain: 0.28 * v, type: 'lowpass', f0: 520, f1: 110, q: 0.7, wet: 0.5 });
        this._osc(t + 0.15, { type: 'sawtooth', f0: 1500, f1: 900, dur: 0.9, gain: 0.035 * v, vib: 90, vibRate: 7, lp: 2800, wet: 0.6 });
        break;
      }
      case 'waveClear': {
        [440, 554.4, 659.3, 880].forEach((f, i) => {
          this._osc(t + i * 0.11, { type: 'triangle', f0: f, f1: f, dur: 0.42, gain: 0.14 * v, wet: 0.45, lp: 3000 });
          this._osc(t + i * 0.11, { type: 'sawtooth', f0: f / 2, f1: f / 2, dur: 0.36, gain: 0.04 * v, wet: 0.3, lp: 900 });
        });
        this._noise(t, { dur: 0.5, gain: 0.08 * v, type: 'highpass', f0: 5000, f1: 8000, wet: 0.4 });
        break;
      }
      case 'victory': {
        const t0 = t;
        const chord = (tt, freqs, dur, g) => freqs.forEach((f, i) => {
          this._osc(tt, { type: 'sawtooth', f0: f, f1: f, dur, gain: g * (i === 0 ? 0.085 : 0.06), attack: 0.025, lp: 2200, wet: 0.45, detune: i * 5 - 5 });
          this._osc(tt, { type: 'triangle', f0: f, f1: f, dur, gain: g * 0.06, attack: 0.03, wet: 0.45 });
        });
        chord(t0, [261.6, 329.6, 392], 0.5, 0.8);
        chord(t0 + 0.3, [293.7, 370, 440], 0.5, 0.85);
        chord(t0 + 0.6, [329.6, 415.3, 493.9], 0.55, 0.9);
        chord(t0 + 0.9, [349.2, 440, 523.3, 659.3], 1.5, 1.05);
        [523.3, 659.3, 784, 1046.5].forEach((f, i) => this._osc(t0 + 0.9 + i * 0.09, { type: 'sine', f0: f, f1: f, dur: 0.9, gain: 0.07 * v, wet: 0.5 }));
        this._osc(t0 + 0.9, { type: 'sine', f0: 80, f1: 46, dur: 0.9, gain: 0.5 * v, wet: 0.25 });
        this._noise(t0 + 0.9, { dur: 1.6, gain: 0.09 * v, type: 'highpass', f0: 6000, f1: 9000, wet: 0.5 });
        break;
      }
      case 'defeat': {
        this._osc(t, { type: 'sine', f0: 96, f1: 32, dur: 1.6, gain: 0.72 * v, wet: 0.35 });
        this._osc(t + 0.1, { type: 'sawtooth', f0: 196, f1: 98, dur: 1.1, gain: 0.1 * v, lp: 640, wet: 0.4 });
        this._osc(t + 0.55, { type: 'sawtooth', f0: 174.6, f1: 87.3, dur: 1.2, gain: 0.09 * v, lp: 560, wet: 0.4 });
        this._osc(t + 0.55, { type: 'sawtooth', f0: 130.8, f1: 65.4, dur: 1.2, gain: 0.08 * v, lp: 520, wet: 0.4 });
        this._noise(t, { dur: 1.8, gain: 0.32 * v, type: 'lowpass', f0: 620, f1: 70, wet: 0.35 });
        break;
      }
      default: break;
    }
  }
}