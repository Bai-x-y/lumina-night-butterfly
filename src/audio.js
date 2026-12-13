// Pervasive generative soundscape + HRTF spatial audio for LUMINA.

const CHORDS = [
  { pad: [73.42, 110.0, 174.61, 261.63, 329.63, 440.0], scale: [587.33, 698.46, 880.0, 1046.5, 1174.66, 1318.51, 1760.0], cutoff: 820 },   // Dm9
  { pad: [58.27, 87.31, 116.54, 146.83, 220.0, 329.63], scale: [587.33, 698.46, 880.0, 1174.66, 1318.51, 1396.91, 1760.0], cutoff: 1150 }, // Bbmaj7(#11)
  { pad: [65.41, 98.0, 146.83, 164.81, 220.0, 293.66], scale: [587.33, 659.25, 783.99, 1046.5, 1174.66, 1318.51, 1567.98], cutoff: 1350 }, // C6/9
  { pad: [73.42, 110.0, 174.61, 261.63, 329.63, 440.0], scale: [587.33, 698.46, 880.0, 1046.5, 1174.66, 1318.51, 1760.0], cutoff: 2100 },  // Dm9 bright
];

export const MOODS = [
  { id: 0, name: '静露', pad: [73.42, 110.0, 174.61, 261.63, 329.63, 440.0], scale: [587.33, 698.46, 880.0, 1046.5, 1174.66, 1318.51, 1760.0], cutoff: 820 },
  { id: 1, name: '月光', pad: [58.27, 87.31, 116.54, 146.83, 220.0, 329.63], scale: [587.33, 698.46, 880.0, 1174.66, 1318.51, 1396.91, 1760.0], cutoff: 1150 },
  { id: 2, name: '星尘', pad: [87.31, 130.81, 164.81, 196.0, 261.63, 329.63], scale: [523.25, 659.25, 783.99, 880.0, 1046.5, 1318.51, 1567.98], cutoff: 1350 },
  { id: 3, name: '深森', pad: [55.0, 110.0, 146.83, 196.0, 246.94, 329.63], scale: [440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1174.66], cutoff: 720 },
];

const AUTO_FLOW_CYCLE = [0, 1, 2, 1, 3];

