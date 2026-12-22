import type { BiomeId } from './campaign';
import type { BossId } from './bosses';
import type { EnemyArchetypeId } from './enemies';
import type { InventoryGearItem, Rarity } from './rpg';

export type GameModeId = 'campaign' | 'extraction' | 'boss_rush' | 'skirmish' | 'range';

export type RiftMutatorId =
  | 'STORM_SURGE'
  | 'GLASS_CANNON'
  | 'ELITE_VANGUARD'
  | 'RAPID_FLUX'
  | 'CRYO_STORM'
  | 'BOUNTY_HUNT';

export interface RiftMutatorDef {
  id: RiftMutatorId;
  label: string;
  shortDesc: string;
  accentHex: string;
}

export interface ExtractionStashState {
  active: boolean;
  startBiome: BiomeId | 'biome_shift';
  activeBiome: BiomeId;
  wave: number;
  riskMultiplier: number;
  activeMutators: RiftMutatorId[];
  credits: number;
  scrap: number;
  riftCores: number;
  xp: number;
  items: InventoryGearItem[];
  bestItemName: string | null;
  bestItemRarity: Rarity | null;
}

export interface ExtractionDecisionState {
  waveCleared: number;
  countdownSec: number;
  maxCountdownSec: number;
  beaconProgress: number; // 0..1 while standing inside
  nextMutatorPreview: RiftMutatorId | null;
  nextRiskMultiplier: number;
}

export interface ExtractionResultSnapshot {
  extracted: boolean; // true = extracted 100%, false = died / 50% salvage
  waveReached: number;
  creditsAwarded: number;
  scrapAwarded: number;
  riftCoresAwarded: number;
  xpAwarded: number;
  itemsAwardedCount: number;
  keptBestItemName: string | null;
  riskMultiplier: number;
  newBestWave: boolean;
}

export interface ExtractionRecords {
  bestWave: number;
  totalExtractedValue: number;
  successfulExtractions: number;
}

export type BossRushMedal = 'none' | 'bronze' | 'silver' | 'gold' | 'platinum';

export interface BossRushSplit {
  bossId: BossId;
  label: string;
  elapsedMs: number | null;
  pbMs: number | null;
  deltaMs: number | null; // negative = ahead of PB
}

export interface BossRushRecords {
  bestTotalTimeMs: number | null;
  bestSplitsMs: Record<BossId, number | null>;
  bestMedal: BossRushMedal;
  clears: number;
}

export interface BossRushRuntimeState {
  active: boolean;
  stageIndex: 0 | 1 | 2;
  totalElapsedMs: number;
  stageElapsedMs: number;
  deaths: number;
  isIntermission: boolean;
  intermissionRemainingSec: number;
  splits: BossRushSplit[];
  pbTotalMs: number | null;
}

export interface BossRushResultSnapshot {
  totalTimeMs: number;
  medal: BossRushMedal;
  deaths: number;
  splits: BossRushSplit[];
  isNewPb: boolean;
  rewardCredits: number;
  rewardRiftCores: number;
  ngPlusScaled: boolean;
}

export type AchievementId =
  | 'FIRST_DROP'
  | 'PERFECT_SYNAPSE'
  | 'BLADE_MIRROR'
  | 'UNTOUCHABLE'
  | 'CONDUCTIVE_STORM'
  | 'SINGULARITY_HARVEST'
  | 'RAILGUN_PIERCE'
  | 'APEX_SLAYER'
  | 'FORGE_MASTER'
  | 'CAPSTONE_ARCHITECT'
  | 'SOLAR_LEGEND'
  | 'CRYOGENIC_FALL'
  | 'ARCHON_SHATTERED'
  | 'INTO_THE_DARK'
  | 'SINGULARITY_BREAKER'
  | 'GHOST_ARCHITECT'
  | 'TRINITY_OF_FATES'
  | 'DEEP_EXTRACTOR'
  | 'APEX_SPEEDRUNNER'
  | 'NO_HIT_APEX';

export interface AchievementDef {
  id: AchievementId;
  title: string;
  description: string;
  category: 'combat' | 'rpg' | 'campaign' | 'endgame';
  accentHex: string;
  goal: number;
  iconKind: 'drop' | 'reload' | 'blade' | 'evade' | 'arc' | 'void' | 'rail' | 'skull' | 'forge' | 'star' | 'sun' | 'crown';
}

export interface AchievementToast {
  id: AchievementId;
  title: string;
  description: string;
  accentHex: string;
  ttl: number;
  maxTtl: number;
}

export interface CareerStats {
  lifetimeKills: number;
  elitesSlain: number;
  bossesDefeated: number;
  parries: number;
  perfectEvades: number;
  perfectReloads: number;
  wetArcKills: number;
  maxDamageHit: number;
  playTimeSec: number;
  bestiaryKills: Partial<Record<EnemyArchetypeId | BossId, number>>;
}

export interface BestiaryEntry {
  id: EnemyArchetypeId | BossId;
  name: string;
  classification: 'HOSTILE UNIT' | 'ACT BOSS';
  threatRating: 'LOW' | 'MODERATE' | 'HIGH' | 'EXTREME' | 'APEX';
  weakpointMult: string;
  recommendedWeapons: string;
  counterplay: string;
  accentHex: string;
}

export interface PhotoModeSettings {
  active: boolean;
  hideUi: boolean;
  fov: number; // 22..70
  bloomBoost: number; // 0..2.0
  exposure: number; // 0.6..1.8
  rollDeg: number; // -25..25
}

export interface DropPodIntroState {
  active: boolean;
  progress: number; // 0..1 over ~6.5s
  phaseLabel: string;
  canSkip: boolean;
}
