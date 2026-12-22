import { useCallback, useEffect, useRef, useState } from 'react';
import type { BossId, EndingId } from './types/bosses';
import type { MissionId } from './types/campaign';
import type { WeaponId } from './types/combat';
import type { ArenaMode, EliteAffixId, EnemyArchetypeId } from './types/enemies';
import type { GraphicsPreset, GraphicsSettings, HudSnapshot } from './types/game';
import type { AudioSettings, MusicBiomeTheme, MusicIntensityState } from './types/audio';
import type { PhotoModeSettings } from './types/endgame';
import { ACHIEVEMENT_CATALOG } from './engine/progression/AchievementSystem';
import type {
  BastionTab,
  DifficultyTier,
  LootFilterConfig,
  ModSlotCategory,
  SkillNodeId,
} from './types/rpg';
import { createSettingsForPreset } from './engine/physics/CollisionMath';
import { WEAPON_CATALOG, WEAPON_ORDER, createInitialWeaponState } from './engine/weapons/WeaponCatalog';
import { createStarterRPGState } from './engine/rpg/ItemGenerator';
import { computeEffectiveLoadoutStats } from './engine/rpg/RPGCalculator';
import { DEFAULT_AUDIO_SETTINGS, loadAudioSettings } from './engine/audio/AudioMath';
import { GameEngine } from './engine/GameEngine';
import { TitleOverlay } from './ui/TitleOverlay';
import { TacticalHud } from './ui/TacticalHud';
import { TelemetryProfiler } from './ui/TelemetryProfiler';
import { SettingsModal } from './ui/SettingsModal';
import { CombatLabDrawer } from './ui/CombatLabDrawer';
import { SignalLostModal } from './ui/SignalLostModal';
import { BastionModal } from './ui/BastionModal';
import { CampaignMapModal } from './ui/CampaignMapModal';
import { MissionDebriefModal } from './ui/MissionDebriefModal';
import { EndingModals } from './ui/EndingModals';
import { ArchivesModal } from './ui/ArchivesModal';
import { EndgameOverlays } from './ui/EndgameOverlays';
import { TacticalReticle, type TacticalReticleHandle } from './ui/TacticalReticle';
import {
  DamageNumbersOverlay,
  type DamageNumbersOverlayHandle,
} from './ui/DamageNumbersOverlay';

const STORAGE_KEY = 'helios_breach_graphics_v1';

function loadInitialSettings(): GraphicsSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
      if (parsed.preset && ['low', 'medium', 'high', 'ultra'].includes(parsed.preset)) {
        return createSettingsForPreset(parsed.preset, parsed);
      }
    }
  } catch {
    // Fallback cleanly to HIGH default
  }
  return createSettingsForPreset('high');
}

const STARTER_RPG = createStarterRPGState();
const STARTER_EFFECTIVE = computeEffectiveLoadoutStats(STARTER_RPG);

