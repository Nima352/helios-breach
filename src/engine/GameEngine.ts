import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type {
  Damageable,
  DamageNumberEvent,
  LockTargetProjection,
  WeaponId,
} from '../types/combat';
import { CombatEventBus } from '../types/combat';
import type {
  ArenaMode,
  EliteAffixId,
  EnemyArchetypeId,
  EnemyDeathEvent,
  EnemyWorldBarProjection,
  PlayerHitFeedback,
  RunSummarySnapshot,
  ThreatIndicator,
} from '../types/enemies';
import type {
  AABB2D,
  EngineTelemetry,
  GameMode,
  GraphicsSettings,
  HudSnapshot,
  InputState,
  PlayerStats,
} from '../types/game';
import { createSettingsForPreset, resolveCircleAABBs } from './physics/CollisionMath';
import { createProceduralMaterialLibrary, type MaterialLibrary } from './materials/ProceduralPBR';
import { BiomePBRRegistry } from './materials/BiomePBRRegistry';
import { PostFXPipeline } from './rendering/PostFX';
import { SectorController } from './campaign/SectorBuilder';
import { ObjectiveSystem } from './campaign/ObjectiveSystem';
import { NarrativeSystem } from './campaign/NarrativeSystem';
import { BossEncounterAdapter } from './campaign/BossEncounterAdapter';
import { CampaignEngine } from './campaign/CampaignEngine';
import {
  buildProtocolChoiceState,
  EndingSequenceController,
  type EndingVisualFeedback,
} from './campaign/EndingSequenceController';
import { BIOME_PROFILES, ENCRYPTED_LOGS, getMissionById } from './campaign/MissionRegistry';
import { BespokeBossManager } from './bosses/BossEncounterAdapter';
import type {
  BossId,
  BossRuntimeContext,
  EndingEpilogueSnapshot,
  EndingId,
} from '../types/bosses';
import type {
  CampaignAudioHooks,
  MissionDebriefResult,
  MissionFailureResult,
  MissionId,
  ObjectiveWaypointProjection,
} from '../types/campaign';
import { VanguardOperative } from './entities/VanguardOperative';
import { CombatVFX, type ActiveSingularity } from './combat/CombatVFX';
import { DestructionSystem } from './combat/DestructionSystem';
import { BallisticDummies } from './combat/BallisticDummies';
import { CombatSystem } from './combat/CombatSystem';
import { HitStopManager } from './combat/HitStopManager';
import { NavigationSystem } from './enemies/NavigationSystem';
import { EnemyAudioHooks } from './enemies/EnemyAudioHooks';
import { EnemyProjectileSystem } from './enemies/EnemyProjectileSystem';
import { EnemySystem } from './enemies/EnemySystem';
import { CombatDirector } from './enemies/CombatDirector';
import { IsometricCamera } from './camera/IsometricCamera';
import { SoundFX } from './audio/SoundFX';
import type { AudioSettings, MusicBiomeTheme, MusicIntensityState } from '../types/audio';
import {
  DIFFICULTY_CONFIGS,
  RARITY_META,
  type DifficultyTier,
  type EffectivePlayerStats,
  type HudToastBanner,
  type InventoryGearItem,
  type LootFilterConfig,
  type LootLabelProjection,
  type ModSlotCategory,
  type PlayerRPGState,
  type RPGAudioHooks,
  type SkillNodeId,
  type WeaponModInstance,
} from '../types/rpg';
import { WEAPON_ORDER } from './weapons/WeaponCatalog';
import { SaveManager } from './rpg/SaveManager';
import {
  computeEffectiveLoadoutStats,
  computeExoPowerRating,
  computeWeaponPowerRating,
  getRecommendedWaveLevel,
  getReforgeCost,
  getUpgradeCost,
  MAX_PLAYER_LEVEL,
  MAX_UPGRADE_RANK,
  RESPEC_CREDIT_COST,
  xpRequiredForNextLevel,
} from './rpg/RPGCalculator';
import {
  createStarterRPGState,
  generateWeaponInstance,
  generateWeaponModInstance,
  reforgeItemAffixes,
} from './rpg/ItemGenerator';
import { canUnlockSkillNode, getTotalPointsSpent } from './rpg/SkillTreeRegistry';
import { LootSystem } from './rpg/LootSystem';
import { ActiveSkillSystem } from './rpg/ActiveSkillSystem';
import { DropPodColdOpen, type DropPodIntroCallbacks } from './cinematics/DropPodColdOpen';
import { PhotoShowcaseMode } from './camera/PhotoShowcaseMode';
import { RiftExtractionMode } from './modes/RiftExtractionMode';
import { ApexBossRushMode } from './modes/ApexBossRushMode';
import { AchievementSystem, ensureCareerStats } from './progression/AchievementSystem';
import type {
  BossRushResultSnapshot,
  ExtractionResultSnapshot,
  PhotoModeSettings,
} from '../types/endgame';
import type { BiomeId } from '../types/campaign';

export interface ReticleUpdate {
  x: number;
  y: number;
  spread: number;
  isReloading: boolean;
  reloadProgress: number;
  activeReloadStart: number;
  activeReloadEnd: number;
  activeReloadFailed: boolean;
  overcharged: boolean;
  weaponId: WeaponId;
  chargeProgress: number;
  lockCount: number;
  maxLocks: number;
  hitFlash: boolean;
  visible: boolean;
}

export interface OverlayFrame {
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  dt: number;
  lockBrackets: LockTargetProjection[];
  enemyBars: EnemyWorldBarProjection[];
  threatIndicators: ThreatIndicator[];
  lootLabels: LootLabelProjection[];
  objectiveWaypoints: ObjectiveWaypointProjection[];
  visible: boolean;
}

export interface EngineCallbacks {
  onHudSnapshot: (snapshot: HudSnapshot) => void;
  onReticleFrame: (reticle: ReticleUpdate) => void;
  onDamageNumber: (evt: DamageNumberEvent) => void;
  onOverlayFrame: (frame: OverlayFrame) => void;
  onToggleProfiler: () => void;
  onToggleLabDrawer: () => void;
}

const FIXED_STEP = 1 / 60;
const HUD_PUSH_INTERVAL = 1 / 18; // ~18 Hz throttled React HUD updates
const MAX_FRAME_HISTORY = 48;

