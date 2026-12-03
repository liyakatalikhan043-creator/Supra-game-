export class AudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;
  private volume = 0.7;

  // Continuous laser hum nodes
  private laserOsc1: OscillatorNode | null = null;
  private laserOsc2: OscillatorNode | null = null;
  private laserGain: GainNode | null = null;
  private laserFilter: BiquadFilterNode | null = null;
  private laserActive = false;

  // Continuous flight wind nodes
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Studio Stereo WAV Buffers & Adaptive Music/Ambience Loops
  private buffers = new Map<string, AudioBuffer>();
  private loadingStarted = false;
  private musicMode: 'off' | 'menu' | 'roam' | 'combat' = 'menu';
  private heroMusicSrc: AudioBufferSourceNode | null = null;
  private heroMusicGain: GainNode | null = null;
  private combatMusicSrc: AudioBufferSourceNode | null = null;
  private combatMusicGain: GainNode | null = null;
  private ambienceSrc: AudioBufferSourceNode | null = null;
  private ambienceGain: GainNode | null = null;
  private disposed = false;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(2.0);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.loadingStarted) {
      this.loadingStarted = true;
      void this.loadStudioAudioPack();
    }
  }

  private async loadStudioAudioPack(): Promise<void> {
    if (!this.ctx || this.disposed) return;
    const files: Array<[string, string]> = [
      ['hero', '/assets/audio/theme_hero.wav'],
      ['combat', '/assets/audio/theme_combat.wav'],
      ['ambience', '/assets/audio/ambience_nyc.wav'],
      ['sonic_boom', '/assets/audio/sfx_sonic_boom.wav'],
      ['megapunch', '/assets/audio/sfx_megapunch.wav'],
      ['laser_ign', '/assets/audio/sfx_laser_ignition.wav'],
    ];
    await Promise.all(
      files.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok || this.disposed || !this.ctx) return;
          const arr = await res.arrayBuffer();
          if (this.disposed || !this.ctx) return;
          const decoded = await this.ctx.decodeAudioData(arr);
          if (this.disposed) return;
          this.buffers.set(key, decoded);
        } catch {
          // Retain procedural WebAudio synth fallback cleanly
        }
      }),
    );
    if (!this.disposed) {
      this.ensureMusicAndAmbienceStarted();
      this.applyMusicTargets();
    }
  }

  private ensureMusicAndAmbienceStarted(): void {
    if (!this.ctx || !this.masterGain || this.disposed) return;
    const now = this.ctx.currentTime;

    const heroBuf = this.buffers.get('hero');
    if (heroBuf && !this.heroMusicSrc) {
      this.heroMusicGain = this.ctx.createGain();
      this.heroMusicGain.gain.setValueAtTime(0.0001, now);
      this.heroMusicSrc = this.ctx.createBufferSource();
      this.heroMusicSrc.buffer = heroBuf;
      this.heroMusicSrc.loop = true;
      this.heroMusicSrc.connect(this.heroMusicGain);
      this.heroMusicGain.connect(this.masterGain);
      this.heroMusicSrc.start(now);
    }

    const combatBuf = this.buffers.get('combat');
    if (combatBuf && !this.combatMusicSrc) {
      this.combatMusicGain = this.ctx.createGain();
      this.combatMusicGain.gain.setValueAtTime(0.0001, now);
      this.combatMusicSrc = this.ctx.createBufferSource();
      this.combatMusicSrc.buffer = combatBuf;
      this.combatMusicSrc.loop = true;
      this.combatMusicSrc.connect(this.combatMusicGain);
      this.combatMusicGain.connect(this.masterGain);
      this.combatMusicSrc.start(now);
    }

    const ambBuf = this.buffers.get('ambience');
    if (ambBuf && !this.ambienceSrc) {
      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.setValueAtTime(0.0001, now);
      this.ambienceSrc = this.ctx.createBufferSource();
      this.ambienceSrc.buffer = ambBuf;
      this.ambienceSrc.loop = true;
      this.ambienceSrc.connect(this.ambienceGain);
      this.ambienceGain.connect(this.masterGain);
      this.ambienceSrc.start(now);
    }
  }

  public setMusicMode(mode: 'off' | 'menu' | 'roam' | 'combat'): void {
    if (this.musicMode === mode) return;
    this.musicMode = mode;
    this.applyMusicTargets();
  }

  private applyMusicTargets(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const on = this.enabled && this.musicMode !== 'off';
    const heroTarget = on && (this.musicMode === 'menu' || this.musicMode === 'roam') ? 0.22 : 0.0001;
    const combatTarget = on && this.musicMode === 'combat' ? 0.24 : 0.0001;
    const ambTarget = on && (this.musicMode === 'roam' || this.musicMode === 'combat') ? 0.16 : 0.0001;
    this.heroMusicGain?.gain.setTargetAtTime(heroTarget, now, 0.35);
    this.combatMusicGain?.gain.setTargetAtTime(combatTarget, now, 0.35);
    this.ambienceGain?.gain.setTargetAtTime(ambTarget, now, 0.35);
  }

  private playBufferSfx(key: string, gainVal: number, playbackRate = 1): boolean {
    if (!this.enabled || !this.ctx || !this.masterGain) return false;
    const buf = this.buffers.get(key);
    if (!buf) return false;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = playbackRate;
    const gain = this.ctx.createGain();
    gain.gain.value = gainVal;
    src.connect(gain);
    gain.connect(this.masterGain);
    src.start();
    return true;
  }

  public setConfig(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.enabled ? this.volume : 0,
        this.ctx.currentTime,
        0.04,
      );
    }
    if (!this.enabled) {
      this.setLaserActive(false, false);
      this.setFlightWind(0);
    }
    this.applyMusicTargets();
  }

  private createNoiseBuffer(seconds: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public setLaserActive(active: boolean, overdrive: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    if (!this.enabled) active = false;

    if (active && !this.laserActive) {
      this.laserActive = true;
      this.playBufferSfx('laser_ign', overdrive ? 0.34 : 0.24, overdrive ? 1.12 : 1.0);
      const now = this.ctx.currentTime;
      this.laserOsc1 = this.ctx.createOscillator();
      this.laserOsc2 = this.ctx.createOscillator();
      this.laserFilter = this.ctx.createBiquadFilter();
      this.laserGain = this.ctx.createGain();

      this.laserOsc1.type = 'sawtooth';
      this.laserOsc2.type = 'triangle';
      this.laserOsc1.frequency.setValueAtTime(overdrive ? 140 : 195, now);
      this.laserOsc2.frequency.setValueAtTime(overdrive ? 280 : 392, now);

      this.laserFilter.type = 'bandpass';
      this.laserFilter.frequency.setValueAtTime(overdrive ? 1200 : 950, now);
      this.laserFilter.Q.value = 3.2;

      this.laserGain.gain.setValueAtTime(0.001, now);
      this.laserGain.gain.linearRampToValueAtTime(overdrive ? 0.24 : 0.16, now + 0.08);

      this.laserOsc1.connect(this.laserFilter);
      this.laserOsc2.connect(this.laserFilter);
      this.laserFilter.connect(this.laserGain);
      this.laserGain.connect(this.masterGain);

      this.laserOsc1.start(now);
      this.laserOsc2.start(now);
    } else if (active && this.laserActive && this.laserOsc1 && this.laserFilter) {
      const now = this.ctx.currentTime;
      this.laserOsc1.frequency.setTargetAtTime(overdrive ? 135 : 195, now, 0.05);
      this.laserFilter.frequency.setTargetAtTime(
        (overdrive ? 1350 : 950) + Math.sin(now * 22) * 140,
        now,
        0.02,
      );
    } else if (!active && this.laserActive) {
      this.laserActive = false;
      const now = this.ctx.currentTime;
      const g = this.laserGain;
      const o1 = this.laserOsc1;
      const o2 = this.laserOsc2;
      if (g) {
        g.gain.cancelScheduledValues(now);
        g.gain.setTargetAtTime(0.0001, now, 0.04);
      }
      window.setTimeout(() => {
        try {
          o1?.stop();
          o2?.stop();
          o1?.disconnect();
          o2?.disconnect();
        } catch {
          // ignore already stopped
        }
      }, 160);
      this.laserOsc1 = null;
      this.laserOsc2 = null;
      this.laserGain = null;
      this.laserFilter = null;
    }
  }

  public setFlightWind(intensity01: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    if (!this.enabled || intensity01 <= 0.02) {
      if (this.windGain) {
        this.windGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.08);
      }
      return;
    }

    if (!this.windSource) {
      this.windSource = this.ctx.createBufferSource();
      this.windSource.buffer = this.noiseBuffer;
      this.windSource.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.Q.value = 1.2;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0001;
      this.windSource.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      this.windSource.start();
    }

    const now = this.ctx.currentTime;
    const clamped = Math.min(1, Math.max(0, intensity01));
    this.windFilter?.frequency.setTargetAtTime(280 + clamped * 1400, now, 0.08);
    this.windGain?.gain.setTargetAtTime(clamped * 0.14, now, 0.08);
  }

  public playWhoosh(heavy = false): void {
    if (!this.enabled || !this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 320 : 620, now);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 120 : 210, now + 0.18);
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(heavy ? 0.24 : 0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.24 : 0.16));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.26);
  }

  public playImpact(strength = 1): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140 * Math.max(0.7, strength), now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.22);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.45, 0.22 * strength), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  public playShockwaveBoom(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    if (this.playBufferSfx('megapunch', 0.48, 0.96)) return;
    const now = this.ctx.currentTime;
    const sub = this.ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(115, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.65);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.72);

    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, now);
      filter.frequency.exponentialRampToValueAtTime(90, now + 0.55);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.35, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.62);
    }
  }

  public playCryo(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [880, 1320, 1760].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.03);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.28 + idx * 0.03);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.12, now + idx * 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34 + idx * 0.03);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.03);
      osc.stop(now + 0.38 + idx * 0.03);
    });
  }

  public playInferno(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    this.playShockwaveBoom();
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.35);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.4);
  }

  public playAero(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    if (this.playBufferSfx('sonic_boom', 0.45, 1.0)) return;
    if (!this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1650, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.45);
    filter.Q.value = 2.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.3, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.5);
  }

  public playCoin(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(987.77, now);
    osc.frequency.setValueAtTime(1318.51, now + 0.055);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playOverdrive(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [220, 277.18, 329.63, 440, 659.25].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + i * 0.035);
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.1, now + i * 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + i * 0.035);
      osc.stop(now + 0.72);
    });
  }

  public playUiClick(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.045);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playUpgrade(): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.06);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.14, now + idx * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.25);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + idx * 0.06);
      osc.stop(now + idx * 0.06 + 0.28);
    });
  }

  public dispose(): void {
    this.disposed = true;
    this.setLaserActive(false, false);
    for (const src of [this.windSource, this.heroMusicSrc, this.combatMusicSrc, this.ambienceSrc]) {
      if (src) {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }
    }
    this.windSource = null;
    this.heroMusicSrc = null;
    this.combatMusicSrc = null;
    this.ambienceSrc = null;
    this.buffers.clear();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
