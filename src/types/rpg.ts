import type { WeaponId } from './combat';
import type { OverlordItemId } from './bosses';
import type {
  AchievementId,
  BossRushRecords,
  CareerStats,
  ExtractionRecords,
} from './endgame';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'overlord';

export interface RarityMeta {
  id: Rarity;
  label: string;
  tierLabel: string;
  hex: string;
  num: number;
  powerMult: number;
  affixCount: number;
  beamHeight: number;
  beamRadius: number;
  beamIntensity: number;
  scrapCredits: number;
  scrapAlloy: number;
  scrapCores: number;
}

export const RARITY_ORDER: readonly Rarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
  'overlord',
] as const;

export const RARITY_META: Record<Rarity, RarityMeta> = {
  common: {
    id: 'common',
    label: 'COMMON',
    tierLabel: 'STANDARD ISSUE',
    hex: '#94a3b8',
    num: 0x94a3b8,
    powerMult: 1.0,
    affixCount: 0,
    beamHeight: 3.2,
    beamRadius: 0.14,
    beamIntensity: 0.42,
    scrapCredits: 35,
    scrapAlloy: 3,
    scrapCores: 0,
  },
  uncommon: {
    id: 'uncommon',
    label: 'UNCOMMON',
    tierLabel: 'FIELD-TUNED',
    hex: '#10b981',
    num: 0x10b981,
    powerMult: 1.14,
    affixCount: 1,
    beamHeight: 4.5,
    beamRadius: 0.18,
    beamIntensity: 0.65,
    scrapCredits: 75,
    scrapAlloy: 6,
    scrapCores: 0,
  },
  rare: {
    id: 'rare',
    label: 'RARE',
    tierLabel: 'MILITARY SPEC',
    hex: '#00d4ff',
    num: 0x00d4ff,
    powerMult: 1.32,
    affixCount: 2,
    beamHeight: 6.2,
    beamRadius: 0.23,
    beamIntensity: 0.92,
    scrapCredits: 165,
    scrapAlloy: 14,
    scrapCores: 0,
  },
  epic: {
    id: 'epic',
    label: 'EPIC',
    tierLabel: 'RIFT-FORGED',
    hex: '#a855f7',
    num: 0xa855f7,
    powerMult: 1.54,
    affixCount: 3,
    beamHeight: 8.4,
    beamRadius: 0.28,
    beamIntensity: 1.22,
    scrapCredits: 340,
    scrapAlloy: 28,
    scrapCores: 1,
  },
  legendary: {
    id: 'legendary',
    label: 'LEGENDARY',
    tierLabel: 'HELIOS PROTOTYPE',
    hex: '#ff9d00',
    num: 0xff9d00,
    powerMult: 1.82,
    affixCount: 4,
    beamHeight: 11.5,
    beamRadius: 0.36,
    beamIntensity: 1.65,
    scrapCredits: 680,
    scrapAlloy: 55,
    scrapCores: 2,
  },
  overlord: {
    id: 'overlord',
    label: 'OVERLORD',
    tierLabel: 'MYTHIC PROTOTYPE',
    hex: '#ffd700',
    num: 0xffd700,
    powerMult: 2.25,
    affixCount: 4,
    beamHeight: 13.5,
    beamRadius: 0.42,
    beamIntensity: 2.0,
    scrapCredits: 1500,
    scrapAlloy: 120,
    scrapCores: 5,
  },
};

export type ExoSlotType = 'exo_frame' | 'shield_core' | 'neural_implant';
export type ModSlotCategory = 'barrel' | 'capacitor' | 'core';

export type AffixStat =
  | 'damagePct'
  | 'critChancePct'
  | 'critDamagePct'
  | 'fireRatePct'
  | 'reloadSpeedPct'
  | 'magSizePct'
  | 'armorPenPct'
  | 'elementalDmgPct'
  | 'maxHpFlat'
  | 'maxShieldFlat'
  | 'moveSpeedPct'
  | 'cooldownHastePct'
  | 'lifeOnKillFlat'
  | 'salvageLuckPct';

export interface ItemAffix {
  stat: AffixStat;
  label: string;
  value: number;
  isPct: boolean;
}

export interface WeaponModInstance {
  uid: string;
  blueprintId: string;
  name: string;
  category: ModSlotCategory;
  rarity: Rarity;
  level: number;
  description: string;
  affixes: ItemAffix[];
  specialEffect?:
    | 'arc_chain_bonus'
    | 'rail_overcharge'
    | 'thermal_nova'
    | 'cryo_shatter'
    | 'kinetic_siphon'
    | 'active_reload_window';
  locked: boolean;
}

