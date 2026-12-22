import type * as THREE from 'three';
import type {
  AudioFrameDSPContext,
  AudioSettings,
  AudioTelemetrySnapshot,
  MusicBiomeTheme,
  MusicIntensityState,
} from '../../types/audio';
import type { BossAudioHooks, BossId, BossPhaseIndex, EndingId } from '../../types/bosses';
import type { BiomeId, CommsSpeakerId, MissionRank } from '../../types/campaign';
import type { EnemyArchetypeId } from '../../types/enemies';
import type { LootDropKind, Rarity } from '../../types/rpg';
import { AdaptiveMusicEngine } from './AdaptiveMusicEngine';
import { AmbienceAndHorrorEngine } from './AmbienceAndHorrorEngine';
import { AudioEngine } from './AudioEngine';
import { computeMusicIntensity, resolveBiomeAudioConfig, resolveBossTheme, resolveEndingTheme } from './AudioMath';
import { EnemyAndBossSFX } from './EnemyAndBossSFX';
import { UIAndRPGSFX } from './UIAndRPGSFX';
import { WeaponSFX } from './WeaponSFX';

/**
 * High-level studio audio facade that coordinates:
 * - AudioEngine (mastering bus, -1.5 dBFS limiter, HRTF 3D spatialization, convolution reverb, global DSP)
 * - WeaponSFX (all 6 weapons, railgun charge pitch, wet arc whip, blade/parry, foley, Overlord signatures)
 * - EnemyAndBossSFX (6 Rift Strain archetypes + 3 bespoke multi-phase Act Bosses)
 * - AmbienceAndHorrorEngine (7 biome soundscapes + Mission 7 Dark Quarantine Horror Director)
 * - AdaptiveMusicEngine (4-stem lookahead sequencer with 14 themes & smooth crossfades)
 * - UIAndRPGSFX (UI ticks, loot rarity drop bell chords, level-up, radio comms chirps, decryption)
 */
export class SoundFX {
  public readonly core: AudioEngine;
  public readonly weapons: WeaponSFX;
  public readonly actors: EnemyAndBossSFX;
  public readonly ambience: AmbienceAndHorrorEngine;
  public readonly music: AdaptiveMusicEngine;
  public readonly ui: UIAndRPGSFX;

  private activeBiome: BiomeId = 'orbital_rain';
  private activeBossId: BossId | null = null;
  private activeBossPhase: BossPhaseIndex = 1;
  private activeEndingId: EndingId | null = null;
  private rainAmbienceFallback = false;

  constructor(initialSettings?: Partial<AudioSettings>) {
    this.core = new AudioEngine(initialSettings);
    this.weapons = new WeaponSFX(this.core);
    this.actors = new EnemyAndBossSFX(this.core);
    this.ambience = new AmbienceAndHorrorEngine(this.core);
    this.music = new AdaptiveMusicEngine(this.core);
    this.ui = new UIAndRPGSFX(this.core);

    this.core.onUnlocked(() => {
      this.ambience.startIfReady();
      this.music.startIfReady();
    });
  }

  public unlock(): void {
    this.core.unlock();
    this.ambience.startIfReady();
    this.music.startIfReady();
  }

  public isMuted(): boolean {
    return this.core.isMuted();
  }

  public setMuted(mute: boolean): void {
    this.core.updateSettings({ muted: mute });
  }

  public toggleMute(): boolean {
    return this.core.toggleMute();
  }

  public getSettings(): AudioSettings {
    return this.core.getSettings();
  }

  public updateSettings(partial: Partial<AudioSettings>): AudioSettings {
    return this.core.updateSettings(partial);
  }

  public getTelemetrySnapshot(): AudioTelemetrySnapshot {
    return this.core.getTelemetrySnapshot();
  }

  public updateListener(camera: THREE.Camera | null, playerPos?: THREE.Vector3 | null): void {
    this.core.updateListener(camera, playerPos);
  }

