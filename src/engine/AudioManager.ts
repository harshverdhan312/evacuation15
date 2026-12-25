import type { EventBus } from '@/core/EventBus';
import type { Settings } from '@/core/Settings';
import type { Disposable, SurfaceType } from '@/core/Types';

export type SfxCue =
  | 'pickup'
  | 'drawer_open'
  | 'drawer_close'
  | 'door_open'
  | 'door_locked'
  | 'flashlight_click'
  | 'phone_buzz'
  | 'laptop_alert'
  | 'glitch_spike'
  | 'elevator_buzz';

/**
 * Lightweight zero-dependency Web Audio engine with 5 gain buses,
 * low-pass balcony occlusion for distant civil-defense sirens,
 * procedural foley SFX, helicopter rotor wash, tension drone, and
 * Web Speech API placeholder voice lines (replaceable by .ogg VO in M7).
 */
export class AudioManager implements Disposable {
  private readonly bus: EventBus;
  private readonly settings: Settings;
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;

  private sirenFilter: BiquadFilterNode | null = null;
  private sirenOscA: OscillatorNode | null = null;
  private sirenOscB: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;

  private droneGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private unlocked = false;
  private muted = false;
  private sirenPhase = 0;
  private sirenWarble = false;
  private sirensKilled = false;
  private tension = 0.2;
  private targetCutoff = 580;
  private currentCutoff = 580;
  private chopperPulseTimer = 0;
  private chopperActive = false;

  private readonly unsubs: Array<() => void> = [];

  constructor(bus: EventBus, settings: Settings) {
    this.bus = bus;
    this.settings = settings;

    this.unsubs.push(
      this.bus.on('player:footstep', ({ surface, intensity, isCrouched }) => {
        this.playFootstep(surface, isCrouched ? intensity * 0.45 : intensity);
      }),
      this.bus.on('player:flashlightChanged', () => {
        this.playSfx('flashlight_click');
      }),
      this.bus.on('laptop:open', () => {
        this.playSfx('laptop_alert');
      }),
      this.bus.on('laptop:close', () => {
        this.stopSpeech();
      }),
      this.bus.on('phone:open', () => {
        this.playSfx('phone_buzz');
      }),
      this.bus.on('settings:updated', () => this.applyVolumes())
    );
  }

