import type { BossPhaseIndex } from '../../types/bosses';
import type { MusicBiomeTheme, MusicIntensityState } from '../../types/audio';
import type { AudioEngine } from './AudioEngine';
import { computeThemeBpm } from './AudioMath';

interface ThemeScaleDef {
  rootHz: number;
  scaleIntervals: number[]; // semitones
  arpPattern: number[];
  bassPattern: number[];
  kickSteps: number[];
  snareSteps: number[];
}

const THEME_DEFS: Record<MusicBiomeTheme, ThemeScaleDef> = {
  menu: {
    rootHz: 55, // A1
    scaleIntervals: [0, 2, 3, 7, 10, 12],
    arpPattern: [0, -1, 3, -1, 2, -1, 4, -1],
    bassPattern: [0, -1, -1, -1, 3, -1, -1, -1],
    kickSteps: [],
    snareSteps: [],
  },
  act1_rain: {
    rootHz: 55, // A minor industrial
    scaleIntervals: [0, 2, 3, 7, 8, 10, 12],
    arpPattern: [0, 3, 2, 4, 0, 5, 3, 2],
    bassPattern: [0, 0, -1, 0, 3, 3, -1, 2],
    kickSteps: [0, 4, 8, 12],
    snareSteps: [4, 12],
  },
  act1_cryo: {
    rootHz: 49, // G minor icy
    scaleIntervals: [0, 2, 3, 7, 10, 12],
    arpPattern: [0, 4, 5, 3, 2, 5, 4, 0],
    bassPattern: [0, -1, 0, -1, 2, -1, 3, -1],
    kickSteps: [0, 6, 8, 14],
    snareSteps: [4, 12],
  },
  act2_bio: {
    rootHz: 58.27, // Bb minor
    scaleIntervals: [0, 1, 3, 7, 8, 12],
    arpPattern: [0, 1, 3, 4, 3, 1, 5, 3],
    bassPattern: [0, 0, 1, 0, 3, 0, 1, 0],
    kickSteps: [0, 3, 6, 8, 12],
    snareSteps: [4, 12, 15],
  },
  act2_reactor: {
    rootHz: 51.91, // Ab phrygian industrial
    scaleIntervals: [0, 1, 3, 5, 7, 8, 10],
    arpPattern: [0, 4, 1, 5, 2, 6, 4, 1],
    bassPattern: [0, 0, 0, 1, 0, 0, 3, 1],
    kickSteps: [0, 2, 4, 8, 10, 12, 14],
    snareSteps: [4, 12],
  },
  act2_archive: {
    rootHz: 43.65, // F minor cathedral
    scaleIntervals: [0, 2, 3, 7, 8, 12],
    arpPattern: [0, -1, 3, 5, 4, -1, 2, 3],
    bassPattern: [0, -1, -1, 0, 4, -1, -1, 3],
    kickSteps: [0, 8],
    snareSteps: [12],
  },
  act3_horror: {
    rootHz: 38.89, // Eb locrian dread
    scaleIntervals: [0, 1, 3, 6, 8, 12],
    arpPattern: [0, -1, -1, 1, -1, -1, 3, -1],
    bassPattern: [0, -1, -1, -1, 1, -1, -1, -1],
    kickSteps: [0, 10],
    snareSteps: [],
  },
  act3_rift: {
    rootHz: 46.25, // F# minor cosmic
    scaleIntervals: [0, 2, 3, 6, 7, 10, 12],
    arpPattern: [0, 3, 4, 6, 3, 5, 2, 4],
    bassPattern: [0, 0, -1, 2, 3, 3, -1, 4],
    kickSteps: [0, 4, 7, 8, 12],
    snareSteps: [4, 12],
  },
  boss_warden: {
    rootHz: 41.2, // E heavy metal-synth
    scaleIntervals: [0, 1, 3, 5, 7, 8, 10],
    arpPattern: [0, 0, 3, 1, 4, 0, 5, 3],
    bassPattern: [0, 0, 0, 1, 0, 0, 3, 4],
    kickSteps: [0, 2, 4, 6, 8, 10, 12, 14],
    snareSteps: [4, 12, 15],
  },
  boss_seraph: {
    rootHz: 55, // A angelic dissonant
    scaleIntervals: [0, 2, 3, 6, 7, 11, 12],
    arpPattern: [0, 4, 5, 6, 4, 3, 5, 2],
    bassPattern: [0, 0, 3, 0, 5, 0, 4, 2],
    kickSteps: [0, 3, 4, 8, 11, 12, 14],
    snareSteps: [4, 12],
  },
  boss_helios: {
    rootHz: 49, // G climax choir-synth
    scaleIntervals: [0, 1, 4, 5, 7, 8, 11, 12],
    arpPattern: [0, 2, 4, 6, 7, 5, 4, 2],
    bassPattern: [0, 0, 1, 0, 4, 4, 5, 2],
    kickSteps: [0, 2, 4, 7, 8, 10, 12, 14, 15],
    snareSteps: [4, 12],
  },
  ending_purge: {
    rootHz: 65.41, // C solemn
    scaleIntervals: [0, 2, 4, 7, 9, 12],
    arpPattern: [0, -1, 2, -1, 4, -1, 5, -1],
    bassPattern: [0, -1, -1, -1, 3, -1, -1, -1],
    kickSteps: [],
    snareSteps: [],
  },
  ending_ascension: {
    rootHz: 73.42, // D luminous
    scaleIntervals: [0, 2, 4, 6, 7, 11, 12],
    arpPattern: [0, 2, 4, 6, 5, 4, 2, 1],
    bassPattern: [0, -1, 2, -1, 4, -1, 2, -1],
    kickSteps: [],
    snareSteps: [],
  },
  ending_ghost: {
    rootHz: 61.74, // B ethereal
    scaleIntervals: [0, 2, 3, 7, 10, 12],
    arpPattern: [0, -1, 3, -1, 5, -1, 3, -1],
    bassPattern: [0, -1, -1, -1, 4, -1, -1, -1],
    kickSteps: [],
    snareSteps: [],
  },
};