  public updateFrame(dt: number, dsp: AudioFrameDSPContext): void {
    this.ambience.startIfReady();
    this.music.startIfReady();

    this.core.updateFrameDSP(dt, dsp);
    this.music.setTimeScale(dsp.timeScale);
    this.ambience.update(dt, dsp.paused || dsp.inArmory);

    // Drive adaptive soundtrack theme & intensity automatically
    const theme: MusicBiomeTheme = dsp.isMainMenu
      ? 'menu'
      : this.activeEndingId
        ? resolveEndingTheme(this.activeEndingId)
        : this.activeBossId
          ? resolveBossTheme(this.activeBossId)
          : resolveBiomeAudioConfig(dsp.activeBiome).theme;

    const intensity = computeMusicIntensity({
      isMainMenu: dsp.isMainMenu,
      isEnding: this.activeEndingId !== null,
      hasActiveBoss: dsp.hasActiveBoss || this.activeBossId !== null,
      bossPhase: this.activeBossId ? this.activeBossPhase : dsp.bossPhase,
      inArmory: dsp.inArmory,
      inCombat: dsp.inCombat,
      threatRatio: dsp.threatRatio,
      playerHpRatio: dsp.playerHpRatio,
      enemiesAlive: dsp.enemiesAlive,
      isHorrorSector: dsp.activeBiome === 'dark_quarantine',
    });

    this.music.setTheme(theme, this.activeBossId ? this.activeBossPhase : dsp.bossPhase);
    this.music.setIntensity(intensity);
  }

  public setBiome(biomeId: BiomeId): void {
    this.activeBiome = biomeId;
    this.ambience.setBiome(biomeId);
  }

  public setBossMusic(bossId: BossId | null, phase: BossPhaseIndex = 1): void {
    this.activeBossId = bossId;
    this.activeBossPhase = phase;
  }

  public setEndingMusic(endingId: EndingId | null): void {
    this.activeEndingId = endingId;
  }

  public clearSpecialMusic(): void {
    this.activeBossId = null;
    this.activeBossPhase = 1;
    this.activeEndingId = null;
    this.music.setLabOverride(null, null);
  }

  public setPausedMuffle(paused: boolean): void {
    this.core.setPausedMuffle(paused);
  }

  public setRainAmbienceActive(active: boolean): void {
    this.rainAmbienceFallback = active;
    if (active && this.activeBiome === 'orbital_rain') {
      this.ambience.setBiome('orbital_rain');
    } else if (!active && this.rainAmbienceFallback === false && this.activeBiome === 'orbital_rain') {
      // Keep biome ambience active smoothly when leaving menu
    }
  }

  // Calibration & Combat Lab test methods
  public playTest3DSweep(): void {
    this.unlock();
    this.core.playTest3DSweep();
  }

  public triggerHorrorStinger(jumpScare = false): void {
    this.unlock();
    this.ambience.triggerHorrorStinger(jumpScare);
  }

  public triggerLegendaryChime(): void {
    this.unlock();
    this.ui.playLootDrop('overlord', 'gear');
  }

  public triggerBulletTimeSweep(): void {
    this.unlock();
    this.core.triggerBulletTimeSweep(2.0);
  }

  public setLabMusicOverride(theme: MusicBiomeTheme | null, intensity: MusicIntensityState | null): void {
    this.unlock();
    this.music.setLabOverride(theme, intensity);
  }

  // Weapon & Combat SFX
  public setRailgunCharge(ratio: number): void {
    this.weapons.setRailgunCharge(ratio);
  }

  public playCarbineShot(x?: number, y?: number, z?: number): void {
    this.weapons.playWeaponFire('carbine', { x, y, z });
  }

  public playShotgunBlast(x?: number, y?: number, z?: number): void {
    this.weapons.playWeaponFire('shotgun', { x, y, z });
  }

  public playRailgunCrack(chargeRatio = 1, x?: number, y?: number, z?: number): void {
    this.weapons.playWeaponFire('railgun', { chargeRatio, x, y, z });
  }

