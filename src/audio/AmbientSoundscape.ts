import {EMOTION_ATMOSPHERES, SANCTUARY_THEMES} from '../constants.ts';
import type {
  BreathingPhase,
  EmotionStateId,
  SanctuaryThemeId,
} from '../types.ts';

/**
 * 100% procedural Web Audio API soundscape generator.
 * - Mountain/Forest theme (산·숲 테마): rich multi-species birdsong (melodic
 *   songbird trills + distant cuckoo), sparkling valley brook, and gentle
 *   mountain pine breeze with stereo depth.
 * - Ocean theme (바다 테마): crisp, refreshing rolling ocean surf waves with
 *   dynamic 3-stage wave envelopes (approach swell -> refreshing crash crest ->
 *   sparkling foaming shore wash) plus coastal breeze and distant gulls.
 * - Emotion-adaptive healing background music: warm harmonic pad + delicate
 *   pentatonic chime notes that shift chords, warmth, and shimmer based on
 *   the user's analyzed emotional state during AI counseling.
 * - Synchronized Tibetan singing-bowl chimes for guided lotus breathing.
 */
export class AmbientSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneGain: GainNode | null = null;
  private droneFilter: BiquadFilterNode | null = null;
  private droneOscillators: OscillatorNode[] = [];

  // Shared noise buffers for dynamic waves & water
  private pinkBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;
  private whiteBuffer: AudioBuffer | null = null;

  // Forest / Mountain nature bus
  private forestBus: GainNode | null = null;
  private birdTimer: number | null = null;
  private cuckooTimer: number | null = null;

  // Ocean waves bus
  private oceanBus: GainNode | null = null;
  private waveTimer: number | null = null;
  private gullTimer: number | null = null;

  // Emotion-adaptive healing music melody timer
  private melodyTimer: number | null = null;

  private isStarted = false;
  private isMuted = false;
  private volume = 0.7;
  private currentTheme: SanctuaryThemeId = 'forest';
  private currentEmotion: EmotionStateId = 'calm';
  private emotionIntensity = 0.4;
  private counselingMode = false;
  private voiceDucked = false;

  /** Must be called from or after a user gesture so AudioContext resumes cleanly. */
  ensureStarted(): void {
    if (this.isStarted) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext: typeof AudioContext})
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);

      this.pinkBuffer = this.createNoiseBuffer('pink', 6);
      this.brownBuffer = this.createNoiseBuffer('brown', 6);
      this.whiteBuffer = this.createNoiseBuffer('white', 4);

      this.setupDronePad();
      this.setupForestAmbience();
      this.setupOceanAmbience();

      this.isStarted = true;
      this.applyThemeMix(true);
      this.applyEmotionMusicMix(true);
      this.applyMasterVolume();
      this.scheduleNextBirdChirp(600);
      this.scheduleNextCuckoo(5500);
      this.scheduleNextOceanWave(400);
      this.scheduleNextSeagull(7000);
      this.scheduleNextHealingNote(2200);
    } catch (error) {
      console.warn('Web Audio could not initialize:', error);
    }
  }

  private createNoiseBuffer(
    kind: 'pink' | 'brown' | 'white',
    durationSec: number
  ): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (kind === 'white') {
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.55;
      }
    } else if (kind === 'brown') {
      let last = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.025 * white) / 1.025;
        data[i] = Math.max(-1, Math.min(1, last * 3.2));
      }
    } else {
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.1;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  private createStereoOut(panValue: number, dest: AudioNode): AudioNode {
    if (!this.ctx || typeof this.ctx.createStereoPanner !== 'function') {
      return dest;
    }
    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(
      Math.max(-0.85, Math.min(0.85, panValue)),
      this.ctx.currentTime
    );
    panner.connect(dest);
    return panner;
  }

  /** Warm adaptive harmonic pad that subtly shifts chords and timbre with user emotion */
  private setupDronePad(): void {
    if (!this.ctx || !this.masterGain) return;

    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.setValueAtTime(0.055, this.ctx.currentTime);

    this.droneFilter = this.ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.setValueAtTime(420, this.ctx.currentTime);
    this.droneFilter.Q.setValueAtTime(0.6, this.ctx.currentTime);

    this.droneGain.connect(this.droneFilter);
    this.droneFilter.connect(this.masterGain);

    const freqs = SANCTUARY_THEMES[this.currentTheme].droneFrequencies;
    this.droneOscillators = freqs.map((freq, index) => {
      const osc = this.ctx!.createOscillator();
      osc.type = index === 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, this.ctx!.currentTime);
      osc.detune.setValueAtTime((index - 1.5) * 3.2, this.ctx!.currentTime);

      const voiceGain = this.ctx!.createGain();
      voiceGain.gain.setValueAtTime(
        index === 0 ? 0.34 : 0.16 / (index + 0.5),
        this.ctx!.currentTime
      );

      osc.connect(voiceGain);
      voiceGain.connect(this.droneGain!);
      osc.start();
      return osc;
    });
  }

  /** Mountain & forest ambience: rustling pine wind + sparkling valley stream + stereo birdsong */
  private setupForestAmbience(): void {
    if (!this.ctx || !this.masterGain || !this.pinkBuffer) return;
    const now = this.ctx.currentTime;

    this.forestBus = this.ctx.createGain();
    this.forestBus.gain.setValueAtTime(0.0001, now);
    this.forestBus.connect(this.masterGain);

    // 1. Rustling mountain pine wind through foliage
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.pinkBuffer;
    windSrc.loop = true;

    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(620, now);
    windFilter.Q.setValueAtTime(0.75, now);

    const windLfo = this.ctx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.setValueAtTime(0.14, now);
    const windDepth = this.ctx.createGain();
    windDepth.gain.setValueAtTime(310, now);
    windLfo.connect(windDepth);
    windDepth.connect(windFilter.frequency);

    const windGain = this.ctx.createGain();
    windGain.gain.setValueAtTime(0.3, now);

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(this.forestBus);
    windSrc.start();
    windLfo.start();

    // 2. Sparkling mountain creek / valley stream (dual modulated layers)
    const brookSrc = this.ctx.createBufferSource();
    brookSrc.buffer = this.pinkBuffer;
    brookSrc.loop = true;
    brookSrc.playbackRate.setValueAtTime(1.28, now);

    const brookFilter = this.ctx.createBiquadFilter();
    brookFilter.type = 'bandpass';
    brookFilter.frequency.setValueAtTime(1650, now);
    brookFilter.Q.setValueAtTime(1.2, now);

    const brookGain = this.ctx.createGain();
    brookGain.gain.setValueAtTime(0.16, now);

    const brookLfo = this.ctx.createOscillator();
    brookLfo.type = 'sine';
    brookLfo.frequency.setValueAtTime(0.75, now);
    const brookLfoGain = this.ctx.createGain();
    brookLfoGain.gain.setValueAtTime(0.055, now);
    brookLfo.connect(brookLfoGain);
    brookLfoGain.connect(brookGain.gain);

    const brookPan = this.createStereoOut(-0.35, this.forestBus);
    brookSrc.connect(brookFilter);
    brookFilter.connect(brookGain);
    brookGain.connect(brookPan);
    brookSrc.start();
    brookLfo.start();

    // 3. Soft sunlit leaf shimmer
    const leafSrc = this.ctx.createBufferSource();
    leafSrc.buffer = this.pinkBuffer;
    leafSrc.loop = true;
    leafSrc.playbackRate.setValueAtTime(0.92, now);

    const leafFilter = this.ctx.createBiquadFilter();
    leafFilter.type = 'highpass';
    leafFilter.frequency.setValueAtTime(2800, now);

    const leafGain = this.ctx.createGain();
    leafGain.gain.setValueAtTime(0.06, now);

    const leafPan = this.createStereoOut(0.4, this.forestBus);
    leafSrc.connect(leafFilter);
    leafFilter.connect(leafGain);
    leafGain.connect(leafPan);
    leafSrc.start();
  }

  /** Continuous coastal horizon bed; dynamic crashing waves are layered on top by scheduleNextOceanWave */
  private setupOceanAmbience(): void {
    if (!this.ctx || !this.masterGain || !this.brownBuffer || !this.pinkBuffer) {
      return;
    }
    const now = this.ctx.currentTime;

    this.oceanBus = this.ctx.createGain();
    this.oceanBus.gain.setValueAtTime(0.0001, now);
    this.oceanBus.connect(this.masterGain);

    // Continuous deep ocean horizon swell bed
    const bedSrc = this.ctx.createBufferSource();
    bedSrc.buffer = this.brownBuffer;
    bedSrc.loop = true;

    const bedFilter = this.ctx.createBiquadFilter();
    bedFilter.type = 'lowpass';
    bedFilter.frequency.setValueAtTime(260, now);

    const bedGain = this.ctx.createGain();
    bedGain.gain.setValueAtTime(0.32, now);

    bedSrc.connect(bedFilter);
    bedFilter.connect(bedGain);
    bedGain.connect(this.oceanBus);
    bedSrc.start();

    // Gentle open sea breeze
    const breezeSrc = this.ctx.createBufferSource();
    breezeSrc.buffer = this.pinkBuffer;
    breezeSrc.loop = true;

    const breezeFilter = this.ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.setValueAtTime(740, now);
    breezeFilter.Q.setValueAtTime(0.5, now);

    const breezeGain = this.ctx.createGain();
    breezeGain.gain.setValueAtTime(0.11, now);

    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(this.oceanBus);
    breezeSrc.start();
  }

  private scheduleNextBirdChirp(customDelay?: number): void {
    if (this.birdTimer !== null) window.clearTimeout(this.birdTimer);
    const delayMs = customDelay ?? 1500 + Math.random() * 2400;
    this.birdTimer = window.setTimeout(() => {
      if (
        this.ctx &&
        this.ctx.state === 'running' &&
        !this.isMuted &&
        this.currentTheme === 'forest' &&
        this.forestBus
      ) {
        this.playForestSongbird();
      }
      if (this.isStarted) this.scheduleNextBirdChirp();
    }, delayMs);
  }

  private scheduleNextCuckoo(customDelay?: number): void {
    if (this.cuckooTimer !== null) window.clearTimeout(this.cuckooTimer);
    const delayMs = customDelay ?? 7500 + Math.random() * 6500;
    this.cuckooTimer = window.setTimeout(() => {
      if (
        this.ctx &&
        this.ctx.state === 'running' &&
        !this.isMuted &&
        this.currentTheme === 'forest' &&
        this.forestBus
      ) {
        this.playMountainCuckoo();
      }
      if (this.isStarted) this.scheduleNextCuckoo();
    }, delayMs);
  }

  /** Melodic Korean woodland songbird trills with FM vibrato and stereo placement */
  private playForestSongbird(): void {
    if (!this.ctx || !this.forestBus) return;
    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 1.4;
    const out = this.createStereoOut(pan, this.forestBus);

    const species = Math.floor(Math.random() * 3);
    const noteCount = species === 0 ? 3 : species === 1 ? 4 : 2;
    const baseFreq =
      species === 0
        ? 2800 + Math.random() * 700
        : species === 1
          ? 3400 + Math.random() * 850
          : 2200 + Math.random() * 500;

    for (let i = 0; i < noteCount; i++) {
      const start = now + i * (0.11 + Math.random() * 0.06);
      const duration = 0.08 + Math.random() * 0.07;

      const carrier = this.ctx.createOscillator();
      const mod = this.ctx.createOscillator();
      const modGain = this.ctx.createGain();
      const env = this.ctx.createGain();

      carrier.type = 'sine';
      mod.type = 'sine';
      mod.frequency.setValueAtTime(28 + Math.random() * 24, start);
      modGain.gain.setValueAtTime(95, start);

      const f0 = baseFreq + (i % 2 === 0 ? 0 : 420);
      const f1 =
        species === 2
          ? f0 - 520
          : f0 + (i === noteCount - 1 ? 650 : (Math.random() - 0.3) * 580);

      carrier.frequency.setValueAtTime(f0, start);
      carrier.frequency.exponentialRampToValueAtTime(
        Math.max(1200, f1),
        start + duration
      );

      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(0.09, start + duration * 0.22);
      env.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(env);
      env.connect(out);

      carrier.start(start);
      mod.start(start);
      carrier.stop(start + duration + 0.03);
      mod.stop(start + duration + 0.03);
    }
  }

  /** Warm distant mountain cuckoo ("뻐꾹~") two-note call */
  private playMountainCuckoo(): void {
    if (!this.ctx || !this.forestBus) return;
    const now = this.ctx.currentTime;
    const out = this.createStereoOut((Math.random() - 0.5) * 1.2, this.forestBus);

    const notes = [
      {freq: 784, offset: 0, dur: 0.19},
      {freq: 622, offset: 0.28, dur: 0.26},
    ];
    for (const n of notes) {
      const start = now + n.offset;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq * 1.03, start);
      osc.frequency.exponentialRampToValueAtTime(n.freq, start + n.dur);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(0.065, start + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);

      osc.connect(env);
      env.connect(out);
      osc.start(start);
      osc.stop(start + n.dur + 0.04);
    }
  }

  private scheduleNextOceanWave(customDelay?: number): void {
    if (this.waveTimer !== null) window.clearTimeout(this.waveTimer);
    const delayMs = customDelay ?? 4600 + Math.random() * 2400;
    this.waveTimer = window.setTimeout(() => {
      if (
        this.ctx &&
        this.ctx.state === 'running' &&
        !this.isMuted &&
        this.currentTheme === 'ocean' &&
        this.oceanBus
      ) {
        this.playRefreshingOceanWave();
      }
      if (this.isStarted) this.scheduleNextOceanWave();
    }, delayMs);
  }

  /**
   * Synthesizes a vivid, refreshing crashing ocean wave (철썩~ 쏴아아~):
   * 1. Rolling swell approaches (deep filtered brown noise rises)
   * 2. Crisp refreshing breaking crest splash (wide pink + white foam burst)
   * 3. Long sparkling foamy shore wash fading gently back to sea
   */
  private playRefreshingOceanWave(): void {
    if (
      !this.ctx ||
      !this.oceanBus ||
      !this.brownBuffer ||
      !this.pinkBuffer ||
      !this.whiteBuffer
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 0.7;
    const out = this.createStereoOut(pan, this.oceanBus);

    // Layer 1: Deep approaching & cresting swell body
    const swellSrc = this.ctx.createBufferSource();
    swellSrc.buffer = this.brownBuffer;
    swellSrc.loop = true;

    const swellFilter = this.ctx.createBiquadFilter();
    swellFilter.type = 'lowpass';
    swellFilter.frequency.setValueAtTime(170, now);
    swellFilter.frequency.exponentialRampToValueAtTime(1150, now + 1.85);
    swellFilter.frequency.exponentialRampToValueAtTime(240, now + 5.6);

    const swellGain = this.ctx.createGain();
    swellGain.gain.setValueAtTime(0.001, now);
    swellGain.gain.linearRampToValueAtTime(0.68, now + 1.75);
    swellGain.gain.exponentialRampToValueAtTime(0.22, now + 3.6);
    swellGain.gain.exponentialRampToValueAtTime(0.001, now + 5.8);

    swellSrc.connect(swellFilter);
    swellFilter.connect(swellGain);
    swellGain.connect(out);
    swellSrc.start(now);
    swellSrc.stop(now + 5.9);

    // Layer 2: Refreshing crisp surf crash & whitewater foam wash (철썩~ 쏴아아~)
    const foamSrc = this.ctx.createBufferSource();
    foamSrc.buffer = this.pinkBuffer;
    foamSrc.loop = true;

    const foamFilter = this.ctx.createBiquadFilter();
    foamFilter.type = 'bandpass';
    foamFilter.frequency.setValueAtTime(1400, now + 1.15);
    foamFilter.frequency.exponentialRampToValueAtTime(2600, now + 2.0);
    foamFilter.frequency.exponentialRampToValueAtTime(820, now + 5.4);
    foamFilter.Q.setValueAtTime(0.48, now);

    const foamGain = this.ctx.createGain();
    foamGain.gain.setValueAtTime(0.0001, now);
    foamGain.gain.setValueAtTime(0.0001, now + 1.15);
    foamGain.gain.linearRampToValueAtTime(0.46, now + 1.92);
    foamGain.gain.exponentialRampToValueAtTime(0.18, now + 3.4);
    foamGain.gain.exponentialRampToValueAtTime(0.0001, now + 5.6);

    foamSrc.connect(foamFilter);
    foamFilter.connect(foamGain);
    foamGain.connect(out);
    foamSrc.start(now + 1.1);
    foamSrc.stop(now + 5.7);

    // Layer 3: Sparkling high spray crest shimmer
    const spraySrc = this.ctx.createBufferSource();
    spraySrc.buffer = this.whiteBuffer;
    spraySrc.loop = true;

    const sprayFilter = this.ctx.createBiquadFilter();
    sprayFilter.type = 'highpass';
    sprayFilter.frequency.setValueAtTime(3200, now);

    const sprayGain = this.ctx.createGain();
    sprayGain.gain.setValueAtTime(0.0001, now);
    sprayGain.gain.setValueAtTime(0.0001, now + 1.45);
    sprayGain.gain.linearRampToValueAtTime(0.13, now + 1.98);
    sprayGain.gain.exponentialRampToValueAtTime(0.0001, now + 3.9);

    spraySrc.connect(sprayFilter);
    sprayFilter.connect(sprayGain);
    sprayGain.connect(out);
    spraySrc.start(now + 1.4);
    spraySrc.stop(now + 4.0);
  }

  private scheduleNextSeagull(customDelay?: number): void {
    if (this.gullTimer !== null) window.clearTimeout(this.gullTimer);
    const delayMs = customDelay ?? 9000 + Math.random() * 8000;
    this.gullTimer = window.setTimeout(() => {
      if (
        this.ctx &&
        this.ctx.state === 'running' &&
        !this.isMuted &&
        this.currentTheme === 'ocean' &&
        this.oceanBus
      ) {
        this.playDistantSeagull();
      }
      if (this.isStarted) this.scheduleNextSeagull();
    }, delayMs);
  }

  private playDistantSeagull(): void {
    if (!this.ctx || !this.oceanBus) return;
    const now = this.ctx.currentTime;
    const out = this.createStereoOut((Math.random() - 0.5) * 1.4, this.oceanBus);

    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(1920, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.48);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, now);
    filter.Q.setValueAtTime(2.0, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(0.04, now + 0.12);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    osc.connect(filter);
    filter.connect(env);
    env.connect(out);
    osc.start(now);
    osc.stop(now + 0.56);
  }

  private applyThemeMix(immediate = false): void {
    if (!this.ctx || !this.forestBus || !this.oceanBus) return;
    const now = this.ctx.currentTime;
    const forestTarget = this.currentTheme === 'forest' ? 1.0 : 0.0001;
    const oceanTarget = this.currentTheme === 'ocean' ? 1.0 : 0.0001;

    if (immediate) {
      this.forestBus.gain.setValueAtTime(forestTarget, now);
      this.oceanBus.gain.setValueAtTime(oceanTarget, now);
    } else {
      this.forestBus.gain.setTargetAtTime(forestTarget, now, 0.5);
      this.oceanBus.gain.setTargetAtTime(oceanTarget, now, 0.5);
    }

    this.applyEmotionMusicMix(immediate);
  }

  private applyEmotionMusicMix(immediate = false): void {
    if (!this.ctx || !this.droneGain || !this.droneFilter) return;
    const now = this.ctx.currentTime;
    const mood = EMOTION_ATMOSPHERES[this.currentEmotion];

    // Use emotion-specific chord during counseling or non-calm emotion, otherwise blend theme chord
    const useEmotionChord =
      this.counselingMode || this.currentEmotion !== 'calm';
    const freqs = useEmotionChord
      ? mood.chordFrequencies
      : SANCTUARY_THEMES[this.currentTheme].droneFrequencies;

    const targetGain = useEmotionChord
      ? mood.padGain * (0.75 + this.emotionIntensity * 0.35)
      : 0.055;
    const targetCutoff = useEmotionChord ? mood.filterCutoffHz : 420;

    const glide = immediate ? 0.01 : 1.6;
    if (immediate) {
      this.droneGain.gain.setValueAtTime(targetGain, now);
      this.droneFilter.frequency.setValueAtTime(targetCutoff, now);
    } else {
      this.droneGain.gain.setTargetAtTime(targetGain, now, glide);
      this.droneFilter.frequency.setTargetAtTime(targetCutoff, now, glide);
    }

    this.droneOscillators.forEach((osc, index) => {
      const targetFreq = freqs[index % freqs.length];
      if (immediate) {
        osc.frequency.setValueAtTime(targetFreq, now);
      } else {
        osc.frequency.setTargetAtTime(targetFreq, now, glide);
      }
    });
  }

  /** Delicate ambient harp/chime note tuned to the user's current emotional healing scale */
  private scheduleNextHealingNote(customDelay?: number): void {
    if (this.melodyTimer !== null) window.clearTimeout(this.melodyTimer);
    const delayMs = customDelay ?? 2600 + Math.random() * 2600;
    this.melodyTimer = window.setTimeout(() => {
      if (
        this.ctx &&
        this.ctx.state === 'running' &&
        !this.isMuted &&
        (this.counselingMode || this.currentEmotion !== 'calm')
      ) {
        this.playEmotionMelodyNote();
      }
      if (this.isStarted) this.scheduleNextHealingNote();
    }, delayMs);
  }

  private playEmotionMelodyNote(): void {
    if (!this.ctx || !this.masterGain) return;
    const mood = EMOTION_ATMOSPHERES[this.currentEmotion];
    const scale = mood.melodyScaleHz;
    const freq = scale[Math.floor(Math.random() * scale.length)];
    const now = this.ctx.currentTime;
    const pan = (Math.random() - 0.5) * 0.9;
    const out = this.createStereoOut(pan, this.masterGain);

    const osc = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const env = this.ctx.createGain();
    const harmGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, now);
    harmGain.gain.setValueAtTime(0.14, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(mood.filterCutoffHz * 2.2, now);

    const peak = this.counselingMode ? 0.052 : 0.032;
    const dur = 3.2 + Math.random() * 1.4;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peak, now + 0.14);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    harmonic.connect(harmGain);
    harmGain.connect(filter);
    filter.connect(env);
    env.connect(out);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + dur + 0.1);
    harmonic.stop(now + dur + 0.1);
  }

  setCounselingMode(active: boolean): void {
    this.counselingMode = active;
    if (active) this.ensureStarted();
    this.applyEmotionMusicMix(false);
    if (active && this.ctx && this.ctx.state === 'running' && !this.isMuted) {
      window.setTimeout(() => this.playEmotionMelodyNote(), 320);
    }
  }

  setEmotionState(emotion: EmotionStateId, intensity = 0.65): void {
    const changed = this.currentEmotion !== emotion;
    this.currentEmotion = emotion;
    this.emotionIntensity = Math.max(0.2, Math.min(1, intensity));
    this.applyEmotionMusicMix(false);

    if (
      changed &&
      this.ctx &&
      this.ctx.state === 'running' &&
      !this.isMuted
    ) {
      const scale = EMOTION_ATMOSPHERES[emotion].melodyScaleHz;
      this.playSingingBowl(scale[0], 0.06, 3.0);
      window.setTimeout(() => {
        if (this.ctx && this.ctx.state === 'running' && !this.isMuted) {
          this.playSingingBowl(scale[Math.min(3, scale.length - 1)], 0.05, 3.2);
        }
      }, 240);
    }
  }

  /** Smoothly lowers ambient volume while user speaks or AI counselor speaks aloud */
  setVoiceDucking(ducked: boolean): void {
    if (this.voiceDucked === ducked) return;
    this.voiceDucked = ducked;
    this.applyMasterVolume();
  }

  setTheme(themeId: SanctuaryThemeId): void {
    this.currentTheme = themeId;
    this.ensureStarted();
    this.applyThemeMix(false);

    if (this.ctx && this.ctx.state === 'running' && !this.isMuted) {
      if (themeId === 'forest') {
        window.setTimeout(() => this.playForestSongbird(), 220);
      } else {
        window.setTimeout(() => this.playRefreshingOceanWave(), 180);
      }
    }
  }

  setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    if (!this.isStarted && this.volume > 0) {
      this.ensureStarted();
    }
    this.applyMasterVolume();
  }

  getVolume(): number {
    return this.volume;
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (!muted && !this.isStarted) {
      this.ensureStarted();
    }
    this.applyMasterVolume();
  }

  getMuted(): boolean {
    return this.isMuted;
  }

  private applyMasterVolume(): void {
    if (!this.ctx || !this.masterGain) return;
    const duckFactor = this.voiceDucked ? 0.42 : 1.0;
    const target = this.isMuted
      ? 0.0001
      : Math.max(0.0001, this.volume * 0.78 * duckFactor);
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  /** Soft Tibetan singing bowl harmonic cue synced to lotus breathing phases */
  playBreathCue(phase: BreathingPhase): void {
    if (!this.ctx || !this.masterGain || this.isMuted || !this.isStarted) {
      return;
    }
    if (this.ctx.state !== 'running') return;
    if (phase === 'rest') return;

    if (phase === 'inhale') {
      this.playSingingBowl(396, 0.095, 2.9);
      window.setTimeout(() => {
        if (this.ctx && this.ctx.state === 'running' && !this.isMuted) {
          this.playSingingBowl(528, 0.068, 2.7);
        }
      }, 170);
    } else if (phase === 'hold') {
      this.playSingingBowl(528, 0.06, 2.5);
    } else if (phase === 'exhale') {
      this.playSingingBowl(329.63, 0.09, 3.6);
    }
  }

  playLanternChime(): void {
    this.ensureStarted();
    if (!this.ctx || !this.masterGain || this.isMuted) return;
    if (this.ctx.state !== 'running') return;

    this.playSingingBowl(528, 0.1, 3.4);
    window.setTimeout(() => {
      if (this.ctx && this.ctx.state === 'running' && !this.isMuted) {
        this.playSingingBowl(659.25, 0.08, 3.0);
      }
    }, 210);
  }

  private playSingingBowl(
    frequency: number,
    peakGain: number,
    durationSec: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    const fundamental = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    const overtoneGain = this.ctx.createGain();

    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(frequency, now);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(frequency * 2.756, now);

    overtoneGain.gain.setValueAtTime(0.16, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peakGain, now + 0.16);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    fundamental.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    env.connect(this.masterGain);

    fundamental.start(now);
    overtone.start(now);
    fundamental.stop(now + durationSec + 0.1);
    overtone.stop(now + durationSec + 0.1);
  }

  dispose(): void {
    if (this.birdTimer !== null) window.clearTimeout(this.birdTimer);
    if (this.cuckooTimer !== null) window.clearTimeout(this.cuckooTimer);
    if (this.waveTimer !== null) window.clearTimeout(this.waveTimer);
    if (this.gullTimer !== null) window.clearTimeout(this.gullTimer);
    if (this.melodyTimer !== null) window.clearTimeout(this.melodyTimer);
    for (const osc of this.droneOscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore already stopped oscillators.
      }
    }
    this.droneOscillators = [];
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.isStarted = false;
  }
}
