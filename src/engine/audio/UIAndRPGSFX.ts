import type { CommsSpeakerId, MissionRank } from '../../types/campaign';
import type { LootDropKind, Rarity } from '../../types/rpg';
import type { AudioEngine } from './AudioEngine';

/**
 * Crisp UI, RPG progression, Loot rarity drop bell chords (unmistakable solar-amber
 * Legendary/Overlord chime), Forge lock-in, Skill unlock crystal sweep,
 * Level-Up dual-chord fanfare, speaker-specific Radio Comms chirps, and Black-Box decryption.
 */
export class UIAndRPGSFX {
  private engine: AudioEngine;

  constructor(engine: AudioEngine) {
    this.engine = engine;
  }

  public playUiTick(pitch = 880): void {
    this.playSimple(pitch, pitch * 1.08, 0.045, 0.055, 'sine', 'ui_tick', 35);
  }

  public playModalThud(opening: boolean): void {
    this.playSimple(opening ? 140 : 190, opening ? 240 : 110, 0.095, 0.075, 'triangle', 'ui_modal', 60);
  }

  public playEquipLock(): void {
    this.playSimple(320, 640, 0.085, 0.095, 'triangle', 'rpg_equip', 55);
  }

  public playForgeUpgrade(): void {
    this.playChord([523.25, 659.25, 783.99], 0.42, 0.09, 'triangle', 'rpg_forge', 110);
  }

  public playScrap(): void {
    this.playSimple(440, 210, 0.14, 0.09, 'sawtooth', 'rpg_scrap', 75);
  }

  public playSkillUnlock(): void {
    this.playArpeggio([523.25, 659.25, 783.99, 1046.5], 0.055, 0.24, 0.085, 'sine', 'rpg_skill');
  }

  public playLevelUp(): void {
    this.playArpeggio([392.0, 523.25, 659.25, 783.99, 1046.5], 0.075, 0.55, 0.12, 'triangle', 'rpg_lvlup');
  }

  public playLootDrop(rarity: Rarity, kind: LootDropKind): void {
    if (rarity === 'overlord') {
      this.playChord([523.25, 783.99, 1046.5, 1318.5, 1567.98], 1.15, 0.14, 'sine', 'loot_overlord', 140);
      this.engine.playSubThump(130, 55, 0.52, 0.22, 'ui');
      return;
    }
    if (rarity === 'legendary') {
      this.playChord([587.33, 880.0, 1174.66, 1760.0], 0.92, 0.13, 'sine', 'loot_legend', 120);
      return;
    }
    if (rarity === 'epic') {
      this.playChord([493.88, 739.99, 987.77], 0.48, 0.09, 'triangle', 'loot_epic', 90);
      return;
    }
    if (rarity === 'rare') {
      this.playSimple(659.25, 987.77, 0.22, 0.075, 'sine', 'loot_rare', 70);
      return;
    }
    if (kind === 'xp' || kind === 'credits') {
      return;
    }
    this.playSimple(440, 520, 0.09, 0.04, 'sine', 'loot_std', 70);
  }

  public playLootPickup(rarity: Rarity, kind: LootDropKind): void {
    if (kind === 'xp') {
      this.playSimple(920, 1280, 0.065, 0.045, 'sine', 'xp_pick', 45);
      return;
    }
    if (rarity === 'legendary' || rarity === 'overlord') {
      this.playArpeggio([659.25, 987.77, 1318.5], 0.045, 0.36, 0.11, 'sine', 'pick_high');
      return;
    }
    this.playSimple(587.33, 880.0, 0.11, 0.075, 'triangle', 'loot_pick', 45);
  }

  public playRadioChirp(speaker: CommsSpeakerId = 'system', isGlitch = false): void {
    if (isGlitch) {
      this.playArpeggio([180, 960, 240, 1280], 0.032, 0.09, 0.065, 'sawtooth', 'radio_glitch');
      return;
    }
    const base =
      speaker === 'vance'
        ? 440
        : speaker === 'solaris'
          ? 740
          : speaker === 'kael'
            ? 520
            : speaker === 'voss'
              ? 360
              : 620;
    this.playArpeggio([base, base * 1.25], 0.04, 0.09, 0.065, 'sine', 'radio_chirp');
  }

  public playHackTick(progress: number): void {
    const f = 480 + Math.max(0, Math.min(1, progress)) * 680;
    this.playSimple(f, f * 1.05, 0.06, 0.065, 'square', 'hack_tick', 140);
  }

  public playObjectiveComplete(): void {
    this.playArpeggio([523.25, 659.25, 783.99], 0.06, 0.34, 0.11, 'triangle', 'obj_done');
  }

