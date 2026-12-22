import type { BiomeId } from '../../types/campaign';
import type { AudioEngine } from './AudioEngine';
import { resolveBiomeAudioConfig } from './AudioMath';

/**
 * Smooth 1.8s crossfading procedural biome soundscapes for all 7 biomes,
 * plus the Mission 7 (`dark_quarantine`) Horror Director:
 * - Fluorescent 120Hz buzz stutter
 * - Slow crimson klaxon groan
 * - HRTF 3D directional stingers behind Kael-04 every 14-24s
 * - Manual trigger for Combat Lab Audio & Horror Test Suite
 */
export class AmbienceAndHorrorEngine {
  private engine: AudioEngine;
  private activeBiome: BiomeId = 'orbital_rain';
  private bedSource: AudioBufferSourceNode | null = null;
  private bedFilter: BiquadFilterNode | null = null;
  private bedGain: GainNode | null = null;
  private droneOsc: OscillatorNode | null = null;
  private droneGain: GainNode | null = null;
  private stingerTimer = 14;
  private thunderTimer = 11;
  private fluorescentTimer = 3.5;
  private started = false;

  constructor(engine: AudioEngine) {
    this.engine = engine;
  }

  public setBiome(biomeId: BiomeId): void {
    this.activeBiome = biomeId;
    const mapping = resolveBiomeAudioConfig(biomeId);
    this.engine.setReverbProfile(mapping.reverb, mapping.reverbWet);
    this.applyBiomeFilter();
  }

  public startIfReady(): void {
    if (this.started) return;
    const ctx = this.engine.getContext();
    const bank = this.engine.getBank();
    if (!ctx || !bank || ctx.state !== 'running') return;

    const bus = this.engine.getBus('ambience') ?? ctx.destination;

    const bed = ctx.createBufferSource();
    bed.buffer = bank.pinkNoise;
    bed.loop = true;

    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 1400;
    flt.Q.value = 0.7;

    const g = ctx.createGain();
    g.gain.value = 0.0001;

    bed.connect(flt);
    flt.connect(g);
    g.connect(bus);
    bed.start();

    const drone = ctx.createOscillator();
    const dg = ctx.createGain();
    drone.type = 'sine';
    drone.frequency.value = 55;
    dg.gain.value = 0.0001;
    drone.connect(dg);
    dg.connect(bus);
    drone.start();

    this.bedSource = bed;
    this.bedFilter = flt;
    this.bedGain = g;
    this.droneOsc = drone;
    this.droneGain = dg;
    this.started = true;
    this.applyBiomeFilter();
  }