function semiToHz(rootHz: number, semis: number): number {
  return rootHz * Math.pow(2, semis / 12);
}

/**
 * Rock-solid Web Audio lookahead step sequencer (`25ms` tick / `120ms` lookahead)
 * with 4 smoothly crossfading adaptive stems:
 * - STEM_DRONE_PAD (ambient+)
 * - STEM_PULSE_BASS (tension+)
 * - STEM_INDUSTRIAL_PERC (combat+)
 * - STEM_LEAD_ARP (climax / high combat)
 */
export class AdaptiveMusicEngine {
  private engine: AudioEngine;
  private theme: MusicBiomeTheme = 'menu';
  private intensity: MusicIntensityState = 'ambient';
  private bossPhase: BossPhaseIndex = 1;
  private themeOverride: MusicBiomeTheme | null = null;
  private intensityOverride: MusicIntensityState | null = null;

  private timerId: number | null = null;
  private nextStepTime = 0;
  private currentStep = 0;
  private running = false;

  // Stem gain buses for smooth crossfades
  private droneStem: GainNode | null = null;
  private bassStem: GainNode | null = null;
  private percStem: GainNode | null = null;
  private leadStem: GainNode | null = null;
  private timeScaleTempoMult = 1;

  constructor(engine: AudioEngine) {
    this.engine = engine;
  }

  public setTheme(theme: MusicBiomeTheme, bossPhase: BossPhaseIndex = 1): void {
    this.theme = theme;
    this.bossPhase = bossPhase;
    this.engine.setMusicTelemetry(this.getActiveTheme(), this.getActiveIntensity(), this.getCurrentBpm());
  }

  public setIntensity(intensity: MusicIntensityState): void {
    this.intensity = intensity;
    this.applyStemCrossfade();
    this.engine.setMusicTelemetry(this.getActiveTheme(), this.getActiveIntensity(), this.getCurrentBpm());
  }

  public setLabOverride(theme: MusicBiomeTheme | null, intensity: MusicIntensityState | null): void {
    this.themeOverride = theme;
    this.intensityOverride = intensity;
    this.applyStemCrossfade();
    this.engine.setMusicTelemetry(this.getActiveTheme(), this.getActiveIntensity(), this.getCurrentBpm());
  }