const _aimWorld = new THREE.Vector3();
const _dashVel = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class GameEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly envTexture: THREE.Texture;
  private readonly mats: MaterialLibrary;
  private readonly biomePBR: BiomePBRRegistry;
  private readonly isoCamera: IsometricCamera;
  private readonly postFX: PostFXPipeline;
  private readonly sector: SectorController;
  private readonly operative: VanguardOperative;
  private readonly events = new CombatEventBus();
  private readonly vfx: CombatVFX;
  private readonly destruction: DestructionSystem;
  private readonly dummies: BallisticDummies;
  private readonly combat: CombatSystem;

  // Phase 3 AI Ecosystem
  private readonly nav = new NavigationSystem();
  private readonly enemyAudio = new EnemyAudioHooks();
  private readonly enemyProjectiles: EnemyProjectileSystem;
  private readonly enemies: EnemySystem;
  private readonly director: CombatDirector;
  private readonly enemyKillListeners = new Set<(event: EnemyDeathEvent) => void>();

  private readonly audio = new SoundFX();

  // Phase 5 Story Campaign Engine & Phase 6 Bespoke Bosses + 3-Ending Controller
  private readonly campaignAudioHooks: CampaignAudioHooks;
  private readonly objectives: ObjectiveSystem;
  private readonly narrative: NarrativeSystem;
  private readonly bossAdapter = new BossEncounterAdapter();
  private readonly bespokeBosses: BespokeBossManager;
  private readonly endings: EndingSequenceController;
  private readonly campaign: CampaignEngine;
  private readonly objectiveWaypoints: ObjectiveWaypointProjection[] = [];
  private lastDebrief: MissionDebriefResult | null = null;
  private lastMissionFailure: MissionFailureResult | null = null;
  private lastEpilogue: EndingEpilogueSnapshot | null = null;
  private lastCampaignMissionId: MissionId = 1;
  private modeBeforeMap: GameMode = 'title';
  private acidHazardTickTimer = 0;
  private harmonicPulseCooldown = 0;

  // Phase 4 Action-RPG Core Systems
  private readonly saveManager = new SaveManager();
  private rpgState: PlayerRPGState;
  private effectiveStats: EffectivePlayerStats;
  private readonly rpgAudioHooks: RPGAudioHooks;
  private readonly lootSystem: LootSystem;
  private readonly activeSkills: ActiveSkillSystem;
  private readonly lootLabels: LootLabelProjection[] = [];
  private readonly toasts: HudToastBanner[] = [];
  private nextToastId = 1;
  private ordnanceKillCounter = 0;
  private autoSaveTimer = 0;
  private autoSavePending = false;
  private lastAppliedTimeScale = 1.0;

  // Phase 8 Gold Master Systems (Drop-Pod Cold Open, Extraction, Boss Rush, Achievements, Photo Mode)
  private readonly dropPodIntro: DropPodColdOpen;
  private readonly photoMode = new PhotoShowcaseMode();
  private readonly extraction: RiftExtractionMode;
  private readonly bossRush = new ApexBossRushMode();
  private readonly achievements: AchievementSystem;
  private lastExtractionResult: ExtractionResultSnapshot | null = null;
  private lastBossRushResult: BossRushResultSnapshot | null = null;
  private showQuickBriefing = false;
  private bossTakenHpDamage = false;
  private modeBeforeArchives: GameMode = 'title';
  private modeBeforePhoto: GameMode = 'playing';

  private settings: GraphicsSettings;
  private effectiveDpr = 1;
  private mode: GameMode = 'title';
  private runSummary: RunSummarySnapshot | null = null;

  // RPG / Operative stats (structured cleanly for Phase 4 expansion)
  private readonly playerStats: PlayerStats = {
    hp: 100,
    maxHp: 100,
    shield: 75,
    maxShield: 75,
    energy: 100,
    maxEnergy: 100,
    thrusterCharges: 2,
    maxThrusterCharges: 2,
    thrusterRechargeProgress: 1,
    level: 1,
    xp: 0,
    nextLevelXp: 500,
    credits: 0,
  };
  private thrusterCooldownTimer = 0;
  private readonly thrusterRechargeDuration = 2.1;
  private shieldRegenDelayTimer = 0;
  private playerHitGraceTimer = 0;
  private playerHpHitFlash = 0;
  private playerShieldHitFlash = 0;
  private lastEvadeCooldown = 0;

  // Input state
  private readonly keysPressed = new Set<string>();
  private readonly input: InputState = {
    moveX: 0,
    moveZ: 0,
    aimNdcX: 0,
    aimNdcY: 0,
    aimScreenX: 720,
    aimScreenY: 450,
    fireHeld: false,
    fireJustPressed: false,
    fireJustReleased: false,
    meleeQueued: false,
    dashQueued: false,
    reloadQueued: false,
    grenadeHeld: false,
    grenadeJustReleased: false,
    grenadeSwapQueued: false,
    weaponSelectQueued: null,
    weaponCycleDir: 0,
    prevWeaponQueued: false,
    cameraRotateDir: 0,
  };

  // Reusable per-tick collections (zero GC!)
  private readonly activeColliders: AABB2D[] = [];
  private readonly activeDamageables: Damageable[] = [];
  private readonly lockProjections: LockTargetProjection[] = [];
  private readonly enemyWorldBars: EnemyWorldBarProjection[] = [];
  private readonly threatIndicators: ThreatIndicator[] = [];
  private readonly activeSingularities: ActiveSingularity[] = [];

  private frameHandle = 0;
  private isDisposed = false;
  private lastFrameMs = 0;
  private elapsedTime = 0;
  private accumulator = 0;
  private readonly hitStop = new HitStopManager(0.03);
  private hudPushTimer = 0;
  private hudDirty = false;
  private smoothedFps = 60;
  private smoothedFrameMs = 16.6;
  private readonly frameHistory: number[] = [];

  private resizeObserver: ResizeObserver;
  private containerWidth = 1280;
  private containerHeight = 720;

  constructor(container: HTMLElement, initialSettings: GraphicsSettings, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.settings = { ...initialSettings };
    this.isSoftwareGl = detectSoftwareWebGL();

    const rect = container.getBoundingClientRect();
    this.containerWidth = Math.max(1, rect.width || window.innerWidth);
    this.containerHeight = Math.max(1, rect.height || window.innerHeight);
    this.input.aimScreenX = this.containerWidth * 0.56;
    this.input.aimScreenY = this.containerHeight * 0.42;

    // 1. WebGL2 Renderer with Studio ACESFilmic pipeline
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'helios-webgl-canvas');
    container.appendChild(this.renderer.domElement);

    // 2. Scene + Mandatory Studio PBR Environment Map (RoomEnvironment)
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.envTexture;
    pmrem.dispose();

    // 3. Procedural PBR Materials, Biome PBR Registry, Camera, PostFX, SectorController, Operative
    this.mats = createProceduralMaterialLibrary(this.renderer);
    this.biomePBR = new BiomePBRRegistry(this.renderer, this.mats);
    this.isoCamera = new IsometricCamera(this.containerWidth / this.containerHeight);
    this.postFX = new PostFXPipeline(
      this.renderer,
      this.scene,
      this.isoCamera.camera,
      this.containerWidth,
      this.containerHeight,
      this.isSoftwareGl,
    );

    this.sector = new SectorController(this.scene, this.mats, this.biomePBR);
    this.operative = new VanguardOperative(this.scene, this.mats);
    this.vfx = new CombatVFX(this.scene, this.events, (evt) => this.callbacks.onDamageNumber(evt));

    // Phase 5 Campaign Audio, ObjectiveSystem, NarrativeSystem & CampaignEngine
    this.campaignAudioHooks = {
      onRadioStatic: (isGlitch) => this.audio.playRadioStatic(isGlitch),
      onHackTick: (progress) => this.audio.playHackTick(progress),
      onObjectiveComplete: () => this.audio.playObjectiveComplete(),
      onNodeDestroyed: () => this.audio.playPropExplosion(),
      onLogDecrypted: () => this.audio.playLogDecrypted(),
      onVentFlush: () => this.audio.playSolarBreach(),
      onExtractionTick: (progress) => this.audio.playHackTick(progress),
      onMissionComplete: (rank) => this.audio.playMissionVictory(rank === 'S'),
      onMissionFailed: () => this.audio.playMissionFailed(),
    };
    const bossAudioHooks = this.audio.createBossAudioHooks();
    this.bespokeBosses = new BespokeBossManager(this.scene, this.vfx, bossAudioHooks);
    this.endings = new EndingSequenceController(this.scene, bossAudioHooks);
    this.dropPodIntro = new DropPodColdOpen(this.scene);
    this.extraction = new RiftExtractionMode(this.scene);
    this.achievements = new AchievementSystem(() => {
      this.audio.playLevelUp();
    });

    this.bespokeBosses.onBossDefeated((bossId, pos) => {
      // Phase 8 Career Stats & Boss Achievements
      const career = ensureCareerStats(this.rpgState);
      career.bossesDefeated += 1;
      career.bestiaryKills[bossId] = (career.bestiaryKills[bossId] ?? 0) + 1;
      if (bossId === 'warden_07') this.achievements.unlock(this.rpgState, 'CRYOGENIC_FALL');
      if (bossId === 'seraph_null') this.achievements.unlock(this.rpgState, 'ARCHON_SHATTERED');
      if (bossId === 'helios_prime') this.achievements.unlock(this.rpgState, 'SINGULARITY_BREAKER');
      if (!this.bossTakenHpDamage) this.achievements.unlock(this.rpgState, 'NO_HIT_APEX');
      this.bossTakenHpDamage = false;

      // Apex Boss Rush intercept
      if (this.bossRush.isActive()) {
        const outcome = this.bossRush.recordBossDefeated();
        this.saveManager.saveSlot(this.rpgState);
        if (outcome === 'intermission') {
          this.resetPlayerVitals();
          this.combat.resetAllWeapons();
          this.audio.playObjectiveComplete();
          this.pushToast('info', 'BOSS ELIMINATED', 'RESUPPLY COMPLETE · NEXT ARENA IN 12S', '#00e5ff', 3.8);
        } else {
          this.lastBossRushResult = this.bossRush.finalizeVictory(this.rpgState);
          this.achievements.checkStatAchievements(this.rpgState);
          this.saveManager.saveSlot(this.rpgState);
          this.audio.playMissionVictory(
            this.lastBossRushResult.medal === 'platinum' || this.lastBossRushResult.medal === 'gold',
          );
          this.setMode('boss_rush_result');
        }
        this.hudDirty = true;
        return;
      }

      // Generous guaranteed Boss Loot Drop + XP!
      const dropLevel = Math.max(this.rpgState.level, bossId === 'helios_prime' ? 34 : bossId === 'seraph_null' ? 24 : 12);
      const wid = WEAPON_ORDER[Math.floor(Math.random() * WEAPON_ORDER.length)];
      this.lootSystem.spawnGearDrop(
        generateWeaponInstance(wid, dropLevel, 'legendary'),
        pos.x,
        pos.z,
        true,
      );
      this.grantXp(bossId === 'helios_prime' ? 1800 : bossId === 'seraph_null' ? 1200 : 750);
      this.rpgState.currencies.riftCores += bossId === 'helios_prime' ? 5 : 2;
      this.achievements.checkStatAchievements(this.rpgState);
      this.saveManager.saveSlot(this.rpgState);
      if (this.campaign.isActive()) {
        this.campaign.notifyBespokeBossDefeated(this.rpgState);
      } else if (bossId === 'helios_prime') {
        this.spawnFinalProtocolTerminal();
      }
      this.hudDirty = true;
    });

    this.objectives = new ObjectiveSystem(this.scene, this.vfx, this.campaignAudioHooks);
    this.narrative = new NarrativeSystem(this.campaignAudioHooks);
    this.campaign = new CampaignEngine(
      this.objectives,
      this.narrative,
      this.bossAdapter,
      this.campaignAudioHooks,
      {
        spawnEnemy: (req) => this.enemies.queueSpawnWithId(req),
        spawnBespokeBoss: (act, spawnPos, level) => {
          this.bespokeBosses.spawnActBoss(act, level, spawnPos, this.sector.arenaHalfExtent - 3.0);
        },
        onAct3FinaleBossDefeated: () => {
          this.spawnFinalProtocolTerminal();
        },
        clearEnemies: () => {
          this.enemies.clearAll();
          this.enemyProjectiles.clearAll();
          this.bespokeBosses.clearBoss();
        },
        onStageChanged: () => {
          this.nav.markObstaclesDirty();
          this.hudDirty = true;
        },
        onMissionVictory: (debrief, rewardItem) => {
          if (
            debrief.missionId === 7 &&
            (this.rpgState.difficulty === 'veteran' || this.rpgState.difficulty === 'nightmare')
          ) {
            this.achievements.unlock(this.rpgState, 'INTO_THE_DARK');
          }
          this.achievements.checkStatAchievements(this.rpgState);
          this.rpgState.inventory.unshift(rewardItem);
          this.grantXp(debrief.xpAwarded);
          this.syncPlayerStatsFromRPG(false);
          this.saveManager.saveSlot(this.rpgState);
          this.lastDebrief = debrief;
          this.lastMissionFailure = null;
          this.setMode('debrief');
        },
        onMissionFailed: (failure) => {
          this.lastMissionFailure = failure;
          this.lastDebrief = null;
          this.setMode('mission_failed');
        },
        onCameraShake: (trauma) => this.isoCamera.addTrauma(trauma),
        onSaveProgress: () => {
          this.saveManager.saveSlot(this.rpgState);
        },
      },
    );
    this.destruction = new DestructionSystem(
      this.scene,
      this.mats,
      this.sector,
      this.vfx,
      this.events,
    );
    this.dummies = new BallisticDummies(
      this.scene,
      this.mats,
      this.sector,
      this.vfx,
      this.events,
    );

    // 3b. Phase 4 RPG State, Audio Hooks, 3D Physical Loot System & Active Skill System
    const loadedSave = this.saveManager.loadSlot();
    this.rpgState = loadedSave.rpg;
    this.effectiveStats = computeEffectiveLoadoutStats(this.rpgState);

    this.rpgAudioHooks = {
      onLootDrop: (rarity, kind) => {
        if (kind === 'gear' || kind === 'mod' || rarity === 'overlord' || rarity === 'legendary') {
          this.audio.playLootDrop(rarity === 'legendary' || rarity === 'overlord', rarity, kind);
        }
      },
      onLootPickup: (rarity, kind) => {
        this.audio.playLootPickup(
          kind === 'gear' || kind === 'mod' || kind === 'rift_core',
          rarity,
          kind,
        );
      },
      onLevelUp: () => this.audio.playLevelUp(),
      onSkillUnlock: () => this.audio.playSkillUnlock(),
      onTurretDeploy: () => this.audio.playTurretDeploy(),
      onTurretFire: (arc) => this.audio.playTurretFire(arc),
      onForgeUpgrade: () => this.audio.playForgeUpgrade(),
      onScrap: () => this.audio.playScrap(),
      onSolarBreach: () => this.audio.playSolarBreach(),
      onAetherWave: () => this.audio.playAetherWave(),
      onCryoNova: () => this.audio.playCryoNova(),
    };

    this.lootSystem = new LootSystem(this.scene, this.rpgAudioHooks);
    this.activeSkills = new ActiveSkillSystem(
      this.scene,
      this.vfx,
      this.sector,
      this.rpgAudioHooks,
    );

    this.combat = new CombatSystem(
      this.scene,
      this.sector,
      this.destruction,
      this.vfx,
      this.events,
      {
        onCameraShake: (trauma) => this.isoCamera.addTrauma(trauma),
        onHitStop: (seconds) => this.hitStop.trigger(seconds),
        onChromaticPulse: (strength) => this.postFX.triggerChromaticPulse(strength),
        onKillReward: (kind) => {
          if (kind === 'enemy') return; // Enemy XP/Credits handled via typed onEnemyKilled!
          const xpGain = kind === 'dummy' ? 50 : kind === 'hazard' ? 30 : 20;
          const credGain = kind === 'dummy' ? 75 : 35;
          this.grantXp(xpGain);
          this.rpgState.currencies.credits += credGain;
          this.syncPlayerStatsFromRPG(false);
        },
        onHudDirty: () => {
          this.hudDirty = true;
        },
        onWeaponCrit: (hitPt, targetId, damageDealt, forceSolar) => {
          this.activeSkills.triggerKineticRicochet(
            hitPt,
            targetId,
            damageDealt,
            this.effectiveStats,
            this.activeDamageables,
          );
          const triggeredSolar = this.activeSkills.recordCritAndCheckSolarBreach(
            hitPt,
            this.effectiveStats,
            this.activeDamageables,
            Boolean(forceSolar),
          );
          if (triggeredSolar) {
            this.hitStop.trigger(0.055);
            this.isoCamera.addTrauma(0.55);
            this.postFX.triggerChromaticPulse(0.8);
          }
        },
        onBladeFinisher: (pos, yaw) => {
          this.activeSkills.triggerGhostShroud(this.effectiveStats);
          this.activeSkills.triggerAetherCrescentWave(pos.x, pos.z, yaw, this.effectiveStats);
        },
        onConsumeAmbushCloak: () => this.activeSkills.consumeGhostShroudAmbush(),
        isBulletTimeCritBoost: () => this.activeSkills.isBulletTimeActive(),
        onSingularityDoubleImplode: (center) => {
          this.lootSystem.pullDropsToward(center.x, center.z, 11.0, 22.0, 0.28);
        },
      },
    );

    // 4. Phase 3 AI Ecosystem: EnemyProjectileSystem, EnemySystem, CombatDirector
    this.enemyProjectiles = new EnemyProjectileSystem(
      this.scene,
      this.vfx,
      this.enemyAudio,
      {
        onPlayerHit: (hit) => this.applyPlayerHit(hit),
        onProjectileDeflected: () => {
          this.director.recordDeflect();
          const c = ensureCareerStats(this.rpgState);
          c.parries += 1;
          this.achievements.checkStatAchievements(this.rpgState);
          this.postFX.triggerChromaticPulse(0.75);
          this.activeSkills.triggerReflexDilation(this.effectiveStats);
          this.activeSkills.triggerAetherDeflectShockwave(
            this.operative.position.x,
            this.operative.position.z,
            this.effectiveStats,
            this.activeDamageables,
          );
          this.hudDirty = true;
        },
        onPerfectEvade: (x, y, z) => this.triggerPerfectEvade(x, y, z),
        onHitStop: (sec) => this.hitStop.trigger(sec),
        onCameraShake: (trauma) => this.isoCamera.addTrauma(trauma),
      },
    );

    this.enemies = new EnemySystem(
      this.scene,
      this.mats,
      this.sector,
      this.destruction,
      this.nav,
      this.enemyProjectiles,
      this.vfx,
      this.enemyAudio,
      {
        onEnemyKilled: (evt) => this.handleEnemyKilled(evt),
        onPlayerHit: (hit) => this.applyPlayerHit(hit),
        onPerfectEvade: (x, y, z) => this.triggerPerfectEvade(x, y, z),
        onCameraShake: (trauma) => this.isoCamera.addTrauma(trauma),
        onHitStop: (sec) => this.hitStop.trigger(sec),
        onDamageRecorded: (amt, nowMs) => this.combat.recordExternalDamage(amt, nowMs),
        onBossHealthUpdate: (enemyId, hpRatio) => {
          this.campaign.notifyBossHealthRatio(enemyId, hpRatio, this.rpgState);
        },
      },
    );

    this.director = new CombatDirector({
      onSpawnEnemy: (req) => this.enemies.queueSpawn(req),
      onWaveBreatherStart: (nextWave, restockHazards) => {
        const clearedWave = Math.max(1, nextWave - 1);
        // Partial shield recharge + deck hazard barrel restock every 2 waves
        this.playerStats.shield = Math.min(this.playerStats.maxShield, this.playerStats.shield + 40);
        if (restockHazards) {
          this.destruction.restockHazards();
        }
        if (this.extraction.isActive()) {
          const openedDecision = this.extraction.recordWaveCleared(clearedWave);
          if (openedDecision) {
            this.director.holdForDecision(clearedWave);
            this.audio.playObjectiveComplete();
            this.pushToast(
              'info',
              'EXTRACTION BEACON ONLINE',
              `WAVE ${clearedWave} CLEARED · EXTRACT OR PUSH DEEPER`,
              '#10b981',
              4.2,
            );
          }
        }
        this.vfx.emitDamageNumber({
          worldX: this.operative.position.x,
          worldY: 2.5,
          worldZ: this.operative.position.z,
          text: `WAVE ${String(clearedWave).padStart(2, '0')} CLEARED`,
          subText: restockHazards ? 'HAZARDS RESTOCKED' : 'SHIELD RECHARGED',
          style: 'overcharge',
          isBold: true,
        });
        if (clearedWave > this.rpgState.highestWave) {
          this.rpgState.highestWave = clearedWave;
        }
        this.saveManager.saveSlot(this.rpgState);
        this.hudDirty = true;
      },
      onWaveStart: (waveNum) => {
        this.vfx.emitDamageNumber({
          worldX: this.operative.position.x,
          worldY: 2.5,
          worldZ: this.operative.position.z,
          text: `WAVE ${String(waveNum).padStart(2, '0')} INBOUND`,
          subText: waveNum === 4 ? 'APEX BRUTE DETECTED' : undefined,
          style: waveNum === 4 ? 'crit' : 'thermal',
          isBold: true,
        });
        this.hudDirty = true;
      },
    });

    // Dynamic Cover Destruction Sync: blast open cover -> flow-field immediately updates!
    this.events.on('COVER_DESTROYED', () => {
      this.nav.markObstaclesDirty();
    });

    // Wire procedural SoundFX directly to CombatEventBus & EnemyAudioHooks
    this.bindAudioEvents();

    // Sync RPG loadout stats, weapon rarity LEDs, and difficulty multipliers
    this.syncPlayerStatsFromRPG(true);

    // Sync initial flow-field obstacles
    this.collectWorldCollidersAndDamageables();
    this.nav.syncObstacles(this.activeColliders);
    this.dummies.setEnabled(false); // Title backdrop clean rain deck

    // Apply initial graphics preset
    this.applyGraphicsSettings(this.settings);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.isoCamera.camera);
    }

    // Bind listeners & ResizeObserver
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Check ?autostart=1 (& optional ?mode=range|campaign&mission=1..9) for automated verification / direct play
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const mParam = params.get('mode');
      if (mParam === 'range') {
        this.deployRange();
      } else if (mParam === 'campaign') {
        const rawMid = Number(params.get('mission') ?? '1');
        const mid = (rawMid >= 1 && rawMid <= 9 ? rawMid : 1) as MissionId;
        this.startCampaignMission(mid);
      } else {
        this.deploySkirmish();
      }
    } else {
      document.body.dataset.state = 'title';
    }

    this.lastFrameMs = performance.now();
    this.pushHudSnapshot();
    this.tick(this.lastFrameMs);
  }

  /**
   * Phase 4 RPG Hook: Subscribe to typed EnemyDeathEvent carrying position, archetype, affixes, XP, credits & lootWeight.
   */
  public onEnemyKilled(listener: (event: EnemyDeathEvent) => void): () => void {
    this.enemyKillListeners.add(listener);
    return () => {
      this.enemyKillListeners.delete(listener);
    };
  }

  private handleEnemyKilled(evt: EnemyDeathEvent): void {
    this.director.recordEnemyKilled(evt);
    this.campaign.notifyEnemyKilled(evt);
    this.rpgState.totalKills += 1;
    const career = ensureCareerStats(this.rpgState);
    career.lifetimeKills += 1;
    if (evt.isElite) career.elitesSlain += 1;
    career.bestiaryKills[evt.archetypeId] = (career.bestiaryKills[evt.archetypeId] ?? 0) + 1;
    this.achievements.checkStatAchievements(this.rpgState);
    if (this.extraction.isActive()) {
      this.extraction.addLootToStash({
        credits: Math.round(evt.creditReward * (this.extraction.getStash()?.riskMultiplier ?? 1) * 0.45),
        xp: Math.round(evt.xpReward * 0.45),
      });
    }

    // Spawn 3D Physical Loot (XP Shards, Credits, Scrap, Rift Cores, Gear Crates, Mod Capsules)
    const diffCfg = DIFFICULTY_CONFIGS[this.rpgState.difficulty];
    this.lootSystem.spawnFromEnemyDeath(
      evt,
      this.rpgState,
      this.effectiveStats,
      diffCfg.xpMult,
    );

    // S5 Ghost Shroud on Elite kill
    if (evt.isElite) {
      this.activeSkills.triggerGhostShroud(this.effectiveStats);
    }

    // V5 Execute Protocol: refill 15% active magazine on kill
    if (this.effectiveStats.executeRank > 0) {
      this.combat.refillActiveMagPercent(0.15);
    }

    // E4 Ordnance Recycler: every 5 kills shaves 1.5s off active grenade CD
    if (this.effectiveStats.ordnanceRecyclerRank > 0) {
      this.ordnanceKillCounter += 1;
      if (this.ordnanceKillCounter >= 5) {
        this.ordnanceKillCounter = 0;
        this.combat.shaveOrdnanceCooldown(1.5);
      }
    }

    // Life on Kill (Exo affixes + Kinetic Siphon mod)
    const activeWepEff = this.effectiveStats.weapons[this.combat.activeWeaponId];
    const heal = this.effectiveStats.lifeOnKill + (activeWepEff?.kineticSiphonHp ?? 0);
    if (heal > 0) {
      this.playerStats.hp = Math.min(this.playerStats.maxHp, this.playerStats.hp + heal);
    }

    for (const fn of this.enemyKillListeners) {
      fn(evt);
    }
    this.hudDirty = true;
  }

  private pushToast(
    kind: HudToastBanner['kind'],
    title: string,
    subtitle: string,
    accentHex: string,
    duration = 3.8,
  ): void {
    this.toasts.push({
      id: this.nextToastId++,
      kind,
      title,
      subtitle,
      accentHex,
      ttl: duration,
      maxTtl: duration,
    });
    if (this.toasts.length > 3) {
      this.toasts.shift();
    }
    this.hudDirty = true;
  }

  private scheduleAutoSave(): void {
    this.autoSavePending = true;
    this.autoSaveTimer = 0.85;
  }

  private syncPlayerStatsFromRPG(restoreVitals: boolean): void {
    this.effectiveStats = computeEffectiveLoadoutStats(this.rpgState);

    const prevMaxHp = this.playerStats.maxHp;
    const prevMaxShield = this.playerStats.maxShield;
    this.playerStats.maxHp = this.effectiveStats.maxHp;
    this.playerStats.maxShield = this.effectiveStats.maxShield;
    if (restoreVitals) {
      this.playerStats.hp = this.playerStats.maxHp;
      this.playerStats.shield = this.playerStats.maxShield;
    } else {
      const hpDiff = Math.max(0, this.playerStats.maxHp - prevMaxHp);
      const shDiff = Math.max(0, this.playerStats.maxShield - prevMaxShield);
      this.playerStats.hp = Math.min(this.playerStats.maxHp, this.playerStats.hp + hpDiff);
      this.playerStats.shield = Math.min(
        this.playerStats.maxShield,
        this.playerStats.shield + shDiff,
      );
    }

    this.playerStats.level = this.rpgState.level;
    this.playerStats.xp = this.rpgState.xp;
    this.playerStats.nextLevelXp = this.rpgState.xpToNext;
    this.playerStats.credits = this.rpgState.currencies.credits;

    // Sync CombatSystem ammo/rarity/mods/ordnance + Operative weapon rarity LEDs
    this.combat.syncRPGStats(this.rpgState, this.effectiveStats);
    for (const wid of WEAPON_ORDER) {
      const rar = this.rpgState.equippedWeapons[wid].rarity;
      this.operative.setWeaponRarityAccent(wid, RARITY_META[rar].num);
    }

    // Sync Difficulty Tier multipliers to CombatDirector & EnemySystem
    const diff = DIFFICULTY_CONFIGS[this.rpgState.difficulty];
    this.director.setDifficultyScaling(
      this.rpgState.level,
      diff.enemyLevelOffset,
      diff.eliteChanceBonus,
    );
    this.enemies.setDifficultyMultipliers(diff.enemyHpMult, diff.enemyDamageMult);
    this.hudDirty = true;
  }

  private grantXp(xpGain: number): void {
    if (this.rpgState.level >= MAX_PLAYER_LEVEL) return;
    this.rpgState.xp += Math.max(0, Math.round(xpGain));
    this.operative.flashSpineCore();

    let leveled = false;
    while (
      this.rpgState.level < MAX_PLAYER_LEVEL &&
      this.rpgState.xpToNext > 0 &&
      this.rpgState.xp >= this.rpgState.xpToNext
    ) {
      this.rpgState.xp -= this.rpgState.xpToNext;
      this.rpgState.level += 1;
      this.rpgState.xpToNext = xpRequiredForNextLevel(this.rpgState.level);
      this.rpgState.skillPoints += 1;
      this.rpgState.totalSkillPointsEarned += 1;
      leveled = true;
    }

    if (leveled) {
      this.syncPlayerStatsFromRPG(true);
      this.rpgAudioHooks.onLevelUp(this.rpgState.level);
      this.vfx.spawnShockwaveRing(
        this.operative.position.x,
        this.operative.position.z,
        0xff9d00,
        5.5,
      );
      this.vfx.emitDamageNumber({
        worldX: this.operative.position.x,
        worldY: 2.6,
        worldZ: this.operative.position.z,
        text: `LEVEL ${this.rpgState.level}`,
        subText: '+1 SKILL POINT · [TAB]',
        style: 'levelup',
        isBold: true,
      });
      this.pushToast(
        'levelup',
        `LEVEL UP // LVL ${String(this.rpgState.level).padStart(2, '0')}`,
        `+1 SKILL POINT · PRESS [TAB] FOR THE BASTION`,
        '#ff9d00',
        4.6,
      );
      this.saveManager.saveSlot(this.rpgState);
    } else {
      this.playerStats.xp = this.rpgState.xp;
      this.playerStats.nextLevelXp = this.rpgState.xpToNext;
      this.scheduleAutoSave();
    }
    this.hudDirty = true;
  }

  private triggerPerfectEvade(x: number, y: number, z: number): void {
    if (this.lastEvadeCooldown > 0) return;
    this.lastEvadeCooldown = 0.25;
    this.director.recordPerfectEvade();
    const career = ensureCareerStats(this.rpgState);
    career.perfectEvades += 1;
    this.achievements.checkStatAchievements(this.rpgState);
    this.activeSkills.triggerReflexDilation(this.effectiveStats);

    // Refund 35% thruster energy immediately!
    const rechargeDur = this.thrusterRechargeDuration * this.effectiveStats.dashCooldownMult;
    if (this.playerStats.thrusterCharges < this.playerStats.maxThrusterCharges) {
      this.thrusterCooldownTimer += rechargeDur * 0.35;
      if (this.thrusterCooldownTimer >= rechargeDur) {
        this.thrusterCooldownTimer -= rechargeDur;
        this.playerStats.thrusterCharges = Math.min(
          this.playerStats.maxThrusterCharges,
          this.playerStats.thrusterCharges + 1,
        );
      }
      this.playerStats.thrusterRechargeProgress = Math.min(
        1,
        this.thrusterCooldownTimer / rechargeDur,
      );
    }

    this.vfx.emitDamageNumber({
      worldX: x,
      worldY: y + 0.65,
      worldZ: z,
      text: 'EVADED',
      subText: this.effectiveStats.reflexDilationRank > 0 ? 'REFLEX DILATION' : '+35% THRUSTER',
      style: 'evade',
      isBold: true,
    });
    this.enemyAudio.onEvade(x, z);
    this.hudDirty = true;
  }

  private applyPlayerHit(hit: PlayerHitFeedback): void {
    if (this.mode !== 'playing') return;
    if (this.director.isGodMode()) return;
    if (this.operative.isInvulnerable) {
      this.triggerPerfectEvade(this.operative.position.x, 1.3, this.operative.position.z);
      return;
    }
    if (!hit.bypassIframes && this.playerHitGraceTimer > 0) return;

    this.shieldRegenDelayTimer = 3.5 * this.effectiveStats.shieldRegenDelayMult;
    let remaining = hit.amount * (1 - this.effectiveStats.armorDamageReduction);
    let shieldAbsorbed = false;
    const hadShield = this.playerStats.shield > 0;

    if (this.playerStats.shield > 0) {
      const absorbed = Math.min(this.playerStats.shield, remaining);
      this.playerStats.shield = Math.max(0, this.playerStats.shield - absorbed);
      remaining -= absorbed;
      shieldAbsorbed = remaining <= 0;
      this.playerShieldHitFlash = Math.min(1, this.playerShieldHitFlash + 0.85);
      // E3 Reactive Aegis: Cryo Nova Pulse when shield breaks!
      if (hadShield && this.playerStats.shield <= 0) {
        this.activeSkills.triggerReactiveAegisCryoNova(
          this.operative.position,
          this.effectiveStats,
          this.activeDamageables,
        );
      }
    }

    if (remaining > 0) {
      if (this.bespokeBosses.getTelemetrySnapshot() !== null) {
        this.bossTakenHpDamage = true;
      }
      this.playerStats.hp = Math.max(0, this.playerStats.hp - remaining);
      this.campaign.recordPlayerDamage(remaining);
      this.playerHitGraceTimer = 0.15; // 0.15s grace so multi-hits never instakill unfairly
      this.playerHpHitFlash = Math.min(1, this.playerHpHitFlash + 0.95);
      this.postFX.triggerChromaticPulse(0.75);
      this.isoCamera.addTrauma(0.36);
    } else {
      this.isoCamera.addTrauma(0.18);
    }

    if (hit.knockback && hit.knockback > 0) {
      const dx = this.operative.position.x - hit.sourceX;
      const dz = this.operative.position.z - hit.sourceZ;
      const d = Math.max(0.01, Math.hypot(dx, dz));
      this.operative.velocity.x += (dx / d) * hit.knockback;
      this.operative.velocity.z += (dz / d) * hit.knockback;
    }

    this.enemyAudio.onPlayerHit(this.operative.position.x, this.operative.position.z, shieldAbsorbed);

    if (this.playerStats.hp <= 0) {
      if (this.extraction.isActive()) {
        this.lastExtractionResult = this.extraction.resolveExtraction(false, this.rpgState);
        this.saveManager.saveSlot(this.rpgState);
        this.audio.playMissionFailed();
        this.setMode('extraction_result');
      } else if (this.bossRush.isActive()) {
        this.bossRush.recordDeath();
        this.resetPlayerVitals();
        this.combat.resetAllWeapons();
        this.pushToast('info', 'EMERGENCY REBOOT', 'BOSS RUSH CONTINUES · PLATINUM LOCKED', '#ff2e4c', 3.4);
      } else if (this.campaign.isActive()) {
        this.campaign.triggerOperativeKIA();
      } else {
        this.triggerSignalLost();
      }
    }
    this.hudDirty = true;
  }

  private triggerSignalLost(): void {
    this.runSummary = this.director.getRunSummary();
    this.mode = 'gameover';
    document.body.dataset.state = 'gameover';
    this.clearInputs();
    this.audio.playPropExplosion();
    this.pushHudSnapshot();
  }

  private bindAudioEvents(): void {
    this.events.on('*', (evt) => {
      switch (evt.type) {
        case 'WEAPON_FIRED':
          if (evt.weaponId === 'shotgun') this.audio.playShotgunBlast();
          else if (evt.weaponId === 'railgun') this.audio.playRailgunCrack();
          else if (evt.weaponId === 'arc_smg') this.audio.playArcZap();
          else this.audio.playCarbineShot();
          break;
        case 'MELEE_CLEAVE':
          this.audio.playPlasmaSlash((evt.value ?? 0) > 0);
          break;
        case 'RELOAD_START':
          this.audio.playReload(false);
          break;
        case 'ACTIVE_RELOAD_SUCCESS': {
          this.audio.playActiveReloadChime(true);
          const c = ensureCareerStats(this.rpgState);
          c.perfectReloads += 1;
          this.achievements.checkStatAchievements(this.rpgState);
          break;
        }
        case 'ACTIVE_RELOAD_FAIL':
          this.audio.playActiveReloadChime(false);
          break;
        case 'HIT_IMPACT':
        case 'CRIT_HIT':
          this.audio.playPropHit();
          break;
        case 'EXPLOSION':
        case 'COVER_DESTROYED':
          this.audio.playPropExplosion();
          break;
        case 'CRYO_RUPTURE':
          this.audio.playCryoRupture();
          break;
        case 'ARC_CHAIN':
          this.audio.playArcZap();
          break;
        case 'MISSILE_LOCK':
          this.audio.playMissileLock(evt.value ?? 1);
          break;
        case 'MISSILE_LAUNCH':
          this.audio.playMissileLaunch();
          break;
        case 'WEAPON_SWAP':
          this.audio.playReload(true);
          break;
        case 'GRENADE_THROW':
          this.audio.playGrenadeThrow();
          break;
        case 'GRENADE_BOUNCE':
          this.audio.playGrenadeBounce();
          break;
        case 'SINGULARITY_DEPLOY':
          this.audio.playSingularityDeploy();
          break;
        case 'SINGULARITY_IMPLODE':
          this.audio.playSingularityImplode();
          break;
        default:
          break;
      }
    });

    this.enemyAudio.subscribe((evt) => {
      this.audio.playEnemySpatial(
        evt.type,
        evt.x,
        evt.y,
        evt.z,
        evt.archetypeId,
        evt.intensity,
      );
    });
  }

  public getSettings(): GraphicsSettings {
    return { ...this.settings };
  }

  public getMode(): GameMode {
    return this.mode;
  }

  public setMode(nextMode: GameMode): void {
    this.mode = nextMode;
    document.body.dataset.state = nextMode;

    if (nextMode === 'playing') {
      this.audio.unlock();
      this.audio.setPausedMuffle(false);
      this.audio.setRainAmbienceActive(true);
      this.clearInputs();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    } else {
      this.clearInputs();
      this.audio.setPausedMuffle(nextMode === 'paused' || nextMode === 'bastion');
      if (nextMode === 'title') {
        this.audio.clearSpecialMusic();
      }
      this.audio.setRainAmbienceActive(nextMode === 'title');
      this.callbacks.onReticleFrame({
        x: this.input.aimScreenX,
        y: this.input.aimScreenY,
        spread: 0,
        isReloading: false,
        reloadProgress: 0,
        activeReloadStart: 0.55,
        activeReloadEnd: 0.72,
        activeReloadFailed: false,
        overcharged: false,
        weaponId: this.combat.activeWeaponId,
        chargeProgress: 0,
        lockCount: 0,
        maxLocks: 6,
        hitFlash: false,
        visible: false,
      });
    }
    this.pushHudSnapshot();
  }

  public deploy(): void {
    this.openCampaignMap();
  }

  public getBossAdapter(): BossEncounterAdapter {
    return this.bossAdapter;
  }

  public openCampaignMap(): void {
    if (this.mode !== 'campaign_map') {
      this.modeBeforeMap = this.mode === 'debrief' || this.mode === 'mission_failed' ? 'title' : this.mode;
    }
    this.setMode('campaign_map');
  }

  public closeCampaignMap(): void {
    if (this.mode !== 'campaign_map') return;
    if (this.modeBeforeMap === 'playing') {
      this.setMode('playing');
    } else {
      this.setMode('title');
    }
  }

  public startCampaignMission(missionId: MissionId): void {
    this.extraction.stop();
    this.bossRush.stop();
    this.lastExtractionResult = null;
    this.lastBossRushResult = null;
    this.bossTakenHpDamage = false;

    const mission = getMissionById(missionId);
    const profile = BIOME_PROFILES[mission.biome];
    this.lastCampaignMissionId = missionId;
    this.lastDebrief = null;
    this.lastMissionFailure = null;
    this.runSummary = null;
    this.acidHazardTickTimer = 0;

    this.syncPlayerStatsFromRPG(true);
    this.resetPlayerVitals();
    const spawnX = missionId === 1 ? 0 : -2.8;
    const spawnZ = missionId === 1 ? 3.2 : 12.2;
    this.operative.position.set(spawnX, 0, spawnZ);
    this.operative.velocity.set(0, 0, 0);

    // Zero-leak biome transition
    this.sector.loadMissionSector(missionId, mission.biome);
    this.postFX.setBiomeBloomMultiplier(profile.bloomStrengthMult);
    const shadowsAllowed =
      !this.isSoftwareGl && this.settings.shadowsEnabled && this.settings.shadowMapSize > 0;
    this.operative.setFlashlightMode(profile.flashlightMode, shadowsAllowed);

    this.destruction.reset();
    this.vfx.clearAll();
    this.enemyProjectiles.clearAll();
    this.enemies.clearAll();
    this.bespokeBosses.clearBoss();
    this.endings.reset();
    this.lastEpilogue = null;
    this.lootSystem.clearAll();
    this.activeSkills.clearAll();
    this.dummies.setEnabled(false);
    this.combat.resetAllWeapons();
    this.combat.syncRPGStats(this.rpgState, this.effectiveStats);

    this.director.enterCampaignMode();
    this.campaign.startMission(missionId, this.rpgState);
    this.collectWorldCollidersAndDamageables();
    this.nav.syncObstacles(this.activeColliders);
    this.nav.markObstaclesDirty();

    this.audio.unlock();
    this.audio.clearSpecialMusic();
    this.audio.setBiome(mission.biome);

    // Play Drop-Pod Cold Open cinematic on very first Mission 1 deployment
    if (missionId === 1 && !this.rpgState.hasSeenIntro) {
      this.rpgState.hasSeenIntro = true;
      this.achievements.unlock(this.rpgState, 'FIRST_DROP');
      this.saveManager.saveSlot(this.rpgState);
      this.showQuickBriefing = true;
      this.audio.setRainAmbienceActive(true);
      this.dropPodIntro.start(this.buildDropPodCallbacks(), 0, -2.2);
      this.setMode('intro');
      return;
    }

    this.showQuickBriefing = missionId === 1;
    this.setMode('playing');
    this.audio.setRainAmbienceActive(profile.weatherKind === 'rain');
  }

  // ── PHASE 8 GOLD MASTER: DROP-POD COLD OPEN, RIFT EXTRACTION, APEX BOSS RUSH, ARCHIVES & PHOTO MODE ──
  private buildDropPodCallbacks(): DropPodIntroCallbacks {
    return {
      setCameraPose: (pos, target) => this.isoCamera.setDirectCinematicPose(pos, target),
      setBloomBoost: (mult) => this.postFX.setCinematicExposureAndBloom(mult, 1.0),
      onCameraShake: (trauma) => this.isoCamera.addTrauma(trauma),
      onImpactExplosion: (pos) => {
        this.vfx.spawnShockwaveRing(pos.x, pos.z, 0x00e5ff, 9.5);
        this.postFX.triggerChromaticPulse(0.95);
      },
      onSoundCue: (cue) => {
        if (cue === 'reentry') this.audio.playSolarBreach();
        else if (cue === 'retro') this.audio.playSingularityDeploy();
        else if (cue === 'impact') this.audio.playPropExplosion();
        else if (cue === 'hatch') this.audio.playReload(true);
        else if (cue === 'comms') this.audio.playRadioStatic(false);
      },
      onComplete: () => {
        this.postFX.setCinematicExposureAndBloom(1.0, 1.0);
        this.setMode('playing');
      },
    };
  }

  public playDropPodIntro(markSeen = true): void {
    this.extraction.stop();
    this.bossRush.stop();
    this.campaign.stopCampaign();
    this.bespokeBosses.clearBoss();
    this.endings.reset();
    this.sector.loadRainDeckDefault(1);
    this.postFX.setBiomeBloomMultiplier(1.0);
    this.operative.position.set(0, 0, 2.2);
    this.operative.velocity.set(0, 0, 0);
    if (markSeen) {
      this.rpgState.hasSeenIntro = true;
      this.achievements.unlock(this.rpgState, 'FIRST_DROP');
      this.saveManager.saveSlot(this.rpgState);
    }
    this.audio.unlock();
    this.audio.setBiome('orbital_rain');
    this.audio.setRainAmbienceActive(true);
    this.dropPodIntro.start(this.buildDropPodCallbacks(), 0, -2.2);
    this.setMode('intro');
  }

  public skipDropPodIntro(): void {
    this.dropPodIntro.skip(this.buildDropPodCallbacks());
  }

  public startRiftExtraction(startBiome: BiomeId | 'biome_shift' = 'biome_shift'): void {
    this.campaign.stopCampaign();
    this.bossRush.stop();
    this.bespokeBosses.clearBoss();
    this.endings.reset();
    this.lastExtractionResult = null;
    this.lastBossRushResult = null;
    this.runSummary = null;
    this.lastDebrief = null;
    this.lastMissionFailure = null;
    this.showQuickBriefing = false;

    const biome = this.extraction.start(startBiome);
    if (biome === 'orbital_rain') {
      this.sector.loadRainDeckDefault(null);
    } else {
      const mId: MissionId =
        biome === 'cryo_vault'
          ? 2
          : biome === 'bio_hydroponics'
            ? 4
            : biome === 'reactor_core'
              ? 6
              : 8;
      this.sector.loadMissionSector(mId, biome);
    }
    const profile = BIOME_PROFILES[biome];
    this.postFX.setBiomeBloomMultiplier(profile.bloomStrengthMult);
    const shadowsAllowed =
      !this.isSoftwareGl && this.settings.shadowsEnabled && this.settings.shadowMapSize > 0;
    this.operative.setFlashlightMode(profile.flashlightMode, shadowsAllowed);

    this.syncPlayerStatsFromRPG(true);
    this.resetPlayerVitals();
    this.operative.position.set(0, 0, 3.2);
    this.operative.velocity.set(0, 0, 0);
    this.destruction.reset();
    this.vfx.clearAll();
    this.enemyProjectiles.clearAll();
    this.enemies.clearAll();
    this.lootSystem.clearAll();
    this.activeSkills.clearAll();
    this.dummies.setEnabled(false);
    this.combat.resetAllWeapons();
    this.combat.syncRPGStats(this.rpgState, this.effectiveStats);
    this.collectWorldCollidersAndDamageables();
    this.nav.syncObstacles(this.activeColliders);
    this.nav.markObstaclesDirty();
    this.director.startSkirmish();

    this.audio.unlock();
    this.audio.clearSpecialMusic();
    this.audio.setBiome(biome);
    this.audio.setRainAmbienceActive(profile.weatherKind === 'rain');
    this.setMode('playing');
  }

  public extractNow(): void {
    if (!this.extraction.isActive()) return;
    this.lastExtractionResult = this.extraction.resolveExtraction(true, this.rpgState);
    if (this.lastExtractionResult.waveReached >= 10) {
      this.achievements.unlock(this.rpgState, 'DEEP_EXTRACTOR');
    }
    this.achievements.checkStatAchievements(this.rpgState);
    this.saveManager.saveSlot(this.rpgState);
    this.audio.playMissionVictory(this.lastExtractionResult.waveReached >= 10);
    this.setMode('extraction_result');
  }

  public pushExtractionDeeper(): void {
    if (!this.extraction.isActive()) return;
    const next = this.extraction.pushDeeper();
    if (next.newBiome) {
      const mId: MissionId =
        next.newBiome === 'orbital_rain'
          ? 1
          : next.newBiome === 'cryo_vault'
            ? 2
            : next.newBiome === 'bio_hydroponics'
              ? 4
              : next.newBiome === 'reactor_core'
                ? 6
                : 8;
      this.sector.loadMissionSector(mId, next.newBiome);
      const profile = BIOME_PROFILES[next.newBiome];
      this.postFX.setBiomeBloomMultiplier(profile.bloomStrengthMult);
      this.audio.setBiome(next.newBiome);
      this.audio.setRainAmbienceActive(profile.weatherKind === 'rain');
      this.collectWorldCollidersAndDamageables();
      this.nav.syncObstacles(this.activeColliders);
      this.nav.markObstaclesDirty();
    }
    if (next.newMutator) {
      this.pushToast('info', `MUTATOR ACTIVE: ${next.newMutator.replace('_', ' ')}`, 'RISK MULTIPLIER INCREASED', '#ff8a24', 4.0);
    }
    this.director.jumpToWave(next.nextWave);
    this.hudDirty = true;
  }

  public closeExtractionResult(): void {
    this.lastExtractionResult = null;
    this.setMode('title');
  }

  public labJumpToExtractionWave5(): void {
    if (!this.extraction.isActive()) {
      this.startRiftExtraction('biome_shift');
    }
    this.enemies.clearAll();
    this.enemyProjectiles.clearAll();
    this.extraction.addLootToStash({ credits: 1450, scrap: 85, riftCores: 2, xp: 1650 });
    this.extraction.openExtractionDecision(5);
    this.director.holdForDecision(5);
    this.audio.playObjectiveComplete();
    this.hudDirty = true;
  }

  public startApexBossRush(): void {
    this.extraction.stop();
    this.campaign.stopCampaign();
    this.lastExtractionResult = null;
    this.lastBossRushResult = null;
    this.showQuickBriefing = false;
    this.bossTakenHpDamage = false;

    const first = this.bossRush.start(this.rpgState);
    this.launchBossRushStage(first.bossId, first.missionId);
  }

  private launchBossRushStage(bossId: BossId, missionId: MissionId): void {
    const mission = getMissionById(missionId);
    const profile = BIOME_PROFILES[mission.biome];
    this.lastCampaignMissionId = missionId;
    this.bossTakenHpDamage = false;
    this.bespokeBosses.clearBoss();
    this.endings.reset();

    this.syncPlayerStatsFromRPG(true);
    this.resetPlayerVitals();
    this.operative.position.set(0, 0, 5.2);
    this.operative.velocity.set(0, 0, 0);

    this.sector.loadMissionSector(missionId, mission.biome);
    this.postFX.setBiomeBloomMultiplier(profile.bloomStrengthMult);
    const shadowsAllowed =
      !this.isSoftwareGl && this.settings.shadowsEnabled && this.settings.shadowMapSize > 0;
    this.operative.setFlashlightMode(profile.flashlightMode, shadowsAllowed);

    this.destruction.reset();
    this.vfx.clearAll();
    this.enemyProjectiles.clearAll();
    this.enemies.clearAll();
    this.lootSystem.clearAll();
    this.activeSkills.clearAll();
    this.dummies.setEnabled(false);
    this.combat.resetAllWeapons();
    this.combat.syncRPGStats(this.rpgState, this.effectiveStats);
    this.director.enterCampaignMode();

    const bossLevel = this.rpgState.campaignState.ngPlusOverdrive
      ? Math.max(this.rpgState.level, 38)
      : Math.max(this.rpgState.level, 25);
    this.bespokeBosses.spawnStandaloneBoss(bossId, bossLevel, {
      spawnPos: { x: 0, z: -2.4 },
      arenaRadius: this.sector.arenaHalfExtent - 3.0,
    });
    this.collectWorldCollidersAndDamageables();
    this.nav.syncObstacles(this.activeColliders);
    this.nav.markObstaclesDirty();

    this.audio.unlock();
    this.audio.setBiome(mission.biome);
    this.audio.setBossMusic(bossId, 1);
    this.setMode('playing');
  }

  public skipBossRushIntermission(): void {
    if (!this.bossRush.isIntermission()) return;
    const next = this.bossRush.advanceNextStage();
    this.launchBossRushStage(next.bossId, next.missionId);
  }

  public closeBossRushResult(): void {
    this.lastBossRushResult = null;
    this.setMode('title');
  }

  public openArchives(): void {
    if (this.mode !== 'archives') {
      this.modeBeforeArchives = this.mode === 'extraction_result' || this.mode === 'boss_rush_result' ? 'title' : this.mode;
    }
    this.setMode('archives');
  }

  public closeArchives(): void {
    if (this.mode !== 'archives') return;
    this.setMode(this.modeBeforeArchives === 'playing' ? 'playing' : 'title');
  }

  public labUnlockSampleAchievement(): void {
    const unlocked = this.achievements.unlock(this.rpgState, 'SOLAR_LEGEND');
    if (!unlocked) {
      this.achievements.unlock(this.rpgState, 'RAILGUN_PIERCE');
    }
    this.saveManager.saveSlot(this.rpgState);
    this.hudDirty = true;
  }

  public enterPhotoMode(): void {
    if (this.mode === 'photo') return;
    if (this.mode !== 'playing' && this.mode !== 'title') return;
    this.modeBeforePhoto = this.mode;
    this.photoMode.enter(this.isoCamera.camera, this.operative.position);
    this.setMode('photo');
  }

  public exitPhotoMode(): void {
    if (this.mode !== 'photo') return;
    this.photoMode.exit(this.isoCamera.camera);
    this.postFX.setCinematicExposureAndBloom(1.0, 1.0);
    this.setMode(this.modeBeforePhoto);
  }

  public updatePhotoSettings(partial: Partial<PhotoModeSettings>): void {
    this.photoMode.updateSettings(partial);
    this.hudDirty = true;
  }

  public capturePhotoPng(): boolean {
    const ok = this.photoMode.capturePng(this.renderer.domElement, () => {
      this.postFX.render();
    });
    if (ok) {
      this.pushToast('info', 'SCREENSHOT CAPTURED', 'SAVED TO DOWNLOADS AS PNG', '#00e5ff', 2.8);
    }
    return ok;
  }

  public dismissQuickBriefing(): void {
    if (this.showQuickBriefing) {
      this.showQuickBriefing = false;
      this.hudDirty = true;
    }
  }

  public retryCurrentMission(): void {
    this.startCampaignMission(this.lastCampaignMissionId);
  }

  public abortMissionToMap(): void {
    this.campaign.stopCampaign();
    this.enemies.clearAll();
    this.enemyProjectiles.clearAll();
    this.bespokeBosses.clearBoss();
    this.endings.reset();
    this.audio.clearSpecialMusic();
    this.openCampaignMap();
  }

  public skipComms(): void {
    this.narrative.skipCurrent();
    this.hudDirty = true;
  }

  // ── PHASE 6: FINAL PROTOCOL TERMINAL, 3 REAL-TIME 3D ENDINGS, NG+ & LAB BOSS SUITE ──
  private spawnFinalProtocolTerminal(): void {
    this.enemies.clearAll();
    this.enemyProjectiles.clearAll();
    this.endings.spawnProtocolTerminal({ x: 0, z: -2.5 });
    this.narrative.triggerScript('m9_victory', true);
    this.pushToast(
      'legendary',
      'FINAL PROTOCOL TERMINAL ONLINE',
      'APPROACH CENTRAL DAIS & PRESS [E] TO CHOOSE PROTOCOL',
      '#ffd700',
      5.5,
    );
    this.hudDirty = true;
  }

  public openProtocolChoiceModal(): void {
    this.setMode('protocol_choice');
  }

  public closeProtocolChoice(): void {
    if (this.mode === 'protocol_choice') {
      this.setMode('playing');
    }
  }

  public selectEndingProtocol(endingId: EndingId): void {
    const choiceState = buildProtocolChoiceState(this.rpgState);
    if (endingId === 'ghost_exit' && !choiceState.ghostExitUnlocked) return;
    this.audio.unlock();
    this.audio.setEndingMusic(endingId);
    this.bespokeBosses.clearBoss();
    this.enemies.clearAll();
    this.enemyProjectiles.clearAll();
    this.endings.startEndingCutscene(
      endingId,
      this.rpgState,
      this.operative.position,
      this.effectiveStats.powerScore,
      this.rpgState.totalKills,
      this.buildEndingVisualFeedback(),
    );
    this.setMode('ending_cutscene');
  }

  public skipEndingCutscene(): void {
    if (this.mode !== 'ending_cutscene') return;
    this.endings.skipCutscene(this.buildEndingVisualFeedback());
  }

  public closeEpilogueToMap(): void {
    this.lastEpilogue = null;
    this.openCampaignMap();
  }

  public toggleNgPlusOverdrive(): void {
    const unlocked =
      (this.rpgState.campaignState.endingsUnlocked?.length ?? 0) > 0 ||
      Boolean(this.rpgState.campaignState.ngPlusOverdrive);
    if (!unlocked) return;
    this.rpgState.campaignState.ngPlusOverdrive = !this.rpgState.campaignState.ngPlusOverdrive;
    this.saveManager.saveSlot(this.rpgState);
    this.pushToast(
      'info',
      this.rpgState.campaignState.ngPlusOverdrive
        ? 'PROTOCOL OVERDRIVE (NG+) ACTIVE'
        : 'PROTOCOL OVERDRIVE DISABLED',
      this.rpgState.campaignState.ngPlusOverdrive
        ? 'ALL 9 CAMPAIGN MISSIONS SCALED TO LVL 35+ · ELITE DENSITY BOOSTED'
        : 'STANDARD CAMPAIGN MISSION SCALING RESTORED',
      '#ffd700',
      3.8,
    );
    this.pushHudSnapshot();
  }

  public labFightBoss(bossId: BossId): void {
    const missionMap: Record<BossId, MissionId> = {
      warden_07: 3,
      seraph_null: 6,
      helios_prime: 9,
    };
    const mid = missionMap[bossId];
    const mission = getMissionById(mid);
    const profile = BIOME_PROFILES[mission.biome];
    this.lastCampaignMissionId = mid;
    this.campaign.stopCampaign();
    this.bespokeBosses.clearBoss();
    this.endings.reset();
    this.lastDebrief = null;
    this.lastMissionFailure = null;
    this.lastEpilogue = null;
    this.runSummary = null;

    this.syncPlayerStatsFromRPG(true);
    this.resetPlayerVitals();
    this.operative.position.set(0, 0, 5.0);
    this.operative.velocity.set(0, 0, 0);

    this.sector.loadMissionSector(mid, mission.biome);
    this.postFX.setBiomeBloomMultiplier(profile.bloomStrengthMult);
    const shadowsAllowed =
      !this.isSoftwareGl && this.settings.shadowsEnabled && this.settings.shadowMapSize > 0;
    this.operative.setFlashlightMode(profile.flashlightMode, shadowsAllowed);

    this.destruction.reset();
    this.vfx.clearAll();
    this.enemyProjectiles.clearAll();
    this.enemies.clearAll();
    this.lootSystem.clearAll();
    this.activeSkills.clearAll();
    this.dummies.setEnabled(false);
    this.combat.resetAllWeapons();
    this.combat.syncRPGStats(this.rpgState, this.effectiveStats);
    this.director.enterCampaignMode();

    const bossLevel = Math.max(this.rpgState.level, mission.recommendedLevel);
    this.bespokeBosses.spawnStandaloneBoss(bossId, bossLevel, {
      spawnPos: { x: 0, z: -2.4 },
      arenaRadius: this.sector.arenaHalfExtent - 3.0,
    });
    this.collectWorldCollidersAndDamageables();
    this.nav.syncObstacles(this.activeColliders);
    this.nav.markObstaclesDirty();

    this.audio.unlock();
    this.audio.setBiome(mission.biome);
    this.audio.setBossMusic(bossId, 1);
    this.setMode('playing');
  }

  public labForceBossNextPhase(): void {
    if (this.bespokeBosses.forceNextPhase(this.buildBossRuntimeContext())) {
      this.pushHudSnapshot();
    }
  }

  public labForceBossStagger(): void {
    if (this.bespokeBosses.forceInstantStagger()) {
      this.pushHudSnapshot();
    }
  }

  public labSetBossLowHp(): void {
    if (this.bespokeBosses.setBossLowHp()) {
      this.pushHudSnapshot();
    }
  }

  public labOpenProtocolTerminal(): void {
    const mission = getMissionById(9);
    const profile = BIOME_PROFILES[mission.biome];
    this.campaign.stopCampaign();
    this.bespokeBosses.clearBoss();
    this.enemies.clearAll();
    this.enemyProjectiles.clearAll();
    this.sector.loadMissionSector(9, mission.biome);
    this.postFX.setBiomeBloomMultiplier(profile.bloomStrengthMult);
    this.operative.position.set(0, 0, 2.2);
    this.operative.velocity.set(0, 0, 0);
    this.endings.spawnProtocolTerminal({ x: 0, z: -2.5 });
    this.openProtocolChoiceModal();
  }

  // ── PHASE 5 CAMPAIGN DEV TOOLS ([B] LAB DRAWER) ──
  public labUnlockAllMissions(): void {
    this.rpgState.campaignState.unlockedMissions = [1, 2, 3, 4, 5, 6, 7, 8, 9];
    this.saveManager.saveSlot(this.rpgState);
    this.pushToast('info', 'ALL 9 MISSIONS UNLOCKED', 'OPEN ORBITAL WAR-MAP TO DEPLOY', '#00d4ff', 3.0);
    this.pushHudSnapshot();
  }

  public labJumpToMission(missionId: MissionId): void {
    if (!this.rpgState.campaignState.unlockedMissions.includes(missionId)) {
      this.rpgState.campaignState.unlockedMissions.push(missionId);
      this.rpgState.campaignState.unlockedMissions.sort((a, b) => a - b);
      this.saveManager.saveSlot(this.rpgState);
    }
    this.startCampaignMission(missionId);
  }

  public labCompleteCurrentObjective(): void {
    if (!this.campaign.isActive()) return;
    this.campaign.labCompleteCurrentObjective(this.rpgState);
    this.pushHudSnapshot();
  }

  public labUnlockAllLogs(): void {
    this.rpgState.campaignState.collectedLogs = ENCRYPTED_LOGS.map((l) => l.id);
    this.saveManager.saveSlot(this.rpgState);
    this.pushToast('info', 'ALL 6 BLACK-BOX LOGS DECRYPTED', 'GHOST EXIT PROTOCOL READY · CHECK CODEX', '#ff9d00', 3.4);
    this.pushHudSnapshot();
  }

  public deploySkirmish(): void {
    this.extraction.stop();
    this.bossRush.stop();
    this.campaign.stopCampaign();
    this.bespokeBosses.clearBoss();
    this.endings.reset();
    this.sector.loadRainDeckDefault(null);
    this.postFX.setBiomeBloomMultiplier(1.0);
    const shadowsAllowed =
      !this.isSoftwareGl && this.settings.shadowsEnabled && this.settings.shadowMapSize > 0;
    this.operative.setFlashlightMode('standard', shadowsAllowed);

    this.syncPlayerStatsFromRPG(true);
    this.resetPlayerVitals();
    this.destruction.reset();
    this.vfx.clearAll();
    this.enemyProjectiles.clearAll();
    this.enemies.clearAll();
    this.lootSystem.clearAll();
    this.activeSkills.clearAll();
    this.dummies.setEnabled(false);
    this.combat.resetAllWeapons();
    this.combat.syncRPGStats(this.rpgState, this.effectiveStats);
    this.collectWorldCollidersAndDamageables();
    this.nav.syncObstacles(this.activeColliders);
    this.nav.markObstaclesDirty();
    this.director.startSkirmish();
    this.runSummary = null;
    this.lastDebrief = null;
    this.lastMissionFailure = null;
    this.lastEpilogue = null;
    this.showQuickBriefing = false;
    this.setMode('playing');
  }

  public deployRange(): void {
    this.campaign.stopCampaign();
    this.bespokeBosses.clearBoss();
    this.endings.reset();
    this.sector.loadRainDeckDefault(null);
    this.postFX.setBiomeBloomMultiplier(1.0);
    const shadowsAllowed =
      !this.isSoftwareGl && this.settings.shadowsEnabled && this.settings.shadowMapSize > 0;
    this.operative.setFlashlightMode('standard', shadowsAllowed);

    this.syncPlayerStatsFromRPG(true);
    this.resetPlayerVitals();
    this.destruction.reset();
    this.vfx.clearAll();
    this.enemyProjectiles.clearAll();
    this.enemies.clearAll();
    this.lootSystem.clearAll();
    this.activeSkills.clearAll();
    this.dummies.setEnabled(true);
    this.dummies.reset();
    this.combat.resetAllWeapons();
    this.combat.syncRPGStats(this.rpgState, this.effectiveStats);
    this.collectWorldCollidersAndDamageables();
    this.nav.syncObstacles(this.activeColliders);
    this.nav.markObstaclesDirty();
    this.director.enterRangeMode();
    this.runSummary = null;
    this.lastDebrief = null;
    this.lastMissionFailure = null;
    this.setMode('playing');
  }

  public openBastion(): void {
    if (
      this.mode === 'playing' ||
      this.mode === 'campaign_map' ||
      this.mode === 'debrief' ||
      this.mode === 'mission_failed'
    ) {
      this.setMode('bastion');
    }
  }

  public closeBastion(): void {
    if (this.mode === 'bastion') {
      if (this.campaign.isActive() || this.director.getArenaMode() !== 'campaign') {
        this.setMode('playing');
      } else {
        this.setMode('campaign_map');
      }
    }
  }

  public toggleBastion(): void {
    if (this.mode === 'playing') {
      this.setMode('bastion');
    } else if (this.mode === 'bastion') {
      this.closeBastion();
    }
  }

  public setArenaMode(arenaMode: ArenaMode): void {
    if (arenaMode === 'skirmish') {
      this.deploySkirmish();
    } else if (arenaMode === 'range') {
      this.deployRange();
    } else {
      this.openCampaignMap();
    }
  }

  public redeploy(): void {
    if (this.director.getArenaMode() === 'campaign') {
      this.retryCurrentMission();
    } else if (this.director.getArenaMode() === 'range') {
      this.deployRange();
    } else {
      this.deploySkirmish();
    }
  }

  private resetPlayerVitals(): void {
    this.playerStats.hp = this.playerStats.maxHp;
    this.playerStats.shield = this.playerStats.maxShield;
    this.playerStats.thrusterCharges = this.playerStats.maxThrusterCharges;
    this.playerStats.thrusterRechargeProgress = 1;
    this.thrusterCooldownTimer = 0;
    this.shieldRegenDelayTimer = 0;
    this.playerHitGraceTimer = 0;
    this.playerHpHitFlash = 0;
    this.playerShieldHitFlash = 0;
    this.operative.position.set(0, 0, 3.2);
    this.operative.velocity.set(0, 0, 0);
  }

  public selectWeapon(id: WeaponId): void {
    if (this.mode !== 'playing') return;
    this.audio.unlock();
    this.combat.selectWeapon(id, this.operative);
    this.pushHudSnapshot();
  }

  public resetArena(): void {
    if (this.director.getArenaMode() === 'range') {
      this.deployRange();
    } else {
      this.deploySkirmish();
    }
  }

  // Tactical Combat Lab Controls
  public spawnLabEnemy(
    archetypeId: EnemyArchetypeId,
    count: number,
    forceElite: boolean,
    affix: EliteAffixId | 'RANDOM',
  ): void {
    this.audio.unlock();
    this.director.spawnLabEnemy(archetypeId, count, forceElite, affix);
    this.pushHudSnapshot();
  }

  public toggleAiPaused(): void {
    this.director.toggleAiPaused();
    this.pushHudSnapshot();
  }

  public toggleGodMode(): void {
    this.director.toggleGodMode();
    this.pushHudSnapshot();
  }

  public clearEnemies(): void {
    this.enemies.clearAll();
    this.enemyProjectiles.clearAll();
    this.pushHudSnapshot();
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.pushHudSnapshot();
  }

  public getAudioSettings(): AudioSettings {
    return this.audio.getSettings();
  }

  public updateAudioSettings(partial: Partial<AudioSettings>): AudioSettings {
    this.audio.unlock();
    const updated = this.audio.updateSettings(partial);
    this.pushHudSnapshot();
    return updated;
  }

  public playTest3DSweep(): void {
    this.audio.playTest3DSweep();
  }

  public labSetMusicOverride(
    theme: MusicBiomeTheme | null,
    intensity: MusicIntensityState | null,
  ): void {
    this.audio.setLabMusicOverride(theme, intensity);
    this.pushHudSnapshot();
  }

  public labTriggerHorrorStinger(jumpScare = false): void {
    this.audio.triggerHorrorStinger(jumpScare);
  }

  public labTriggerLegendaryChime(): void {
    this.audio.triggerLegendaryChime();
  }

  public labTriggerBulletTimeSweep(): void {
    this.audio.triggerBulletTimeSweep();
  }

  public toggleInfiniteAmmo(): void {
    this.combat.toggleInfiniteAmmo();
    this.pushHudSnapshot();
  }

  public toggleOrdnanceType(): void {
    this.audio.unlock();
    this.combat.toggleOrdnanceType();
    this.pushHudSnapshot();
  }

  // ── PHASE 4: BASTION ARMORY, FORGE, SKILL TREE, SAVES & LAB RPG SUITE ──
  public equipInventoryItem(uid: string): void {
    const idx = this.rpgState.inventory.findIndex((it) => it.uid === uid);
    if (idx < 0) return;
    const item = this.rpgState.inventory[idx];
    if (item.kind === 'weapon') {
      const prev = this.rpgState.equippedWeapons[item.weaponId];
      this.rpgState.equippedWeapons[item.weaponId] = item;
      this.rpgState.inventory.splice(idx, 1, prev);
    } else {
      const prev = this.rpgState.equippedExo[item.slot];
      this.rpgState.equippedExo[item.slot] = item;
      this.rpgState.inventory.splice(idx, 1, prev);
    }
    this.rpgAudioHooks.onForgeUpgrade(1);
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
  }

  public toggleLockItem(uid: string): void {
    for (const wid of WEAPON_ORDER) {
      if (this.rpgState.equippedWeapons[wid].uid === uid) {
        this.rpgState.equippedWeapons[wid].locked = !this.rpgState.equippedWeapons[wid].locked;
        this.saveManager.saveSlot(this.rpgState);
        this.pushHudSnapshot();
        return;
      }
    }
    for (const exo of Object.values(this.rpgState.equippedExo)) {
      if (exo.uid === uid) {
        exo.locked = !exo.locked;
        this.saveManager.saveSlot(this.rpgState);
        this.pushHudSnapshot();
        return;
      }
    }
    const inv = this.rpgState.inventory.find((i) => i.uid === uid);
    if (inv) {
      inv.locked = !inv.locked;
      this.saveManager.saveSlot(this.rpgState);
      this.pushHudSnapshot();
    }
  }

  public scrapInventoryItem(uid: string): void {
    const idx = this.rpgState.inventory.findIndex((it) => it.uid === uid);
    if (idx < 0) return;
    const item = this.rpgState.inventory[idx];
    if (item.locked || item.rarity === 'overlord') return;
    const meta = RARITY_META[item.rarity];
    this.rpgState.currencies.credits += meta.scrapCredits;
    this.rpgState.currencies.scrap += meta.scrapAlloy;
    this.rpgState.currencies.riftCores += meta.scrapCores;
    this.rpgState.inventory.splice(idx, 1);
    this.rpgAudioHooks.onScrap();
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
  }

  public scrapModFromStash(modUid: string): void {
    const idx = this.rpgState.modStash.findIndex((m) => m.uid === modUid);
    if (idx < 0) return;
    const mod = this.rpgState.modStash[idx];
    if (mod.locked) return;
    const meta = RARITY_META[mod.rarity];
    this.rpgState.currencies.credits += Math.round(meta.scrapCredits * 0.7);
    this.rpgState.currencies.scrap += Math.max(2, Math.round(meta.scrapAlloy * 0.7));
    this.rpgState.modStash.splice(idx, 1);
    this.rpgAudioHooks.onScrap();
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
  }

  private findItemByUid(uid: string): InventoryGearItem | null {
    for (const wid of WEAPON_ORDER) {
      if (this.rpgState.equippedWeapons[wid].uid === uid) return this.rpgState.equippedWeapons[wid];
    }
    for (const exo of Object.values(this.rpgState.equippedExo)) {
      if (exo.uid === uid) return exo;
    }
    return this.rpgState.inventory.find((it) => it.uid === uid) ?? null;
  }

  public upgradeItem(uid: string): boolean {
    const item = this.findItemByUid(uid);
    if (!item || item.upgradeRank >= MAX_UPGRADE_RANK) return false;
    const cost = getUpgradeCost(item.upgradeRank, item.level, item.rarity);
    if (
      this.rpgState.currencies.credits < cost.credits ||
      this.rpgState.currencies.scrap < cost.scrap ||
      this.rpgState.currencies.riftCores < cost.riftCores
    ) {
      return false;
    }
    this.rpgState.currencies.credits -= cost.credits;
    this.rpgState.currencies.scrap -= cost.scrap;
    this.rpgState.currencies.riftCores -= cost.riftCores;
    item.upgradeRank += 1;
    item.powerRating =
      item.kind === 'weapon' ? computeWeaponPowerRating(item) : computeExoPowerRating(item);
    if (item.upgradeRank >= 5) {
      this.achievements.unlock(this.rpgState, 'FORGE_MASTER');
    }
    this.rpgAudioHooks.onForgeUpgrade(item.upgradeRank);
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
    return true;
  }

  public reforgeItem(uid: string): boolean {
    const item = this.findItemByUid(uid);
    if (!item) return false;
    const cost = getReforgeCost(item.level, item.rarity);
    if (
      this.rpgState.currencies.credits < cost.credits ||
      this.rpgState.currencies.scrap < cost.scrap ||
      this.rpgState.currencies.riftCores < cost.riftCores
    ) {
      return false;
    }
    this.rpgState.currencies.credits -= cost.credits;
    this.rpgState.currencies.scrap -= cost.scrap;
    this.rpgState.currencies.riftCores -= cost.riftCores;
    const reforged = reforgeItemAffixes(item);
    item.affixes = reforged.affixes;
    this.rpgAudioHooks.onForgeUpgrade(1);
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
    return true;
  }

  public installWeaponMod(weaponId: WeaponId, modUid: string): boolean {
    const idx = this.rpgState.modStash.findIndex((m) => m.uid === modUid);
    if (idx < 0) return false;
    const mod = this.rpgState.modStash[idx];
    const weapon = this.rpgState.equippedWeapons[weaponId];
    const prevMod = weapon.mods[mod.category];
    weapon.mods[mod.category] = mod;
    this.rpgState.modStash.splice(idx, 1);
    if (prevMod) {
      this.rpgState.modStash.unshift(prevMod);
    }
    weapon.powerRating = computeWeaponPowerRating(weapon);
    this.rpgAudioHooks.onForgeUpgrade(1);
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
    return true;
  }

  public removeWeaponMod(weaponId: WeaponId, category: ModSlotCategory): void {
    const weapon = this.rpgState.equippedWeapons[weaponId];
    const mod = weapon.mods[category];
    if (!mod) return;
    weapon.mods[category] = null;
    this.rpgState.modStash.unshift(mod);
    weapon.powerRating = computeWeaponPowerRating(weapon);
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
  }

  public unlockSkill(nodeId: SkillNodeId): boolean {
    const check = canUnlockSkillNode(nodeId, this.rpgState.skillRanks, this.rpgState.skillPoints);
    if (!check.ok) return false;
    this.rpgState.skillRanks[nodeId] = (this.rpgState.skillRanks[nodeId] ?? 0) + 1;
    this.rpgState.skillPoints -= 1;
    this.achievements.checkStatAchievements(this.rpgState);
    this.rpgAudioHooks.onSkillUnlock(nodeId);
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
    return true;
  }

  public respecSkills(): boolean {
    const spent = getTotalPointsSpent(this.rpgState.skillRanks);
    if (spent <= 0) return false;
    if (this.rpgState.currencies.credits < RESPEC_CREDIT_COST) return false;
    this.rpgState.currencies.credits -= RESPEC_CREDIT_COST;
    this.rpgState.skillRanks = {};
    this.rpgState.skillPoints += spent;
    this.rpgAudioHooks.onSkillUnlock('V1');
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
    return true;
  }

  public setDifficulty(tier: DifficultyTier): void {
    this.rpgState.difficulty = tier;
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
  }

  public setLootFilter(filter: LootFilterConfig): void {
    this.rpgState.lootFilter = { ...filter };
    this.saveManager.saveSlot(this.rpgState);
    this.pushHudSnapshot();
  }

  public saveNow(): void {
    this.saveManager.saveSlot(this.rpgState);
    this.pushToast('save', 'PROFILE SAVED', `SLOT ${this.saveManager.getActiveSlotIndex() + 1} SYNCHRONIZED`, '#10b981', 2.4);
    this.pushHudSnapshot();
  }

  public switchSaveSlot(slotIndex: number): void {
    this.saveManager.saveSlot(this.rpgState);
    this.saveManager.setActiveSlotIndex(slotIndex);
    const loaded = this.saveManager.loadSlot(slotIndex);
    this.rpgState = loaded.rpg;
    this.syncPlayerStatsFromRPG(true);
    this.pushToast('save', `SLOT ${slotIndex + 1} LOADED`, `OPERATIVE LVL ${this.rpgState.level}`, '#00d4ff', 2.6);
    this.pushHudSnapshot();
  }

  public exportSaveJson(): string {
    return this.saveManager.serialize(this.rpgState);
  }

  public importSaveJson(json: string): { ok: boolean; error?: string } {
    const res = this.saveManager.deserialize(json);
    if (!res.ok) return { ok: false, error: res.error };
    this.rpgState = res.payload.rpg;
    this.saveManager.saveSlot(this.rpgState);
    this.syncPlayerStatsFromRPG(true);
    this.pushToast('save', 'SAVE IMPORTED', `OPERATIVE LVL ${this.rpgState.level} RESTORED`, '#10b981', 3.0);
    this.pushHudSnapshot();
    return { ok: true };
  }

  // ── [B] LAB RPG TEST SUITE ──
  public labGrantLevel(): void {
    if (this.rpgState.level >= MAX_PLAYER_LEVEL) return;
    this.grantXp(Math.max(10, this.rpgState.xpToNext - this.rpgState.xp));
    this.pushHudSnapshot();
  }

  public labGrantSkillPoints(count = 5): void {
    this.rpgState.skillPoints += count;
    this.rpgState.totalSkillPointsEarned += count;
    this.saveManager.saveSlot(this.rpgState);
    this.pushToast('info', `+${count} SKILL POINTS`, 'OPEN [TAB] BASTION SKILL TREE', '#00d4ff', 2.8);
    this.pushHudSnapshot();
  }

  public labGrantResources(): void {
    this.rpgState.currencies.credits += 2500;
    this.rpgState.currencies.scrap += 120;
    this.rpgState.currencies.riftCores += 10;
    this.syncPlayerStatsFromRPG(false);
    this.saveManager.saveSlot(this.rpgState);
    this.pushToast('info', 'RESOURCES GRANTED', '+2,500 CR · +120 SCRAP · +10 CORES', '#ff9d00', 2.6);
    this.pushHudSnapshot();
  }

  public labDropLegendary(): void {
    const wid = WEAPON_ORDER[Math.floor(Math.random() * WEAPON_ORDER.length)];
    const item = generateWeaponInstance(wid, this.rpgState.level, 'legendary');
    const fx = this.operative.position.x + 2.1;
    const fz = this.operative.position.z - 1.35;
    this.lootSystem.spawnGearDrop(item, fx, fz, true);
    this.pushHudSnapshot();
  }

  public labDropModCrate(): void {
    const mod = generateWeaponModInstance(this.rpgState.level, 'epic');
    const fx = this.operative.position.x - 2.1;
    const fz = this.operative.position.z - 1.35;
    this.lootSystem.spawnModDrop(mod, fx, fz, true);
    this.pushHudSnapshot();
  }

  public labResetSave(): void {
    this.saveManager.deleteSlot();
    this.rpgState = createStarterRPGState();
    this.saveManager.saveSlot(this.rpgState);
    this.lootSystem.clearAll();
    this.activeSkills.clearAll();
    this.syncPlayerStatsFromRPG(true);
    this.pushToast('info', 'SAVE SLOT RESET', 'OPERATIVE RESET TO LVL 01', '#ff6a00', 3.0);
    this.pushHudSnapshot();
  }

  public deployAutoTurret(): boolean {
    if (this.mode !== 'playing') return false;
    this.audio.unlock();
    const ok = this.activeSkills.tryDeployTurret(
      this.operative.position,
      this.operative.aimYaw,
      this.effectiveStats,
    );
    if (ok) this.hudDirty = true;
    return ok;
  }

  public pickupNearestLoot(): boolean {
    if (this.mode !== 'playing') return false;
    return this.lootSystem.tryPickupNearestItem(
      this.rpgState.lootFilter,
      this.getLootPickupCallbacks(),
      this.operative.position,
    );
  }

  private getLootPickupCallbacks() {
    return {
      onCollectXP: (amount: number) => {
        this.grantXp(amount);
      },
      onCollectCurrency: (kind: 'credits' | 'scrap' | 'rift_core', amount: number) => {
        if (this.extraction.isActive()) {
          this.extraction.addLootToStash({
            credits: kind === 'credits' ? amount : undefined,
            scrap: kind === 'scrap' ? amount : undefined,
            riftCores: kind === 'rift_core' ? amount : undefined,
          });
        }
        if (kind === 'credits') this.rpgState.currencies.credits += amount;
        else if (kind === 'scrap') this.rpgState.currencies.scrap += amount;
        else this.rpgState.currencies.riftCores += amount;
        this.playerStats.credits = this.rpgState.currencies.credits;
        this.scheduleAutoSave();
        this.hudDirty = true;
      },
      onCollectGear: (item: InventoryGearItem, autoScrapped: boolean) => {
        const meta = RARITY_META[item.rarity];
        if (item.rarity === 'legendary' || item.rarity === 'overlord') {
          this.achievements.unlock(this.rpgState, 'SOLAR_LEGEND');
        }
        if (this.extraction.isActive() && !autoScrapped) {
          this.extraction.addLootToStash({ item });
        }
        if (autoScrapped) {
          this.rpgState.currencies.credits += meta.scrapCredits;
          this.rpgState.currencies.scrap += meta.scrapAlloy;
          this.rpgState.currencies.riftCores += meta.scrapCores;
          this.vfx.emitDamageNumber({
            worldX: this.operative.position.x,
            worldY: 2.2,
            worldZ: this.operative.position.z,
            text: `AUTO-SCRAP`,
            subText: `+${meta.scrapCredits} CR`,
            style: 'kinetic',
            isBold: false,
          });
        } else {
          this.rpgState.inventory.unshift(item);
          if (item.rarity === 'legendary' || item.rarity === 'overlord') {
            this.pushToast(
              'legendary',
              item.rarity === 'overlord' ? 'OVERLORD PROTOTYPE ACQUIRED' : 'LEGENDARY ACQUIRED',
              `${item.name.toUpperCase()} · PR ${item.powerRating}`,
              item.rarity === 'overlord' ? '#ffd700' : '#ff9d00',
              4.6,
            );
          } else {
            this.vfx.emitDamageNumber({
              worldX: this.operative.position.x,
              worldY: 2.3,
              worldZ: this.operative.position.z,
              text: item.name.toUpperCase(),
              subText: `${meta.label} · [TAB]`,
              style: item.rarity === 'epic' ? 'singularity' : 'overcharge',
              isBold: true,
            });
          }
        }
        this.syncPlayerStatsFromRPG(false);
        this.saveManager.saveSlot(this.rpgState);
        this.hudDirty = true;
      },
      onCollectMod: (mod: WeaponModInstance, autoScrapped: boolean) => {
        const meta = RARITY_META[mod.rarity];
        if (autoScrapped) {
          this.rpgState.currencies.credits += Math.round(meta.scrapCredits * 0.7);
          this.rpgState.currencies.scrap += Math.max(2, Math.round(meta.scrapAlloy * 0.7));
        } else {
          this.rpgState.modStash.unshift(mod);
          this.vfx.emitDamageNumber({
            worldX: this.operative.position.x,
            worldY: 2.3,
            worldZ: this.operative.position.z,
            text: mod.name.toUpperCase(),
            subText: `${mod.category.toUpperCase()} MOD`,
            style: 'overcharge',
            isBold: true,
          });
        }
        this.saveManager.saveSlot(this.rpgState);
        this.hudDirty = true;
      },
    };
  }

  public applyGraphicsSettings(next: GraphicsSettings): void {
    this.settings = { ...next };

    const deviceDpr = window.devicePixelRatio || 1;
    this.effectiveDpr = this.isSoftwareGl
      ? 1.0
      : Math.max(0.6, Math.min(deviceDpr, this.settings.pixelRatioCap) * this.settings.resolutionScale);

    this.renderer.setPixelRatio(this.effectiveDpr);
    this.renderer.setSize(this.containerWidth, this.containerHeight, false);

    const shadowsAllowed = !this.isSoftwareGl && this.settings.shadowsEnabled && this.settings.shadowMapSize > 0;
    this.renderer.shadowMap.enabled = shadowsAllowed;
    const targetShadowType = this.settings.shadowSoft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    if (this.renderer.shadowMap.type !== targetShadowType) {
      this.renderer.shadowMap.type = targetShadowType;
    }

    this.sector.applyGraphicsSettings(this.settings, this.isSoftwareGl);
    const activeProfile = BIOME_PROFILES[this.sector.getActiveBiome()];
    this.operative.setFlashlightMode(activeProfile.flashlightMode, shadowsAllowed);
    this.vfx.applyGraphicsSettings(this.settings);
    this.isoCamera.setShakeEnabled(this.settings.cameraShakeEnabled);
    this.postFX.applySettings(this.settings, this.containerWidth, this.containerHeight, this.effectiveDpr);
    this.pushHudSnapshot();
  }

  public switchPreset(preset: GraphicsSettings['preset']): void {
    const next = createSettingsForPreset(preset, {
      cameraShakeEnabled: this.settings.cameraShakeEnabled,
    });
    this.applyGraphicsSettings(next);
  }

  private handleResize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (w === this.containerWidth && h === this.containerHeight) return;

    this.containerWidth = w;
    this.containerHeight = h;
    this.isoCamera.setAspect(w / h);
    this.renderer.setSize(w, h, false);
    this.postFX.resize(w, h, this.effectiveDpr);
  }

  private clearInputs(): void {
    this.keysPressed.clear();
    this.input.fireHeld = false;
    this.input.fireJustPressed = false;
    this.input.fireJustReleased = false;
    this.input.meleeQueued = false;
    this.input.dashQueued = false;
    this.input.reloadQueued = false;
    this.input.grenadeHeld = false;
    this.input.grenadeJustReleased = false;
    this.input.grenadeSwapQueued = false;
    this.input.weaponSelectQueued = null;
    this.input.weaponCycleDir = 0;
    this.input.prevWeaponQueued = false;
    this.input.cameraRotateDir = 0;
  }

  private readonly onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;

    if (code === 'F3') {
      e.preventDefault();
      this.callbacks.onToggleProfiler();
      return;
    }

    if (code === 'Tab') {
      if (this.mode === 'playing' || this.mode === 'bastion') {
        e.preventDefault();
        this.toggleBastion();
        return;
      }
    }

    // Drop-Pod Cold Open skip
    if (this.mode === 'intro' && (code === 'Space' || code === 'Escape' || code === 'Enter')) {
      e.preventDefault();
      this.skipDropPodIntro();
      return;
    }

    // Photo Showcase Mode controls
    if (this.mode === 'photo') {
      if (code === 'KeyP' || code === 'Escape') {
        e.preventDefault();
        this.exitPhotoMode();
        return;
      }
      if (code === 'KeyH') {
        e.preventDefault();
        this.updatePhotoSettings({ hideUi: !this.photoMode.getSettings().hideUi });
        return;
      }
      this.keysPressed.add(code);
      return;
    }

    // Archives modal close
    if (this.mode === 'archives' && code === 'Escape') {
      e.preventDefault();
      this.closeArchives();
      return;
    }

    // [P] opens Photo Mode from playing or title
    if (code === 'KeyP' && (this.mode === 'playing' || this.mode === 'title')) {
      e.preventDefault();
      this.enterPhotoMode();
      return;
    }

    if (code === 'Escape') {
      if (this.mode === 'protocol_choice') {
        e.preventDefault();
        this.closeProtocolChoice();
        return;
      }
      if (this.mode === 'campaign_map') {
        e.preventDefault();
        this.closeCampaignMap();
        return;
      }
      if (this.mode === 'bastion') {
        e.preventDefault();
        this.closeBastion();
        return;
      }
      if (this.mode === 'playing') {
        e.preventDefault();
        this.setMode('paused');
        return;
      }
      if (this.mode === 'paused') {
        e.preventDefault();
        this.setMode('playing');
        return;
      }
    }

    if (this.mode === 'ending_cutscene' && (code === 'Space' || code === 'Enter' || code === 'Escape')) {
      e.preventDefault();
      this.skipEndingCutscene();
      return;
    }

    if (this.mode === 'title' && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      this.openCampaignMap();
      return;
    }

    if (this.mode === 'gameover' && code === 'Enter') {
      e.preventDefault();
      this.redeploy();
      return;
    }

    if (this.mode !== 'playing') return;

    // Boss Rush Intermission immediate ready
    if (this.bossRush.isIntermission() && code === 'Space') {
      e.preventDefault();
      this.skipBossRushIntermission();
      return;
    }

    // Dismiss Quick Tactical Briefing strip on first player action
    if (
      this.showQuickBriefing &&
      ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft'].includes(code)
    ) {
      this.dismissQuickBriefing();
    }

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)) {
      e.preventDefault();
    }

    const wasDown = this.keysPressed.has(code);
    this.keysPressed.add(code);

    if (!wasDown) {
      if (code === 'Digit1') this.input.weaponSelectQueued = 'carbine';
      else if (code === 'Digit2') this.input.weaponSelectQueued = 'shotgun';
      else if (code === 'Digit3') this.input.weaponSelectQueued = 'railgun';
      else if (code === 'Digit4') this.input.weaponSelectQueued = 'arc_smg';
      else if (code === 'Digit5') this.input.weaponSelectQueued = 'plasma_blade';
      else if (code === 'Digit6') this.input.weaponSelectQueued = 'micro_pod';
      else if (code === 'KeyQ') this.input.prevWeaponQueued = true;
      else if (code === 'KeyB') this.callbacks.onToggleLabDrawer();
      else if (code === 'KeyE') {
        this.handleContextInteract();
      } else if (code === 'KeyC') {
        this.deployAutoTurret();
      } else if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        this.input.dashQueued = true;
      } else if (code === 'KeyF' || code === 'KeyV') {
        this.input.meleeQueued = true;
      } else if (code === 'KeyR') {
        this.input.reloadQueued = true;
      } else if (code === 'KeyG') {
        this.input.grenadeHeld = true;
      } else if (code === 'KeyT') {
        this.input.grenadeSwapQueued = true;
      } else if (code === 'KeyZ' || code === 'BracketLeft') {
        this.input.cameraRotateDir = -1;
      } else if (code === 'KeyX') {
        if (this.narrative.isActive()) {
          this.skipComms();
        } else {
          this.input.cameraRotateDir = 1;
        }
      } else if (code === 'BracketRight') {
        this.input.cameraRotateDir = 1;
      } else if (code === 'KeyM') {
        this.toggleMute();
      }
    }
  };

  private handleContextInteract(): void {
    if (this.endings.isPlayerNearTerminal(this.operative.position)) {
      this.openProtocolChoiceModal();
      return;
    }
    const res = this.objectives.tryContextInteract(this.operative.position, this.activeDamageables);
    if (res) {
      if (res.kind === 'blackbox') {
        this.campaign.recordBlackBoxCollected(res.logId, res.logCode, this.rpgState);
        this.pushToast(
          'info',
          `${res.logCode} DECRYPTED`,
          'BLACK-BOX LOG STORED IN WAR-MAP CODEX',
          '#ff9d00',
          4.0,
        );
      } else if (res.kind === 'vent') {
        this.isoCamera.addTrauma(0.5);
        this.postFX.triggerChromaticPulse(0.7);
      }
      this.hudDirty = true;
      return;
    }
    this.pickupNearestLoot();
  }

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
    if (e.code === 'KeyG' && this.input.grenadeHeld) {
      this.input.grenadeHeld = false;
      this.input.grenadeJustReleased = true;
    }
  };

  private readonly onWheel = (e: WheelEvent) => {
    if (this.mode === 'photo') {
      e.preventDefault();
      this.photoMode.onWheel(e.deltaY);
      return;
    }
    if (this.mode !== 'playing') return;
    if (Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    this.input.weaponCycleDir = e.deltaY > 0 ? 1 : -1;
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (this.mode === 'photo') {
      this.photoMode.onPointerMove(e.clientX, e.clientY);
      return;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    this.input.aimScreenX = e.clientX;
    this.input.aimScreenY = e.clientY;
    this.input.aimNdcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.input.aimNdcY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  };

  private readonly onPointerDown = (e: PointerEvent) => {
    if (this.mode === 'photo') {
      if (e.target === this.renderer.domElement) {
        this.photoMode.onPointerDown(e.button, e.clientX, e.clientY);
      }
      return;
    }
    if (this.mode !== 'playing') return;
    if (e.target !== this.renderer.domElement) return;

    this.dismissQuickBriefing();
    this.audio.unlock();
    this.onPointerMove(e);

    if (e.button === 0) {
      this.input.fireHeld = true;
      this.input.fireJustPressed = true;
    } else if (e.button === 2) {
      e.preventDefault();
      this.input.meleeQueued = true;
    }
  };

  private readonly onPointerUp = (e: PointerEvent) => {
    if (this.mode === 'photo') {
      this.photoMode.onPointerUp(e.button);
      return;
    }
    if (e.button === 0 && this.input.fireHeld) {
      this.input.fireHeld = false;
      this.input.fireJustReleased = true;
    }
  };

  private readonly onContextMenu = (e: MouseEvent) => {
    if (this.mode === 'playing' || this.mode === 'photo') {
      e.preventDefault();
    }
  };

  private readonly onWindowBlur = () => {
    this.clearInputs();
  };

  private readonly onVisibilityChange = () => {
    if (document.hidden) {
      this.clearInputs();
    }
  };

  private readonly onWebGLContextLost = (e: Event) => {
    e.preventDefault();
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onWebGLContextLost);
  }

  private unbindEvents(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onWebGLContextLost);
  }

  private sampleMovementInput(): void {
    let rawX = 0;
    let rawZ = 0;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) rawZ -= 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) rawZ += 1;
    if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) rawX -= 1;
    if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) rawX += 1;

    const len = Math.hypot(rawX, rawZ);
    if (len > 0.01) {
      rawX /= len;
      rawZ /= len;
    }

    const camYaw = this.isoCamera.getCurrentYaw();
    _camForward.set(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    _camRight.set(Math.cos(camYaw), 0, -Math.sin(camYaw));

    this.input.moveX = _camRight.x * rawX - _camForward.x * rawZ;
    this.input.moveZ = _camRight.z * rawX - _camForward.z * rawZ;
  }

  private collectWorldCollidersAndDamageables(): void {
    this.sector.getActiveColliders(this.activeColliders);
    this.objectives.getActiveColliders(this.activeColliders);
    this.destruction.getActiveColliders(this.activeColliders);
    this.dummies.getActiveColliders(this.activeColliders);

    this.activeDamageables.length = 0;
    const bossTargets = this.bespokeBosses.getDamageables();
    for (let i = 0; i < bossTargets.length; i++) {
      this.activeDamageables.push(bossTargets[i]);
    }
    this.enemies.getDamageables(this.activeDamageables);
    this.objectives.getDamageables(this.activeDamageables);
    this.dummies.getDamageables(this.activeDamageables);
    this.destruction.getDamageables(this.activeDamageables);
  }

  private buildBossRuntimeContext(): BossRuntimeContext {
    return {
      playerPos: this.operative.position,
      playerDashInvulnerable: this.operative.isInvulnerable,
      playerVelocity: this.operative.velocity,
      arenaRadius: this.sector.arenaHalfExtent - 2.5,
      damagePlayer: (amount, sourceX, sourceZ, knockback) => {
        this.applyPlayerHit({ amount, sourceX, sourceZ, knockback });
      },
      applyPlayerPull: (pullX, pullZ) => {
        this.operative.velocity.x += pullX * FIXED_STEP * 3.0;
        this.operative.velocity.z += pullZ * FIXED_STEP * 3.0;
      },
      triggerPerfectEvadeAtPlayer: () => {
        this.triggerPerfectEvade(this.operative.position.x, 1.3, this.operative.position.z);
      },
      spawnLinearProjectile: (type, sourceId, x, y, z, dirX, dirZ, speed, damage, parryable) => {
        this.enemyProjectiles.spawnLinearProjectile(
          type,
          sourceId,
          x,
          y,
          z,
          dirX,
          dirZ,
          speed,
          damage,
          parryable,
        );
      },
      spawnAddEnemy: (req) => this.enemies.queueSpawnWithId(req),
      spawnGroundHazard: (kind, x, z, radius, durationSec) => {
        if (kind === 'burn') {
          this.vfx.spawnFirePatch(x, z, radius, durationSec);
        } else {
          this.vfx.spawnCryoPatch(x, z, radius, durationSec);
        }
      },
      triggerComms: (scriptId) => this.narrative.triggerScript(scriptId),
      onCameraShake: (trauma) => this.isoCamera.addTrauma(trauma),
      onHitStop: (sec) => this.hitStop.trigger(sec),
      onChromaticPulse: (strength) => this.postFX.triggerChromaticPulse(strength),
      emitCallout: (x, y, z, text, style, subText) => {
        this.vfx.emitDamageNumber({
          worldX: x,
          worldY: y,
          worldZ: z,
          text,
          subText,
          style,
          isBold: true,
        });
      },
      checkSolidObstacleRay: (ox, oz, dx, dz, maxDist) => {
        let closest = maxDist;
        for (let i = 0; i < this.activeColliders.length; i++) {
          const b = this.activeColliders[i];
          if (b.isDummy || b.isHazard) continue;
          // Ray-AABB 2D slab check
          let tmin = 0;
          let tmax = closest;
          if (Math.abs(dx) < 1e-6) {
            if (ox < b.minX || ox > b.maxX) continue;
          } else {
            let t1 = (b.minX - ox) / dx;
            let t2 = (b.maxX - ox) / dx;
            if (t1 > t2) {
              const tmp = t1;
              t1 = t2;
              t2 = tmp;
            }
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
            if (tmin > tmax) continue;
          }
          if (Math.abs(dz) < 1e-6) {
            if (oz < b.minZ || oz > b.maxZ) continue;
          } else {
            let t1 = (b.minZ - oz) / dz;
            let t2 = (b.maxZ - oz) / dz;
            if (t1 > t2) {
              const tmp = t1;
              t1 = t2;
              t2 = tmp;
            }
            tmin = Math.max(tmin, t1);
            tmax = Math.min(tmax, t2);
            if (tmin > tmax) continue;
          }
          if (tmin >= 0.4 && tmin < closest) closest = tmin;
        }
        return closest;
      },
      smashDestructiblesInRadius: (x, z, radius) => {
        for (let i = 0; i < this.activeDamageables.length; i++) {
          const d = this.activeDamageables[i];
          if (!d.isAlive() || (d.kind !== 'cover' && d.kind !== 'hazard')) continue;
          if (Math.hypot(d.position.x - x, d.position.z - z) <= radius + d.radius) {
            d.applyDamage({
              amount: 9999,
              damageType: 'explosive',
              sourceWeapon: 'micro_pod',
              origin: new THREE.Vector3(x, 1, z),
              hitPoint: d.position.clone(),
              direction: new THREE.Vector3(0, 1, 0),
              isOvercharged: false,
            });
          }
        }
      },
      setArenaLightMood: (_tintHex, bloomBoost) => {
        this.postFX.setBiomeBloomMultiplier(bloomBoost);
      },
    };
  }

  private buildEndingVisualFeedback(): EndingVisualFeedback {
    return {
      setCameraPose: (pos, target) => this.isoCamera.setDirectCinematicPose(pos, target),
      setPostFXCinematic: (bloomMult, exposure) =>
        this.postFX.setCinematicExposureAndBloom(bloomMult, exposure),
      setArenaLightMood: (_tintHex, bloomBoost) => this.postFX.setBiomeBloomMultiplier(bloomBoost),
      setPlayerAscensionHalo: (visible, elapsedTime) =>
        this.operative.setAscensionHaloVisible(visible, elapsedTime),
      spawnExplosion: (pos, radius, colorHex) => this.vfx.spawnExplosion(pos, radius, colorHex),
      onCameraShake: (trauma) => this.isoCamera.addTrauma(trauma),
      onChromaticPulse: (strength) => this.postFX.triggerChromaticPulse(strength),
      onCutsceneComplete: (epilogue) => {
        this.lastEpilogue = epilogue;
        this.syncPlayerStatsFromRPG(false);
        this.saveManager.saveSlot(this.rpgState);
        this.setMode('epilogue');
      },
    };
  }

  private stepSimulation(dt: number, nowMs: number): void {
    this.collectWorldCollidersAndDamageables();

    // Decay hit flashes & grace timers
    if (this.playerHitGraceTimer > 0) this.playerHitGraceTimer = Math.max(0, this.playerHitGraceTimer - dt);
    if (this.lastEvadeCooldown > 0) this.lastEvadeCooldown = Math.max(0, this.lastEvadeCooldown - dt);
    if (this.playerHpHitFlash > 0) this.playerHpHitFlash = Math.max(0, this.playerHpHitFlash - dt * 2.4);
    if (this.playerShieldHitFlash > 0) this.playerShieldHitFlash = Math.max(0, this.playerShieldHitFlash - dt * 2.8);

    if (this.mode === 'playing') {
      // Aegis Shield regeneration after 3.5s out of combat hit
      if (this.shieldRegenDelayTimer > 0) {
        this.shieldRegenDelayTimer = Math.max(0, this.shieldRegenDelayTimer - dt);
      } else if (this.playerStats.shield < this.playerStats.maxShield) {
        this.playerStats.shield = Math.min(this.playerStats.maxShield, this.playerStats.shield + 18 * dt);
      }

      this.sampleMovementInput();

      // Weapon switching (1-6, Mouse Wheel, Q previous)
      if (this.input.weaponSelectQueued) {
        this.combat.selectWeapon(this.input.weaponSelectQueued, this.operative);
        this.input.weaponSelectQueued = null;
      }
      if (this.input.weaponCycleDir !== 0) {
        this.combat.cycleWeapon(this.input.weaponCycleDir as -1 | 1, this.operative);
        this.input.weaponCycleDir = 0;
      }
      if (this.input.prevWeaponQueued) {
        this.combat.swapPreviousWeapon(this.operative);
        this.input.prevWeaponQueued = false;
      }

      // Camera angle snap
      if (this.input.cameraRotateDir !== 0) {
        this.isoCamera.rotateStep(this.input.cameraRotateDir as -1 | 1);
        this.input.cameraRotateDir = 0;
      }

      // Recharge Jet-Dash thruster pips (scaled by S1 Thruster Overdrive & Exo Haste)
      const dashRechargeDur = this.thrusterRechargeDuration * this.effectiveStats.dashCooldownMult;
      if (this.playerStats.thrusterCharges < this.playerStats.maxThrusterCharges) {
        this.thrusterCooldownTimer += dt;
        this.playerStats.thrusterRechargeProgress = Math.min(
          1,
          this.thrusterCooldownTimer / dashRechargeDur,
        );
        if (this.thrusterCooldownTimer >= dashRechargeDur) {
          this.thrusterCooldownTimer = 0;
          this.playerStats.thrusterCharges += 1;
          this.playerStats.thrusterRechargeProgress =
            this.playerStats.thrusterCharges >= this.playerStats.maxThrusterCharges ? 1 : 0;
        }
      } else {
        this.playerStats.thrusterRechargeProgress = 1;
      }

      // Trigger Tactical Jet-Dash (+ S3 Afterimage Wake decoy charge)
      if (this.input.dashQueued) {
        this.input.dashQueued = false;
        if (!this.operative.isDashing() && this.playerStats.thrusterCharges > 0) {
          this.activeSkills.triggerAfterimageDecoy(
            this.operative.position.x,
            this.operative.position.z,
            this.operative.aimYaw,
            this.effectiveStats,
          );
          this.playerStats.thrusterCharges -= 1;
          if (
            this.playerStats.thrusterCharges < this.playerStats.maxThrusterCharges &&
            this.thrusterCooldownTimer === 0
          ) {
            this.playerStats.thrusterRechargeProgress = 0;
          }
          this.operative.startDash(this.input.moveX, this.input.moveZ);
          this.audio.playJetDash();
          this.isoCamera.addTrauma(0.28);
          this.postFX.triggerChromaticPulse(0.68);
        }
      }

      // Trigger Reload / Active Reload check (R)
      if (this.input.reloadQueued) {
        this.input.reloadQueued = false;
        this.combat.handleReloadPress(this.operative);
      }

      // Swap Tactical Grenade Type (T)
      if (this.input.grenadeSwapQueued) {
        this.input.grenadeSwapQueued = false;
        this.combat.toggleOrdnanceType();
      }

      // Trigger Quick-Melee Plasma Blade (Right-Click / F)
      if (this.input.meleeQueued) {
        this.input.meleeQueued = false;
        const lungeSpeed = this.combat.tryPlasmaBladeSlash(
          this.operative,
          this.activeDamageables,
          nowMs,
        );
        if (lungeSpeed > 0) {
          this.operative.velocity.x += Math.sin(this.operative.aimYaw) * lungeSpeed;
          this.operative.velocity.z += Math.cos(this.operative.aimYaw) * lungeSpeed;
        }
      }

      // Operative locomotion & collision wall-sliding (respects Cryo Carapace aura, M3 Cryo ice drift & S1 speed!)
      if (this.operative.isDashing()) {
        this.operative.getDashVelocity(_dashVel);
        this.operative.velocity.copy(_dashVel);
      } else {
        const chillMult = this.enemies.getPlayerChillMultiplier(
          this.operative.position.x,
          this.operative.position.z,
        );
        const onCryoIce = this.sector.isPointCryo(
          this.operative.position.x,
          this.operative.position.z,
        );
        const moveSpeed = 7.6 * chillMult * this.effectiveStats.moveSpeedMult;
        const targetVx = this.input.moveX * moveSpeed;
        const targetVz = this.input.moveZ * moveSpeed;
        const accelRate = onCryoIce
          ? 4.2
          : Math.hypot(this.input.moveX, this.input.moveZ) > 0.05
            ? 16
            : 14;
        const alpha = 1 - Math.exp(-accelRate * dt);
        this.operative.velocity.x = THREE.MathUtils.lerp(this.operative.velocity.x, targetVx, alpha);
        this.operative.velocity.z = THREE.MathUtils.lerp(this.operative.velocity.z, targetVz, alpha);
      }

      const nextX = this.operative.position.x + this.operative.velocity.x * dt;
      const nextZ = this.operative.position.z + this.operative.velocity.z * dt;
      const resolved = resolveCircleAABBs(
        { x: nextX, z: nextZ },
        this.operative.collisionRadius,
        this.activeColliders,
        this.sector.arenaHalfExtent,
      );
      this.operative.position.x = resolved.x;
      this.operative.position.z = resolved.z;

      // M4 Bio-Hydroponics corrosive acid floor hazard check
      if (
        !this.operative.isDashing() &&
        this.sector.isPointInAcidHazard(this.operative.position.x, this.operative.position.z)
      ) {
        this.acidHazardTickTimer += dt;
        if (this.acidHazardTickTimer >= 0.65) {
          this.acidHazardTickTimer = 0;
          this.applyPlayerHit({
            amount: 8,
            sourceX: this.operative.position.x,
            sourceZ: this.operative.position.z,
            knockback: 0,
            bypassIframes: true,
          });
        }
      } else {
        this.acidHazardTickTimer = Math.max(0, this.acidHazardTickTimer - dt * 1.5);
      }

      // 3D cursor aiming raycast
      const hasAim = this.isoCamera.raycastAimPoint(this.input.aimNdcX, this.input.aimNdcY, _aimWorld);

      const activeSt = this.combat.getActiveState();
      this.operative.update(
        dt,
        this.elapsedTime,
        hasAim ? _aimWorld : null,
        activeSt.isReloading,
        activeSt.reloadProgress,
        activeSt.chargeProgress,
        activeSt.overchargeTimer > 0,
      );

      // Handle active weapon trigger
      const bladeLunge = this.combat.handleTrigger(
        dt,
        this.input.fireHeld,
        this.input.fireJustPressed,
        this.input.fireJustReleased,
        this.operative,
        hasAim ? _aimWorld : null,
        this.activeColliders,
        this.activeDamageables,
        nowMs,
      );
      this.input.fireJustPressed = false;
      this.input.fireJustReleased = false;

      if (bladeLunge > 0) {
        this.operative.velocity.x += Math.sin(this.operative.aimYaw) * bladeLunge;
        this.operative.velocity.z += Math.cos(this.operative.aimYaw) * bladeLunge;
      }

      // Handle Tactical Ordnance (G)
      this.combat.handleGrenadeInput(
        this.input.grenadeHeld,
        this.input.grenadeJustReleased,
        this.operative,
        hasAim ? _aimWorld : null,
      );
      this.input.grenadeJustReleased = false;

      this.combat.updateLaserSight(this.operative, this.activeColliders, !this.combat.ordnance.isAiming);
      this.combat.update(dt, this.operative, this.activeDamageables, nowMs);
      this.destruction.update(dt, this.elapsedTime, this.activeDamageables);

      const destHitStop = this.destruction.consumeHitStop();
      if (destHitStop > 0) this.hitStop.trigger(destHitStop);
      const destShake = this.destruction.consumeCameraShake();
      if (destShake > 0) this.isoCamera.addTrauma(destShake);

      // Apply Singularity Pulse vortex gravity pull to dummies, enemies, AND loose loot (with E6!)
      this.vfx.getActiveSingularities(this.activeSingularities);
      for (let i = 0; i < this.activeSingularities.length; i++) {
        const sg = this.activeSingularities[i];
        this.dummies.applySingularityPull(sg.x, sg.z, sg.radius, sg.strength, dt);
        this.enemies.applySingularityPull(sg.x, sg.z, sg.radius, sg.strength, dt);
        if (this.effectiveStats.singularityMeshEnabled) {
          this.lootSystem.pullDropsToward(sg.x, sg.z, sg.radius * 1.3, sg.strength * 0.85, dt);
        }
      }

      // Sync S5 Ghost Shroud cloak visuals & enemy aggro drop
      const cloaked = this.activeSkills.isGhostShroudActive();
      this.operative.setPhaseCloak(cloaked);
      this.enemies.setPlayerCloaked(cloaked);

      // Update Phase 4 3D Loot System & Active Skills (Sentinel Auto-Turrets, Decoys, Aether Waves)
      this.lootSystem.update(
        dt,
        this.elapsedTime,
        this.operative.position,
        this.effectiveStats.magnetRadius,
        this.activeColliders,
        this.rpgState.lootFilter,
        this.getLootPickupCallbacks(),
      );
      this.activeSkills.update(dt, dt, this.elapsedTime, this.activeDamageables);

      // Update Phase 3 Navigation Flow-Field (~10 Hz + immediate on cover breach!), CombatDirector, CampaignEngine, Enemies & Projectiles
      this.nav.update(dt, this.operative.position.x, this.operative.position.z, this.activeColliders);
      this.director.update(dt, this.enemies.getActiveCount(), this.enemies.getPendingDropCount());
      if (this.campaign.isActive()) {
        const corePos = this.objectives.getDefendTargetPosition();
        const enemiesNearCore = corePos
          ? this.enemies.countEnemiesNearPoint(corePos.x, corePos.z, 5.2)
          : 0;
        this.campaign.update(
          dt,
          this.elapsedTime,
          this.operative.position,
          this.enemies.getActiveCount(),
          this.enemies.getPendingDropCount(),
          enemiesNearCore,
          this.rpgState,
        );
      }
      this.narrative.update(dt);

      this.enemies.update(
        dt,
        this.elapsedTime,
        this.isoCamera.camera.quaternion,
        this.operative.position.x,
        this.operative.position.z,
        this.operative.velocity.x,
        this.operative.velocity.z,
        this.operative.collisionRadius,
        this.operative.isInvulnerable,
        this.activeColliders,
        this.director.isAiPaused() || cloaked,
      );

      // Update Phase 6 Bespoke Multi-Phase Act Bosses, Protocol Terminal & AEGIS-ZERO Harmonic Pulse
      this.bespokeBosses.update(dt, this.elapsedTime, this.buildBossRuntimeContext());
      this.endings.updateTerminalVisuals(dt, this.elapsedTime);

      if (this.harmonicPulseCooldown > 0) {
        this.harmonicPulseCooldown = Math.max(0, this.harmonicPulseCooldown - dt);
      } else if (this.effectiveStats.aegisZeroHarmonicEnabled) {
        if (
          this.enemyProjectiles.tryHarmonicAutoDeflect(
            this.operative.position.x,
            this.operative.position.z,
          )
        ) {
          this.harmonicPulseCooldown = 8.0;
        }
      }

      const parryActive =
        this.operative.isParryWindowActive() || this.combat.isParryWindowActive();
      this.enemyProjectiles.update(
        dt,
        this.elapsedTime,
        this.operative.position.x,
        this.operative.position.z,
        this.operative.collisionRadius,
        this.operative.aimYaw,
        this.operative.isInvulnerable,
        parryActive,
        this.activeColliders,
        this.activeDamageables,
      );

      this.isoCamera.updateGameplay(
        dt,
        this.elapsedTime,
        this.operative.position,
        hasAim ? _aimWorld : null,
        this.combat.getCameraZoomFactor(),
        this.bespokeBosses.getIntroCameraOverride(),
      );
    } else if (this.mode === 'intro') {
      this.operative.velocity.set(0, 0, 0);
      this.operative.update(dt, this.elapsedTime, null, false, 0, 0, false);
      this.combat.updateLaserSight(this.operative, this.activeColliders, false);
      this.dropPodIntro.update(dt, this.buildDropPodCallbacks());
    } else if (this.mode === 'ending_cutscene') {
      this.operative.velocity.set(0, 0, 0);
      this.operative.update(dt, this.elapsedTime, null, false, 0, 0, false);
      this.combat.updateLaserSight(this.operative, this.activeColliders, false);
      this.endings.updateCutscene(dt, this.elapsedTime, this.buildEndingVisualFeedback());
    } else if (this.mode === 'title' || this.mode === 'campaign_map' || this.mode === 'archives') {
      this.operative.velocity.set(0, 0, 0);
      this.operative.update(dt, this.elapsedTime, null, false, 0, 0, false);
      this.combat.updateLaserSight(this.operative, this.activeColliders, false);
      this.destruction.update(dt, this.elapsedTime, this.activeDamageables);
      this.isoCamera.updateTitleOrbit(
        dt,
        this.elapsedTime,
        this.operative.position.x,
        this.operative.position.z,
      );
    }

    const simFrozen =
      this.mode === 'paused' ||
      this.mode === 'bastion' ||
      this.mode === 'photo' ||
      this.mode === 'gameover' ||
      this.mode === 'debrief' ||
      this.mode === 'mission_failed' ||
      this.mode === 'extraction_result' ||
      this.mode === 'boss_rush_result' ||
      this.mode === 'protocol_choice' ||
      this.mode === 'epilogue';
    if (!simFrozen) {
      this.dummies.update(dt, this.elapsedTime, this.isoCamera.camera.quaternion);
      this.vfx.update(dt, this.elapsedTime);
      this.sector.update(
        dt,
        this.elapsedTime,
        this.isoCamera.currentTarget.x,
        this.isoCamera.currentTarget.z,
      );
    }
  }

  private pushHudSnapshot(): void {
    const info = this.renderer.info;
    const activeEnemies = this.enemies.getActiveCount();
    const enemyProjectiles = this.enemyProjectiles.getActiveCount();

    const campaignSnap = this.campaign.getRuntimeSnapshot(this.operative.position);
    const activeBiomeId = this.sector.getActiveBiome();

    const telemetry: EngineTelemetry = {
      fps: Math.round(this.smoothedFps),
      frameTimeMs: Number(this.smoothedFrameMs.toFixed(1)),
      frameHistory: this.frameHistory.slice(),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      activeLights: this.sector.getActiveLightCount() + this.vfx.getActiveLightCount() + 2,
      activeParticles: this.sector.getActiveParticleCount() + this.vfx.getActiveParticleCount(),
      activeProjectiles: this.vfx.getActiveProjectileCount(),
      activeDecals: this.vfx.getActiveDecalCount(),
      activeShellsDebris: this.vfx.getActiveShellsDebrisCount(),
      activeEnemies,
      enemyProjectiles,
      flowFieldMs: Number(this.nav.getLastComputeMs().toFixed(2)),
      spatialGridNodes: this.enemies.spatialGrid.getNodeCount(),
      activeLootDrops: this.lootSystem.getActiveDropCount(),
      activeTurrets: this.activeSkills.getActiveTurretCount(),
      timeScale: Number(this.lastAppliedTimeScale.toFixed(2)),
      saveSizeKb: Number(this.saveManager.getLastSaveSizeKb().toFixed(1)),
      activeMissionLabel: campaignSnap
        ? `${campaignSnap.missionCode} ${campaignSnap.missionName}`
        : this.director.getArenaMode().toUpperCase(),
      activeBiome: BIOME_PROFILES[activeBiomeId].label,
      activeObjectiveLabel: campaignSnap ? campaignSnap.objectiveTitle : 'FREE COMBAT',
      sectorGeometries: this.sector.getGeometryCount(),
      preset: this.settings.preset,
      effectiveDpr: Number(this.effectiveDpr.toFixed(2)),
      isSoftwareGl: this.isSoftwareGl,
      audio: this.audio.getTelemetrySnapshot(),
    };

    const dummyCounts = this.dummies.getCounts();
    const destCounts = this.destruction.getCounts();
    const directorSnap = this.director.getStateSnapshot(
      activeEnemies,
      this.enemies.getPendingDropCount(),
    );

    this.callbacks.onHudSnapshot({
      mode: this.mode,
      stats: { ...this.playerStats },
      arsenal: this.combat.getHudSnapshot(),
      telemetry,
      director: directorSnap,
      bossBar: this.enemies.getTopThreatSnapshot(),
      runSummary: this.runSummary,
      playerHpHitFlash: this.playerHpHitFlash,
      playerShieldHitFlash: this.playerShieldHitFlash,
      targetsCleared: dummyCounts.targetsCleared,
      targetsTotal: dummyCounts.targetsTotal,
      hazardsCleared: destCounts.hazardsCleared,
      hazardsTotal: destCounts.hazardsTotal,
      coverDestroyed: destCounts.coverDestroyed,
      coverTotal: destCounts.coverTotal,
      rollingDps: this.combat.getRollingDps(performance.now()),
      muted: this.audio.isMuted(),
      rpg: {
        ...this.rpgState,
        currencies: { ...this.rpgState.currencies },
        skillRanks: { ...this.rpgState.skillRanks },
        equippedWeapons: { ...this.rpgState.equippedWeapons },
        equippedExo: { ...this.rpgState.equippedExo },
        inventory: [...this.rpgState.inventory],
        modStash: [...this.rpgState.modStash],
        lootFilter: { ...this.rpgState.lootFilter },
        campaignState: {
          unlockedMissions: [...this.rpgState.campaignState.unlockedMissions],
          completedMissions: { ...this.rpgState.campaignState.completedMissions },
          collectedLogs: [...this.rpgState.campaignState.collectedLogs],
          endingsUnlocked: [...this.rpgState.campaignState.endingsUnlocked],
          bestBossRushTimeMs: this.rpgState.campaignState.bestBossRushTimeMs,
          ngPlusOverdrive: Boolean(this.rpgState.campaignState.ngPlusOverdrive),
        },
        extractionRecords: this.rpgState.extractionRecords
          ? { ...this.rpgState.extractionRecords }
          : undefined,
        bossRushRecords: this.rpgState.bossRushRecords
          ? {
              ...this.rpgState.bossRushRecords,
              bestSplitsMs: { ...this.rpgState.bossRushRecords.bestSplitsMs },
            }
          : undefined,
        achievementsUnlocked: this.rpgState.achievementsUnlocked
          ? { ...this.rpgState.achievementsUnlocked }
          : {},
        careerStats: this.rpgState.careerStats
          ? {
              ...this.rpgState.careerStats,
              bestiaryKills: { ...this.rpgState.careerStats.bestiaryKills },
            }
          : undefined,
      },
      effectiveStats: this.effectiveStats,
      turretState: this.activeSkills.getTurretHudState(this.effectiveStats),
      toasts: this.toasts.map((t) => ({ ...t })),
      difficulty: this.rpgState.difficulty,
      saveSlots: this.saveManager.listSlots(),
      activeSlotIndex: this.saveManager.getActiveSlotIndex(),
      recommendedWaveLevel: getRecommendedWaveLevel(
        this.rpgState.level,
        directorSnap.wave,
        this.rpgState.difficulty,
      ),
      isGhostShroudActive: this.activeSkills.isGhostShroudActive(),
      isBulletTimeActive: this.activeSkills.isBulletTimeActive(),
      campaign: campaignSnap,
      comms: this.narrative.getSnapshot(),
      debrief: this.lastDebrief,
      missionFailure: this.lastMissionFailure,
      bespokeBoss: this.bespokeBosses.getTelemetrySnapshot(),
      bossIntroBanner: this.bespokeBosses.getIntroBanner(),
      protocolPromptVisible:
        this.mode === 'playing' && this.endings.isPlayerNearTerminal(this.operative.position),
      protocolChoice:
        this.mode === 'protocol_choice' ? buildProtocolChoiceState(this.rpgState) : null,
      endingCutscene: this.endings.getCutsceneSnapshot(),
      epilogue: this.lastEpilogue,
      dropPodIntro: this.dropPodIntro.getStateSnapshot(),
      extractionStash: this.extraction.getStash(),
      extractionDecision: this.extraction.getDecision(),
      extractionResult: this.lastExtractionResult,
      bossRush: this.bossRush.getStateSnapshot(),
      bossRushResult: this.lastBossRushResult,
      achievementToasts: this.achievements.getToasts(),
      photoMode: this.photoMode.getSettings(),
      showQuickBriefing: this.showQuickBriefing,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      this.frameHandle = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.isDisposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameHandle = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameHandle = window.setTimeout(cb, 80);
      }
    };
    this.frameHandle = window.setTimeout(poll, 5);
  }

  private readonly tick = (nowMs: number) => {
    if (this.isDisposed) return;

    const rawMs = Math.max(0.1, nowMs - this.lastFrameMs);
    this.lastFrameMs = nowMs;
    const rawDt = Math.min(0.05, rawMs / 1000);

    const sampleMs = Math.min(250, rawMs);
    this.smoothedFrameMs = this.smoothedFrameMs * 0.86 + sampleMs * 0.14;
    this.smoothedFps = 1000 / Math.max(1, this.smoothedFrameMs);
    this.frameHistory.push(Math.min(50, sampleMs));
    if (this.frameHistory.length > MAX_FRAME_HISTORY) {
      this.frameHistory.shift();
    }

    // Tick toast lifetimes, achievement toasts, play time, extraction beacon, boss rush timer & debounced auto-save
    this.achievements.update(rawDt);
    if (this.mode === 'playing') {
      ensureCareerStats(this.rpgState).playTimeSec += rawDt;
      if (this.extraction.isActive()) {
        const extEvt = this.extraction.update(rawDt, this.elapsedTime, this.operative.position);
        if (extEvt === 'auto_extract') this.extractNow();
        else if (extEvt === 'auto_push') this.pushExtractionDeeper();
      }
      if (this.bossRush.isActive()) {
        const rushEvt = this.bossRush.update(rawDt, false);
        if (rushEvt === 'advance_stage') {
          const next = this.bossRush.advanceNextStage();
          this.launchBossRushStage(next.bossId, next.missionId);
        }
      }
    }
    if (this.mode === 'photo') {
      this.photoMode.update(rawDt, this.isoCamera.camera, this.keysPressed);
      const pm = this.photoMode.getSettings();
      this.postFX.setCinematicExposureAndBloom(pm.bloomBoost, pm.exposure);
    }

    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].ttl -= rawDt;
      if (this.toasts[i].ttl <= 0) {
        this.toasts.splice(i, 1);
        this.hudDirty = true;
      }
    }
    if (this.autoSavePending) {
      this.autoSaveTimer -= rawDt;
      if (this.autoSaveTimer <= 0) {
        this.autoSavePending = false;
        this.saveManager.saveSlot(this.rpgState);
      }
    }

    const tickFrozen =
      this.mode === 'paused' ||
      this.mode === 'bastion' ||
      this.mode === 'photo' ||
      this.mode === 'gameover' ||
      this.mode === 'debrief' ||
      this.mode === 'mission_failed' ||
      this.mode === 'extraction_result' ||
      this.mode === 'boss_rush_result' ||
      this.mode === 'protocol_choice' ||
      this.mode === 'epilogue';

    if (!tickFrozen) {
      const hitStopScale = this.hitStop.step(rawDt);
      const bulletScale = this.mode === 'playing' ? this.activeSkills.getTimeScale() : 1.0;
      const timeScale = hitStopScale * bulletScale;
      this.lastAppliedTimeScale = timeScale;
      const simDt = rawDt * timeScale;
      this.elapsedTime += simDt;
      this.accumulator += simDt;
      let steps = 0;
      while (this.accumulator >= FIXED_STEP && steps < 4) {
        this.stepSimulation(FIXED_STEP, nowMs);
        this.accumulator -= FIXED_STEP;
        steps++;
      }
      if (timeScale < 1 && this.mode === 'playing') {
        this.isoCamera.updateGameplay(
          rawDt,
          this.elapsedTime,
          this.operative.position,
          null,
          this.combat.getCameraZoomFactor(),
        );
      }
    }

    this.postFX.update(rawDt, this.elapsedTime);
    this.postFX.render();

    // High-frequency imperative Reticle & 2D Overlay (Damage Numbers, Lock Brackets, Enemy World Bars, Off-Screen Chevrons & Loot Pickup Cards)
    const activeSt = this.combat.getActiveState();
    const hitFlash = nowMs - this.combat.getLastHitTimestamp() < 110;

    // Phase 7 real-time 3D HRTF listener sync, continuous Railgun charge & adaptive DSP
    this.audio.updateListener(this.isoCamera.camera, this.operative.position);
    this.audio.setRailgunCharge(
      this.mode === 'playing' && this.combat.activeWeaponId === 'railgun'
        ? activeSt.chargeProgress
        : 0,
    );
    const activeBossSnap = this.bespokeBosses.getTelemetrySnapshot();
    const aliveEnemies = this.enemies.getActiveCount();
    this.audio.updateFrame(rawDt, {
      timeScale: this.lastAppliedTimeScale,
      playerHpRatio: this.playerStats.maxHp > 0 ? this.playerStats.hp / this.playerStats.maxHp : 1,
      paused: this.mode === 'paused',
      inArmory: this.mode === 'bastion',
      threatRatio: Math.min(1, aliveEnemies / 12 + (activeBossSnap ? 0.4 : 0)),
      inCombat: aliveEnemies > 0 || activeBossSnap !== null,
      enemiesAlive: aliveEnemies,
      hasActiveBoss: activeBossSnap !== null,
      bossPhase: activeBossSnap?.phase ?? 1,
      activeBiome: this.sector.getActiveBiome(),
      isMainMenu: this.mode === 'title' || this.mode === 'campaign_map',
    });
    this.callbacks.onReticleFrame({
      x: this.input.aimScreenX,
      y: this.input.aimScreenY,
      spread: activeSt.spread,
      isReloading: activeSt.isReloading,
      reloadProgress: activeSt.reloadProgress,
      activeReloadStart: activeSt.activeReloadWindowStart,
      activeReloadEnd: activeSt.activeReloadWindowEnd,
      activeReloadFailed: activeSt.activeReloadFailed,
      overcharged: activeSt.overchargeTimer > 0,
      weaponId: this.combat.activeWeaponId,
      chargeProgress: activeSt.chargeProgress,
      lockCount: activeSt.lockCount,
      maxLocks: activeSt.maxLocks,
      hitFlash,
      visible: this.mode === 'playing',
    });

    this.combat.getLockProjections(
      this.isoCamera,
      this.containerWidth,
      this.containerHeight,
      this.lockProjections,
    );
    this.enemies.collectOverlayProjections(
      this.isoCamera.camera,
      this.containerWidth,
      this.containerHeight,
      this.operative.position.x,
      this.operative.position.z,
      this.enemyWorldBars,
      this.threatIndicators,
    );
    this.lootSystem.collectLootLabelProjections(
      this.isoCamera.camera,
      this.containerWidth,
      this.containerHeight,
      this.operative.position,
      this.rpgState,
      this.lootLabels,
    );
    this.objectives.collectWaypointProjections(
      this.isoCamera.camera,
      this.containerWidth,
      this.containerHeight,
      this.operative.position,
      this.objectiveWaypoints,
    );
    this.callbacks.onOverlayFrame({
      camera: this.isoCamera.camera,
      width: this.containerWidth,
      height: this.containerHeight,
      dt: rawDt,
      lockBrackets: this.lockProjections,
      enemyBars: this.enemyWorldBars,
      threatIndicators: this.threatIndicators,
      lootLabels: this.lootLabels,
      objectiveWaypoints: this.objectiveWaypoints,
      visible: this.mode === 'playing',
    });

    // Throttled HUD snapshot push (~18 Hz or immediate on dirty)
    this.hudPushTimer += rawDt;
    if (this.hudPushTimer >= HUD_PUSH_INTERVAL || this.hudDirty) {
      this.hudPushTimer = 0;
      this.hudDirty = false;
      this.pushHudSnapshot();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick(performance.now()));
    } else {
      this.frameHandle = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.isDisposed = true;
    cancelAnimationFrame(this.frameHandle);
    clearTimeout(this.frameHandle);
    this.resizeObserver.disconnect();
    this.unbindEvents();

    this.dropPodIntro.dispose();
    this.extraction.dispose();
    this.bespokeBosses.dispose();
    this.endings.dispose();
    this.objectives.dispose();
    this.activeSkills.dispose();
    this.lootSystem.dispose();
    this.enemies.dispose();
    this.enemyProjectiles.dispose();
    this.enemyAudio.clear();
    this.enemyKillListeners.clear();
    this.combat.dispose();
    this.dummies.dispose();
    this.destruction.dispose();
    this.vfx.dispose();
    this.operative.dispose();
    this.sector.dispose();
    this.biomePBR.dispose();
    this.mats.dispose();
    this.postFX.dispose();
    this.envTexture.dispose();
    this.audio.dispose();
    this.events.clear();

    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