  private applyBiomeFilter(): void {
    const ctx = this.engine.getContext();
    if (!ctx || !this.bedFilter || !this.bedGain || !this.droneOsc || !this.droneGain) return;
    const t = ctx.currentTime;
    const tau = 0.55; // ~1.8s smooth settle

    switch (this.activeBiome) {
      case 'orbital_rain':
        this.bedFilter.type = 'highpass';
        this.bedFilter.frequency.setTargetAtTime(1150, t, tau);
        this.bedFilter.Q.setTargetAtTime(0.65, t, tau);
        this.bedGain.gain.setTargetAtTime(0.24, t, tau);
        this.droneOsc.frequency.setTargetAtTime(48, t, tau);
        this.droneGain.gain.setTargetAtTime(0.035, t, tau);
        break;
      case 'cryo_vault':
        this.bedFilter.type = 'bandpass';
        this.bedFilter.frequency.setTargetAtTime(640, t, tau);
        this.bedFilter.Q.setTargetAtTime(1.4, t, tau);
        this.bedGain.gain.setTargetAtTime(0.18, t, tau);
        this.droneOsc.frequency.setTargetAtTime(62, t, tau);
        this.droneGain.gain.setTargetAtTime(0.06, t, tau);
        break;
      case 'bio_hydroponics':
        this.bedFilter.type = 'bandpass';
        this.bedFilter.frequency.setTargetAtTime(420, t, tau);
        this.bedFilter.Q.setTargetAtTime(1.1, t, tau);
        this.bedGain.gain.setTargetAtTime(0.15, t, tau);
        this.droneOsc.frequency.setTargetAtTime(52, t, tau);
        this.droneGain.gain.setTargetAtTime(0.055, t, tau);
        break;
      case 'reactor_core':
        this.bedFilter.type = 'lowpass';
        this.bedFilter.frequency.setTargetAtTime(340, t, tau);
        this.bedGain.gain.setTargetAtTime(0.26, t, tau);
        this.droneOsc.frequency.setTargetAtTime(60, t, tau);
        this.droneGain.gain.setTargetAtTime(0.09, t, tau);
        break;
      case 'obsidian_archive':
        this.bedFilter.type = 'bandpass';
        this.bedFilter.frequency.setTargetAtTime(880, t, tau);
        this.bedFilter.Q.setTargetAtTime(2.2, t, tau);
        this.bedGain.gain.setTargetAtTime(0.12, t, tau);
        this.droneOsc.frequency.setTargetAtTime(41.2, t, tau);
        this.droneGain.gain.setTargetAtTime(0.075, t, tau);
        break;
      case 'dark_quarantine':
        this.bedFilter.type = 'lowpass';
        this.bedFilter.frequency.setTargetAtTime(260, t, tau);
        this.bedGain.gain.setTargetAtTime(0.16, t, tau);
        this.droneOsc.frequency.setTargetAtTime(38, t, tau);
        this.droneGain.gain.setTargetAtTime(0.085, t, tau);
        break;
      case 'singularity_rift':
        this.bedFilter.type = 'bandpass';
        this.bedFilter.frequency.setTargetAtTime(520, t, tau);
        this.bedFilter.Q.setTargetAtTime(1.8, t, tau);
        this.bedGain.gain.setTargetAtTime(0.19, t, tau);
        this.droneOsc.frequency.setTargetAtTime(43.65, t, tau);
        this.droneGain.gain.setTargetAtTime(0.105, t, tau);
        break;
    }
  }

  public update(dt: number, paused: boolean): void {
    if (!this.started) {
      this.startIfReady();
      return;
    }
    if (paused || this.engine.isMuted()) return;
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running') return;

    if (this.activeBiome === 'orbital_rain') {
      this.thunderTimer -= dt;
      if (this.thunderTimer <= 0) {
        this.thunderTimer = 14 + Math.random() * 14;
        this.playDistantThunder();
      }
    }

    if (this.activeBiome === 'dark_quarantine') {
      this.stingerTimer -= dt;
      if (this.stingerTimer <= 0) {
        this.stingerTimer = 14 + Math.random() * 10;
        this.triggerHorrorStinger(false);
      }
      this.fluorescentTimer -= dt;
      if (this.fluorescentTimer <= 0) {
        this.fluorescentTimer = 4 + Math.random() * 6;
        this.playFluorescentBuzz();
      }
    }
  }

  private playDistantThunder(): void {
    const ctx = this.engine.getContext();
    const bank = this.engine.getBank();
    if (!ctx || !bank) return;
    const lease = this.engine.acquireVoice(2400, 'thunder', 4000, 2);
    if (lease === null) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = bank.brownNoise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(190, t);
    lp.frequency.exponentialRampToValueAtTime(55, t + 2.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
    src.connect(lp);
    lp.connect(g);
    const angle = Math.random() * Math.PI * 2;
    const pos = this.engine.getListenerPosition();
    const out = this.engine.connectOutput(g, {
      x: pos.x + Math.cos(angle) * 20,
      y: pos.y + 8,
      z: pos.z + Math.sin(angle) * 20,
      refDistance: 12,
      maxDistance: 60,
      reverbSend: 0.45,
      bus: 'ambience',
    });
    this.engine.registerVoiceStop(lease, () => {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    });
    src.onended = () => {
      src.disconnect();
      lp.disconnect();
      g.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    src.start(t, Math.random() * 0.5, 2.35);
  }

  private playFluorescentBuzz(): void {
    const ctx = this.engine.getContext();
    if (!ctx) return;
    const lease = this.engine.acquireVoice(420, 'fl_buzz', 1200, 1);
    if (lease === null) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 120;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.setValueAtTime(0.032, t + 0.04);
    g.gain.setValueAtTime(0.004, t + 0.11);
    g.gain.setValueAtTime(0.028, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1200;
    bp.Q.value = 2.4;
    osc.connect(bp);
    bp.connect(g);
    g.connect(this.engine.getBus('ambience') ?? ctx.destination);
    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
      } catch {
        // Ignore
      }
    });
    osc.onended = () => {
      osc.disconnect();
      bp.disconnect();
      g.disconnect();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + 0.38);
  }

