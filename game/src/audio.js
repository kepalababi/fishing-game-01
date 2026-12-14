// Procedural WebAudio for Tideledger: no audio files, everything is
// oscillators and filtered noise made on the spot. The context only
// starts after the player's first gesture, as browsers require.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ambientOn = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startAmbient();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, dur, { type = 'sine', gain = 0.16, slide = 0, delay = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise(dur, { gain = 0.12, freq = 900, q = 0.8, delay = 0, slideTo = 0 } = {}) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t0);
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    filter.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(t0);
  }

  startAmbient() {
    if (!this.ctx || this.ambientOn) return;
    this.ambientOn = true;
    // A slow wash of filtered noise for the harbour water, breathing
    // in and out on an eight-second swell.
    const len = this.ctx.sampleRate * 4;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = last * 0.97 + (Math.random() * 2 - 1) * 0.03;
      data[i] = last * 3.2;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const g = this.ctx.createGain();
    g.gain.value = 0.05;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 0.125;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 0.028;
    lfo.connect(lfoGain).connect(g.gain);
    src.connect(filter).connect(g).connect(this.master);
    src.start();
    lfo.start();
  }

  cast() { this.noise(0.42, { gain: 0.1, freq: 1600, slideTo: 500, q: 1.4 }); }
  splash(big = false) {
    this.noise(big ? 0.55 : 0.3, { gain: big ? 0.22 : 0.13, freq: 750, slideTo: 240, q: 0.6 });
    this.tone(190, 0.22, { type: 'sine', gain: 0.07, slide: -90 });
  }
  nibble() { this.tone(660, 0.07, { type: 'triangle', gain: 0.06 }); }
  bite() {
    this.tone(880, 0.12, { type: 'triangle', gain: 0.16 });
    this.tone(1320, 0.16, { type: 'triangle', gain: 0.14, delay: 0.09 });
  }
  hook() { this.noise(0.16, { gain: 0.14, freq: 2200, slideTo: 700, q: 1.2 }); }
  reelClick() { this.tone(1500 + Math.random() * 500, 0.03, { type: 'square', gain: 0.025 }); }
  strain() { this.tone(96, 0.2, { type: 'sawtooth', gain: 0.045, slide: 40 }); }
  snap() {
    this.noise(0.1, { gain: 0.2, freq: 3200, q: 2 });
    this.tone(520, 0.3, { type: 'triangle', gain: 0.12, slide: -380, delay: 0.03 });
  }
  escape() { this.splash(false); this.tone(392, 0.35, { type: 'triangle', gain: 0.08, slide: -140 }); }
  catchJingle(rare = false) {
    const notes = rare ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((n, i) => this.tone(n, 0.34, { type: 'triangle', gain: 0.13, delay: i * 0.09 }));
  }
  coin() {
    this.tone(1568, 0.09, { type: 'square', gain: 0.05 });
    this.tone(2093, 0.22, { type: 'square', gain: 0.045, delay: 0.07 });
  }
  buy() { this.coin(); this.tone(784, 0.2, { type: 'triangle', gain: 0.1, delay: 0.12 }); }
  deny() { this.tone(220, 0.18, { type: 'triangle', gain: 0.09, slide: -60 }); }
  gull() { this.tone(1180, 0.28, { type: 'sawtooth', gain: 0.018, slide: -420 }); }
  bell() {
    this.tone(659, 1.4, { type: 'sine', gain: 0.14 });
    this.tone(988, 1.1, { type: 'sine', gain: 0.06 });
    this.tone(659, 1.4, { type: 'sine', gain: 0.11, delay: 0.55 });
  }
}