  public setTimeScale(timeScale: number): void {
    this.timeScaleTempoMult = timeScale < 0.85 ? Math.max(0.55, timeScale) : 1;
  }

  public getActiveTheme(): MusicBiomeTheme {
    return this.themeOverride ?? this.theme;
  }

  public getActiveIntensity(): MusicIntensityState {
    return this.intensityOverride ?? this.intensity;
  }

  public getCurrentBpm(): number {
    return computeThemeBpm(this.getActiveTheme(), this.bossPhase) * this.timeScaleTempoMult;
  }

  public startIfReady(): void {
    if (this.running) return;
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running') return;

    const musicBus = this.engine.getBus('music') ?? ctx.destination;
    this.droneStem = ctx.createGain();
    this.bassStem = ctx.createGain();
    this.percStem = ctx.createGain();
    this.leadStem = ctx.createGain();
    this.droneStem.gain.value = 0.0001;
    this.bassStem.gain.value = 0.0001;
    this.percStem.gain.value = 0.0001;
    this.leadStem.gain.value = 0.0001;

    this.droneStem.connect(musicBus);
    this.bassStem.connect(musicBus);
    this.percStem.connect(musicBus);
    this.leadStem.connect(musicBus);

    this.running = true;
    this.nextStepTime = ctx.currentTime + 0.06;
    this.currentStep = 0;
    this.applyStemCrossfade();

    if (typeof window !== 'undefined') {
      this.timerId = window.setInterval(() => this.schedulerTick(), 25);
    }
  }

  private applyStemCrossfade(): void {
    const ctx = this.engine.getContext();
    if (!ctx || !this.droneStem || !this.bassStem || !this.percStem || !this.leadStem) return;
    const t = ctx.currentTime;
    const state = this.getActiveIntensity();
    const tau = 0.35;

    const droneAmt = 0.45;
    const bassAmt = state === 'ambient' ? 0.06 : state === 'tension' ? 0.34 : 0.46;
    const percAmt = state === 'combat' ? 0.38 : state === 'climax' ? 0.54 : state === 'tension' ? 0.12 : 0.0;
    const leadAmt = state === 'climax' ? 0.38 : state === 'combat' ? 0.22 : state === 'tension' ? 0.08 : 0.05;

    this.droneStem.gain.setTargetAtTime(droneAmt, t, tau);
    this.bassStem.gain.setTargetAtTime(bassAmt, t, tau);
    this.percStem.gain.setTargetAtTime(percAmt, t, tau);
    this.leadStem.gain.setTargetAtTime(leadAmt, t, tau);
  }