export interface WeaponInstance {
  uid: string;
  kind: 'weapon';
  weaponId: WeaponId;
  name: string;
  rarity: Rarity;
  level: number;
  upgradeRank: number; // 0..10
  powerRating: number;
  affixes: ItemAffix[];
  mods: Record<ModSlotCategory, WeaponModInstance | null>;
  locked: boolean;
  legendaryPerk?: string;
  overlordId?: OverlordItemId;
}

export interface ExoGearInstance {
  uid: string;
  kind: 'exo';
  slot: ExoSlotType;
  name: string;
  rarity: Rarity;
  level: number;
  upgradeRank: number; // 0..10
  powerRating: number;
  baseStatLabel: string;
  baseHp: number;
  baseShield: number;
  baseArmor: number;
  affixes: ItemAffix[];
  locked: boolean;
  legendaryPerk?: string;
  overlordId?: OverlordItemId;
}

export type InventoryGearItem = WeaponInstance | ExoGearInstance;

export type SkillBranchId = 'vanguard' | 'specter' | 'engineer';

export type SkillNodeId =
  | 'V1' | 'V2' | 'V3' | 'V4' | 'V5' | 'V6'
  | 'S1' | 'S2' | 'S3' | 'S4' | 'S5' | 'S6'
  | 'E1' | 'E2' | 'E3' | 'E4' | 'E5' | 'E6';

export interface SkillNodeDef {
  id: SkillNodeId;
  branch: SkillBranchId;
  tier: 1 | 2 | 3 | 4;
  gatePoints: 0 | 3 | 6 | 9;
  maxRank: number;
  prereq?: SkillNodeId;
  name: string;
  shortTag: string;
  isActiveSkill?: boolean;
  isCapstone?: boolean;
  /** Normalized position in its branch column (col: 0 or 1, row: 0..3) */
  col: number;
  row: number;
  summary: string;
  rankDetails: string[];
}

export type DifficultyTier = 'normal' | 'veteran' | 'nightmare';

export interface DifficultyConfig {
  id: DifficultyTier;
  label: string;
  subtitle: string;
  enemyLevelOffset: number;
  enemyHpMult: number;
  enemyDamageMult: number;
  eliteChanceBonus: number;
  xpMult: number;
  rarityLuckBonus: number;
  accentHex: string;
}

export const DIFFICULTY_CONFIGS: Record<DifficultyTier, DifficultyConfig> = {
  normal: {
    id: 'normal',
    label: 'NORMAL',
    subtitle: 'Standard Station Threat Protocol',
    enemyLevelOffset: 0,
    enemyHpMult: 1.0,
    enemyDamageMult: 1.0,
    eliteChanceBonus: 0,
    xpMult: 1.0,
    rarityLuckBonus: 0,
    accentHex: '#94a3b8',
  },
  veteran: {
    id: 'veteran',
    label: 'VETERAN',
    subtitle: 'Hostile +2 LVL · +45% XP · Elevated Rare+ Odds',
    enemyLevelOffset: 2,
    enemyHpMult: 1.38,
    enemyDamageMult: 1.28,
    eliteChanceBonus: 0.14,
    xpMult: 1.45,
    rarityLuckBonus: 0.25,
    accentHex: '#00d4ff',
  },
  nightmare: {
    id: 'nightmare',
    label: 'NIGHTMARE',
    subtitle: 'Hostile +5 LVL · +115% XP · Peak Prototype Drops',
    enemyLevelOffset: 5,
    enemyHpMult: 1.95,
    enemyDamageMult: 1.65,
    eliteChanceBonus: 0.28,
    xpMult: 2.15,
    rarityLuckBonus: 0.55,
    accentHex: '#ff6a00',
  },
};

export type LootDropKind = 'xp' | 'credits' | 'scrap' | 'rift_core' | 'gear' | 'mod';

export interface LootFilterConfig {
  autoPickupMinRarity: Rarity | 'none';
  autoScrapBelowRarity: Rarity | 'none';
}

export interface Currencies {
  credits: number;
  scrap: number;
  riftCores: number;
}

export interface CampaignState {
  unlockedMissions: number[];
  completedMissions: Record<string, { bestRank: string; bestTimeMs: number }>;
  collectedLogs: string[];
  endingsUnlocked: string[];
  bestBossRushTimeMs: number | null;
  ngPlusOverdrive?: boolean;
}