export function isLocalOrSameOriginAudioUrl(url) {
  const s = String(url || '').trim();
  if (!s) return false;
  if (/^\/(?!\/)/.test(s)) return true;
  if (/^(?:blob:|data:)/i.test(s)) return true;
  if (/^https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//i.test(s)) return true;
  return false;
}

export function isCorsFftEligibleUrl(url, opts = {}) {
  const s = String(url || '').trim();
  if (!s) return false;
  if (isLocalOrSameOriginAudioUrl(s)) return true;
  if (/^https:\/\/[^/]+\.(?:itunes\.apple\.com|mzstatic\.com)\//i.test(s)) return true;
  if (opts && opts.corsSafe === true && /^https?:\/\//i.test(s)) return true;
  return false;
}

export class AudioEngine {
  constructor() {
    this.ready = false;
    this.stage = 0;
    this.moodMode = -1; // -1 = Auto-Flowing Progression, 0..3 = locked mood
    this.autoIdx = 0;
    this.activeScale = MOODS[0].scale;
    this.baseCutoff = MOODS[0].cutoff;
    this.flightEnergy = 0;
    this.musicVolume = 0.92;
    this.activeRealmId = 'macro_leaf';
    this._lastSwipe = 0;
    this._lastFlap = 0;
    this._beatOrigin = 0;
    this._motifTimer = null;
    this._flowTimer = null;
    this._ambTimer = null;
    this._motifStep = 0;
    this._echoSongTimer = null;
    this._activeSongId = null;
    this._echoPlaying = false;
    this._echoStartTime = 0;
    this._echoPaused = false;
    this._echoPausedAt = 0;
    this._localAudio = null;
    this._corsAudio = null;
    this._plainAudio = null;
    this._corsMediaSource = null;
    this._echoAnalyser = null;
    this._echoGain = null;
    this._synthAnalyser = null;
    this._usingCorsFft = false;
    this._fftBins = new Uint8Array(512);
    this._timeDomain = new Uint8Array(1024);
    this._bands32 = new Float32Array(32);
    this._prevBands32 = new Float32Array(32);
    this._bandFloor = new Float32Array(32);
    this._spectrum = {
      bass: 0,
      mid: 0,
      high: 0,
      energy: 0,
      beatPulse: 0,
      beatHit: false,
      chorusLevel: 0,
      chorusActive: false,
      chorusOnset: false,
      isLiveFft: false,
      bands: this._bands32,
    };
    this._avgBass = 0.16;
    this._prevRawBass = 0;
    this._avgRms = 0.12;
    this._agcCeiling = 0.65;
    this._beatCooldown = 0;
    this._beatPulse = 0;
    this._shortEnergy = 0;
    this._longEnergy = 0.22;
    this._beatDensity = 0;
    this._chorusLevel = 0;
    this._chorusActive = false;
    this._chorusHoldSec = 0;
    this._chorusOnsetCd = 0;
    this._zeroFftSec = 0;
    this._currentPlayArgs = null;
    this._clockLastRaw = 0;
    this._clockLastWallMs = 0;
    this._clockActive = false;
    this._localAudioId = null;
    this._localAudioUrl = null;
    this._localFadeTimer = null;
    this._loadWatchdog = null;
    this._localPlaying = false;
    this._localAudioReady = false;
    this._externalMusicDucked = false;
    this._playToken = 0;
  }

  get scale() { return this.activeScale; }

  init() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this._beatOrigin = ctx.currentTime;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15; comp.ratio.value = 2.8; comp.attack.value = 0.015; comp.release.value = 0.35;
    this.master.connect(comp); comp.connect(ctx.destination);

    if (typeof ctx.createAnalyser === 'function') {
      this._synthAnalyser = ctx.createAnalyser();
      this._synthAnalyser.fftSize = 256;
      this._synthAnalyser.smoothingTimeConstant = 0.16;
      this._synthAnalyser.minDecibels = -82;
      this._synthAnalyser.maxDecibels = -18;
      this.master.connect(this._synthAnalyser);

      this._echoAnalyser = ctx.createAnalyser();
      this._echoAnalyser.fftSize = 1024;
      this._echoAnalyser.smoothingTimeConstant = 0.0;
      this._echoAnalyser.minDecibels = -85;
      this._echoAnalyser.maxDecibels = -10;
      this._echoGain = ctx.createGain();
      this._echoGain.gain.value = 1.0;
      this._echoAnalyser.connect(this._echoGain);
      this._echoGain.connect(ctx.destination);
    }

    // Spacious 5.5s cathedral-forest reverb
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(5.5, 2.3);
    const rg = ctx.createGain(); rg.gain.value = 0.95;
    this.reverb.connect(rg); rg.connect(this.master);
    this.send = ctx.createGain(); this.send.connect(this.reverb);
    this.dry = ctx.createGain(); this.dry.connect(this.master);

    this.noiseBuf = this._noise(5);
    this._setupPad();
    this._setupShimmerLayer();
    this._setupAmbience();
    this._startMusicLoop();

    this.master.gain.setTargetAtTime(this.musicVolume, ctx.currentTime, 1.1);
    this.ready = true;
    this.setRealmAmbience(this.activeRealmId);
  }

  _impulse(dur, decay) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * dur);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
      }
    }
    return b;
  }

  _noise(dur) {
    const ctx = this.ctx, len = Math.floor(ctx.sampleRate * dur);
    const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    return b;
  }

  _setupPad() {
    const ctx = this.ctx;
    this.padFilter = ctx.createBiquadFilter();
    this.padFilter.type = 'lowpass';
    this.padFilter.frequency.value = MOODS[0].cutoff;
    this.padFilter.Q.value = 0.75;

    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.055;
    const lfoG = ctx.createGain(); lfoG.gain.value = 260;
    lfo.connect(lfoG); lfoG.connect(this.padFilter.frequency); lfo.start();

    this.padGain = ctx.createGain(); this.padGain.gain.value = 0;
    this.padFilter.connect(this.padGain);
    this.padGain.connect(this.dry);
    const ps = ctx.createGain(); ps.gain.value = 0.85;
    this.padGain.connect(ps); ps.connect(this.send);
    this.padGain.gain.setTargetAtTime(0.22, ctx.currentTime + 0.15, 1.8);

    const amps = [0.54, 0.38, 0.30, 0.24, 0.20, 0.16];
    const pans = [-0.15, 0.22, -0.42, 0.45, -0.55, 0.55];
    this.voices = MOODS[0].pad.map((f, i) => {
      const g = ctx.createGain(); g.gain.value = amps[i];
      const trem = ctx.createOscillator(); trem.frequency.value = 0.075 + i * 0.031;
      const tg = ctx.createGain(); tg.gain.value = amps[i] * 0.38;
      trem.connect(tg); tg.connect(g.gain); trem.start();

      const o1 = ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = f;
      const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f; o2.detune.value = 7 + i * 1.2;
      const g2 = ctx.createGain(); g2.gain.value = 0.36;

      let tail = g;
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = pans[i];
        g.connect(pan);
        tail = pan;
      }
      o1.connect(g);
      o2.connect(g2); g2.connect(g);
      tail.connect(this.padFilter);
      o1.start(); o2.start();
      return { o1, o2 };
    });
  }

  _setupShimmerLayer() {
    const ctx = this.ctx;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.65;
    const shimGain = ctx.createGain(); shimGain.gain.value = 0.055;
    bp.connect(shimGain);
    shimGain.connect(this.send);

    const f0 = MOODS[0].pad[0];
    const defs = [
      { mult: 4.0, lfoHz: 0.045, pan: -0.45 },
      { mult: 6.0, lfoHz: 0.062, pan: 0.45 },
    ];
    this.shimmerVoices = defs.map((d, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f0 * d.mult;
      const vg = ctx.createGain(); vg.gain.value = 0.5;
      const lfo = ctx.createOscillator(); lfo.frequency.value = d.lfoHz;
      const lg = ctx.createGain(); lg.gain.value = 0.48;
      lfo.connect(lg); lg.connect(vg.gain); lfo.start();

      let tail = vg;
      if (ctx.createStereoPanner) {
        const p = ctx.createStereoPanner();
        p.pan.value = d.pan;
        vg.connect(p);
        tail = p;
      }
      o.connect(vg);
      tail.connect(bp);
      o.start();
      return { o, mult: d.mult, idx: i };
    });
  }

  _setupAmbience() {
    const ctx = this.ctx;
    const rain = ctx.createBufferSource(); rain.buffer = this.noiseBuf; rain.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3400; bp.Q.value = 0.35;
    const rgn = ctx.createGain(); rgn.gain.value = 0.032;
    this.rainGainNode = rgn;
    rain.connect(bp); bp.connect(rgn); rgn.connect(this.dry);
    const rs = ctx.createGain(); rs.gain.value = 0.32; rgn.connect(rs); rs.connect(this.send);
    rain.start();

    const rum = ctx.createBufferSource(); rum.buffer = this.noiseBuf; rum.loop = true; rum.playbackRate.value = 0.5;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    const rmg = ctx.createGain(); rmg.gain.value = 0.045;
    rum.connect(lp); lp.connect(rmg); rmg.connect(this.dry); rum.start(0, 1.3);

    const wind = ctx.createBufferSource(); wind.buffer = this.noiseBuf; wind.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.frequency.value = 250; this.windFilter.Q.value = 0.9;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    wind.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.dry);
    wind.start(0, 2.7);

    // Underwater deep ocean murmur
    const oc = ctx.createBufferSource(); oc.buffer = this.noiseBuf; oc.loop = true; oc.playbackRate.value = 0.65;
    const ocLp = ctx.createBiquadFilter(); ocLp.type = 'lowpass'; ocLp.frequency.value = 240; ocLp.Q.value = 0.8;
    this.oceanGain = ctx.createGain(); this.oceanGain.gain.value = 0;
    oc.connect(ocLp); ocLp.connect(this.oceanGain); this.oceanGain.connect(this.dry);
    oc.start(0, 0.8);

    // Forest nocturnal foliage breeze
    const fo = ctx.createBufferSource(); fo.buffer = this.noiseBuf; fo.loop = true; fo.playbackRate.value = 0.85;
    const foBp = ctx.createBiquadFilter(); foBp.type = 'bandpass'; foBp.frequency.value = 680; foBp.Q.value = 0.55;
    this.forestGain = ctx.createGain(); this.forestGain.gain.value = 0;
    fo.connect(foBp); foBp.connect(this.forestGain); this.forestGain.connect(this.dry);
    fo.start(0, 1.9);

    // Starlit crystal valley airy shimmer
    const st = ctx.createBufferSource(); st.buffer = this.noiseBuf; st.loop = true;
    const stBp = ctx.createBiquadFilter(); stBp.type = 'bandpass'; stBp.frequency.value = 1150; stBp.Q.value = 1.2;
    this.starGain = ctx.createGain(); this.starGain.gain.value = 0;
    st.connect(stBp); stBp.connect(this.starGain); this.starGain.connect(this.send);
    st.start(0, 3.4);

    // Periodic realm micro-details (abyssal bubbles / distant night crickets)
    this._ambTimer = setInterval(() => {
      if (!this.ready || this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime + 0.01;
      if (this.activeRealmId === 'biolum_ocean' && Math.random() < 0.72) {
        const out = this._out(null, 0.5); out.gain.value = 0.028;
        const o = ctx.createOscillator(); o.type = 'sine';
        const f0 = 260 + Math.random() * 220;
        o.frequency.setValueAtTime(f0, t);
        o.frequency.exponentialRampToValueAtTime(f0 * 2.1, t + 0.08);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.8, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.10);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.12);
      } else if (this.activeRealmId === 'deep_forest' && Math.random() < 0.55) {
        const out = this._out(null, 0.65); out.gain.value = 0.010;
        const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (pan) { pan.pan.value = Math.random() < 0.5 ? -0.65 : 0.65; out.disconnect(); out.connect(pan); pan.connect(this.dry); pan.connect(this.send); }
        const f = 3950 + Math.random() * 420;
        for (let k = 0; k < 3; k++) {
          const ts = t + k * 0.055;
          const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, ts);
          g.gain.exponentialRampToValueAtTime(0.7, ts + 0.008);
          g.gain.exponentialRampToValueAtTime(0.0001, ts + 0.038);
          o.connect(g); g.connect(out); o.start(ts); o.stop(ts + 0.045);
        }
      }
    }, 1700);
  }

  setRealmAmbience(realmId) {
    this.activeRealmId = realmId || 'macro_leaf';
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    if (this.oceanGain) this.oceanGain.gain.setTargetAtTime(realmId === 'biolum_ocean' ? 0.062 : 0.0, t, 1.0);
    if (this.forestGain) this.forestGain.gain.setTargetAtTime(realmId === 'deep_forest' ? 0.030 : 0.0, t, 1.0);
    if (this.starGain) this.starGain.gain.setTargetAtTime(realmId === 'starlit_ruins' ? 0.025 : 0.0, t, 1.0);
  }

  _quantizeOffset() {
    if (!this.ready) return 0;
    const step = 60 / (68 * 4); // ~0.2206s 16th-note at 68 BPM
    const elapsed = Math.max(0, this.ctx.currentTime - this._beatOrigin);
    const rem = step - (elapsed % step);
    return Math.min(0.11, rem);
  }

  _applyChord(padFreqs, scale, cutoff) {
    this.activeScale = scale;
    this.baseCutoff = cutoff;
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.voices.forEach((v, i) => {
      v.o1.frequency.setTargetAtTime(padFreqs[i], now, 1.15);
      v.o2.frequency.setTargetAtTime(padFreqs[i], now, 1.15);
    });
    if (this.shimmerVoices) {
      this.shimmerVoices.forEach((sv) => {
        sv.o.frequency.setTargetAtTime(padFreqs[0] * sv.mult, now, 1.4);
      });
    }
    this.padFilter.frequency.setTargetAtTime(cutoff + this.flightEnergy * 550, now, 1.2);
  }

  _playCelestialNote(freq, panVal, vel) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const out = ctx.createGain();
    out.gain.value = 0.14 * vel;
    let tail = out;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.85, Math.min(0.85, panVal));
      out.connect(p);
      tail = p;
    }
    const dryG = ctx.createGain(); dryG.gain.value = 0.35;
    const wetG = ctx.createGain(); wetG.gain.value = 0.96;
    tail.connect(dryG); dryG.connect(this.dry);
    tail.connect(wetG); wetG.connect(this.send);

    // Warm celesta + harmonic shimmer
    for (const [mult, amp, dec] of [[1.0, 1.0, 2.3], [2.0, 0.30, 1.1], [0.5, 0.25, 1.6]]) {
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(freq * mult, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.025 + dec);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + dec + 0.08);
    }
  }

  _startMusicLoop() {
    // Immediate gentle opening chime cascade
    setTimeout(() => {
      const sc = this.activeScale;
      this._playCelestialNote(sc[0], -0.35, 0.36);
      setTimeout(() => this._playCelestialNote(sc[2], 0.35, 0.30), 420);
      setTimeout(() => this._playCelestialNote(sc[4], -0.15, 0.26), 880);
    }, 350);

    const scheduleNextMotif = () => {
      if (this.ready && this.ctx.state === 'running' && !this._echoPlaying && !this._localPlaying) {
        const sc = this.activeScale;
        const count = Math.random() < 0.45 ? 2 : (Math.random() < 0.7 ? 3 : 1);
        for (let k = 0; k < count; k++) {
          const idx = (this._motifStep + k * 2 + Math.floor(Math.random() * 2)) % sc.length;
          const oct = (Math.random() < 0.22 + this.flightEnergy * 0.25) ? 1.0 : 0.5;
          const freq = sc[idx] * oct;
          const pan = -0.65 + Math.random() * 1.30;
          const vel = (0.24 + Math.random() * 0.14) * (1.0 + this.flightEnergy * 0.25);
          setTimeout(() => {
            if (!this._echoPlaying && !this._localPlaying) this._playCelestialNote(freq, pan, vel);
          }, k * (260 + Math.random() * 240));
        }
        this._motifStep = (this._motifStep + 1 + Math.floor(Math.random() * 3)) % sc.length;
      }
      const nextMs = 1750 + Math.random() * 1250 - this.flightEnergy * 450;
      this._motifTimer = setTimeout(scheduleNextMotif, Math.max(950, nextMs));
    };
    this._motifTimer = setTimeout(scheduleNextMotif, 1800);

    // Auto-flowing chord progression every 14 seconds when moodMode === -1
    this._flowTimer = setInterval(() => {
      if (!this.ready || this.moodMode !== -1 || this._echoPlaying || this._localPlaying) return;
      this.autoIdx = (this.autoIdx + 1) % AUTO_FLOW_CYCLE.length;
      const m = MOODS[AUTO_FLOW_CYCLE[this.autoIdx]];
      const boost = this.stage * 180;
      this._applyChord(m.pad, m.scale, m.cutoff + boost);
    }, 14000);
  }

  setStage(stage) {
    this.stage = stage;
    if (this.moodMode !== -1) return;
    const ch = CHORDS[stage];
    this._applyChord(ch.pad, ch.scale, ch.cutoff);
  }

  setMoodMode(mode) {
    this.moodMode = mode;
    if (mode === -1) {
      const m = MOODS[AUTO_FLOW_CYCLE[this.autoIdx]];
      this._applyChord(m.pad, m.scale, m.cutoff + this.stage * 180);
    } else {
      const m = MOODS[mode % MOODS.length];
      this._applyChord(m.pad, m.scale, m.cutoff + this.stage * 150);
    }
  }

  _playEchoNote(freq, dur, vel = 0.75, timbre = 'piano', pan = 0) {
    if (!this.ready || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const out = ctx.createGain();
    out.gain.value = 0.20 * vel;
    let tail = out;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.8, Math.min(0.8, pan));
      out.connect(p);
      tail = p;
    }
    const dryG = ctx.createGain(); dryG.gain.value = timbre === 'musicbox' || timbre === 'bell' ? 0.55 : 0.48;
    const wetG = ctx.createGain(); wetG.gain.value = timbre === 'harp' ? 0.95 : 0.78;
    tail.connect(dryG); dryG.connect(this.dry);
    tail.connect(wetG); wetG.connect(this.send);

    if (timbre === 'piano') {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1750;
      lp.connect(out);
      for (const [m, a, d] of [[1.0, 0.92, dur * 1.4], [2.0, 0.28, dur * 0.75], [0.5, 0.22, dur * 1.1]]) {
        const o = ctx.createOscillator(); o.type = m === 1.0 ? 'triangle' : 'sine';
        o.frequency.setValueAtTime(freq * m, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(a, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.012 + d);
        o.connect(g); g.connect(lp); o.start(t); o.stop(t + d + 0.06);
      }
    } else if (timbre === 'musicbox') {
      for (const [m, a, d] of [[1.0, 0.85, dur * 1.2], [3.0, 0.34, dur * 0.55], [4.0, 0.14, dur * 0.3]]) {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(freq * m, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(a, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.004 + d);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.05);
      }
    } else if (timbre === 'rhodes') {
      for (const [m, det, a, d] of [[1.0, -3, 0.78, dur * 1.5], [1.0, 3, 0.60, dur * 1.4], [2.0, 0, 0.22, dur * 0.55]]) {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(freq * m, t); o.detune.value = det;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(a, t + 0.018);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.018 + d);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.06);
      }
    } else if (timbre === 'bell') {
      for (const [m, a, d] of [[1.0, 0.78, dur * 1.6], [2.0, 0.40, dur * 1.1], [2.756, 0.18, dur * 0.65]]) {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(freq * m, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(a, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.006 + d);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.06);
      }
    } else {
      // 'harp'
      for (const [m, a, d] of [[1.0, 0.88, dur * 1.5], [2.0, 0.36, dur * 0.9]]) {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(freq * m, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(a, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.008 + d);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.06);
      }
    }
  }

  startEchoSong(id, song) {
    if (!song || !song.notes || song.notes.length === 0) return;
    if (this._activeSongId === id && this._echoPlaying) return;
    this.stopEchoSong(false);
    this._activeSongId = id;
    this._echoPlaying = true;
    this._echoStartTime = performance.now() * 0.001;
    this._echoPaused = false;
    this._echoPausedAt = 0;
    this.init();
    if (this.padGain && !this._localPlaying) {
      this.padGain.gain.setTargetAtTime(0.14, this.ctx.currentTime, 0.5);
    }
    const stepMs = (60 / ((song.tempo || 72) * 2)) * 1000;
    const totalSteps = song.steps || 32;
    let step = 0;

    const tick = () => {
      if (!this._echoPlaying || this._activeSongId !== id) return;
      if (this._echoPaused) return;
      if (!this._localPlaying && this.ready && this.ctx.state === 'running') {
        if (song.chords && song.chords[step]) {
          const ch = song.chords[step];
          this._applyChord(ch, this.activeScale, this.baseCutoff);
        }
        for (const [sIdx, freq, vel, dur] of song.notes) {
          if (sIdx === step) {
            const pan = ((sIdx % 7) - 3) * 0.14;
            this._playEchoNote(freq, dur || 1.3, vel || 0.72, song.timbre || 'piano', pan);
          }
        }
      }
      step = (step + 1) % totalSteps;
    };
    tick();
    this._echoSongTimer = setInterval(tick, stepMs);
  }

  stopEchoSong(restorePad = true) {
    if (this._echoSongTimer) {
      clearInterval(this._echoSongTimer);
      this._echoSongTimer = null;
    }
    this._activeSongId = null;
    this._echoPlaying = false;
    this._echoStartTime = 0;
    this._echoPaused = false;
    this._echoPausedAt = 0;
    if (restorePad && this.ready && this.padGain && !this._localPlaying) {
      this.padGain.gain.setTargetAtTime(this._externalMusicDucked ? 0.03 : 0.22, this.ctx.currentTime, 0.7);
    }
  }

  _clearLocalTimers() {
    if (this._localFadeTimer) {
      clearInterval(this._localFadeTimer);
      this._localFadeTimer = null;
    }
    if (this._loadWatchdog) {
      clearTimeout(this._loadWatchdog);
      this._loadWatchdog = null;
    }
  }

  _ensurePlainAudio() {
    if (!this._plainAudio) {
      this._plainAudio = new Audio();
      this._plainAudio.loop = true;
      this._plainAudio.preload = 'auto';
    }
    return this._plainAudio;
  }

  _ensureCorsAudioConnected() {
    if (!this._corsAudio) {
      this._corsAudio = new Audio();
      this._corsAudio.crossOrigin = 'anonymous';
      this._corsAudio.loop = true;
      this._corsAudio.preload = 'auto';
    }
    if (this.ready && this.ctx && this._echoAnalyser && !this._corsMediaSource && typeof this.ctx.createMediaElementSource === 'function') {
      try {
        this._corsMediaSource = this.ctx.createMediaElementSource(this._corsAudio);
        this._corsMediaSource.connect(this._echoAnalyser);
      } catch (_) {
        this._corsMediaSource = null;
      }
    }
    return this._corsAudio;
  }

  _resetPlaybackClock(rawTime = 0) {
    this._clockLastRaw = Math.max(0, Number(rawTime) || 0);
    this._clockLastWallMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._clockActive = false;
  }

  _detachAudioListeners(audioEl) {
    if (!audioEl) return;
    audioEl.onerror = null;
    audioEl.onloadedmetadata = null;
    audioEl.onplaying = null;
    audioEl.oncanplay = null;
    audioEl.onstalled = null;
    try { audioEl.pause(); } catch (_) { /* ignore */ }
  }

  _setEchoGainSmooth(targetVol, rampSec = 0.22) {
    if (!this._echoGain || !this._echoGain.gain) return;
    const g = this._echoGain.gain;
    const v = Math.max(0, Math.min(1.2, Number(targetVol) || 0));
    if (this.ctx && typeof g.setTargetAtTime === 'function') {
      const now = Number(this.ctx.currentTime) || 0;
      g.setTargetAtTime(v, now, Math.max(0.015, rampSec * 0.32));
    } else {
      g.value = v;
    }
  }

  playLocalAudio(id, audioUrl, onFallback = null, opts = {}) {
    if (!audioUrl) {
      if (onFallback) onFallback();
      return;
    }
    if (!this.ready && typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) {
      this.init();
    }
    if (this.ctx && this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
      this.ctx.resume().catch(() => { /* ignore */ });
    }
    if (
      !opts._retriedPlain &&
      this._localAudioId === id &&
      this._localAudioUrl === audioUrl &&
      this._localPlaying &&
      this._localAudio &&
      !this._localAudio.paused &&
      !this._echoPaused
    ) {
      return;
    }
    const token = ++this._playToken;
    this.stopEchoSong(false);
    this._clearLocalTimers();

    const wantCors = Boolean(this.ready && this._echoAnalyser && isCorsFftEligibleUrl(audioUrl, opts));
    let audioEl = null;
    if (wantCors) {
      const candidate = this._ensureCorsAudioConnected();
      if (this._corsMediaSource) {
        audioEl = candidate;
        this._usingCorsFft = true;
        this._detachAudioListeners(this._plainAudio);
      }
    }
    if (!audioEl) {
      audioEl = this._ensurePlainAudio();
      this._usingCorsFft = false;
      this._detachAudioListeners(this._corsAudio);
    }

    this._localAudio = audioEl;
    this._detachAudioListeners(audioEl);

    this._localAudioId = id;
    this._localAudioUrl = audioUrl;
    this._localPlaying = true;
    this._localAudioReady = false;
    this._echoPaused = false;
    this._echoPausedAt = 0;
    this._zeroFftSec = 0;
    this._prevBands32.fill(0);
    this._bandFloor.fill(0);
    this._prevRawBass = 0;
    this._avgRms = 0.12;
    this._agcCeiling = 0.65;
    this._currentPlayArgs = { id, audioUrl, onFallback, opts };
    this._resetPlaybackClock(Number(opts._resumeTime) > 0.2 ? Number(opts._resumeTime) : 0);

    const triggerFallback = () => {
      if (token !== this._playToken) return;
      this._playToken++;
      this._clearLocalTimers();
      this._detachAudioListeners(audioEl);
      this._localPlaying = false;
      this._localAudioReady = false;
      this._localAudioId = null;
      this._localAudioUrl = null;
      this._usingCorsFft = false;
      this._zeroFftSec = 0;
      this._currentPlayArgs = null;
      if (wantCors && !opts._retriedPlain) {
        this.playLocalAudio(id, audioUrl, onFallback, { ...opts, corsSafe: false, _retriedPlain: true });
        return;
      }
      if (onFallback) onFallback();
    };

    let appliedResumeSeek = false;
    const resumeTarget = Number(opts._resumeTime) > 0.2 ? Number(opts._resumeTime) : 0;
    const applyResumeSeekOnce = () => {
      if (!resumeTarget || appliedResumeSeek) return;
      appliedResumeSeek = true;
      try {
        if (Number.isFinite(audioEl.duration) && resumeTarget < audioEl.duration - 0.5) {
          audioEl.currentTime = resumeTarget;
          this._resetPlaybackClock(resumeTarget);
        }
      } catch (_) { /* ignore */ }
    };

    audioEl.onerror = triggerFallback;
    audioEl.onloadedmetadata = () => {
      if (token !== this._playToken) return;
      this._localAudioReady = true;
      applyResumeSeekOnce();
    };
    audioEl.oncanplay = () => {
      if (token !== this._playToken) return;
      this._localAudioReady = true;
      applyResumeSeekOnce();
    };
    audioEl.onplaying = () => {
      if (token !== this._playToken) return;
      this._localAudioReady = true;
      this._resetPlaybackClock(audioEl.currentTime || 0);
      if (this._loadWatchdog) {
        clearTimeout(this._loadWatchdog);
        this._loadWatchdog = null;
      }
    };

    this._loadWatchdog = setTimeout(() => {
      if (token !== this._playToken || this._echoPaused) return;
      if (!this._localAudio || this._localAudio.paused || this._localAudio.readyState < 2) {
        triggerFallback();
      }
    }, 4500);

    audioEl.src = audioUrl;
    const usePostGain = Boolean(this._usingCorsFft && this._echoGain && this.ctx);
    audioEl.volume = usePostGain ? 1.0 : 0.01;
    try { audioEl.currentTime = 0; } catch (_) { /* ignore */ }
    audioEl.load();

    const playPromise = audioEl.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err) => {
        if (token !== this._playToken) return;
        if (err && err.name === 'AbortError') return;
        triggerFallback();
      });
    }

    if (this.ready && this.padGain) {
      this.padGain.gain.setTargetAtTime(0.035, this.ctx.currentTime, 0.5);
    }
    const targetVol = Math.min(1.0, this.musicVolume);
    if (usePostGain) {
      const g = this._echoGain.gain;
      if (typeof g.cancelScheduledValues === 'function') {
        g.cancelScheduledValues(this.ctx.currentTime || 0);
      }
      g.value = 0.02;
      this._setEchoGainSmooth(targetVol, 0.25);
    } else {
      let vol = 0.02;
      this._localFadeTimer = setInterval(() => {
        if (token !== this._playToken || !this._localPlaying || !this._localAudio) {
          if (this._localFadeTimer) {
            clearInterval(this._localFadeTimer);
            this._localFadeTimer = null;
          }
          return;
        }
        vol = Math.min(targetVol, vol + 0.06);
        this._localAudio.volume = Math.max(0, Math.min(1.0, vol));
        if (vol >= targetVol) {
          clearInterval(this._localFadeTimer);
          this._localFadeTimer = null;
        }
      }, 45);
    }
  }

  stopLocalAudio() {
    if (!this._localAudio && !this._localPlaying) return;
    const token = ++this._playToken;
    this._localPlaying = false;
    this._localAudioReady = false;
    this._localAudioId = null;
    this._localAudioUrl = null;
    this._usingCorsFft = false;
    this._zeroFftSec = 0;
    this._prevBands32.fill(0);
    this._bandFloor.fill(0);
    this._prevRawBass = 0;
    this._avgRms = 0.12;
    this._agcCeiling = 0.65;
    this._currentPlayArgs = null;
    this._echoPaused = false;
    this._echoPausedAt = 0;
    this._resetPlaybackClock(0);
    this._clearLocalTimers();
    const audioEl = this._localAudio;
    if (audioEl) {
      audioEl.onerror = null;
      audioEl.onloadedmetadata = null;
      audioEl.onplaying = null;
      audioEl.oncanplay = null;
      audioEl.onstalled = null;
    }
    if (audioEl && !audioEl.paused) {
      let vol = audioEl.volume;
      this._localFadeTimer = setInterval(() => {
        if (token !== this._playToken) {
          if (this._localFadeTimer) {
            clearInterval(this._localFadeTimer);
            this._localFadeTimer = null;
          }
          return;
        }
        vol = Math.max(0, vol - 0.08);
        audioEl.volume = vol;
        if (vol <= 0.01) {
          clearInterval(this._localFadeTimer);
          this._localFadeTimer = null;
          audioEl.pause();
        }
      }, 40);
    }
    if (this.ready && this.padGain && !this._echoPlaying) {
      this.padGain.gain.setTargetAtTime(this._externalMusicDucked ? 0.03 : 0.22, this.ctx.currentTime, 0.8);
    }
  }

  setExternalMusicDuck(ducked) {
    this._externalMusicDucked = Boolean(ducked);
    if (this.ready && this.padGain && !this._localPlaying && !this._echoPlaying) {
      this.padGain.gain.setTargetAtTime(this._externalMusicDucked ? 0.03 : 0.22, this.ctx.currentTime, 0.5);
    }
  }

  isLocalAudioPlaying() {
    return !!(this._localAudio && this._localPlaying && !this._localAudio.paused);
  }

  getSyncedPlaybackTime() {
    if (this._localPlaying && this._localAudio) {
      if (!this._localAudioReady || this._localAudio.readyState < 1) {
        return 0;
      }
      const raw = this._localAudio.currentTime || 0;
      const outLatency = (this._usingCorsFft && this.ctx)
        ? Math.min(0.18, (Number(this.ctx.baseLatency) || 0) + (Number(this.ctx.outputLatency) || 0))
        : 0;
      if (this._localAudio.paused || this._echoPaused || this._localAudio.readyState < 3) {
        this._clockLastRaw = raw;
        this._clockLastWallMs = performance.now();
        this._clockActive = false;
        return Math.max(0, raw - outLatency);
      }
      const nowMs = performance.now();
      if (!this._clockActive || Math.abs(raw - this._clockLastRaw) > 0.001) {
        this._clockLastRaw = raw;
        this._clockLastWallMs = nowMs;
        this._clockActive = true;
      }
      const rate = Number(this._localAudio.playbackRate) || 1;
      const subDelta = Math.min(0.12, Math.max(0, (nowMs - this._clockLastWallMs) * 0.001) * rate);
      return Math.max(0, this._clockLastRaw + subDelta - outLatency);
    }
    return null;
  }

  getEchoPlaybackTime() {
    if (this._localAudio && this._localPlaying && this._localAudioReady && this._localAudio.readyState >= 1) {
      return this._localAudio.currentTime || 0;
    }
    if (this._echoPlaying && this._echoStartTime > 0) {
      const refNow = this._echoPaused && this._echoPausedAt > 0 ? this._echoPausedAt : performance.now() * 0.001;
      return Math.max(0, refNow - this._echoStartTime);
    }
    return 0;
  }

  pauseEchoPlayback() {
    if (this._echoPaused) return;
    this._echoPaused = true;
    this._echoPausedAt = performance.now() * 0.001;
    this._clearLocalTimers();
    if (this._localAudio && this._localPlaying && !this._localAudio.paused) {
      this._localAudio.pause();
      this._resetPlaybackClock(this._localAudio.currentTime || 0);
    }
  }

  resumeEchoPlayback() {
    if (!this._echoPaused) return;
    if (this._echoPlaying && this._echoPausedAt > 0) {
      this._echoStartTime += performance.now() * 0.001 - this._echoPausedAt;
    }
    this._echoPaused = false;
    this._echoPausedAt = 0;
    if (this._localAudio && this._localPlaying) {
      if (this._usingCorsFft && this._echoGain && this.ctx) {
        this._localAudio.volume = 1.0;
        this._setEchoGainSmooth(Math.min(1.0, this.musicVolume), 0.12);
      } else {
        this._localAudio.volume = Math.min(1.0, this.musicVolume);
      }
      this._resetPlaybackClock(this._localAudio.currentTime || 0);
      this._localAudio.play().catch(() => { /* autoplay guard */ });
    }
  }

  isEchoPaused() {
    return Boolean(this._echoPaused);
  }

  getEchoDuration() {
    if (this._localPlaying) {
      if (this._localAudioReady && this._localAudio && Number.isFinite(this._localAudio.duration) && this._localAudio.duration > 0) {
        return this._localAudio.duration;
      }
      return 0;
    }
    return 25.2;
  }

  seekEchoPlayback(ratio) {
    const r = Math.max(0, Math.min(1, ratio));
    if (this._localAudio && this._localPlaying && Number.isFinite(this._localAudio.duration) && this._localAudio.duration > 0) {
      const nextTime = r * this._localAudio.duration;
      this._localAudio.currentTime = nextTime;
      this._resetPlaybackClock(nextTime);
      return true;
    }
    return false;
  }

  setMusicVolume(v) {
    this.musicVolume = Math.max(0, Math.min(1.2, v));
    if (this._localAudio && this._localPlaying) {
      if (this._usingCorsFft && this._echoGain && this.ctx) {
        this._localAudio.volume = 1.0;
        this._setEchoGainSmooth(Math.min(1.0, this.musicVolume), 0.08);
      } else {
        this._localAudio.volume = Math.min(1.0, this.musicVolume);
      }
    }
    if (!this.ready) return;
    this.master.gain.setTargetAtTime(this.musicVolume, this.ctx.currentTime, 0.12);
  }

  sampleAudioSpectrum(dt, t, externalActive = false) {
    const safeDt = Math.max(0.001, Math.min(0.05, dt || 0.016));
    if (this._beatCooldown > 0) {
      this._beatCooldown = Math.max(0, this._beatCooldown - safeDt);
    }
    this._beatPulse = Math.max(0, this._beatPulse - safeDt * 6.5);

    let targetBass = 0;
    let targetMid = 0;
    let targetHigh = 0;
    let rms = 0;
    let rmsFlux = 0;
    let isLiveFft = false;

    const activeLocalCors = Boolean(
      this._localPlaying &&
      !this._echoPaused &&
      this._usingCorsFft &&
      this._localAudioReady &&
      this._echoAnalyser,
    );
    const activeSynth = Boolean(!this._localPlaying && !externalActive && this.ready && this._synthAnalyser);

    const hasSimMusic = Boolean((this._localPlaying && !this._echoPaused) || externalActive || this._echoPlaying);
    const bandDecay = 1 - Math.exp(-safeDt * 28.0);
    const macroDecay = 1 - Math.exp(-safeDt * 22.0);

    const analyser = activeLocalCors ? this._echoAnalyser : (activeSynth ? this._synthAnalyser : null);
    if (analyser && typeof analyser.getByteFrequencyData === 'function') {
      if (this._fftBins.length !== analyser.frequencyBinCount) {
        this._fftBins = new Uint8Array(analyser.frequencyBinCount);
      }
      analyser.getByteFrequencyData(this._fftBins);
      const bins = this._fftBins;
      const n = bins.length || 1;
      let rawPeak = 0;
      for (let i = 0; i < n; i++) {
        if (bins[i] > rawPeak) rawPeak = bins[i];
      }

      if (
        activeLocalCors &&
        this._localAudio &&
        !this._localAudio.paused &&
        this._localAudio.readyState >= 3 &&
        this._localAudio.currentTime > 0.7 &&
        this._localAudio.volume > 0.25 &&
        !isLocalOrSameOriginAudioUrl(this._localAudioUrl)
      ) {
        if (rawPeak === 0) {
          this._zeroFftSec += safeDt;
          if (this._zeroFftSec >= 1.6 && this._currentPlayArgs && !(this._currentPlayArgs.opts && this._currentPlayArgs.opts._retriedPlain)) {
            const a = this._currentPlayArgs;
            const resumeSec = Math.max(0, Number(this._localAudio.currentTime) || 0);
            this._zeroFftSec = 0;
            this.playLocalAudio(a.id, a.audioUrl, a.onFallback, {
              ...(a.opts || {}),
              corsSafe: false,
              _retriedPlain: true,
              _resumeTime: resumeSec,
            });
          }
        } else {
          this._zeroFftSec = 0;
        }
      }

      if (typeof analyser.getByteTimeDomainData === 'function') {
        const tdLen = analyser.fftSize || n * 2;
        if (!this._timeDomain || this._timeDomain.length !== tdLen) {
          this._timeDomain = new Uint8Array(tdLen);
        }
        analyser.getByteTimeDomainData(this._timeDomain);
        let sumSq = 0;
        for (let i = 0; i < tdLen; i++) {
          const d = this._timeDomain[i] - 128;
          sumSq += d * d;
        }
        rms = Math.sqrt(sumSq / tdLen) / 128;
        rmsFlux = Math.max(0, rms - this._avgRms);
        this._avgRms += (rms - this._avgRms) * Math.min(1, safeDt * 5.2);
      }

      // Compute 32 logarithmic musical frequency bands (55 Hz .. 8.5 kHz) with local contrast + AGC
      const sampleRate = (this.ctx && this.ctx.sampleRate) || 48000;
      const binHz = sampleRate / (n * 2);
      const rawLogBands = new Float32Array(32);
      let framePeak = 0;
      const fMin = 55;
      const fRatio = 8500 / fMin;
      for (let i = 0; i < 32; i++) {
        const fLo = fMin * Math.pow(fRatio, i / 32);
        const fHi = fMin * Math.pow(fRatio, (i + 1) / 32);
        const biLo = Math.max(1, Math.min(n - 1, Math.floor(fLo / binHz)));
        const biHi = Math.max(biLo, Math.min(n - 1, Math.ceil(fHi / binHz)));
        let sum = 0;
        let peak = 0;
        for (let b = biLo; b <= biHi; b++) {
          const val = bins[b] / 255;
          sum += val;
          if (val > peak) peak = val;
        }
        const avg = sum / Math.max(1, biHi - biLo + 1);
        const bandVal = avg * 0.6 + peak * 0.4;
        rawLogBands[i] = bandVal;
        if (bandVal > framePeak) framePeak = bandVal;
      }

      if (framePeak > this._agcCeiling) {
        this._agcCeiling = framePeak;
      } else {
        this._agcCeiling = Math.max(0.36, this._agcCeiling - safeDt * 0.22);
      }
      const agcDiv = Math.max(0.36, this._agcCeiling);
      const floorRate = Math.min(1, safeDt * 3.0);

      let bSum = 0;
      let mSum = 0;
      let hSum = 0;
      for (let i = 0; i < 32; i++) {
        const norm = Math.min(1, rawLogBands[i] / agcDiv);
        const shaped = Math.pow(norm, 1.25);
        this._bandFloor[i] += (shaped - this._bandFloor[i]) * floorRate;
        const crest = Math.max(0, shaped - this._bandFloor[i]);
        const flux = Math.max(0, shaped - this._prevBands32[i]);
        this._prevBands32[i] = shaped;
        const bandTarget = Math.min(1, shaped * 0.62 + Math.min(1, crest * 2.6 + flux * 1.4) * 0.58);
        const cur = this._bands32[i];
        const nextBand = bandTarget >= cur ? bandTarget : cur + (bandTarget - cur) * bandDecay;
        this._bands32[i] = nextBand;
        if (i <= 5) bSum += nextBand;
        else if (i <= 18) mSum += nextBand;
        else hSum += nextBand;
      }

      targetBass = Math.min(1, (bSum / 6) + rmsFlux * 1.25);
      targetMid = Math.min(1, mSum / 13);
      targetHigh = Math.min(1, hSum / 13);
      isLiveFft = true;
    } else if (hasSimMusic) {
      // Smooth musical fallback for non-CORS remote streams / LX Music so visuals stay alive & never mute
      const beatWave = Math.pow(0.5 + 0.5 * Math.sin(t * 4.2), 3.0);
      targetBass = 0.20 + 0.34 * beatWave + 0.08 * Math.sin(t * 2.1);
      targetMid = 0.22 + 0.26 * (0.5 + 0.5 * Math.sin(t * 2.9 + 0.9));
      targetHigh = 0.16 + 0.22 * (0.5 + 0.5 * Math.sin(t * 6.4 + 1.8));
    }

    const sp = this._spectrum;
    sp.bass = targetBass >= sp.bass ? targetBass : sp.bass + (targetBass - sp.bass) * macroDecay;
    sp.mid = targetMid >= sp.mid ? targetMid : sp.mid + (targetMid - sp.mid) * macroDecay;
    sp.high = targetHigh >= sp.high ? targetHigh : sp.high + (targetHigh - sp.high) * macroDecay;
    sp.energy = sp.bass * 0.48 + sp.mid * 0.34 + sp.high * 0.18;
    sp.isLiveFft = isLiveFft;

    // Trigger transient beat pulse from rapid low/mid onset flux & RMS transient for 16th-note tracking
    const bassFlux = Math.max(0, targetBass - this._prevRawBass);
    this._prevRawBass = targetBass;
    const hitBeat = (
      (targetBass > Math.max(0.18, this._avgBass * 1.16) && bassFlux > 0.045) ||
      (rmsFlux > 0.065 && (targetBass > 0.15 || targetMid > 0.20)) ||
      targetBass > Math.max(0.24, this._avgBass * 1.28)
    );
    let beatHit = false;
    if (hitBeat && this._beatCooldown <= 0) {
      this._beatPulse = 1.0;
      this._beatCooldown = 0.11;
      beatHit = true;
    }
    this._avgBass += (sp.bass - this._avgBass) * Math.min(1, safeDt * 2.2);
    sp.beatPulse = this._beatPulse;
    sp.beatHit = beatHit;

    // Detect sustained high-energy chorus climaxes from energy lift, fullness & beat density
    if (this._chorusOnsetCd > 0) {
      this._chorusOnsetCd = Math.max(0, this._chorusOnsetCd - safeDt);
    }
    const activeMusic = isLiveFft || hasSimMusic;
    let chorusOnset = false;
    if (activeMusic) {
      this._shortEnergy += (sp.energy - this._shortEnergy) * Math.min(1, safeDt * 1.45);
      this._longEnergy += (sp.energy - this._longEnergy) * Math.min(1, safeDt * 0.16);
      this._beatDensity = Math.max(0, this._beatDensity * Math.exp(-safeDt * 0.42) + (beatHit ? 0.34 : 0));

      const lift = Math.max(0, this._shortEnergy - Math.max(0.24, this._longEnergy * 1.10));
      const densityScore = Math.min(1, this._beatDensity / 1.35);
      const fullness = Math.max(0, Math.min(1, (this._shortEnergy - 0.34) / 0.30));
      const targetChorus = Math.max(
        0,
        Math.min(1, fullness * 0.55 + Math.min(1, lift * 4.2) * 0.30 + densityScore * 0.35),
      );
      const cRate = targetChorus >= this._chorusLevel ? safeDt * 1.25 : safeDt * 0.45;
      this._chorusLevel += (targetChorus - this._chorusLevel) * Math.min(1, cRate);

      if (this._chorusHoldSec > 0) {
        this._chorusHoldSec = Math.max(0, this._chorusHoldSec - safeDt);
      }
      const wasActive = this._chorusActive;
      if (!this._chorusActive && this._chorusLevel >= 0.58) {
        this._chorusActive = true;
        this._chorusHoldSec = 4.5;
      } else if (this._chorusActive && this._chorusHoldSec <= 0 && this._chorusLevel < 0.34) {
        this._chorusActive = false;
      }
      if (!wasActive && this._chorusActive && this._chorusOnsetCd <= 0) {
        chorusOnset = true;
        this._chorusOnsetCd = 14.0;
      }
    } else {
      this._shortEnergy += (0 - this._shortEnergy) * Math.min(1, safeDt * 2.5);
      this._beatDensity = Math.max(0, this._beatDensity * Math.exp(-safeDt * 1.8));
      this._chorusLevel += (0 - this._chorusLevel) * Math.min(1, safeDt * 1.6);
      this._chorusHoldSec = 0;
      this._chorusActive = false;
    }
    sp.chorusLevel = this._chorusLevel;
    sp.chorusActive = this._chorusActive;
    sp.chorusOnset = chorusOnset;

    if (!isLiveFft) {
      if (hasSimMusic) {
        for (let i = 0; i < 32; i++) {
          const tf = i / 31;
          const zone = tf < 0.33
            ? sp.bass
            : (tf < 0.72 ? sp.mid : sp.high);
          const harmonic = 0.5 + 0.5 * Math.sin(t * 4.4 + i * 0.48);
          const simVal = Math.max(0, Math.min(1, zone * 0.85 + harmonic * 0.22 + sp.beatPulse * (0.28 - tf * 0.16)));
          const cur = this._bands32[i];
          this._bands32[i] = simVal >= cur ? simVal : cur + (simVal - cur) * bandDecay;
        }
      } else {
        for (let i = 0; i < 32; i++) {
          this._bands32[i] += (0 - this._bands32[i]) * bandDecay;
        }
      }
    }
    return sp;
  }

  setRainLevel(level) {
    if (!this.ready || !this.rainGainNode) return;
    this.rainGainNode.gain.setTargetAtTime(0.032 * Math.max(0, Math.min(1.5, level)), this.ctx.currentTime, 0.5);
  }

  setSpeed(sp) {
    this.flightEnergy = Math.min(1.0, sp / 16.5);
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.windGain.gain.setTargetAtTime(Math.min(0.24, sp * 0.013), now, 0.15);
    this.windFilter.frequency.setTargetAtTime(220 + sp * 55, now, 0.2);
    this.padFilter.frequency.setTargetAtTime(this.baseCutoff + this.flightEnergy * 550, now, 0.6);
  }

  updateListener(pos, fwd, up) {
    if (!this.ready) return;
    const L = this.ctx.listener;
    if (L.positionX) {
      L.positionX.value = pos.x; L.positionY.value = pos.y; L.positionZ.value = pos.z;
      L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z;
      L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z;
    } else {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  }

  _out(pos, sendAmt = 0.85) {
    const ctx = this.ctx;
    const out = ctx.createGain();
    let tail = out;
    if (pos) {
      const p = ctx.createPanner();
      p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
      p.refDistance = 6; p.maxDistance = 500; p.rolloffFactor = 1.0;
      if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
      else p.setPosition(pos.x, pos.y, pos.z);
      out.connect(p); tail = p;
    }
    tail.connect(this.dry);
    const s = ctx.createGain(); s.gain.value = sendAmt;
    tail.connect(s); s.connect(this.send);
    return out;
  }

  chime(pos, freq, vel = 1, opts = {}) {
    if (!this.ready) return;
    const qOff = opts.quantize === false ? 0 : this._quantizeOffset();
    const delaySec = Math.max(0, Number(opts.delay) || 0);
    const ctx = this.ctx, t = ctx.currentTime + 0.005 + qOff + delaySec;
    const out = this._out(pos, opts.send ?? 0.85);
    out.gain.value = 0.2 * vel;
    const atk = opts.attack ?? 0.004;
    const parts = [[1, 1, 1.8], [2.003, 0.42, 0.9], [3.011, 0.2, 0.45], [4.24, 0.08, 0.22], [0.5, 0.22, 1.3]];
    for (const [m, a, d0] of parts) {
      const dec = d0 * (opts.decay ?? 1);
      const o = ctx.createOscillator(); o.type = 'sine';
      const f = freq * m;
      o.frequency.setValueAtTime(f * 0.94, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.02);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dec);
      o.connect(g); g.connect(out);
      o.start(t); o.stop(t + atk + dec + 0.05);
    }
  }

  /** Soft staggered pentatonic chord ornament (max 3 gentle notes). */
  chordChime(pos, freqs, vel = 0.36, opts = {}) {
    if (!this.ready || !Array.isArray(freqs) || freqs.length === 0) return;
    const stagger = Math.max(0.02, Number(opts.stagger) || 0.058);
    const decay = opts.decay ?? 1.55;
    const send = opts.send ?? 0.95;
    const count = Math.min(3, freqs.length);
    for (let i = 0; i < count; i++) {
      const f = Number(freqs[i]);
      if (!Number.isFinite(f) || f <= 0) continue;
      const weight = i === 0 ? 1.0 : (i === 1 ? 0.72 : 0.56);
      this.chime(pos, f, vel * weight, {
        decay,
        send,
        attack: 0.010 + i * 0.004,
        quantize: i === 0 && opts.quantize !== false,
        delay: i * stagger,
      });
    }
  }

  /**
   * Gentle pentatonic-locked spatial realm instruments:
   * - 'kalimba': macro_leaf dewdrop raindrop pluck
   * - 'marimba': biolum_ocean underwater jellyfish bell
   * - 'crystalHarp': starlit_ruins luminous quartz harp string
   * - 'sporeEcho': deep_forest ethereal mushroom harmonic cloud
   */
  playInstrument(kind, pos, noteIdx = 0, opts = {}) {
    if (!this.ready || !this.ctx || (this.ctx.state && this.ctx.state !== 'running')) return;
    const ctx = this.ctx;
    const sc = Array.isArray(this.activeScale) && this.activeScale.length > 0
      ? this.activeScale
      : [523.25, 587.33, 659.25, 783.99, 880.0];
    const len = sc.length;
    const wrapped = ((Math.floor(noteIdx) % len) + len) % len;
    const octShift = noteIdx >= len ? 1.25 : 1.0;
    const baseFreq = Math.max(180, Math.min(1760, sc[wrapped] * octShift));
    const vel = Math.max(0.05, Math.min(1.2, Number(opts.vel) || 0.72));
    const delay = Math.max(0, Number(opts.delay) || 0);
    const t = ctx.currentTime + 0.005 + delay;

    if (kind === 'kalimba') {
      const out = this._out(pos, opts.send ?? 0.72);
      out.gain.value = 0.22 * vel;
      const partials = [
        ['triangle', baseFreq * 0.5, 0.85, 0.62],
        ['sine', baseFreq, 0.55, 0.45],
        ['sine', Math.min(3500, baseFreq * 2.98), 0.16, 0.14],
      ];
      for (const [type, freq, amp, dec] of partials) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(freq, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(amp, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.006 + dec);
        o.connect(g);
        g.connect(out);
        o.start(t);
        o.stop(t + dec + 0.04);
      }
      return;
    }

    if (kind === 'marimba') {
      const out = this._out(pos, opts.send ?? 0.88);
      out.gain.value = 0.24 * vel;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1250;
      lp.connect(out);
      const partials = [
        ['sine', baseFreq * 0.5, 0.92, 0.95],
        ['sine', baseFreq, 0.44, 0.52],
        ['sine', baseFreq * 2.0, 0.14, 0.18],
      ];
      for (const [type, freq, amp, dec] of partials) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(freq * 0.985, t);
        o.frequency.exponentialRampToValueAtTime(freq, t + 0.015);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(amp, t + 0.010);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.010 + dec);
        o.connect(g);
        g.connect(lp);
        o.start(t);
        o.stop(t + dec + 0.05);
      }
      return;
    }

    if (kind === 'crystalHarp') {
      const out = this._out(pos, opts.send ?? 0.96);
      out.gain.value = 0.18 * vel;
      const partials = [
        [baseFreq, 0.90, 1.85],
        [Math.min(3800, baseFreq * 2.004), 0.36, 1.15],
        [Math.min(4400, baseFreq * 3.01), 0.15, 0.58],
      ];
      for (const [freq, amp, dec] of partials) {
        const o = ctx.createOscillator();
        o.type = 'sine';
        o.frequency.setValueAtTime(freq, t);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(amp, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.008 + dec);
        o.connect(g);
        g.connect(out);
        o.start(t);
        o.stop(t + dec + 0.06);
      }
      return;
    }

    // 'sporeEcho': ethereal swelling forest choir dyad/triad
    const out = this._out(pos, opts.send ?? 0.96);
    out.gain.value = 0.16 * vel;
    const voices = [baseFreq * 0.5, baseFreq * 0.75, baseFreq];
    for (let i = 0; i < voices.length; i++) {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(voices[i], t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(i === 0 ? 0.65 : 0.45, t + 0.09);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.25);
      o.connect(g);
      g.connect(out);
      o.start(t);
      o.stop(t + 2.32);
    }
  }

  /**
   * Plucked pentatonic Sky Harp synthesizer with warm lowpass transient & lush cathedral reverb.
   * pitchIndex 0..9 maps from long bass strings (0) to short crystalline high strings (9).
   */
  playHarpPluck(pos, pitchIndex = 4, opts = {}) {
    if (!this.ready || !this.ctx || (this.ctx.state && this.ctx.state !== 'running')) return;
    const ctx = this.ctx;
    const sc = Array.isArray(this.activeScale) && this.activeScale.length > 0
      ? this.activeScale
      : [523.25, 587.33, 659.25, 783.99, 880.0];
    const len = sc.length;
    const idx = Math.max(0, Math.min(11, Math.round(pitchIndex)));
    const deg = idx % len;
    const oct = Math.floor(idx / len);
    const freq = Math.max(175, Math.min(2050, sc[deg] * 0.55 * Math.pow(2, oct)));
    const vel = Math.max(0.05, Math.min(1.2, Number(opts.vel) || 0.78));
    const t = ctx.currentTime + 0.004 + Math.max(0, Number(opts.delay) || 0);

    const out = this._out(pos, opts.send ?? 0.95);
    out.gain.value = 0.22 * vel;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.Q.value = 1.15;
    lp.frequency.setValueAtTime(Math.min(5400, freq * 5.4), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.65), t + 0.45);
    lp.connect(out);

    const partials = [
      ['triangle', freq, 0.92, 2.05],
      ['sine', Math.min(4200, freq * 2.0), 0.40, 1.32],
      ['sine', Math.min(4800, freq * 3.005), 0.16, 0.52],
    ];
    for (const [type, f, amp, dec] of partials) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.006 + dec);
      o.connect(g);
      g.connect(lp);
      o.start(t);
      o.stop(t + dec + 0.06);
    }
  }

  plip(pos, vel = 1) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.002;
    const out = this._out(pos, 0.35);
    out.gain.value = 0.14 * vel;
    const o = ctx.createOscillator(); o.type = 'sine';
    const f0 = 1700 + Math.random() * 900;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.35, t + 0.05);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(1, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.15);
  }

  swipeBreeze(intensity = 0.6) {
    if (!this.ready) return;
    const nowMs = performance.now();
    if (nowMs - this._lastSwipe < 180) return;
    this._lastSwipe = nowMs;
    const ctx = this.ctx, t = ctx.currentTime + 0.005;
    const out = this._out(null, 0.65);
    out.gain.value = 0.14 * Math.min(1.2, Math.max(0.25, intensity));
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.6;
    bp.frequency.setValueAtTime(520, t);
    bp.frequency.exponentialRampToValueAtTime(1650, t + 0.14);
    bp.frequency.exponentialRampToValueAtTime(640, t + 0.28);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.45, t + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    src.connect(bp); bp.connect(g); g.connect(out);
    src.start(t, Math.random() * 2.5); src.stop(t + 0.32);
  }

  discoverChime(isRare = false) {
    if (!this.ready) return;
    const sc = this.activeScale;
    const seq = isRare
      ? [sc[0], sc[2], sc[3], sc[4], sc[6], sc[2] * 2]
      : [sc[0], sc[2], sc[4], sc[6]];
    seq.forEach((f, i) => {
      setTimeout(() => this.chime(null, f, isRare ? 0.62 : 0.48, { decay: isRare ? 1.55 : 1.15, send: 0.95, quantize: false }), i * 75);
    });
  }

  wingFlap(intensity = 0.5) {
    if (!this.ready) return;
    const nowMs = performance.now();
    if (nowMs - this._lastFlap < 240) return;
    this._lastFlap = nowMs;
    const ctx = this.ctx, t = ctx.currentTime + 0.004;
    const out = this._out(null, 0.3);
    out.gain.value = 0.042 * Math.min(1.2, Math.max(0.2, intensity));
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.8;
    lp.frequency.setValueAtTime(220, t);
    lp.frequency.exponentialRampToValueAtTime(480, t + 0.08);
    lp.frequency.exponentialRampToValueAtTime(200, t + 0.20);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.21);
    src.connect(lp); lp.connect(g); g.connect(out);
    src.start(t, Math.random() * 2.0); src.stop(t + 0.24);
  }

  portalWarp() {
    if (!this.ready) return;
    const sc = this.activeScale;
    [sc[0], sc[1], sc[2], sc[4], sc[6], sc[0] * 2].forEach((f, i) => {
      setTimeout(() => this.chime(null, f, 0.56, { decay: 1.5, send: 1.0, quantize: false }), i * 65);
    });
    const ctx = this.ctx, t = ctx.currentTime + 0.01;
    const out = this._out(null, 0.9); out.gain.value = 0.22;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(160, t);
    bp.frequency.exponentialRampToValueAtTime(1400, t + 0.45);
    bp.frequency.exponentialRampToValueAtTime(320, t + 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.65, t + 0.22);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    src.connect(bp); bp.connect(g); g.connect(out);
    src.start(t, Math.random() * 2.0); src.stop(t + 1.0);
  }

  pulse() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime + 0.005;
    const out = this._out(null, 0.9);
    out.gain.value = 0.46;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(2800, t + 0.7);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
    src.connect(bp); bp.connect(g); g.connect(out); src.start(t, Math.random() * 3); src.stop(t + 1);
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.5);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t); og.gain.exponentialRampToValueAtTime(0.55, t + 0.01); og.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.7);
  }

  finale() {
    if (!this.ready) return;
    const sc = CHORDS[3].scale;
    const notes = [...sc.map((f) => f * 0.5), ...sc, sc[0] * 2, sc[2] * 2];
    notes.forEach((f, i) => setTimeout(() => this.chime(null, f, 0.55, { decay: 1.7, send: 1.0 }), i * 140));
    const t = this.ctx.currentTime;
    const out = this._out(null, 1.0); out.gain.value = 0.52;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(36, t + 1.4);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.75, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.8);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 2);
  }
}