  public playArcZap(wetChain = false, x?: number, y?: number, z?: number): void {
    this.weapons.playWeaponFire('arc_smg', { wetChain, x, y, z });
  }

  public playPlasmaSlash(hitProp: boolean, comboStep = 1): void {
    this.weapons.playWeaponFire('plasma_blade', { comboStep });
    if (hitProp) {
      this.core.playSubThump(170, 58, 0.12, 0.16, 'sfx');
    }
  }

  public playJetDash(): void {
    this.weapons.playJetDash(false);
  }

  public playPerfectEvade(): void {
    this.weapons.playJetDash(true);
  }

  public playParryDeflect(x?: number, y?: number, z?: number): void {
    this.weapons.playParryDeflect(x, y, z);
  }

  public playShellBounce(x: number, y: number, z: number): void {
    this.weapons.playShellBounce(x, y, z);
  }

  public playPropHit(): void {
    this.core.playSubThump(260, 95, 0.08, 0.09, 'sfx');
  }

  public playPropExplosion(x?: number, y?: number, z?: number): void {
    this.weapons.playExplosion('barrel', x, y, z);
  }

  public playReload(complete: boolean): void {
    this.weapons.playReloadEvent(complete ? 'complete' : 'start');
  }

  public playActiveReloadChime(success: boolean): void {
    this.weapons.playReloadEvent(success ? 'active_success' : 'active_fail');
  }

  public playMissileLock(count: number): void {
    this.weapons.playMicroPodLock(count);
  }

  public playMissileLaunch(x?: number, y?: number, z?: number): void {
    this.weapons.playWeaponFire('micro_pod', { x, y, z });
  }

  public playCryoRupture(x?: number, y?: number, z?: number): void {
    this.actors.playEnemyEvent('shield_overload', x ?? 0, y ?? 1, z ?? -3, undefined, 0.9);
  }

  public playGrenadeThrow(): void {
    this.weapons.playJetDash(false);
  }

  public playGrenadeBounce(x?: number, y?: number, z?: number): void {
    this.weapons.playShellBounce(x ?? 0, y ?? 0.2, z ?? -3);
  }

  public playSingularityDeploy(x?: number, y?: number, z?: number): void {
    this.weapons.playExplosion('singularity', x, y, z);
  }

  public playSingularityImplode(x?: number, y?: number, z?: number): void {
    this.weapons.playExplosion('singularity', x, y, z);
  }

  // Enemy 3D spatial events
  public playEnemySpatial(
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
    if (kind === 'parry') {
      this.weapons.playParryDeflect(x, y, z);
      return;
    }
    if (kind === 'evade') {
      this.weapons.playJetDash(true);
      return;
    }
    this.actors.playEnemyEvent(kind, x, y, z, archetypeId, intensity);
  }

  public playEnemyTelegraph(intensity = 1): void {
    this.actors.playEnemyEvent('telegraph', 0, 1.4, -4, undefined, intensity);
  }

  public playBruteSlam(): void {
    this.actors.playEnemyEvent('brute_slam', 0, 0.2, -4, 'APEX_BRUTE', 1.15);
  }

  public playEliteSpawn(): void {
    this.actors.playEnemyEvent('elite_spawn', 0, 1.6, -5, undefined, 1.1);
  }

  public playShieldOverload(): void {
    this.actors.playEnemyEvent('shield_overload', 0, 1.5, -4, 'SHIELD_DRONE', 1.0);
  }

  public playPlayerHit(shieldAbsorbed: boolean): void {
    this.actors.playEnemyEvent('player_hit', 0, 1.4, 0, undefined, shieldAbsorbed ? 0.68 : 1.08);
  }

  // RPG / Loot / UI / Comms
  public playLootDrop(isLegendary: boolean, rarity?: Rarity, kind: LootDropKind = 'gear'): void {
    this.ui.playLootDrop(rarity ?? (isLegendary ? 'legendary' : 'rare'), kind);
  }