const INITIAL_SNAPSHOT: HudSnapshot = {
  mode: 'title',
  stats: {
    hp: STARTER_EFFECTIVE.maxHp,
    maxHp: STARTER_EFFECTIVE.maxHp,
    shield: STARTER_EFFECTIVE.maxShield,
    maxShield: STARTER_EFFECTIVE.maxShield,
    energy: 100,
    maxEnergy: 100,
    thrusterCharges: 2,
    maxThrusterCharges: 2,
    thrusterRechargeProgress: 1,
    level: STARTER_RPG.level,
    xp: STARTER_RPG.xp,
    nextLevelXp: STARTER_RPG.xpToNext,
    credits: STARTER_RPG.currencies.credits,
  },
  arsenal: {
    activeWeaponId: 'carbine',
    activeConfigName: WEAPON_CATALOG.carbine.name,
    activeDesignation: WEAPON_CATALOG.carbine.designation,
    activeDamageType: WEAPON_CATALOG.carbine.damageType,
    activeState: createInitialWeaponState('carbine'),
    slots: WEAPON_ORDER.map((id) => {
      const cfg = WEAPON_CATALOG[id];
      return {
        id,
        slotNumber: cfg.slotNumber,
        name: cfg.name,
        designation: cfg.designation,
        damageType: cfg.damageType,
        rarity: cfg.rarity,
        ammo: cfg.magSize,
        maxAmmo: cfg.magSize,
        isReloading: false,
        overcharged: false,
        modCount: 0,
      };
    }),
    meleeReady: true,
    meleeCooldownProgress: 1,
    ordnance: {
      activeType: 'frag',
      fragCooldown: 0,
      fragMaxCooldown: 8,
      singularityCooldown: 0,
      singularityMaxCooldown: 14,
      isAiming: false,
    },
    infiniteAmmo: false,
    lastHitTimestamp: 0,
    lastKillTimestamp: 0,
  },
  telemetry: {
    fps: 60,
    frameTimeMs: 16.6,
    frameHistory: [],
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    activeLights: 0,
    activeParticles: 0,
    activeProjectiles: 0,
    activeDecals: 0,
    activeShellsDebris: 0,
    activeEnemies: 0,
    enemyProjectiles: 0,
    flowFieldMs: 0,
    spatialGridNodes: 0,
    activeLootDrops: 0,
    activeTurrets: 0,
    timeScale: 1,
    saveSizeKb: 0,
    activeMissionLabel: 'SKIRMISH',
    activeBiome: 'ORBITAL RAIN DECK',
    activeObjectiveLabel: 'FREE COMBAT',
    sectorGeometries: 34,
    preset: 'high',
    effectiveDpr: 1,
    isSoftwareGl: false,
    audio: {
      contextState: 'uninitialized',
      activeVoices: 0,
      maxVoices: 36,
      currentTheme: 'menu',
      musicIntensity: 'ambient',
      currentBpm: 68,
      peakDb: -60,
      activeReverbProfile: 'OPEN_RAIN_DECK',
      spatialMode: DEFAULT_AUDIO_SETTINGS.spatialMode,
      muted: DEFAULT_AUDIO_SETTINGS.muted,
    },
  },
  director: {
    arenaMode: 'skirmish',
    wave: 1,
    wavePhase: 'active',
    breatherRemaining: 0,
    activeHostiles: 0,
    pendingSpawns: 0,
    totalKills: 0,
    elitesSlain: 0,
    comboCount: 0,
    comboMultiplier: 1,
    comboTimer: 0,
    bestCombo: 0,
    deflectsCount: 0,
    perfectEvadesCount: 0,
    totalXpEarned: 0,
    aiPaused: false,
    godMode: false,
  },
  bossBar: null,
  runSummary: null,
  playerHpHitFlash: 0,
  playerShieldHitFlash: 0,
  targetsCleared: 0,
  targetsTotal: 8,
  hazardsCleared: 0,
  hazardsTotal: 12,
  coverDestroyed: 0,
  coverTotal: 6,
  rollingDps: 0,
  muted: false,
  rpg: STARTER_RPG,
  effectiveStats: STARTER_EFFECTIVE,
  turretState: {
    unlocked: false,
    activeCount: 0,
    maxCount: 0,
    cooldownRemaining: 0,
    cooldownMax: 24,
    activeLifetimeRemaining: 0,
    activeLifetimeMax: 18,
    arcUpgraded: false,
  },
  toasts: [],
  difficulty: 'normal',
  saveSlots: [],
  activeSlotIndex: 0,
  recommendedWaveLevel: 1,
  isGhostShroudActive: false,
  isBulletTimeActive: false,
  campaign: null,
  comms: null,
  debrief: null,
  missionFailure: null,
  bespokeBoss: null,
  bossIntroBanner: null,
  protocolPromptVisible: false,
  protocolChoice: null,
  endingCutscene: null,
  epilogue: null,
  dropPodIntro: null,
  extractionStash: null,
  extractionDecision: null,
  extractionResult: null,
  bossRush: null,
  bossRushResult: null,
  achievementToasts: [],
  photoMode: {
    active: false,
    hideUi: false,
    fov: 42,
    bloomBoost: 1.0,
    exposure: 1.0,
    rollDeg: 0,
  },
  showQuickBriefing: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const reticleRef = useRef<TacticalReticleHandle>(null);
  const overlayRef = useRef<DamageNumbersOverlayHandle>(null);

  const [snapshot, setSnapshot] = useState<HudSnapshot>(INITIAL_SNAPSHOT);
  const [settings, setSettings] = useState<GraphicsSettings>(() => loadInitialSettings());
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() => loadAudioSettings());
  const [profilerOpen, setProfilerOpen] = useState(false);
  const [labOpen, setLabOpen] = useState(false);
  const [titleSettingsOpen, setTitleSettingsOpen] = useState(false);
  const [modalInitialTab, setModalInitialTab] = useState<'graphics' | 'audio' | 'controls'>('graphics');
  const [bastionInitialTab, setBastionInitialTab] = useState<BastionTab>('loadout');

  // Mount Three.js WebGL2 engine strictly once inside isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const initial = loadInitialSettings();
    const engine = new GameEngine(mount, initial, {
      onHudSnapshot: (nextSnap) => {
        setSnapshot(nextSnap);
      },
      onReticleFrame: (reticleData) => {
        reticleRef.current?.update(reticleData);
      },
      onDamageNumber: (evt) => {
        overlayRef.current?.pushDamageNumber(evt);
      },
      onOverlayFrame: (frame) => {
        overlayRef.current?.renderFrame(frame);
      },
      onToggleProfiler: () => {
        setProfilerOpen((prev) => !prev);
      },
      onToggleLabDrawer: () => {
        setLabOpen((prev) => !prev);
      },
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const persistAndApplySettings = useCallback((next: GraphicsSettings) => {
    setSettings(next);
    engineRef.current?.applyGraphicsSettings(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  const handleSelectPreset = useCallback(
    (preset: GraphicsPreset) => {
      const next = createSettingsForPreset(preset, {
        cameraShakeEnabled: settings.cameraShakeEnabled,
      });
      persistAndApplySettings(next);
    },
    [settings.cameraShakeEnabled, persistAndApplySettings],
  );

  const handleUpdateSettings = useCallback(
    (partial: Partial<GraphicsSettings>) => {
      const next: GraphicsSettings = { ...settings, ...partial };
      persistAndApplySettings(next);
    },
    [settings, persistAndApplySettings],
  );

  const handleUpdateAudioSettings = useCallback((partial: Partial<AudioSettings>) => {
    const engine = engineRef.current;
    if (engine) {
      setAudioSettings(engine.updateAudioSettings(partial));
    } else {
      setAudioSettings((prev) => ({ ...prev, ...partial }));
    }
  }, []);

  const handleTest3DSweep = useCallback(() => {
    engineRef.current?.playTest3DSweep();
  }, []);

  const handleLabSetMusicOverride = useCallback(
    (theme: MusicBiomeTheme | null, intensity: MusicIntensityState | null) => {
      engineRef.current?.labSetMusicOverride(theme, intensity);
    },
    [],
  );

  const handleLabHorrorStinger = useCallback((jumpScare?: boolean) => {
    engineRef.current?.labTriggerHorrorStinger(jumpScare);
  }, []);

  const handleLabLegendaryChime = useCallback(() => {
    engineRef.current?.labTriggerLegendaryChime();
  }, []);

  const handleLabBulletTimeSweep = useCallback(() => {
    engineRef.current?.labTriggerBulletTimeSweep();
  }, []);

  const handleOpenCampaignMap = useCallback(() => {
    setTitleSettingsOpen(false);
    setLabOpen(false);
    engineRef.current?.openCampaignMap();
  }, []);

  const handleCloseCampaignMap = useCallback(() => {
    engineRef.current?.closeCampaignMap();
  }, []);

  const handleLaunchMission = useCallback((missionId: MissionId) => {
    setTitleSettingsOpen(false);
    setLabOpen(false);
    engineRef.current?.startCampaignMission(missionId);
  }, []);

  const handleRetryMission = useCallback(() => {
    setLabOpen(false);
    engineRef.current?.retryCurrentMission();
  }, []);

  const handleSkipComms = useCallback(() => {
    engineRef.current?.skipComms();
  }, []);

  const handleDeploySkirmish = useCallback(() => {
    setTitleSettingsOpen(false);
    setLabOpen(false);
    engineRef.current?.deploySkirmish();
  }, []);

  const handleDeployRange = useCallback(() => {
    setTitleSettingsOpen(false);
    setLabOpen(false);
    engineRef.current?.deployRange();
  }, []);

  const handleSetArenaMode = useCallback((arenaMode: ArenaMode) => {
    engineRef.current?.setArenaMode(arenaMode);
  }, []);

  const handleRedeploy = useCallback(() => {
    setLabOpen(false);
    engineRef.current?.redeploy();
  }, []);

  const handleSpawnLabEnemy = useCallback(
    (
      archetypeId: EnemyArchetypeId,
      count: number,
      forceElite: boolean,
      affix: EliteAffixId | 'RANDOM',
    ) => {
      engineRef.current?.spawnLabEnemy(archetypeId, count, forceElite, affix);
    },
    [],
  );

  const handleToggleAiPaused = useCallback(() => {
    engineRef.current?.toggleAiPaused();
  }, []);

  const handleToggleGodMode = useCallback(() => {
    engineRef.current?.toggleGodMode();
  }, []);

  const handleClearEnemies = useCallback(() => {
    engineRef.current?.clearEnemies();
  }, []);

  const handleSelectWeapon = useCallback((id: WeaponId) => {
    engineRef.current?.selectWeapon(id);
  }, []);

  const handleOpenSettingsFromTitle = useCallback((tab: 'graphics' | 'controls') => {
    setModalInitialTab(tab);
    setTitleSettingsOpen(true);
  }, []);

  const handleOpenSettingsInGame = useCallback(() => {
    setModalInitialTab('graphics');
    engineRef.current?.setMode('paused');
  }, []);

  const handleCloseModal = useCallback(() => {
    if (snapshot.mode === 'paused') {
      engineRef.current?.setMode('playing');
    } else {
      setTitleSettingsOpen(false);
    }
  }, [snapshot.mode]);

  const handleResetArena = useCallback(() => {
    engineRef.current?.resetArena();
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setTitleSettingsOpen(false);
    setLabOpen(false);
    engineRef.current?.setMode('title');
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleToggleInfiniteAmmo = useCallback(() => {
    engineRef.current?.toggleInfiniteAmmo();
  }, []);

  const handleToggleOrdnance = useCallback(() => {
    engineRef.current?.toggleOrdnanceType();
  }, []);

  const handleDeployTurret = useCallback(() => {
    engineRef.current?.deployAutoTurret();
  }, []);

  const handleOpenBastion = useCallback((tab: BastionTab = 'loadout') => {
    setBastionInitialTab(tab);
    setLabOpen(false);
    engineRef.current?.openBastion();
  }, []);

  const handleCloseBastion = useCallback(() => {
    engineRef.current?.closeBastion();
  }, []);

  // Phase 4 Bastion & Lab RPG handlers
  const handleEquipItem = useCallback((uid: string) => {
    engineRef.current?.equipInventoryItem(uid);
  }, []);
  const handleToggleLock = useCallback((uid: string) => {
    engineRef.current?.toggleLockItem(uid);
  }, []);
  const handleScrapItem = useCallback((uid: string) => {
    engineRef.current?.scrapInventoryItem(uid);
  }, []);
  const handleUpgradeItem = useCallback((uid: string) => {
    engineRef.current?.upgradeItem(uid);
  }, []);
  const handleReforgeItem = useCallback((uid: string) => {
    engineRef.current?.reforgeItem(uid);
  }, []);
  const handleInstallMod = useCallback((weaponId: WeaponId, modUid: string) => {
    engineRef.current?.installWeaponMod(weaponId, modUid);
  }, []);
  const handleRemoveMod = useCallback((weaponId: WeaponId, category: ModSlotCategory) => {
    engineRef.current?.removeWeaponMod(weaponId, category);
  }, []);
  const handleScrapMod = useCallback((modUid: string) => {
    engineRef.current?.scrapModFromStash(modUid);
  }, []);
  const handleUnlockSkill = useCallback((nodeId: SkillNodeId) => {
    engineRef.current?.unlockSkill(nodeId);
  }, []);
  const handleRespecSkills = useCallback(() => {
    engineRef.current?.respecSkills();
  }, []);
  const handleSetDifficulty = useCallback((tier: DifficultyTier) => {
    engineRef.current?.setDifficulty(tier);
  }, []);
  const handleSetLootFilter = useCallback((filter: LootFilterConfig) => {
    engineRef.current?.setLootFilter(filter);
  }, []);
  const handleSaveNow = useCallback(() => {
    engineRef.current?.saveNow();
  }, []);
  const handleSwitchSaveSlot = useCallback((slotIndex: number) => {
    engineRef.current?.switchSaveSlot(slotIndex);
  }, []);
  const handleExportSaveJson = useCallback(() => {
    return engineRef.current?.exportSaveJson() ?? '';
  }, []);
  const handleImportSaveJson = useCallback((json: string) => {
    return engineRef.current?.importSaveJson(json) ?? { ok: false, error: 'Engine unavailable' };
  }, []);

  const handleGrantLevel = useCallback(() => {
    engineRef.current?.labGrantLevel();
  }, []);
  const handleGrantSkillPoints = useCallback(() => {
    engineRef.current?.labGrantSkillPoints(5);
  }, []);
  const handleGrantResources = useCallback(() => {
    engineRef.current?.labGrantResources();
  }, []);
  const handleDropLegendary = useCallback(() => {
    engineRef.current?.labDropLegendary();
  }, []);
  const handleDropModCrate = useCallback(() => {
    engineRef.current?.labDropModCrate();
  }, []);
  const handleResetSave = useCallback(() => {
    engineRef.current?.labResetSave();
  }, []);
  const handleUnlockAllMissions = useCallback(() => {
    engineRef.current?.labUnlockAllMissions();
  }, []);
  const handleJumpToMission = useCallback((missionId: MissionId) => {
    engineRef.current?.labJumpToMission(missionId);
  }, []);
  const handleCompleteObjective = useCallback(() => {
    engineRef.current?.labCompleteCurrentObjective();
  }, []);
  const handleUnlockAllLogs = useCallback(() => {
    engineRef.current?.labUnlockAllLogs();
  }, []);
  const handleFightBoss = useCallback((bossId: BossId) => {
    engineRef.current?.labFightBoss(bossId);
  }, []);
  const handleBossNextPhase = useCallback(() => {
    engineRef.current?.labForceBossNextPhase();
  }, []);
  const handleBossInstantStagger = useCallback(() => {
    engineRef.current?.labForceBossStagger();
  }, []);
  const handleBossLowHp = useCallback(() => {
    engineRef.current?.labSetBossLowHp();
  }, []);
  const handleOpenProtocolTerminal = useCallback(() => {
    setLabOpen(false);
    engineRef.current?.labOpenProtocolTerminal();
  }, []);
  const handleSelectEndingProtocol = useCallback((endingId: EndingId) => {
    engineRef.current?.selectEndingProtocol(endingId);
  }, []);
  const handleCloseProtocolChoice = useCallback(() => {
    engineRef.current?.closeProtocolChoice();
  }, []);
  const handleSkipEndingCutscene = useCallback(() => {
    engineRef.current?.skipEndingCutscene();
  }, []);
  const handleCloseEpilogueToMap = useCallback(() => {
    engineRef.current?.closeEpilogueToMap();
  }, []);
  const handleToggleNgPlusOverdrive = useCallback(() => {
    engineRef.current?.toggleNgPlusOverdrive();
  }, []);

  // Phase 8 Release v1.0 handlers
  const handleStartExtraction = useCallback(() => {
    setTitleSettingsOpen(false);
    setLabOpen(false);
    engineRef.current?.startRiftExtraction('biome_shift');
  }, []);
  const handleExtractNow = useCallback(() => {
    engineRef.current?.extractNow();
  }, []);
  const handlePushDeeper = useCallback(() => {
    engineRef.current?.pushExtractionDeeper();
  }, []);
  const handleCloseExtractionResult = useCallback(() => {
    engineRef.current?.closeExtractionResult();
  }, []);
  const handleStartBossRush = useCallback(() => {
    setTitleSettingsOpen(false);
    setLabOpen(false);
    engineRef.current?.startApexBossRush();
  }, []);
  const handleSkipIntermission = useCallback(() => {
    engineRef.current?.skipBossRushIntermission();
  }, []);
  const handleCloseBossRushResult = useCallback(() => {
    engineRef.current?.closeBossRushResult();
  }, []);
  const handleOpenArchives = useCallback(() => {
    setTitleSettingsOpen(false);
    setLabOpen(false);
    engineRef.current?.openArchives();
  }, []);
  const handleCloseArchives = useCallback(() => {
    engineRef.current?.closeArchives();
  }, []);
  const handleReplayIntro = useCallback(() => {
    setTitleSettingsOpen(false);
    setLabOpen(false);
    engineRef.current?.playDropPodIntro(true);
  }, []);
  const handleSkipIntro = useCallback(() => {
    engineRef.current?.skipDropPodIntro();
  }, []);
  const handleJumpExtractionWave5 = useCallback(() => {
    setLabOpen(false);
    engineRef.current?.labJumpToExtractionWave5();
  }, []);
  const handleUnlockSampleAchievement = useCallback(() => {
    engineRef.current?.labUnlockSampleAchievement();
  }, []);
  const handleEnterPhotoMode = useCallback(() => {
    setLabOpen(false);
    engineRef.current?.enterPhotoMode();
  }, []);
  const handleExitPhotoMode = useCallback(() => {
    engineRef.current?.exitPhotoMode();
  }, []);
  const handleUpdatePhotoSettings = useCallback((partial: Partial<PhotoModeSettings>) => {
    engineRef.current?.updatePhotoSettings(partial);
  }, []);
  const handleCapturePhotoPng = useCallback(() => {
    engineRef.current?.capturePhotoPng();
  }, []);

  const isPlaying = snapshot.mode === 'playing';
  const showSettingsModal =
    snapshot.mode === 'paused' || (snapshot.mode === 'title' && titleSettingsOpen);
  const showBastionModal = snapshot.mode === 'bastion';
  const showCampaignMap = snapshot.mode === 'campaign_map';
  const showArchives = snapshot.mode === 'archives';
  const showDebriefOrFailed =
    snapshot.mode === 'debrief' || snapshot.mode === 'mission_failed';
  const showEndingFlow =
    snapshot.mode === 'protocol_choice' ||
    snapshot.mode === 'ending_cutscene' ||
    snapshot.mode === 'epilogue';
  const showLabDrawer = isPlaying && labOpen;
  const achievementsCount = ACHIEVEMENT_CATALOG.filter(
    (a) => Boolean(snapshot.rpg.achievementsUnlocked?.[a.id]),
  ).length;

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden bg-[#080b11] ${isPlaying && !showLabDrawer ? 'cursor-none-all' : ''}`}
    >
      {/* Isolated WebGL2 Viewport Mount — never re-renders on HUD state changes */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {/* Zero-React-Rerender 2D Canvas for Floating Damage Numbers, Enemy Bars, Edge Chevrons, Lock Brackets & Loot Cards */}
      <DamageNumbersOverlay ref={overlayRef} />

      {/* Live 3D Title Overlay */}
      {snapshot.mode === 'title' && !titleSettingsOpen && (
        <TitleOverlay
          preset={settings.preset}
          level={snapshot.rpg.level}
          powerScore={snapshot.effectiveStats.powerScore}
          difficulty={snapshot.difficulty}
          missionsCompleted={Object.keys(snapshot.rpg.campaignState.completedMissions).length}
          logsCollected={snapshot.rpg.campaignState.collectedLogs.length}
          endingsUnlocked={(snapshot.rpg.campaignState.endingsUnlocked ?? []) as EndingId[]}
          ngPlusOverdrive={Boolean(snapshot.rpg.campaignState.ngPlusOverdrive)}
          achievementsCount={achievementsCount}
          extractionRecords={snapshot.rpg.extractionRecords}
          bossRushRecords={snapshot.rpg.bossRushRecords}
          onSetDifficulty={handleSetDifficulty}
          onOpenCampaignMap={handleOpenCampaignMap}
          onStartExtraction={handleStartExtraction}
          onStartBossRush={handleStartBossRush}
          onDeploySkirmish={handleDeploySkirmish}
          onDeployRange={handleDeployRange}
          onOpenBastion={() => handleOpenBastion('loadout')}
          onOpenArchives={handleOpenArchives}
          onReplayIntro={handleReplayIntro}
          onOpenSettings={() => handleOpenSettingsFromTitle('graphics')}
          onOpenControls={() => handleOpenSettingsFromTitle('controls')}
        />
      )}

      {/* Minimalist Tactical HUD (In-Game) */}
      {snapshot.mode !== 'title' &&
        snapshot.mode !== 'campaign_map' &&
        snapshot.mode !== 'intro' &&
        snapshot.mode !== 'archives' &&
        snapshot.mode !== 'photo' &&
        snapshot.mode !== 'extraction_result' &&
        snapshot.mode !== 'boss_rush_result' &&
        !showEndingFlow && (
          <TacticalHud
            snapshot={snapshot}
            profilerOpen={profilerOpen}
            labOpen={labOpen}
            onSelectWeapon={handleSelectWeapon}
            onToggleOrdnance={handleToggleOrdnance}
            onDeployTurret={handleDeployTurret}
            onOpenBastion={handleOpenBastion}
            onOpenCampaignMap={handleOpenCampaignMap}
            onSkipComms={handleSkipComms}
            onToggleInfiniteAmmo={handleToggleInfiniteAmmo}
            onResetArena={handleResetArena}
            onSetArenaMode={handleSetArenaMode}
            onToggleLab={() => setLabOpen((prev) => !prev)}
            onOpenSettings={handleOpenSettingsInGame}
            onToggleProfiler={() => setProfilerOpen((prev) => !prev)}
            onToggleMute={handleToggleMute}
          />
        )}

      {/* Tactical Combat Lab Drawer ([B]) */}
      {showLabDrawer && (
        <CombatLabDrawer
          director={snapshot.director}
          onClose={() => setLabOpen(false)}
          onSetArenaMode={handleSetArenaMode}
          onSpawnEnemy={handleSpawnLabEnemy}
          onToggleAiPaused={handleToggleAiPaused}
          onToggleGodMode={handleToggleGodMode}
          onClearEnemies={handleClearEnemies}
          onResetArena={handleResetArena}
          onGrantLevel={handleGrantLevel}
          onGrantSkillPoints={handleGrantSkillPoints}
          onGrantResources={handleGrantResources}
          onDropLegendary={handleDropLegendary}
          onDropModCrate={handleDropModCrate}
          onResetSave={handleResetSave}
          onUnlockAllMissions={handleUnlockAllMissions}
          onJumpToMission={handleJumpToMission}
          onCompleteObjective={handleCompleteObjective}
          onUnlockAllLogs={handleUnlockAllLogs}
          onFightBoss={handleFightBoss}
          onBossNextPhase={handleBossNextPhase}
          onBossInstantStagger={handleBossInstantStagger}
          onBossLowHp={handleBossLowHp}
          onOpenProtocolTerminal={handleOpenProtocolTerminal}
          onSetMusicOverride={handleLabSetMusicOverride}
          onTriggerHorrorStinger={handleLabHorrorStinger}
          onTriggerLegendaryChime={handleLabLegendaryChime}
          onTriggerBulletTimeSweep={handleLabBulletTimeSweep}
          onPlayDropIntro={handleReplayIntro}
          onJumpExtractionWave5={handleJumpExtractionWave5}
          onLaunchBossRush={handleStartBossRush}
          onUnlockSampleAchievement={handleUnlockSampleAchievement}
          onEnterPhotoMode={handleEnterPhotoMode}
        />
      )}

      {/* Station HELIOS-9 Orbital War-Map & Black-Box Codex */}
      {showCampaignMap && (
        <CampaignMapModal
          rpg={snapshot.rpg}
          powerScore={snapshot.effectiveStats.powerScore}
          difficulty={snapshot.difficulty}
          onSetDifficulty={handleSetDifficulty}
          onToggleNgPlusOverdrive={handleToggleNgPlusOverdrive}
          onLaunchMission={handleLaunchMission}
          onOpenBastion={() => handleOpenBastion('loadout')}
          onClose={handleCloseCampaignMap}
        />
      )}

      {/* Mission Debrief (Victory) & Operation Failed Modal */}
      {showDebriefOrFailed && (
        <MissionDebriefModal
          debrief={snapshot.mode === 'debrief' ? snapshot.debrief : null}
          failure={snapshot.mode === 'mission_failed' ? snapshot.missionFailure : null}
          onDeployNextMission={handleLaunchMission}
          onRetryMission={handleRetryMission}
          onOpenBastion={() => handleOpenBastion('loadout')}
          onOpenWarMap={handleOpenCampaignMap}
        />
      )}

      {/* Phase 6 Final Protocol Choice, Live 3D Ending Cutscene Letterbox & Epilogue Dossier */}
      {showEndingFlow && (
        <EndingModals
          protocolChoice={snapshot.mode === 'protocol_choice' ? snapshot.protocolChoice : null}
          cutscene={snapshot.mode === 'ending_cutscene' ? snapshot.endingCutscene : null}
          epilogue={snapshot.mode === 'epilogue' ? snapshot.epilogue : null}
          onSelectProtocol={handleSelectEndingProtocol}
          onCloseProtocolChoice={handleCloseProtocolChoice}
          onSkipCutscene={handleSkipEndingCutscene}
          onCloseEpilogue={handleCloseEpilogueToMap}
        />
      )}

      {/* The Bastion Armory & Skill Tree Modal ([TAB]) */}
      {showBastionModal && (
        <BastionModal
          rpg={snapshot.rpg}
          effectiveStats={snapshot.effectiveStats}
          saveSlots={snapshot.saveSlots}
          activeSlotIndex={snapshot.activeSlotIndex}
          initialTab={bastionInitialTab}
          onClose={handleCloseBastion}
          onOpenWarMap={handleOpenCampaignMap}
          onEquipItem={handleEquipItem}
          onToggleLock={handleToggleLock}
          onScrapItem={handleScrapItem}
          onUpgradeItem={handleUpgradeItem}
          onReforgeItem={handleReforgeItem}
          onInstallMod={handleInstallMod}
          onRemoveMod={handleRemoveMod}
          onScrapMod={handleScrapMod}
          onUnlockSkill={handleUnlockSkill}
          onRespecSkills={handleRespecSkills}
          onSetDifficulty={handleSetDifficulty}
          onToggleNgPlusOverdrive={handleToggleNgPlusOverdrive}
          onSetLootFilter={handleSetLootFilter}
          onSaveNow={handleSaveNow}
          onSwitchSaveSlot={handleSwitchSaveSlot}
          onExportSaveJson={handleExportSaveJson}
          onImportSaveJson={handleImportSaveJson}
        />
      )}

      {/* Top-Left Engineering Telemetry Profiler (F3) */}
      {profilerOpen && <TelemetryProfiler telemetry={snapshot.telemetry} />}

      {/* Graphics & Controls Settings Modal */}
      {showSettingsModal && (
        <SettingsModal
          mode={snapshot.mode}
          initialTab={modalInitialTab}
          settings={settings}
          audioSettings={audioSettings}
          onSelectPreset={handleSelectPreset}
          onUpdateSettings={handleUpdateSettings}
          onUpdateAudioSettings={handleUpdateAudioSettings}
          onTest3DSweep={handleTest3DSweep}
          onClose={handleCloseModal}
          onResetArena={handleResetArena}
          onReturnToTitle={handleReturnToTitle}
        />
      )}

      {/* Signal Lost Game Over Summary Modal */}
      {snapshot.mode === 'gameover' && snapshot.runSummary && (
        <SignalLostModal
          summary={snapshot.runSummary}
          onRedeploy={handleRedeploy}
          onSwitchToRange={handleDeployRange}
          onReturnToTitle={handleReturnToTitle}
        />
      )}

      {/* Phase 8 Archives & Tactical Bestiary Modal */}
      {showArchives && <ArchivesModal rpg={snapshot.rpg} onClose={handleCloseArchives} />}

      {/* Phase 8 Overlays: Drop-Pod Intro, Briefing, Extraction, Boss Rush, Photo Mode & Achievement Toasts */}
      <EndgameOverlays
        dropPodIntro={snapshot.dropPodIntro}
        onSkipIntro={handleSkipIntro}
        showQuickBriefing={snapshot.showQuickBriefing}
        extractionStash={snapshot.extractionStash}
        extractionDecision={snapshot.extractionDecision}
        extractionResult={snapshot.extractionResult}
        onExtractNow={handleExtractNow}
        onPushDeeper={handlePushDeeper}
        onCloseExtractionResult={handleCloseExtractionResult}
        bossRush={snapshot.bossRush}
        bossRushResult={snapshot.bossRushResult}
        onSkipIntermission={handleSkipIntermission}
        onCloseBossRushResult={handleCloseBossRushResult}
        photoMode={snapshot.photoMode}
        onUpdatePhotoSettings={handleUpdatePhotoSettings}
        onCapturePhotoPng={handleCapturePhotoPng}
        onExitPhotoMode={handleExitPhotoMode}
        achievementToasts={snapshot.achievementToasts}
      />

      {/* Direct-DOM High-Frequency Tactical Reticle */}
      <TacticalReticle ref={reticleRef} />
    </div>
  );
}
