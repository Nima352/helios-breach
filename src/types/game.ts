import type * as THREE from 'three';
import type {
  DamageType,
  OrdnanceRuntimeState,
  WeaponId,
  WeaponRarity,
  WeaponRuntimeState,
} from './combat';

import type {
  BossThreatSnapshot,
  RunSummarySnapshot,
  WaveDirectorState,
} from './enemies';

import type {
  DifficultyTier,
  EffectivePlayerStats,
  HudToastBanner,
  PlayerRPGState,
  SaveSlotMeta,
  TurretHudState,
} from './rpg';

import type {
  ActiveCommsState,
  MissionDebriefResult,
  MissionFailureResult,
  MissionRuntimeSnapshot,
} from './campaign';

import type {
  BossIntroBannerState,
  BossTelemetrySnapshot,
  EndingCutsceneSnapshot,
  EndingEpilogueSnapshot,
  ProtocolChoiceState,
} from './bosses';

import type { AudioTelemetrySnapshot } from './audio';
import type {
  AchievementToast,
  BossRushResultSnapshot,
  BossRushRuntimeState,
  DropPodIntroState,
  ExtractionDecisionState,
  ExtractionResultSnapshot,
  ExtractionStashState,
  PhotoModeSettings,
} from './endgame';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export type GameMode =
  | 'title'
  | 'intro'
  | 'playing'
  | 'paused'
  | 'bastion'
  | 'archives'
  | 'photo'
  | 'campaign_map'
  | 'debrief'
  | 'mission_failed'
  | 'extraction_result'
  | 'boss_rush_result'
  | 'protocol_choice'
  | 'ending_cutscene'
  | 'epilogue'
  | 'gameover';

export interface GraphicsSettings {
  preset: GraphicsPreset;
  pixelRatioCap: number;
  resolutionScale: number; // 0.6 - 1.0 multiplier on effective DPR
  shadowsEnabled: boolean;
  shadowMapSize: 0 | 1024 | 2048;
  shadowSoft: boolean;
  bloomEnabled: boolean;
  bloomStrength: number;
  cinematicShaderEnabled: boolean;
  vignetteGrainEnabled: boolean;
  cameraShakeEnabled: boolean;
  rainCount: number;
  rippleCount: number;
  maxDynamicLights: number;
}

export interface EngineTelemetry {
  fps: number;
  frameTimeMs: number;
  frameHistory: number[];
  drawCalls: number;
  triangles: number;
  geometries: number;
  activeLights: number;
  activeParticles: number;
  activeProjectiles: number;
  activeDecals: number;
  activeShellsDebris: number;
  activeEnemies: number;
  enemyProjectiles: number;
  flowFieldMs: number;
  spatialGridNodes: number;
  activeLootDrops: number;
  activeTurrets: number;
  timeScale: number;
  saveSizeKb: number;
  activeMissionLabel: string;
  activeBiome: string;
  activeObjectiveLabel: string;
  sectorGeometries: number;
  preset: GraphicsPreset;
  effectiveDpr: number;
  isSoftwareGl: boolean;
  audio: AudioTelemetrySnapshot;
}

export interface PlayerStats {
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  energy: number;
  maxEnergy: number;
  thrusterCharges: number;
  maxThrusterCharges: number;
  thrusterRechargeProgress: number; // 0..1
  level: number;
  xp: number;
  nextLevelXp: number;
  credits: number;
}

export interface WeaponSlotSummary {
  id: WeaponId;
  slotNumber: 1 | 2 | 3 | 4 | 5 | 6;
  name: string;
  designation: string;
  damageType: DamageType;
  rarity: WeaponRarity;
  ammo: number;
  maxAmmo: number;
  isReloading: boolean;
  overcharged: boolean;
  modCount: number;
}