  get isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyVolumes();
    if (this.muted) this.stopSpeech();
    return this.muted;
  }

  /**
   * Must be called inside a user gesture (click/keydown) to satisfy browser autoplay rules.
   */
  unlock(): void {
    if (this.unlocked) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    try {
      this.ctx = new AudioCtx();
    } catch {
      return;
    }

    this.masterGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    this.ambienceGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.voiceGain = this.ctx.createGain();

    this.musicGain.connect(this.masterGain);
    this.ambienceGain.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.voiceGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    this.startAmbienceBeds();
    this.applyVolumes();
    this.unlocked = true;
  }

  applyVolumes(): void {
    if (!this.masterGain || !this.musicGain || !this.ambienceGain || !this.sfxGain || !this.voiceGain || !this.ctx) {
      return;
    }
    const now = this.ctx.currentTime;
    const s = this.settings.current;
    this.masterGain.gain.setTargetAtTime(this.muted ? 0 : s.masterVolume, now, 0.04);
    this.musicGain.gain.setTargetAtTime(s.musicVolume, now, 0.04);
    this.ambienceGain.gain.setTargetAtTime(s.ambienceVolume, now, 0.04);
    this.sfxGain.gain.setTargetAtTime(s.sfxVolume, now, 0.04);
    this.voiceGain.gain.setTargetAtTime(s.voiceVolume, now, 0.04);
  }

  setExteriorOpenness(openFactor01: number): void {
    const clamped = Math.max(0, Math.min(1, openFactor01));
    // Closed apartment glass ~580 Hz -> wide-open balcony ~9500 Hz!
    this.targetCutoff = 580 + clamped * 8920;
  }

  setTension(level01: number): void {
    this.tension = Math.max(0, Math.min(1, level01));
  }

  setChopperActive(active: boolean): void {
    this.chopperActive = active;
  }

  setSirenWarble(enabled: boolean): void {
    this.sirenWarble = enabled;
  }

  setSirensKilled(killed: boolean): void {
    this.sirensKilled = killed;
    if (!this.ctx || !this.sirenGain || !this.droneGain) return;
    const now = this.ctx.currentTime;
    if (killed) {
      this.sirenGain.gain.setTargetAtTime(0.0, now, 0.08);
      this.droneGain.gain.setTargetAtTime(0.0, now, 0.08);
    }
  }

  /**
   * Massive chest-rattling resonant sub-bass pulse emitted by the Directive
   * scout craft during the Prologue blackout cliffhanger.
   */
  playDirectivePulse(): void {
    if (!this.ctx || !this.sfxGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    // Deep brass-like foghorn drop.
    this.playTone(96, 36, 2.4, 'sawtooth', 0.22, this.sfxGain, now);
    this.playTone(144, 54, 2.1, 'triangle', 0.14, this.sfxGain, now);
    this.playNoiseHit(1.2, 160, 0.16, this.sfxGain, now);
  }

  playPowerCut(): void {
    if (!this.ctx || !this.sfxGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    this.playTone(180, 28, 0.55, 'sawtooth', 0.14, this.sfxGain, now);
    this.playNoiseHit(0.24, 900, 0.16, this.sfxGain, now);
  }

  update(dt: number): void {
    if (!this.ctx || !this.unlocked || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // Smooth low-pass occlusion sweep (balcony sliding door).
    this.currentCutoff += (this.targetCutoff - this.currentCutoff) * Math.min(1, dt * 6);
    if (this.sirenFilter) {
      this.sirenFilter.frequency.setTargetAtTime(this.currentCutoff, now, 0.06);
    }

    // Dual civil-defense siren wail modulation (warbles/bends during cliffhanger!).
    this.sirenPhase += dt;
    if (this.sirenOscA && this.sirenOscB && this.sirenGain) {
      if (this.sirensKilled) {
        this.sirenGain.gain.setTargetAtTime(0, now, 0.05);
      } else {
        const wailA = 0.5 + 0.5 * Math.sin(this.sirenPhase * (this.sirenWarble ? 3.2 : 0.92));
        const wailB = 0.5 + 0.5 * Math.sin(this.sirenPhase * 0.67 + 1.4);
        const drop = this.sirenWarble ? 0.68 : 1.0;
        this.sirenOscA.frequency.setTargetAtTime((420 + wailA * 290) * drop, now, 0.05);
        this.sirenOscB.frequency.setTargetAtTime((360 + wailB * 220) * drop, now, 0.05);
        const baseAudible = this.currentCutoff > 1200 ? 0.095 : 0.045;
        this.sirenGain.gain.setTargetAtTime(baseAudible, now, 0.12);
      }
    }

    // Tension drone swelling quietly under music bus.
    if (this.droneGain && this.droneOsc && !this.sirensKilled) {
      this.droneGain.gain.setTargetAtTime(0.03 + this.tension * 0.085, now, 0.25);
      this.droneOsc.frequency.setTargetAtTime(52 + this.tension * 18, now, 0.35);
    }

    // Helicopter rotor wash pulse during balcony flyover.
    if (this.chopperActive) {
      this.chopperPulseTimer += dt;
      if (this.chopperPulseTimer >= 0.105) {
        this.chopperPulseTimer = 0;
        this.playChopperBlade();
      }
    }
  }

  /**
   * Speaks a line via browser Web Speech API as a live placeholder voiceover
   * until final recorded .ogg VO files drop in during Milestone 7.
   */
  speakLine(
    text: string,
    options: { pitch?: number; rate?: number; radioStatic?: boolean } = {}
  ): void {
    if (this.muted || this.settings.current.voiceVolume <= 0.02) return;
    if (options.radioStatic) {
      this.playRadioBurst(0.28);
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = 'en-US';
      utter.rate = options.rate ?? 0.96;
      utter.pitch = options.pitch ?? 0.95;
      utter.volume = Math.max(
        0,
        Math.min(1, this.settings.current.masterVolume * this.settings.current.voiceVolume)
      );
      const voices = synth.getVoices();
      const preferred =
        voices.find((v) => /en[-_]us|en[-_]gb/i.test(v.lang) && /natural|google|zira|aria|samantha/i.test(v.name)) ??
        voices.find((v) => /^en/i.test(v.lang));
      if (preferred) utter.voice = preferred;
      synth.speak(utter);
    } catch {
      // Speech synthesis is optional; subtitles always remain readable.
    }
  }

  stopSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser quirk.
      }
    }
  }

  playSfx(cue: SfxCue): void {
    if (!this.ctx || !this.sfxGain || !this.unlocked) return;
    const now = this.ctx.currentTime;

    switch (cue) {
      case 'pickup': {
        this.playTone(580, 760, 0.11, 'triangle', 0.12, this.sfxGain, now);
        break;
      }
      case 'flashlight_click': {
        this.playNoiseHit(0.035, 2400, 0.18, this.sfxGain, now);
        break;
      }
      case 'drawer_open': {
        this.playNoiseHit(0.18, 420, 0.12, this.sfxGain, now);
        break;
      }
      case 'drawer_close': {
        this.playNoiseHit(0.14, 320, 0.14, this.sfxGain, now);
        break;
      }
      case 'door_open': {
        this.playTone(150, 95, 0.24, 'sawtooth', 0.05, this.sfxGain, now);
        this.playNoiseHit(0.12, 340, 0.1, this.sfxGain, now + 0.04);
        break;
      }
      case 'door_locked': {
        this.playNoiseHit(0.06, 900, 0.14, this.sfxGain, now);
        this.playNoiseHit(0.06, 760, 0.12, this.sfxGain, now + 0.09);
        break;
      }
      case 'phone_buzz': {
        this.playTone(138, 132, 0.18, 'sawtooth', 0.07, this.sfxGain, now);
        this.playTone(138, 132, 0.18, 'sawtooth', 0.07, this.sfxGain, now + 0.28);
        break;
      }
      case 'laptop_alert': {
        this.playTone(660, 660, 0.12, 'sine', 0.1, this.sfxGain, now);
        this.playTone(880, 880, 0.16, 'sine', 0.1, this.sfxGain, now + 0.14);
        break;
      }
      case 'glitch_spike': {
        this.playRadioBurst(0.42);
        this.playTone(110, 48, 0.36, 'sawtooth', 0.12, this.sfxGain, now);
        break;
      }
      case 'elevator_buzz': {
        this.playTone(165, 160, 0.28, 'square', 0.06, this.sfxGain, now);
        break;
      }
    }
  }

  private playFootstep(surface: SurfaceType, intensity: number): void {
    if (!this.ctx || !this.sfxGain || !this.unlocked) return;
    const now = this.ctx.currentTime;
    const jitter = 0.88 + Math.random() * 0.24;
    let freq = 260;
    let dur = 0.08;
    switch (surface) {
      case 'wood':
        freq = 210 * jitter;
        break;
      case 'tile':
        freq = 540 * jitter;
        dur = 0.055;
        break;
      case 'carpet':
        freq = 140 * jitter;
        dur = 0.09;
        break;
      case 'metal_grate':
        freq = 780 * jitter;
        dur = 0.07;
        break;
      case 'asphalt':
        freq = 320 * jitter;
        break;
      default:
        freq = 280 * jitter;
    }
    this.playNoiseHit(dur, freq, 0.095 * intensity, this.sfxGain, now);
  }

  private playChopperBlade(): void {
    if (!this.ctx || !this.ambienceGain) return;
    this.playNoiseHit(0.075, 105, 0.14, this.ambienceGain, this.ctx.currentTime);
  }

  private playRadioBurst(durationSec: number): void {
    if (!this.ctx || !this.sfxGain) return;
    this.playNoiseHit(durationSec, 1800, 0.14, this.sfxGain, this.ctx.currentTime);
  }

  private startAmbienceBeds(): void {
    if (!this.ctx || !this.ambienceGain || !this.musicGain) return;

    // Dual-oscillator distant civil-defense sirens passed through dynamic occlusion filter.
    this.sirenFilter = this.ctx.createBiquadFilter();
    this.sirenFilter.type = 'lowpass';
    this.sirenFilter.frequency.value = this.currentCutoff;
    this.sirenFilter.Q.value = 0.8;

    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0.04;

    this.sirenOscA = this.ctx.createOscillator();
    this.sirenOscA.type = 'triangle';
    this.sirenOscA.frequency.value = 460;

    this.sirenOscB = this.ctx.createOscillator();
    this.sirenOscB.type = 'sawtooth';
    this.sirenOscB.frequency.value = 390;

    const bSub = this.ctx.createGain();
    bSub.gain.value = 0.22;

    this.sirenOscA.connect(this.sirenFilter);
    this.sirenOscB.connect(bSub);
    bSub.connect(this.sirenFilter);
    this.sirenFilter.connect(this.sirenGain);
    this.sirenGain.connect(this.ambienceGain);

    this.sirenOscA.start();
    this.sirenOscB.start();

    // Subtle cinematic sub-bass tension drone.
    this.droneGain = this.ctx.createGain();
    this.droneGain.gain.value = 0.035;
    const droneFilter = this.ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 180;
    this.droneOsc = this.ctx.createOscillator();
    this.droneOsc.type = 'sawtooth';
    this.droneOsc.frequency.value = 55;
    this.droneOsc.connect(droneFilter);
    droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.musicGain);
    this.droneOsc.start();
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 1.0;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playTone(
    startFreq: number,
    endFreq: number,
    durSec: number,
    type: OscillatorType,
    volume: number,
    dest: AudioNode,
    startTime: number
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, endFreq),
      startTime + durSec
    );
    g.gain.setValueAtTime(0.001, startTime);
    g.gain.linearRampToValueAtTime(volume, startTime + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + durSec);
    osc.connect(g);
    g.connect(dest);
    osc.start(startTime);
    osc.stop(startTime + durSec + 0.02);
  }

  private playNoiseHit(
    durSec: number,
    centerFreq: number,
    volume: number,
    dest: AudioNode,
    startTime: number
  ): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = centerFreq;
    filter.Q.value = 1.1;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(volume, startTime);
    g.gain.exponentialRampToValueAtTime(0.001, startTime + durSec);
    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(startTime);
    src.stop(startTime + durSec + 0.02);
  }

  dispose(): void {
    this.stopSpeech();
    for (const unsub of this.unsubs) unsub();
    try {
      this.sirenOscA?.stop();
      this.sirenOscB?.stop();
      this.droneOsc?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore already closed contexts.
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
