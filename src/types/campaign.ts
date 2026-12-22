import type { EliteAffixId, EnemyArchetypeId } from './enemies';
import type { Rarity } from './rpg';

export type ActId = 1 | 2 | 3;

export type MissionId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type BiomeId =
  | 'orbital_rain'
  | 'cryo_vault'
  | 'bio_hydroponics'
  | 'reactor_core'
  | 'obsidian_archive'
  | 'dark_quarantine'
  | 'singularity_rift';

export type ObjectiveType =
  | 'clear_sector'
  | 'hack_terminal'
  | 'destroy_nodes'
  | 'defend_core'
  | 'boss_climax'
  | 'extract';

export type CommsSpeakerId = 'vance' | 'solaris' | 'kael' | 'voss' | 'system';

export type MissionRank = 'S' | 'A' | 'B' | 'C';

export interface BiomeVisualProfile {
  biomeId: BiomeId;
  label: string;
  swatchHex: string;
  accentHex: string;
  backgroundHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  keyLightHex: number;
  keyLightIntensity: number;
  rimLightHex: number;
  rimLightIntensity: number;
  bloomStrengthMult: number;
  flashlightMode: 'standard' | 'horror_boost';
  weatherKind: 'rain' | 'cryo_mist' | 'spores' | 'embers' | 'data_dust' | 'blackout_dust' | 'rift_shards';
}

export interface MissionWavePack {
  archetypeId: EnemyArchetypeId;
  count: number;
  isElite?: boolean;
  affixes?: EliteAffixId[];
  delaySec?: number;
}

export interface ObjectiveStageDef {
  id: string;
  type: ObjectiveType;
  title: string;
  subtitle: string;
  /** clear_sector: total kills or wave clears; hack_terminal / defend_core: seconds; destroy_nodes: node count; extract: hold seconds */
  targetValue: number;
  /** World coordinates for terminal, nodes, core, boss spawn, or extraction pad */
  positions: Array<{ x: number; z: number }>;
  /** Curated enemy packs spawned during this objective stage */
  wavePacks: MissionWavePack[];
  /** Optional radio comms trigger fired when stage begins */
  onStartCommsId?: string;
  /** Optional radio comms trigger fired when stage completes */
  onCompleteCommsId?: string;
}

export interface MissionRewardDef {
  credits: number;
  scrap: number;
  riftCores: number;
  xpBonus: number;
  guaranteedRarity: Rarity;
}

export interface MissionDefinition {
  id: MissionId;
  code: string; // e.g. 'M01'
  act: ActId;
  actTitle: string;
  name: string;
  sectorName: string;
  biome: BiomeId;
  recommendedLevel: number;
  parTimeSec: number;
  briefing: string;
  tacticalNote: string;
  isActBossMission: boolean;
  bossName?: string;
  bossDesignation?: string;
  blackBoxLogId?: string;
  blackBoxPosition?: { x: number; z: number };
  mapCoord: { x: number; y: number }; // 0..100 SVG schematic coords for Orbital War-Map
  stages: ObjectiveStageDef[];
  firstClearReward: MissionRewardDef;
  repeatReward: MissionRewardDef;
  introCommsId: string;
  victoryCommsId: string;
}

export interface EncryptedLogDef {
  id: string;
  code: string; // LOG-01 .. LOG-06
  missionId: MissionId;
  missionCode: string;
  title: string;
  author: string;
  timestamp: string;
  classification: string;
  summary: string;
  transcript: string[];
  ghostProtocolFragment: string;
}

export interface CommsLine {
  speaker: CommsSpeakerId;
  speakerLabel: string;
  speakerRole: string;
  accentHex: string;
  text: string;
  durationSec: number;
  glitch?: boolean;
}

export interface ActiveCommsState {
  id: string;
  speaker: CommsSpeakerId;
  speakerLabel: string;
  speakerRole: string;
  accentHex: string;
  fullText: string;
  revealedText: string;
  progress: number; // 0..1
  glitch: boolean;
  queueRemaining: number;
}

export interface ObjectiveWaypointProjection {
  id: string;
  label: string;
  subLabel?: string;
  distanceMeters: number;
  colorHex: string;
  kind: 'objective' | 'node' | 'extract' | 'blackbox' | 'vent';
  onScreen: boolean;
  screenX: number;
  screenY: number;
  edgeX: number;
  edgeY: number;
  angleRad: number;
  interactPrompt?: string;
}

export interface MissionRuntimeSnapshot {
  active: boolean;
  missionId: MissionId;
  missionCode: string;
  act: ActId;
  missionName: string;
  sectorName: string;
  biome: BiomeId;
  biomeLabel: string;
  recommendedLevel: number;
  stageIndex: number;
  stageCount: number;
  stageType: ObjectiveType;
  objectiveTitle: string;
  objectiveSubtitle: string;
  progressCurrent: number;
  progressTarget: number;
  progressFraction: number; // 0..1
  elapsedSec: number;
  coreHp: number | null;
  coreMaxHp: number | null;
  ventReady: boolean;
  ventCooldownSec: number;
  blackBoxPresent: boolean;
  blackBoxCollected: boolean;
  blackBoxDistance: number | null; // non-null when within 16m sonar radius
  blackBoxCanInteract: boolean;
  extracting: boolean;
  isBossActive: boolean;
  killsInMission: number;
  elitesInMission: number;
}

export interface MissionDebriefResult {
  missionId: MissionId;
  missionCode: string;
  missionName: string;
  act: ActId;
  biome: BiomeId;
  rank: MissionRank;
  clearTimeMs: number;
  parTimeSec: number;
  kills: number;
  elitesSlain: number;
  damageTaken: number;
  isFirstClear: boolean;
  logCollectedInMission: boolean;
  logCode?: string;
  creditsAwarded: number;
  scrapAwarded: number;
  riftCoresAwarded: number;
  xpAwarded: number;
  rewardItemName: string;
  rewardItemRarity: Rarity;
  newlyUnlockedMissionId: MissionId | null;
  newlyUnlockedMissionName: string | null;
  isAct3Finale: boolean;
  allSixLogsCollected: boolean;
}

export interface MissionFailureResult {
  missionId: MissionId;
  missionCode: string;
  missionName: string;
  reason: 'OPERATIVE KIA' | 'REACTOR CORE MELTDOWN';
  stageTitle: string;
  elapsedSec: number;
  kills: number;
}

export interface CampaignAudioHooks {
  onRadioStatic: (isGlitch: boolean) => void;
  onHackTick: (progress: number) => void;
  onObjectiveComplete: () => void;
  onNodeDestroyed: () => void;
  onLogDecrypted: () => void;
  onVentFlush: () => void;
  onExtractionTick: (progress: number) => void;
  onMissionComplete: (rank: MissionRank) => void;
  onMissionFailed: () => void;
}