  /**
   * Fires a directional 3D HRTF bowed-metal / shriek stinger explicitly BEHIND the player.
   */
  public triggerHorrorStinger(jumpScare = false): void {
    this.engine.unlock();
    const ctx = this.engine.getContext();
    const bank = this.engine.getBank();
    if (!ctx || !bank || ctx.state !== 'running') return;
    const lease = this.engine.acquireVoice(jumpScare ? 1200 : 1850, 'horror_stinger', 350, 9);
    if (lease === null) return;
    const t = ctx.currentTime;

    const lp = this.engine.getListenerPosition();
    const fwd = this.engine.getListenerForward();
    const sideOffset = (Math.random() > 0.5 ? 1 : -1) * 2.4;
    const behindX = lp.x - fwd.x * 5.2 + -fwd.z * sideOffset;
    const behindZ = lp.z - fwd.z * 5.2 + fwd.x * sideOffset;

    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, {
      x: behindX,
      y: lp.y + 0.4,
      z: behindZ,
      refDistance: 2.2,
      maxDistance: 26,
      reverbSend: 0.58,
      bus: 'sfx',
    });

    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const g = ctx.createGain();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    o1.frequency.setValueAtTime(jumpScare ? 920 : 415, t);
    o1.frequency.exponentialRampToValueAtTime(jumpScare ? 1680 : 392, t + (jumpScare ? 0.25 : 1.5));
    // Minor second dissonance for cinematic horror tension
    o2.frequency.setValueAtTime(jumpScare ? 985 : 440, t);
    o2.frequency.exponentialRampToValueAtTime(jumpScare ? 1820 : 418, t + (jumpScare ? 0.25 : 1.5));

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(jumpScare ? 2100 : 880, t);
    bp.Q.value = jumpScare ? 1.8 : 4.2;

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(jumpScare ? 0.26 : 0.14, t + (jumpScare ? 0.018 : 0.28));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (jumpScare ? 1.0 : 1.75));

    o1.connect(bp);
    o2.connect(bp);
    bp.connect(g);
    g.connect(mix);

    if (jumpScare) {
      this.engine.playSubThump(130, 28, 0.42, 0.3, 'sfx');
    }

    this.engine.registerVoiceStop(lease, () => {
      try {
        o1.stop();
        o2.stop();
      } catch {
        // Ignore
      }
    });
    o1.onended = () => {
      o1.disconnect();
      o2.disconnect();
      bp.disconnect();
      g.disconnect();
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    o1.start(t);
    o2.start(t);
    o1.stop(t + (jumpScare ? 1.05 : 1.8));
    o2.stop(t + (jumpScare ? 1.05 : 1.8));
  }

  public dispose(): void {
    try {
      this.bedSource?.stop();
      this.bedSource?.disconnect();
      this.bedFilter?.disconnect();
      this.bedGain?.disconnect();
      this.droneOsc?.stop();
      this.droneOsc?.disconnect();
      this.droneGain?.disconnect();
    } catch {
      // Ignore teardown errors
    }
    this.started = false;
  }
}