  public playLogDecrypted(): void {
    this.playChord([440, 659.25, 880, 1174.66], 0.72, 0.11, 'sine', 'log_dec');
  }

  public playMissionComplete(rank: MissionRank): void {
    const notes =
      rank === 'S'
        ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
        : [440, 523.25, 659.25, 880];
    this.playArpeggio(notes, 0.085, 0.62, 0.12, 'triangle', 'msn_win');
  }

  public playMissionFailed(): void {
    this.playArpeggio([329.63, 293.66, 246.94, 196.0], 0.14, 0.48, 0.12, 'sawtooth', 'msn_fail');
  }

  public playAbility(kind: 'turret_deploy' | 'turret_fire' | 'solar' | 'aether' | 'cryo'): void {
    if (kind === 'turret_deploy') {
      this.playArpeggio([320, 480, 720], 0.045, 0.18, 0.095, 'triangle', 'turret_dep');
    } else if (kind === 'turret_fire') {
      this.playSimple(720, 260, 0.075, 0.065, 'square', 'turret_f', 60);
    } else if (kind === 'solar') {
      this.playChord([293.66, 440, 587.33], 0.46, 0.12, 'sawtooth', 'ab_solar');
    } else if (kind === 'aether') {
      this.playSimple(880, 190, 0.34, 0.12, 'sawtooth', 'ab_aether', 90);
    } else {
      this.playChord([783.99, 1174.66, 1567.98], 0.42, 0.1, 'sine', 'ab_cryo');
    }
  }

  private playSimple(
    f0: number,
    f1: number,
    durSec: number,
    gainAmt: number,
    type: OscillatorType,
    key: string,
    cdMs: number,
  ): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.engine.acquireVoice(durSec * 1000 + 30, key, cdMs, 6);
    if (lease === null) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + durSec);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gainAmt, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);
    osc.connect(g);
    g.connect(this.engine.getBus('ui') ?? ctx.destination);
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
      this.engine.releaseVoice(lease);
    };
    osc.start(t);
    osc.stop(t + durSec + 0.02);
  }

  private playChord(
    freqs: number[],
    durSec: number,
    gainAmt: number,
    type: OscillatorType,
    key: string,
    cdMs = 100,
  ): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const lease = this.engine.acquireVoice(durSec * 1000 + 60, key, cdMs, 8);
    if (lease === null) return;
    const t = ctx.currentTime;
    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, { reverbSend: 0.45, bus: 'ui' });

    const oscs: OscillatorNode[] = [];
    const gains: GainNode[] = [];
    freqs.forEach((f) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gainAmt / Math.max(1, freqs.length * 0.65), t + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t + durSec);
      o.connect(g);
      g.connect(mix);
      o.start(t);
      o.stop(t + durSec + 0.04);
      oscs.push(o);
      gains.push(g);
    });

    this.engine.registerVoiceStop(lease, () => {
      oscs.forEach((o) => {
        try {
          o.stop();
        } catch {
          // Ignore
        }
      });
    });
    oscs[0].onended = () => {
      oscs.forEach((o) => o.disconnect());
      gains.forEach((g) => g.disconnect());
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
  }

  private playArpeggio(
    freqs: number[],
    stepSec: number,
    noteDurSec: number,
    gainAmt: number,
    type: OscillatorType,
    key: string,
  ): void {
    const ctx = this.engine.getContext();
    if (!ctx || ctx.state !== 'running' || this.engine.isMuted()) return;
    const totalMs = (freqs.length * stepSec + noteDurSec) * 1000 + 60;
    const lease = this.engine.acquireVoice(totalMs, key, 90, 8);
    if (lease === null) return;
    const t = ctx.currentTime;
    const mix = ctx.createGain();
    const out = this.engine.connectOutput(mix, { reverbSend: 0.36, bus: 'ui' });

    const oscs: OscillatorNode[] = [];
    const gains: GainNode[] = [];
    freqs.forEach((f, idx) => {
      const start = t + idx * stepSec;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(gainAmt, start + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, start + noteDurSec);
      o.connect(g);
      g.connect(mix);
      o.start(start);
      o.stop(start + noteDurSec + 0.03);
      oscs.push(o);
      gains.push(g);
    });

    this.engine.registerVoiceStop(lease, () => {
      oscs.forEach((o) => {
        try {
          o.stop();
        } catch {
          // Ignore
        }
      });
    });
    oscs[oscs.length - 1].onended = () => {
      oscs.forEach((o) => o.disconnect());
      gains.forEach((g) => g.disconnect());
      mix.disconnect();
      out.cleanup();
      this.engine.releaseVoice(lease);
    };
  }
}
