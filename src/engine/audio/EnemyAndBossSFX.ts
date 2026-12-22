import type { BossId, BossPhaseIndex, EndingId } from '../../types/bosses';
import type { EnemyArchetypeId } from '../../types/enemies';
import type { AudioEngine } from './AudioEngine';
import { jitterRatio } from './AudioMath';

/**
 * 3D spatialized sound synthesis for all 6 Rift Strain enemy archetypes
 * and all 3 multi-phase Act Bosses (WARDEN-07, SERAPH-NULL, HELIOS PRIME).
 */
export class EnemyAndBossSFX {
  private engine: AudioEngine;
  private laserOsc: OscillatorNode | null = null;
  private laserGain: GainNode | null = null;
  private laserFilter: BiquadFilterNode | null = null;

  constructor(engine: AudioEngine) {
    this.engine = engine;
  }

  public playEnemyEvent(
    kind:
      | 'telegraph'
      | 'enemy_attack'
      | 'parry'
      | 'evade'
      | 'elite_spawn'
      | 'brute_slam'
      | 'shield_overload'
      | 'enemy_death'
      | 'player_hit',
    x: number,
    y: number,
    z: number,
    archetypeId?: EnemyArchetypeId,
    intensity = 1,
  ): void {
    const ctx = this.engine.getContext();
    const bank = this.engine.getBank();
    if (!ctx || !bank || ctx.state !== 'running' || this.engine.isMuted()) return;

    const scaled = Math.max(0.3, Math.min(1.5, intensity));

    switch (kind) {
      case 'telegraph':
        this.playArchetypeTelegraph(ctx, x, y, z, archetypeId, scaled);
        break;
      case 'enemy_attack':
        this.playArchetypeAttack(ctx, x, y, z, archetypeId, scaled);
        break;
      case 'elite_spawn':
        this.playTone3D(ctx, x, y, z, 220, 660, 0.45, 0.14 * scaled, 'sawtooth', 'elite_spawn', 180, 7, 0.35);
        break;
      case 'brute_slam':
        this.engine.playSubThump(105, 26, 0.36, 0.28 * scaled, 'sfx');
        this.playNoise3D(ctx, x, y, z, 'brown', 320, 0.38, 0.28 * scaled, 'brute_slam', 80, 7);
        break;
      case 'shield_overload':
        this.playTone3D(ctx, x, y, z, 1120, 140, 0.36, 0.18 * scaled, 'square', 'shield_break', 80, 7, 0.38);
        break;
      case 'enemy_death':
        this.playNoise3D(ctx, x, y, z, 'pink', archetypeId === 'STALKER' ? 1600 : 620, 0.26, 0.18 * scaled, 'e_death', 50, 5);
        if (archetypeId === 'RIOT_MECH' || archetypeId === 'APEX_BRUTE') {
          this.playTone3D(ctx, x, y, z, 160, 32, 0.38, 0.2 * scaled, 'triangle', 'mech_fall', 90, 6, 0.3);
        }
        break;
      case 'player_hit':
        this.engine.playSubThump(140, 42, 0.16, 0.24 * scaled, 'sfx');
        this.playNoise3D(ctx, x, y, z, 'white', 950, 0.12, 0.16 * scaled, 'p_hit', 70, 8);
        break;
      default:
        break;
    }
  }

  private playArchetypeTelegraph(
    ctx: AudioContext,
    x: number,
    y: number,
    z: number,
    id: EnemyArchetypeId | undefined,
    scaled: number,
  ): void {
    const j = jitterRatio(0.08);
    if (id === 'STALKER') {
      // Uncloak ambush shriek
      this.playTone3D(ctx, x, y, z, 1280 * j, 420 * j, 0.26, 0.16 * scaled, 'sawtooth', 'stalker_tel', 95, 6, 0.32);
    } else if (id === 'ACID_SPITTER') {
      this.playTone3D(ctx, x, y, z, 280 * j, 540 * j, 0.19, 0.1 * scaled, 'sine', 'spit_tel', 95, 4, 0.22);
    } else if (id === 'APEX_BRUTE') {
      this.playTone3D(ctx, x, y, z, 130 * j, 70 * j, 0.32, 0.16 * scaled, 'sawtooth', 'brute_tel', 110, 6, 0.3);
    } else {
      this.playTone3D(ctx, x, y, z, 520 * j, 860 * j, 0.14, 0.08 * scaled, 'triangle', `tel_${id ?? 'gen'}`, 95, 3, 0.18);
    }
  }