export interface PlayerRPGState {
  level: number;
  xp: number;
  xpToNext: number;
  skillPoints: number;
  totalSkillPointsEarned: number;
  skillRanks: Partial<Record<SkillNodeId, number>>;
  currencies: Currencies;
  equippedWeapons: Record<WeaponId, WeaponInstance>;
  equippedExo: Record<ExoSlotType, ExoGearInstance>;
  inventory: InventoryGearItem[];
  modStash: WeaponModInstance[];
  difficulty: DifficultyTier;
  lootFilter: LootFilterConfig;
  totalKills: number;
  highestWave: number;
  campaignState: CampaignState;
  // Phase 8 Release v1.0 persistent records (hydrated cleanly on legacy saves)
  extractionRecords?: ExtractionRecords;
  bossRushRecords?: BossRushRecords;
  achievementsUnlocked?: Partial<Record<AchievementId, number>>;
  careerStats?: CareerStats;
  hasSeenIntro?: boolean;
}

export interface SaveSlotMeta {
  slotIndex: number;
  exists: boolean;
  level: number;
  powerScore: number;
  difficulty: DifficultyTier;
  credits: number;
  updatedAt: number;
  sizeBytes: number;
}

export interface SaveDataPayload {
  schemaVersion: 1;
  savedAt: number;
  slotIndex: number;
  rpg: PlayerRPGState;
}

export interface EffectiveWeaponStats {
  weaponId: WeaponId;
  rarity: Rarity;
  rarityHex: string;
  level: number;
  upgradeRank: number;
  powerRating: number;
  damageMult: number;
  critChance: number;
  critDamageMult: number;
  fireRateMult: number;
  reloadSpeedMult: number;
  magSizeMult: number;
  armorPen: number;
  elementalDmgMult: number;
  overchargeBonusMult: number;
  overchargeExtraDurationSec: number;
  arcChainBonus: number;
  activeReloadWindowBonus: number;
  kineticSiphonHp: number;
}

export interface EffectivePlayerStats {
  level: number;
  powerScore: number;
  maxHp: number;
  maxShield: number;
  armorDamageReduction: number;
  moveSpeedMult: number;
  dashCooldownMult: number;
  bladeDamageMult: number;
  bladeRadiusMult: number;
  grenadeCooldownMult: number;
  grenadeRadiusMult: number;
  shieldRegenDelayMult: number;
  magnetRadius: number;
  currencyGainMult: number;
  rarityLuckBonus: number;
  lifeOnKill: number;
  // Skill runtime parameters
  ricochetRank: number;
  ricochetDamageRatio: number;
  executeRank: number;
  executeDamageBonus: number;
  solarBreachEnabled: boolean;
  afterimageRank: number;
  reflexDilationRank: number;
  reflexDilationSec: number;
  ghostShroudRank: number;
  ghostShroudSec: number;
  aetherReaperEnabled: boolean;
  reactiveAegisRank: number;
  ordnanceRecyclerRank: number;
  turretRank: number;
  turretDurationSec: number;
  turretCooldownSec: number;
  maxTurrets: number;
  singularityMeshEnabled: boolean;
  aegisZeroHarmonicEnabled: boolean;
  equippedOverlordWeapons: Partial<Record<WeaponId, OverlordItemId>>;
  weapons: Record<WeaponId, EffectiveWeaponStats>;
}

export interface TurretHudState {
  unlocked: boolean;
  activeCount: number;
  maxCount: number;
  cooldownRemaining: number;
  cooldownMax: number;
  activeLifetimeRemaining: number;
  activeLifetimeMax: number;
  arcUpgraded: boolean;
}

export interface LootLabelProjection {
  id: number;
  x: number;
  y: number;
  name: string;
  subtitle: string;
  rarity: Rarity;
  rarityHex: string;
  powerDelta: number | null;
  isNearest: boolean;
  kind: 'gear' | 'mod';
}

export interface HudToastBanner {
  id: number;
  kind: 'levelup' | 'legendary' | 'info' | 'save';
  title: string;
  subtitle: string;
  accentHex: string;
  ttl: number;
  maxTtl: number;
}

export type BastionTab = 'loadout' | 'forge' | 'skills' | 'data';

export interface RPGAudioHooks {
  onLootDrop(rarity: Rarity, kind: LootDropKind): void;
  onLootPickup(rarity: Rarity, kind: LootDropKind): void;
  onLevelUp(newLevel: number): void;
  onSkillUnlock(nodeId: SkillNodeId): void;
  onTurretDeploy(): void;
  onTurretFire(arcUpgraded: boolean): void;
  onForgeUpgrade(newRank: number): void;
  onScrap(): void;
  onSolarBreach(): void;
  onAetherWave(): void;
  onCryoNova(): void;
}