export interface WeaponHudSnapshot {
  activeWeaponId: WeaponId;
  activeConfigName: string;
  activeDesignation: string;
  activeDamageType: DamageType;
  activeState: WeaponRuntimeState;
  slots: WeaponSlotSummary[];
  meleeReady: boolean;
  meleeCooldownProgress: number;
  ordnance: OrdnanceRuntimeState;
  infiniteAmmo: boolean;
  lastHitTimestamp: number;
  lastKillTimestamp: number;
}

export interface InputState {
  moveX: number;
  moveZ: number;
  aimNdcX: number;
  aimNdcY: number;
  aimScreenX: number;
  aimScreenY: number;
  fireHeld: boolean;
  fireJustPressed: boolean;
  fireJustReleased: boolean;
  meleeQueued: boolean;
  dashQueued: boolean;
  reloadQueued: boolean;
  grenadeHeld: boolean;
  grenadeJustReleased: boolean;
  grenadeSwapQueued: boolean;
  weaponSelectQueued: WeaponId | null;
  weaponCycleDir: -1 | 0 | 1;
  prevWeaponQueued: boolean;
  cameraRotateDir: -1 | 0 | 1;
}

export interface AABB2D {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  isDestructible?: boolean;
  isCover?: boolean;
  isHazard?: boolean;
  isDummy?: boolean;
  damageStage?: 1 | 2 | 3;
}

export type DestructibleKind = 'energy_crate' | 'cryo_canister' | 'fuel_canister';

export interface DestructibleProp {
  id: string;
  kind: DestructibleKind;
  mesh: THREE.Group;
  hitMeshes: THREE.Mesh[];
  position: THREE.Vector3;
  halfExtents: THREE.Vector3;
  aabb: AABB2D;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlashTimer: number;
  accentColor: number;
  initialPosition: THREE.Vector3;
  initialRotationY: number;
}

export interface HudSnapshot {
  mode: GameMode;
  stats: PlayerStats;
  arsenal: WeaponHudSnapshot;
  telemetry: EngineTelemetry;
  director: WaveDirectorState;
  bossBar: BossThreatSnapshot | null;
  runSummary: RunSummarySnapshot | null;
  playerHpHitFlash: number; // 0..1 crimson vignette pulse
  playerShieldHitFlash: number; // 0..1 cyan shield ripple
  targetsCleared: number;
  targetsTotal: number;
  hazardsCleared: number;
  hazardsTotal: number;
  coverDestroyed: number;
  coverTotal: number;
  rollingDps: number;
  muted: boolean;
  // Phase 4 Action-RPG Core snapshot
  rpg: PlayerRPGState;
  effectiveStats: EffectivePlayerStats;
  turretState: TurretHudState;
  toasts: HudToastBanner[];
  difficulty: DifficultyTier;
  saveSlots: SaveSlotMeta[];
  activeSlotIndex: number;
  recommendedWaveLevel: number;
  isGhostShroudActive: boolean;
  isBulletTimeActive: boolean;
  // Phase 5 Story Campaign Engine snapshot
  campaign: MissionRuntimeSnapshot | null;
  comms: ActiveCommsState | null;
  debrief: MissionDebriefResult | null;
  missionFailure: MissionFailureResult | null;
  // Phase 6 Bespoke Multi-Phase Bosses & 3-Ending Protocol snapshot
  bespokeBoss: BossTelemetrySnapshot | null;
  bossIntroBanner: BossIntroBannerState | null;
  protocolPromptVisible: boolean;
  protocolChoice: ProtocolChoiceState | null;
  endingCutscene: EndingCutsceneSnapshot | null;
  epilogue: EndingEpilogueSnapshot | null;
  // Phase 8 Release v1.0 End-Game & Showcase snapshot
  dropPodIntro: DropPodIntroState | null;
  extractionStash: ExtractionStashState | null;
  extractionDecision: ExtractionDecisionState | null;
  extractionResult: ExtractionResultSnapshot | null;
  bossRush: BossRushRuntimeState | null;
  bossRushResult: BossRushResultSnapshot | null;
  achievementToasts: AchievementToast[];
  photoMode: PhotoModeSettings;
  showQuickBriefing: boolean;
}
