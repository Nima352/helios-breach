import type { BiomeId, CommsSpeakerId, MissionRank } from './campaign';
import type { BossId, BossPhaseIndex, EndingId, OverlordItemId } from './bosses';
import type { DamageType, OrdnanceType, WeaponId } from './combat';
import type { EnemyArchetypeId } from './enemies';
import type { LootDropKind, Rarity } from './rpg';

export type SpatialAudioMode = 'hrtf' | 'stereo';
export type DynamicRangeMode = 'full' | 'night';

export type ReverbProfileId =
  | 'OPEN_RAIN_DECK'
  | 'CRYO_VAULT_STEEL'
  | 'OBSIDIAN_CATHEDRAL'
  | 'QUARANTINE_CORRIDOR';

export type MusicBiomeTheme =
  | 'menu'
  | 'act1_rain'
  | 'act1_cryo'
  | 'act2_bio'
  | 'act2_reactor'
  | 'act2_archive'
  | 'act3_horror'
  | 'act3_rift'
  | 'boss_warden'
  | 'boss_seraph'
  | 'boss_helios'
  | 'ending_purge'
  | 'ending_ascension'
  | 'ending_ghost';

export type MusicIntensityState = 'ambient' | 'tension' | 'combat' | 'climax';

export interface AudioSettings {
  masterVolume: number; // 0..1
  musicVolume: number; // 0..1
  sfxVolume: number; // 0..1
  ambienceVolume: number; // 0..1
  uiVolume: number; // 0..1
  spatialMode: SpatialAudioMode;
  dynamicRange: DynamicRangeMode;
  muted: boolean;
}

export interface SpatialSoundOptions {
  x?: number;
  y?: number;
  z?: number;
  refDistance?: number;
  maxDistance?: number;
  rolloffFactor?: number;
  reverbSend?: number; // 0..1
  bus?: 'sfx' | 'ambience' | 'ui';
  cooldownKey?: string;
  cooldownMs?: number;
  priority?: number; // higher survives voice eviction
}

export interface AudioTelemetrySnapshot {
  contextState: 'uninitialized' | 'running' | 'suspended' | 'interrupted' | 'closed' | 'unavailable';
  activeVoices: number;
  maxVoices: number;
  currentTheme: MusicBiomeTheme;
  musicIntensity: MusicIntensityState;
  currentBpm: number;
  peakDb: number; // -60..0
  activeReverbProfile: ReverbProfileId;
  spatialMode: SpatialAudioMode;
  muted: boolean;
}

export interface AudioFrameDSPContext {
  timeScale: number;
  playerHpRatio: number;
  paused: boolean;
  inArmory: boolean;
  threatRatio: number; // 0..1
  inCombat: boolean;
  enemiesAlive: number;
  hasActiveBoss: boolean;
  bossPhase: BossPhaseIndex;
  activeBiome: BiomeId;
  isMainMenu: boolean;
}

export interface AudioWeaponEvent {
  weaponId: WeaponId;
  x?: number;
  y?: number;
  z?: number;
  chargeRatio?: number;
  overlordId?: OverlordItemId | null;
  wetChain?: boolean;
  comboStep?: number;
  damageType?: DamageType;
  ordnance?: OrdnanceType;
}

export interface AudioEnemyEvent {
  x: number;
  y: number;
  z: number;
  archetypeId?: EnemyArchetypeId;
  intensity?: number;
}

export interface AudioBossEvent {
  bossId: BossId;
  phase?: BossPhaseIndex;
  kind?: 'circle' | 'corridor' | 'laser' | 'ring';
  intensity?: number;
  finalBlast?: boolean;
  endingId?: EndingId;
  stage?: 'start' | 'climax' | 'resolve';
}

export interface AudioCampaignEvent {
  rank?: MissionRank;
  speaker?: CommsSpeakerId;
  isGlitch?: boolean;
  progress?: number;
}

export interface AudioRPGEvent {
  rarity?: Rarity;
  kind?: LootDropKind;
  level?: number;
  nodeId?: string;
  rank?: number;
  arcUpgraded?: boolean;
}
