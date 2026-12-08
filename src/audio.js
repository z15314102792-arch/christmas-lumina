/**
 * Pure Web Audio API Celestial Music Box & Interaction Soundscape
 * Zero external audio files — instant playback on mobile & desktop.
 */
export class Soundscape {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.delay = null;
    this.enabled = false;
    this.musicTimer = null;
    this.stepIndex = 0;

    // Dreamy celesta arpeggio inspired by "We Wish You a Merry Christmas" & winter nocturne
    this.melody = [
      // Bar 1-2
      [392.0, 0.5], [523.25, 0.5], [523.25, 0.25], [587.33, 0.25], [523.25, 0.25], [493.88, 0.25],
      [440.0, 0.5], [440.0, 0.5], [440.0, 0.5],
      // Bar 3-4
      [587.33, 0.5], [587.33, 0.25], [659.25, 0.25], [587.33, 0.25], [523.25, 0.25],
      [493.88, 0.5], [392.0, 0.5], [392.0, 0.5],
      // Bar 5-6
      [659.25, 0.5], [659.25, 0.25], [698.46, 0.25], [659.25, 0.25], [587.33, 0.25],
      [523.25, 0.5], [440.0, 0.5], [392.0, 0.25], [392.0, 0.25],
      // Bar 7-8
      [440.0, 0.5], [587.33, 0.5], [493.88, 0.5], [523.25, 1.0],
      // Shimmering rest chord
      [783.99, 0.5], [1046.5, 0.9],
    ];
  }

  _ensureContext() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.28;

    // Warm shimmer stereo echo
    this.delay = this.ctx.createDelay(1.0);
    this.delay.delayTime.value = 0.34;
    const fb = this.ctx.createGain();
    fb.gain.value = 0.36;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2800;

    this.master.connect(this.ctx.destination);
    this.master.connect(this.delay);
    this.delay.connect(lp);
    lp.connect(fb);
    fb.connect(this.delay);
    lp.connect(this.ctx.destination);
  }

  toggle() {
    if (!this.enabled) {
      this.start();
    } else {
      this.stop();
    }
    return this.enabled;
  }

  start() {
    this._ensureContext();
    if (!this.ctx) return;
    this.enabled = true;
    if (this.master) {
      this.master.gain.setTargetAtTime(0.28, this.ctx.currentTime, 0.15);
    }
    if (!this.musicTimer) {
      this._scheduleNextNote();
    }
  }

  stop() {
    this.enabled = false;
    if (this.musicTimer) {
      clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.12);
    }
  }

  _scheduleNextNote() {
    if (!this.enabled || !this.ctx) return;
    const [freq, beats] = this.melody[this.stepIndex % this.melody.length];
    this.stepIndex++;
    this._playCelesta(freq, 0.14, 1.35);
    // Occasional warm bass pad note on phrase start
    if (this.stepIndex % 6 === 1) {
      this._playPad(freq * 0.25, 0.08, 2.6);
    }
    const ms = beats * 720;
    this.musicTimer = setTimeout(() => this._scheduleNextNote(), ms);
  }

  _playCelesta(freq, volume = 0.16, duration = 1.2) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(freq * 2.0, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    overGain.gain.setValueAtTime(0.0001, now);
    overGain.gain.exponentialRampToValueAtTime(volume * 0.22, now + 0.01);
    overGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.45);

    osc.connect(gain);
    overtone.connect(overGain);
    overGain.connect(gain);
    gain.connect(this.master);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.05);
    overtone.stop(now + duration + 0.05);
  }

  _playPad(freq, volume = 0.07, duration = 2.4) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.45);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.05);
  }

  // Dreamy pentatonic harp glissando when morphing 3D shapes
  playMorph() {
    if (!this.enabled) return;
    this._ensureContext();
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    scale.forEach((f, idx) => {
      setTimeout(() => this._playCelesta(f, 0.1, 0.9), idx * 42);
    });
  }

  // Sparkling chord chime when firework bursts
  playFirework() {
    if (!this.enabled) return;
    this._ensureContext();
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98];
    chord.forEach((f, idx) => {
      setTimeout(() => this._playCelesta(f, 0.11, 1.4), idx * 24);
    });
  }

  // Subtle crystalline ping during hold-charge
  playChargeTick(progress) {
    if (!this.enabled) return;
    this._ensureContext();
    const freq = 440 + progress * 620;
    this._playCelesta(freq, 0.06, 0.35);
  }

  // Airy chime when exploding / gathering particles
  playSwish(expanding = true) {
    if (!this.enabled) return;
    this._ensureContext();
    const notes = expanding ? [440, 659.25, 987.77] : [987.77, 659.25, 440];
    notes.forEach((f, idx) => {
      setTimeout(() => this._playCelesta(f, 0.08, 0.65), idx * 55);
    });
  }
}