  private schedulerTick(): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running') return;
    const lookahead = 0.12;
    while (this.nextStepTime < ctx.currentTime + lookahead) {
      this.scheduleStep(this.currentStep, this.nextStepTime);
      const bpm = Math.max(48, this.getCurrentBpm());
      const sixteenthSec = 60 / bpm / 4;
      this.nextStepTime += sixteenthSec;
      this.currentStep = (this.currentStep + 1) % 16;
    }
    this.engine.setMusicTelemetry(this.getActiveTheme(), this.getActiveIntensity(), this.getCurrentBpm());
  }

  private scheduleStep(step: number, time: number): void {
    const ctx = this.engine.getContext();
    const bank = this.engine.getBank();
    if (!ctx || !bank || !this.droneStem || !this.bassStem || !this.percStem || !this.leadStem) return;
    if (this.engine.isMuted()) return;

    const def = THEME_DEFS[this.getActiveTheme()];
    const state = this.getActiveIntensity();

    // STEM 1: Drone Pad chord trigger on step 0 of every bar
    if (step === 0) {
      const dur = (60 / Math.max(48, this.getCurrentBpm())) * 4.2;
      this.triggerPadNote(ctx, this.droneStem, def.rootHz * 2, time, dur, 0.22);
      this.triggerPadNote(ctx, this.droneStem, semiToHz(def.rootHz * 2, def.scaleIntervals[2] ?? 3), time, dur, 0.12);
      this.triggerPadNote(ctx, this.droneStem, semiToHz(def.rootHz * 2, def.scaleIntervals[3] ?? 7), time, dur, 0.11);
    }

    // STEM 2: Pulse Bass on 8th notes
    if (step % 2 === 0 && state !== 'ambient') {
      const bassIdx = def.bassPattern[(step / 2) % def.bassPattern.length];
      if (bassIdx >= 0) {
        const semis = def.scaleIntervals[bassIdx % def.scaleIntervals.length];
        const freq = semiToHz(def.rootHz, semis);
        this.triggerBassNote(ctx, this.bassStem, freq, time, 0.19);
      }
    }

    // STEM 3: Industrial Percussion
    if (state === 'combat' || state === 'climax' || state === 'tension') {
      if (def.kickSteps.includes(step)) {
        this.triggerKick(ctx, this.percStem, time);
      }
      if (def.snareSteps.includes(step) && (state === 'combat' || state === 'climax')) {
        this.triggerSnare(ctx, bank.whiteNoise, this.percStem, time);
      }
      if (step % 2 === 1 && state === 'climax') {
        this.triggerHat(ctx, bank.whiteNoise, this.percStem, time);
      }
    }

    // STEM 4: Lead Arp
    if (step % 2 === 0) {
      const arpIdx = def.arpPattern[(step / 2) % def.arpPattern.length];
      if (arpIdx >= 0) {
        const semis = def.scaleIntervals[arpIdx % def.scaleIntervals.length];
        const freq = semiToHz(def.rootHz * 4, semis);
        this.triggerArpNote(ctx, this.leadStem, freq, time, state === 'climax' ? 0.15 : 0.1);
      }
    }
  }

  private triggerPadNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    durationSec: number,
    gainAmt: number,
  ): void {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainAmt, time + 0.45);
    g.gain.linearRampToValueAtTime(gainAmt * 0.7, time + durationSec - 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, time + durationSec);
    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc.onended = () => {
      osc.disconnect();
      lp.disconnect();
      g.disconnect();
    };
    osc.start(time);
    osc.stop(time + durationSec + 0.05);
  }

  private triggerBassNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    gainAmt: number,
  ): void {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, time);
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(560, time);
    lp.frequency.exponentialRampToValueAtTime(140, time + 0.22);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainAmt, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.24);
    osc.connect(lp);
    lp.connect(g);
    g.connect(dest);
    osc.onended = () => {
      osc.disconnect();
      lp.disconnect();
      g.disconnect();
    };
    osc.start(time);
    osc.stop(time + 0.26);
  }

  private triggerKick(ctx: AudioContext, dest: AudioNode, time: number): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, time);
    osc.frequency.exponentialRampToValueAtTime(36, time + 0.14);
    g.gain.setValueAtTime(0.32, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.17);
    osc.connect(g);
    g.connect(dest);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(time);
    osc.stop(time + 0.19);
  }

  private triggerSnare(ctx: AudioContext, noiseBuf: AudioBuffer, dest: AudioNode, time: number): void {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1650, time);
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.12);
    src.connect(bp);
    bp.connect(g);
    g.connect(dest);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      g.disconnect();
    };
    src.start(time, Math.random() * 0.8, 0.14);
  }

  private triggerHat(ctx: AudioContext, noiseBuf: AudioBuffer, dest: AudioNode, time: number): void {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7200, time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.065, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    src.connect(hp);
    hp.connect(g);
    g.connect(dest);
    src.onended = () => {
      src.disconnect();
      hp.disconnect();
      g.disconnect();
    };
    src.start(time, Math.random() * 1.1, 0.05);
  }

  private triggerArpNote(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    time: number,
    gainAmt: number,
  ): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainAmt, time + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.19);
    osc.connect(g);
    g.connect(dest);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(time);
    osc.stop(time + 0.21);
  }

  public dispose(): void {
    if (this.timerId !== null && typeof window !== 'undefined') {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    try {
      this.droneStem?.disconnect();
      this.bassStem?.disconnect();
      this.percStem?.disconnect();
      this.leadStem?.disconnect();
    } catch {
      // Ignore
    }
    this.running = false;
  }
}
