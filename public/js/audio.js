/**
 * Authentic Field-Recorded Coastal Soundscape:
 * - Real shore-wash ocean waves (seamless 19.3s stereo field recording, Wikimedia Commons)
 * - Real distant coastal seagull flight calls (CC0 French coast Herring Gull field recording)
 * Works both offline via file:// (embedded base64 M4A) and over HTTP!
 */
function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

export class CoastalAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.loading = false;
    this.loaded = false;
    this.masterGain = null;
    this.waveGain = null;
    this.waveBuffer = null;
    this.gullBuffer = null;
    this.waveSource = null;
    this.nextGullTimer = 2.6;
    this.userVolume = 0.72; // 0..1 independent ambient volume slider
  }

  setEnabled(on) {
    if (Boolean(on) === this.enabled) return this.enabled;
    return this.toggle();
  }

  setUserVolume(v) {
    this.userVolume = Math.max(0, Math.min(1, Number(v) || 0));
    if (this.masterGain && this.ctx && this.enabled) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.42 * this.userVolume, now, 0.15);
    }
  }

  toggle() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);
    }

    this.enabled = !this.enabled;
    if (this.ctx.state === 'suspended' && this.enabled) {
      this.ctx.resume();
    }

    if (this.enabled && !this.loaded && !this.loading) {
      this._loadRecordings();
    }

    if (this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.enabled ? 0.42 * this.userVolume : 0.0, now, 0.45);
    }
    if (this.enabled) {
      this.nextGullTimer = 2.2;
    }
    return this.enabled;
  }

  async _decodeSource(embeddedB64, fallbackUrl) {
    let arrBuf;
    if (embeddedB64) {
      arrBuf = base64ToArrayBuffer(embeddedB64);
    } else {
      const res = await fetch(fallbackUrl);
      arrBuf = await res.arrayBuffer();
    }
    return await this.ctx.decodeAudioData(arrBuf);
  }

  async _loadRecordings() {
    this.loading = true;
    try {
      const embedded = window.__PIER_AUDIO__ || {};
      const [waveBuf, gullBuf] = await Promise.all([
        this._decodeSource(embedded.waves, '/audio/sea_waves.m4a'),
        this._decodeSource(embedded.gulls, '/audio/gull_calls.m4a'),
      ]);
      this.waveBuffer = waveBuf;
      this.gullBuffer = gullBuf;
      this.loaded = true;
      this._startSeamlessWaves();
    } catch (err) {
      console.warn('Real coastal audio load failed:', err);
    } finally {
      this.loading = false;
    }
  }

  _startSeamlessWaves() {
    if (!this.ctx || !this.waveBuffer || this.waveSource) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.waveBuffer;
    src.loop = true;

    // Clean water-only EQ: strip out ALL low beach-wind roar (<480Hz) & harsh wind hiss (>2800Hz)
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 480;
    hp.Q.value = 0.7;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    lp.Q.value = 0.5;

    this.waveGain = this.ctx.createGain();
    this.waveGain.gain.value = 0.22;

    // Gentle breathing swell LFO so water softly washes in and ebbs down to near-silence (zero continuous wind drone!)
    const swellGain = this.ctx.createGain();
    swellGain.gain.value = 0.55;
    const swellLfo = this.ctx.createOscillator();
    swellLfo.type = 'sine';
    swellLfo.frequency.value = 0.11; // ~9s calm shore wash cycle
    const swellDepth = this.ctx.createGain();
    swellDepth.gain.value = 0.45;
    swellLfo.connect(swellDepth);
    swellDepth.connect(swellGain.gain);
    swellLfo.start();

    src.connect(hp);
    hp.connect(lp);
    lp.connect(swellGain);
    swellGain.connect(this.waveGain);
    this.waveGain.connect(this.masterGain);
    src.start(0);
    this.waveSource = src;
  }

  /**
   * Play a natural random snippet from the genuine French-coast Herring Gull recording,
   * softened & panned across the open bay so it sounds authentically distant and alive.
   */
  playGullCall(intensity = 0.55) {
    if (!this.enabled || !this.ctx || !this.gullBuffer) return;
    const now = this.ctx.currentTime + 0.04;
    const total = this.gullBuffer.duration;
    const clipDur = Math.min(total - 0.5, 2.8 + Math.random() * 2.6);
    const startOffset = Math.random() * Math.max(0.2, total - clipDur - 0.2);

    const src = this.ctx.createBufferSource();
    src.buffer = this.gullBuffer;
    // Slight organic pitch variation (0.94..1.07) so distant calls feel like different gulls
    src.playbackRate.value = 0.94 + Math.random() * 0.13;

    // Crisp 750Hz highpass strips 100% of outdoor microphone wind from the real gull recording, keeping pure bird calls!
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 750;
    hp.Q.value = 0.7;

    const distLp = this.ctx.createBiquadFilter();
    distLp.type = 'lowpass';
    distLp.frequency.value = 2600 + intensity * 1400;

    // Smooth fade-in and fade-out envelope so every snippet blends seamlessly over the waves
    const env = this.ctx.createGain();
    const peakVol = 0.18 + intensity * 0.14;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakVol, now + 0.55);
    env.gain.setValueAtTime(peakVol, now + clipDur - 0.75);
    env.gain.exponentialRampToValueAtTime(0.0001, now + clipDur);

    const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (pan) {
      pan.pan.value = (Math.random() - 0.5) * 1.45;
    }

    src.connect(hp);
    hp.connect(distLp);
    distLp.connect(env);
    if (pan) {
      env.connect(pan);
      pan.connect(this.masterGain);
    } else {
      env.connect(this.masterGain);
    }

    src.start(now, startOffset, clipDur + 0.05);
  }

  // Keep feeding interaction serene & natural (no synthetic pop sound!)
  playSnatchPop() {
    if (!this.enabled || !this.ctx || !this.gullBuffer) return;
    if (Math.random() < 0.35) {
      this.playGullCall(0.68);
    }
  }

  // Playful subtle crispy crunch when the player eats a fry themselves!
  playSelfCrunch() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const sr = this.ctx.sampleRate;
    const dur = 0.24;
    const buf = this.ctx.createBuffer(1, Math.floor(sr * dur), sr);
    const data = buf.getChannelData(0);
    // 3 tiny crispy crackle bursts ("咔-嚓-嚓")
    const spikes = [0.02, 0.085, 0.145];
    for (let i = 0; i < data.length; i++) {
      const t = i / sr;
      let env = 0;
      for (const s of spikes) {
        const dt = t - s;
        if (dt >= 0 && dt < 0.045) {
          env += Math.exp(-dt * 75) * (0.65 + 0.35 * Math.sin(dt * 420));
        }
      }
      data[i] = (Math.random() * 2 - 1) * env * 0.65;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1850;
    bp.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.value = 0.65;
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  update(dt, atmo) {
    if (!this.enabled || !this.ctx || !this.loaded) return;

    if (this.waveGain) {
      const now = this.ctx.currentTime;
      const targetWaveVol = Math.min(0.28, 0.16 + (atmo.waveAmp || 0.9) * 0.07);
      this.waveGain.gain.setTargetAtTime(targetWaveVol, now, 0.4);
    }

    // Naturally spaced real distant gull calls drifting across the sea every ~6-12 seconds
    this.nextGullTimer -= dt;
    if (this.nextGullTimer <= 0) {
      this.playGullCall(0.3 + Math.random() * 0.35);
      this.nextGullTimer = 6.0 + Math.random() * 6.5;
    }
  }
}