  private playArchetypeAttack(
    ctx: AudioContext,
    x: number,
    y: number,
    z: number,
    id: EnemyArchetypeId | undefined,
    scaled: number,
  ): void {
    const j = jitterRatio(0.1);
    switch (id) {
      case 'SWARM_HUSK':
        this.playNoise3D(ctx, x, y, z, 'pink', 1150 * j, 0.14, 0.11 * scaled, 'husk_atk', 65, 3);
        break;
      case 'STALKER':
        this.playTone3D(ctx, x, y, z, 1480 * j, 260 * j, 0.18, 0.15 * scaled, 'sawtooth', 'stalker_atk', 65, 5, 0.26);
        break;
      case 'ACID_SPITTER':
        this.playNoise3D(ctx, x, y, z, 'white', 1750 * j, 0.22, 0.13 * scaled, 'spit_atk', 80, 4);
        break;
      case 'RIOT_MECH':
        this.playTone3D(ctx, x, y, z, 185 * j, 58 * j, 0.14, 0.14 * scaled, 'square', 'mech_atk', 65, 5, 0.22);
        break;
      case 'SHIELD_DRONE':
        this.playTone3D(ctx, x, y, z, 420 * j, 620 * j, 0.14, 0.08 * scaled, 'sine', 'drone_atk', 80, 3, 0.22);
        break;
      case 'APEX_BRUTE':
        this.playNoise3D(ctx, x, y, z, 'brown', 420 * j, 0.28, 0.22 * scaled, 'brute_atk', 90, 6);
        break;
      default:
        this.playTone3D(ctx, x, y, z, 360 * j, 160 * j, 0.12, 0.09 * scaled, 'triangle', 'e_atk', 65, 3, 0.16);
        break;
    }
  }

  public playBossIntroRoar(bossId: BossId): void {
    const ctx = this.engine.getContext();
    const bank = this.engine.getBank();
    if (!ctx || !bank || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.engine.acquireVoice(1850, 'boss_intro', 400, 10);
    if (lease === null) return;
    const t = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const g = ctx.createGain();

    const base = bossId === 'warden_07' ? 68 : bossId === 'seraph_null' ? 110 : 54;
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(base * 1.4, t);
    osc1.frequency.exponentialRampToValueAtTime(base * 0.55, t + 1.55);
    osc2.frequency.setValueAtTime(base * 2.02, t);
    osc2.frequency.exponentialRampToValueAtTime(base * 0.72, t + 1.55);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(920, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + 1.6);

    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.18);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.75);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(g);
    const out = this.engine.connectOutput(g, { reverbSend: 0.52, bus: 'sfx' });