  public playLootPickup(isGear: boolean, rarity: Rarity = 'common', kind: LootDropKind = 'gear'): void {
    this.ui.playLootPickup(rarity, isGear ? kind : 'xp');
  }

  public playLevelUp(): void {
    this.ui.playLevelUp();
  }

  public playSkillUnlock(): void {
    this.ui.playSkillUnlock();
  }

  public playTurretDeploy(): void {
    this.ui.playAbility('turret_deploy');
  }

  public playTurretFire(arcUpgraded: boolean): void {
    this.ui.playAbility('turret_fire');
    if (arcUpgraded) this.weapons.playArcWetWhip();
  }

  public playForgeUpgrade(): void {
    this.ui.playForgeUpgrade();
  }

  public playScrap(): void {
    this.ui.playScrap();
  }

  public playSolarBreach(): void {
    this.ui.playAbility('solar');
  }

  public playAetherWave(): void {
    this.ui.playAbility('aether');
  }

  public playCryoNova(): void {
    this.ui.playAbility('cryo');
  }

  public playUiTick(pitch = 880): void {
    this.ui.playUiTick(pitch);
  }

  public playModalThud(opening: boolean): void {
    this.ui.playModalThud(opening);
  }

  public playEquipLock(): void {
    this.ui.playEquipLock();
  }

  public playRadioStatic(isGlitch: boolean, speaker: CommsSpeakerId = 'system'): void {
    this.ui.playRadioChirp(speaker, isGlitch);
  }

  public playHackTick(progress: number): void {
    this.ui.playHackTick(progress);
  }

  public playObjectiveComplete(): void {
    this.ui.playObjectiveComplete();
  }

  public playLogDecrypted(): void {
    this.ui.playLogDecrypted();
  }

  public playMissionVictory(isSRank: boolean, rank?: MissionRank): void {
    this.ui.playMissionComplete(rank ?? (isSRank ? 'S' : 'A'));
  }

  public playMissionFailed(): void {
    this.ui.playMissionFailed();
  }

  // Boss & Ending Hooks
  public playBossIntroRoar(bossId: BossId): void {
    this.setBossMusic(bossId, 1);
    this.actors.playBossIntroRoar(bossId);
  }

  public playBossPhaseShift(phase: number, bossId: BossId = 'helios_prime'): void {
    const safePhase = (phase >= 3 ? 3 : phase === 2 ? 2 : 1) as BossPhaseIndex;
    this.activeBossPhase = safePhase;
    this.actors.playBossPhaseShift(bossId, safePhase);
  }

  public playBossStaggerBreak(bossId: BossId = 'helios_prime'): void {
    this.actors.playBossStagger(bossId);
  }

  public playEndingCinematicCue(endingId: EndingId, stage: 'start' | 'climax' | 'resolve'): void {
    this.setEndingMusic(endingId);
    this.actors.playEndingCue(endingId, stage);
  }

  public createBossAudioHooks(): BossAudioHooks {
    return {
      onBossIntroRoar: (bossId) => this.playBossIntroRoar(bossId),
      onBossPhaseShift: (bossId, phase) => this.playBossPhaseShift(phase, bossId),
      onBossTelegraph: (kind) => this.actors.playBossTelegraph(kind),
      onBossLaserSweep: (active) => this.actors.setBossLaserSweep(active),
      onBossSlam: (intensity) => this.actors.playBossSlam(intensity),
      onBossStagger: (bossId) => this.playBossStaggerBreak(bossId),
      onBossWeakpointBreak: () => this.actors.playBossWeakpointBreak(),
      onBossDeathExplosion: (finalBlast) => {
        this.actors.playBossDeathExplosion(finalBlast);
        if (finalBlast) this.setBossMusic(null, 1);
      },
      onEndingCinematicCue: (endingId, stage) => this.playEndingCinematicCue(endingId, stage),
    };
  }

  public dispose(): void {
    this.weapons.dispose();
    this.actors.dispose();
    this.ambience.dispose();
    this.music.dispose();
    this.core.dispose();
  }
}