    this.engine.registerVoiceStop(lease, () => {
      try {
        osc1.stop();
        osc2.stop();
      } catch {
        // Ignore
      }
    });
    osc1.onended = () => {
      osc1.disconnect();
      osc2.disconnect();
      lp.disconnect();
      g.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + 1.78);
    osc2.stop(t + 1.78);
  }

  public playBossPhaseShift(bossId: BossId, phase: BossPhaseIndex): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    this.engine.playSubThump(130, 32, 0.58, 0.3, 'sfx');
    const base = bossId === 'seraph_null' ? 320 : bossId === 'helios_prime' ? 210 : 165;
    this.playTone3D(
      ctx,
      0,
      2,
      -4,
      base * (0.9 + phase * 0.2),
      base * 1.65,
      0.72,
      0.18,
      'sawtooth',
      'boss_phase',
      250,
      10,
      0.55,
    );
  }

  public playBossTelegraph(kind: 'circle' | 'corridor' | 'laser' | 'ring'): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    if (kind === 'laser') {
      this.playTone3D(ctx, 0, 2, -6, 360, 1420, 0.55, 0.14, 'sawtooth', 'b_tel_laser', 140, 8, 0.38);
    } else if (kind === 'ring') {
      this.playTone3D(ctx, 0, 1, -4, 180, 520, 0.38, 0.14, 'triangle', 'b_tel_ring', 140, 7, 0.34);
    } else {
      this.playTone3D(ctx, 0, 1, -4, 480, 240, 0.25, 0.11, 'sine', `b_tel_${kind}`, 120, 6, 0.26);
    }
  }

  public setBossLaserSweep(active: boolean): void {
    const ctx = this.engine.getContext();
    if (!ctx || !active || this.engine.isMuted()) {
      if (this.laserOsc) {
        try {
          this.laserOsc.stop();
          this.laserOsc.disconnect();
        } catch {
          // Ignore
        }
        this.laserOsc = null;
      }
      if (this.laserFilter) {
        this.laserFilter.disconnect();
        this.laserFilter = null;
      }
      if (this.laserGain) {
        this.laserGain.disconnect();
        this.laserGain = null;
      }
      return;
    }

    if (this.laserOsc) return;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.value = 185;
    filter.type = 'bandpass';
    filter.frequency.value = 980;
    filter.Q.value = 4.2;
    g.gain.value = 0.0001;
    osc.connect(filter);
    filter.connect(g);
    g.connect(this.engine.getBus('sfx') ?? ctx.destination);
    g.gain.setTargetAtTime(0.14, ctx.currentTime, 0.08);
    osc.start();
    this.laserOsc = osc;
    this.laserFilter = filter;
    this.laserGain = g;
  }

  public playBossSlam(intensity = 1): void {
    this.engine.playSubThump(98, 22, 0.48, Math.min(0.38, 0.28 * intensity), 'sfx');
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    this.playNoise3D(ctx, 0, 1, -4, 'brown', 280, 0.52, Math.min(0.35, 0.26 * intensity), 'boss_slam', 90, 9);
  }

  public playBossStagger(bossId: BossId): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const freq = bossId === 'seraph_null' ? 740 : 440;
    this.playTone3D(ctx, 0, 2, -4, freq, freq * 0.25, 0.65, 0.22, 'square', 'boss_stagger', 160, 9, 0.48);
  }

  public playBossWeakpointBreak(): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    this.playTone3D(ctx, 0, 2, -3, 1480, 260, 0.42, 0.22, 'sawtooth', 'boss_wp', 120, 9, 0.44);
    this.engine.playSubThump(160, 36, 0.3, 0.26, 'sfx');
  }

  public playBossDeathExplosion(finalBlast: boolean): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    if (finalBlast) {
      this.engine.playSubThump(110, 20, 1.35, 0.42, 'sfx');
      this.playNoise3D(ctx, 0, 2, -4, 'brown', 620, 1.45, 0.36, 'boss_final', 250, 10);
      this.playTone3D(ctx, 0, 2, -4, 480, 48, 1.25, 0.2, 'sawtooth', 'boss_final_t', 250, 10, 0.58);
    } else {
      this.playNoise3D(ctx, (Math.random() - 0.5) * 6, 1.5, -4, 'pink', 780, 0.34, 0.22, 'boss_blast', 70, 8);
    }
  }

  public playEndingCue(endingId: EndingId, stage: 'start' | 'climax' | 'resolve'): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const base = endingId === 'purge' ? 220 : endingId === 'ascension' ? 293.66 : 196;
    const mult = stage === 'start' ? 1 : stage === 'climax' ? 1.5 : 2;
    this.playTone3D(ctx, 0, 2, -6, base * mult, base * mult * 1.25, 1.2, 0.16, 'sine', `end_${stage}`, 250, 9, 0.6);
  }

  private playTone3D(
    ctx: AudioContext,
    x: number,
    y: number,
    z: number,
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    gainAmt: number,
    type: OscillatorType,
    cooldownKey: string,
    cooldownMs: number,
    priority: number,
    reverbSend: number,
  ): void {
    const lease = this.engine.acquireVoice(durationSec * 1000 + 40, cooldownKey, cooldownMs, priority);
    if (lease === null) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(25, freqStart), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(25, freqEnd), t + durationSec);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainAmt, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
    osc.connect(g);
    const out = this.engine.connectOutput(g, { x, y, z, reverbSend, bus: 'sfx' });
    this.engine.registerVoiceStop(lease, () => {
      try {
        osc.stop();
      } catch {
        // Ignore
      }
    });
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + durationSec + 0.03);
  }

  private playNoise3D(
    ctx: AudioContext,
    x: number,
    y: number,
    z: number,
    kind: 'white' | 'pink' | 'brown',
    filterHz: number,
    durationSec: number,
    gainAmt: number,
    cooldownKey: string,
    cooldownMs: number,
    priority: number,
  ): void {
    const bank = this.engine.getBank();
    if (!bank) return;
    const lease = this.engine.acquireVoice(durationSec * 1000 + 40, cooldownKey, cooldownMs, priority);
    if (lease === null) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = kind === 'white' ? bank.whiteNoise : kind === 'pink' ? bank.pinkNoise : bank.brownNoise;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(filterHz, t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(90, filterHz * 0.25), t + durationSec);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainAmt, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durationSec);
    src.connect(flt);
    flt.connect(g);
    const out = this.engine.connectOutput(g, { x, y, z, reverbSend: 0.28, bus: 'sfx' });
    this.engine.registerVoiceStop(lease, () => {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    });
    src.onended = () => {
      src.disconnect();
      flt.disconnect();
      g.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
    src.start(t, Math.random() * 1.1, durationSec + 0.02);
  }

  public dispose(): void {
    this.setBossLaserSweep(false);
  }
}
