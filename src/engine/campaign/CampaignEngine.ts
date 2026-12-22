import * as THREE from 'three';
import type {
  CampaignAudioHooks,
  MissionDebriefResult,
  MissionDefinition,
  MissionFailureResult,
  MissionId,
  MissionRuntimeSnapshot,
  MissionWavePack,
} from '../../types/campaign';
import type { EnemyDeathEvent, EnemySpawnRequest } from '../../types/enemies';
import { DIFFICULTY_CONFIGS, type InventoryGearItem, type PlayerRPGState } from '../../types/rpg';
import { generateWeaponInstance } from '../rpg/ItemGenerator';
import { WEAPON_ORDER } from '../weapons/WeaponCatalog';
import {
  BIOME_PROFILES,
  computeMissionRank,
  getMissionById,
  getNextMissionId,
  isRankBetter,
} from './MissionRegistry';
import type { NarrativeSystem } from './NarrativeSystem';
import type { ObjectiveSystem } from './ObjectiveSystem';
import type { BossEncounterAdapter } from './BossEncounterAdapter';

interface PendingStageSpawn {
  req: EnemySpawnRequest;
  delaySec: number;
}

export interface CampaignEngineCallbacks {
  spawnEnemy: (req: EnemySpawnRequest) => string | null;
  spawnBespokeBoss?: (act: 1 | 2 | 3, spawnPos: { x: number; z: number }, level: number) => void;
  onAct3FinaleBossDefeated?: () => void;
  clearEnemies: () => void;
  onStageChanged: () => void;
  onMissionVictory: (debrief: MissionDebriefResult, rewardItem: InventoryGearItem) => void;
  onMissionFailed: (failure: MissionFailureResult) => void;
  onCameraShake: (trauma: number) => void;
  onSaveProgress: () => void;
}

/**
 * Orchestrates the 9-Mission / 3-Act Story Campaign lifecycle:
 * - Chains objective stages cleanly (clear_sector -> hack -> destroy_nodes -> defend_core -> boss_climax -> extract)
 * - Drives curated enemy packs scaled to mission recommendedLevel + DifficultyTier
 * - Routes Act I/II/III bosses through BossEncounterAdapter (Phase 6 expansion seam)
 * - Evaluates Tactical Rank (S/A/B/C), rolls mission completion loot & persists unlocks/logs
 */
export class CampaignEngine {
  private activeMission: MissionDefinition | null = null;
  private stageIndex = 0;
  private missionElapsedSec = 0;
  private stageElapsedSec = 0;
  private pendingSpawns: PendingStageSpawn[] = [];
  private killsInMission = 0;
  private elitesInMission = 0;
  private damageTakenInMission = 0;
  private logCollectedThisRun = false;
  private collectedLogCodeThisRun: string | undefined = undefined;
  private isExtracting = false;
  private finished = false;
  private coreDamageTimer = 0;

  constructor(
    private readonly objectives: ObjectiveSystem,
    private readonly narrative: NarrativeSystem,
    private readonly bossAdapter: BossEncounterAdapter,
    private readonly audioHooks: CampaignAudioHooks,
    private readonly callbacks: CampaignEngineCallbacks,
  ) {}

  public isActive(): boolean {
    return this.activeMission !== null && !this.finished;
  }

  public getActiveMission(): MissionDefinition | null {
    return this.activeMission;
  }

  public startMission(missionId: MissionId, rpg: PlayerRPGState): MissionDefinition {
    const mission = getMissionById(missionId);
    this.activeMission = mission;
    this.stageIndex = 0;
    this.missionElapsedSec = 0;
    this.stageElapsedSec = 0;
    this.pendingSpawns.length = 0;
    this.killsInMission = 0;
    this.elitesInMission = 0;
    this.damageTakenInMission = 0;
    this.logCollectedThisRun = false;
    this.collectedLogCodeThisRun = undefined;
    this.isExtracting = false;
    this.finished = false;
    this.coreDamageTimer = 0;

    this.bossAdapter.reset();
    this.objectives.clearAll();
    const alreadyCollected = mission.blackBoxLogId
      ? rpg.campaignState.collectedLogs.includes(mission.blackBoxLogId)
      : false;
    this.objectives.setupMissionBlackBox(mission, alreadyCollected);

    this.narrative.triggerScript(mission.introCommsId, true);
    this.beginStage(0, rpg);
    return mission;
  }

  public stopCampaign(): void {
    this.activeMission = null;
    this.pendingSpawns.length = 0;
    this.bossAdapter.reset();
    this.objectives.clearAll();
    this.narrative.clearAll();
    this.finished = false;
  }

  private beginStage(index: number, rpg: PlayerRPGState): void {
    if (!this.activeMission) return;
    const stage = this.activeMission.stages[index];
    if (!stage) return;

    this.stageIndex = index;
    this.stageElapsedSec = 0;
    this.pendingSpawns.length = 0;
    this.objectives.setupStage(stage, this.activeMission.recommendedLevel);

    if (stage.onStartCommsId) {
      this.narrative.triggerScript(stage.onStartCommsId);
    }

    const diffCfg = DIFFICULTY_CONFIGS[rpg.difficulty];
    const baseMissionLevel = rpg.campaignState.ngPlusOverdrive
      ? Math.max(rpg.level, 35, this.activeMission.recommendedLevel)
      : this.activeMission.recommendedLevel;
    const scaledLevel = Math.max(1, Math.min(55, baseMissionLevel + diffCfg.enemyLevelOffset));

    // Queue stage enemy packs (in NG+ Overdrive, promote extra Elites!)
    this.enqueuePacks(stage.wavePacks, scaledLevel, Boolean(rpg.campaignState.ngPlusOverdrive));

    // Boss climax routes cleanly through Phase 6 BespokeBossManager (or fallback adapter)
    if (stage.type === 'boss_climax') {
      const spawnPos = stage.positions[0] ?? { x: 0, z: -10 };
      if (this.callbacks.spawnBespokeBoss) {
        this.callbacks.spawnBespokeBoss(this.activeMission.act, spawnPos, scaledLevel);
      } else {
        this.bossAdapter.startActBossEncounter(this.activeMission.act, spawnPos, scaledLevel, {
          spawnEnemy: (req) => this.callbacks.spawnEnemy(req),
          triggerComms: (id) => this.narrative.triggerScript(id),
          onCameraShake: (t) => this.callbacks.onCameraShake(t),
        });
      }
    }

    this.callbacks.onStageChanged();
  }

  private enqueuePacks(packs: MissionWavePack[], level: number, ngPlusOverdrive = false): void {
    for (let p = 0; p < packs.length; p++) {
      const pack = packs[p];
      const baseDelay = pack.delaySec ?? 0.4;
      for (let i = 0; i < pack.count; i++) {
        const promoteNgElite = ngPlusOverdrive && !pack.isElite && i === 0 && pack.count >= 2;
        this.pendingSpawns.push({
          delaySec: baseDelay + i * 0.42,
          req: {
            archetypeId: pack.archetypeId,
            level,
            isElite: Boolean(pack.isElite) || promoteNgElite,
            affixes: pack.affixes ? [...pack.affixes] : [],
            immediate: false,
          },
        });
      }
    }
  }

  public recordPlayerDamage(amount: number): void {
    if (!this.isActive()) return;
    this.damageTakenInMission += Math.max(0, amount);
  }

  public recordBlackBoxCollected(logId: string, logCode: string, rpg: PlayerRPGState): void {
    this.logCollectedThisRun = true;
    this.collectedLogCodeThisRun = logCode;
    if (!rpg.campaignState.collectedLogs.includes(logId)) {
      rpg.campaignState.collectedLogs.push(logId);
      this.callbacks.onSaveProgress();
    }
    this.narrative.triggerScript('log_decrypted');
  }

  public notifyEnemyKilled(evt: EnemyDeathEvent): void {
    if (!this.isActive()) return;
    this.killsInMission++;
    if (evt.isElite) this.elitesInMission++;
    this.objectives.recordEnemyKill();

    const wasBoss = this.bossAdapter.notifyEnemyKilled(evt.enemyId);
    if (wasBoss) {
      this.objectives.markBossDefeated();
    }
  }

  /** Called by GameEngine when a Phase 6 Bespoke Multi-Phase Act Boss completes its shatter sequence. */
  public notifyBespokeBossDefeated(rpg: PlayerRPGState): void {
    if (!this.activeMission || this.finished) return;
    this.killsInMission++;
    this.elitesInMission++;
    this.objectives.markBossDefeated();
    if (this.activeMission.act === 3 && this.callbacks.onAct3FinaleBossDefeated) {
      this.finished = true;
      this.callbacks.onAct3FinaleBossDefeated();
      return;
    }
    this.advanceOrFinishMission(rpg);
  }

  public notifyBossHealthRatio(enemyId: string, hpRatio: number, rpg: PlayerRPGState): void {
    if (!this.activeMission || this.finished) return;
    const diffCfg = DIFFICULTY_CONFIGS[rpg.difficulty];
    const scaledLevel = Math.max(1, this.activeMission.recommendedLevel + diffCfg.enemyLevelOffset);
    this.bossAdapter.notifyBossHealthRatio(enemyId, hpRatio, scaledLevel, {
      spawnEnemy: (req) => this.callbacks.spawnEnemy(req),
      triggerComms: (id) => this.narrative.triggerScript(id),
      onCameraShake: (t) => this.callbacks.onCameraShake(t),
    });
  }

  /** Lab Dev Tool: instantly completes current objective stage (or extracts mission). */
  public labCompleteCurrentObjective(rpg: PlayerRPGState): void {
    if (!this.activeMission || this.finished) return;
    const stage = this.activeMission.stages[this.stageIndex];
    if (!stage) return;

    this.pendingSpawns.length = 0;
    if (stage.type === 'clear_sector' || stage.type === 'boss_climax') {
      this.callbacks.clearEnemies();
      if (stage.type === 'boss_climax') {
        this.bossAdapter.forceCompleteBoss();
      }
    }
    this.objectives.forceCompleteStage();
    this.advanceOrFinishMission(rpg);
  }

  public triggerOperativeKIA(): void {
    if (!this.activeMission || this.finished) return;
    this.finished = true;
    const stage = this.activeMission.stages[this.stageIndex];
    this.audioHooks.onMissionFailed();
    this.callbacks.onMissionFailed({
      missionId: this.activeMission.id,
      missionCode: this.activeMission.code,
      missionName: this.activeMission.name,
      reason: 'OPERATIVE KIA',
      stageTitle: stage?.title ?? 'COMBAT OPERATION',
      elapsedSec: Math.round(this.missionElapsedSec),
      kills: this.killsInMission,
    });
  }

  public update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    activeEnemyCount: number,
    pendingDropCount: number,
    enemiesNearCoreCount: number,
    rpg: PlayerRPGState,
  ): void {
    if (!this.activeMission || this.finished) return;

    this.missionElapsedSec += dt;
    this.stageElapsedSec += dt;

    // Drip-feed curated stage enemy packs
    for (let i = this.pendingSpawns.length - 1; i >= 0; i--) {
      if (this.stageElapsedSec >= this.pendingSpawns[i].delaySec) {
        const id = this.callbacks.spawnEnemy(this.pendingSpawns[i].req);
        if (id !== null) {
          this.pendingSpawns.splice(i, 1);
        }
      }
    }

    // Reactor Core enemy pressure damage (M5 Defend Core)
    if (enemiesNearCoreCount > 0 && this.objectives.getCoreIntegrity() !== null) {
      this.coreDamageTimer += dt;
      if (this.coreDamageTimer >= 0.65) {
        this.coreDamageTimer = 0;
        const destroyed = this.objectives.damageReactorCore(14 * enemiesNearCoreCount);
        if (destroyed) {
          this.finished = true;
          const stage = this.activeMission.stages[this.stageIndex];
          this.audioHooks.onMissionFailed();
          this.callbacks.onMissionFailed({
            missionId: this.activeMission.id,
            missionCode: this.activeMission.code,
            missionName: this.activeMission.name,
            reason: 'REACTOR CORE MELTDOWN',
            stageTitle: stage?.title ?? 'DEFEND GEOTHERMAL CORE',
            elapsedSec: Math.round(this.missionElapsedSec),
            kills: this.killsInMission,
          });
          return;
        }
      }
    }

    // Update 3D ObjectiveSystem
    const res = this.objectives.update(
      dt,
      elapsedTime,
      playerPos,
      activeEnemyCount,
      pendingDropCount + this.pendingSpawns.length,
    );
    this.isExtracting = res.isExtracting;

    // Auto-complete clear_sector if all queued enemies in the stage were spawned and eliminated
    const currentStage = this.activeMission.stages[this.stageIndex];
    const clearSectorAllDead =
      currentStage?.type === 'clear_sector' &&
      this.stageElapsedSec > 2.0 &&
      this.pendingSpawns.length === 0 &&
      pendingDropCount === 0 &&
      activeEnemyCount === 0;

    if (res.stageCompleted || clearSectorAllDead) {
      this.advanceOrFinishMission(rpg);
    }
  }

  private advanceOrFinishMission(rpg: PlayerRPGState): void {
    if (!this.activeMission || this.finished) return;
    const prevStage = this.activeMission.stages[this.stageIndex];
    if (prevStage?.onCompleteCommsId) {
      this.narrative.triggerScript(prevStage.onCompleteCommsId);
    }

    const nextIdx = this.stageIndex + 1;
    if (nextIdx < this.activeMission.stages.length) {
      this.audioHooks.onObjectiveComplete();
      this.beginStage(nextIdx, rpg);
      return;
    }

    // Mission Complete!
    this.finished = true;
    const m = this.activeMission;
    const key = String(m.id);
    const prevRecord = rpg.campaignState.completedMissions[key];
    const isFirstClear = !prevRecord;
    const reward = isFirstClear ? m.firstClearReward : m.repeatReward;

    const coreInfo = this.objectives.getCoreIntegrity();
    const rank = computeMissionRank(
      this.missionElapsedSec,
      m.parTimeSec,
      this.damageTakenInMission,
      coreInfo ? coreInfo.ratio : 1,
    );
    const clearTimeMs = Math.round(this.missionElapsedSec * 1000);

    // Persist best rank & time
    if (!prevRecord) {
      rpg.campaignState.completedMissions[key] = { bestRank: rank, bestTimeMs: clearTimeMs };
    } else {
      rpg.campaignState.completedMissions[key] = {
        bestRank: isRankBetter(rank, prevRecord.bestRank) ? rank : prevRecord.bestRank,
        bestTimeMs: Math.min(prevRecord.bestTimeMs, clearTimeMs),
      };
    }

    // Unlock next mission if applicable
    const nextId = getNextMissionId(m.id);
    let newlyUnlockedMissionId: MissionId | null = null;
    let newlyUnlockedMissionName: string | null = null;
    if (nextId !== null && !rpg.campaignState.unlockedMissions.includes(nextId)) {
      rpg.campaignState.unlockedMissions.push(nextId);
      rpg.campaignState.unlockedMissions.sort((a, b) => a - b);
      newlyUnlockedMissionId = nextId;
      newlyUnlockedMissionName = getMissionById(nextId).name;
    }

    // Award currencies & guaranteed completion weapon roll
    rpg.currencies.credits += reward.credits;
    rpg.currencies.scrap += reward.scrap;
    rpg.currencies.riftCores += reward.riftCores;

    const randWeapon = WEAPON_ORDER[Math.floor(Math.random() * WEAPON_ORDER.length)];
    const rewardItem = generateWeaponInstance(
      randWeapon,
      Math.max(rpg.level, m.recommendedLevel),
      reward.guaranteedRarity,
    );

    this.narrative.triggerScript(m.victoryCommsId);
    this.audioHooks.onMissionComplete(rank);
    this.callbacks.onSaveProgress();

    const debrief: MissionDebriefResult = {
      missionId: m.id,
      missionCode: m.code,
      missionName: m.name,
      act: m.act,
      biome: m.biome,
      rank,
      clearTimeMs,
      parTimeSec: m.parTimeSec,
      kills: this.killsInMission,
      elitesSlain: this.elitesInMission,
      damageTaken: Math.round(this.damageTakenInMission),
      isFirstClear,
      logCollectedInMission: this.logCollectedThisRun,
      logCode: this.collectedLogCodeThisRun,
      creditsAwarded: reward.credits,
      scrapAwarded: reward.scrap,
      riftCoresAwarded: reward.riftCores,
      xpAwarded: reward.xpBonus,
      rewardItemName: rewardItem.name,
      rewardItemRarity: rewardItem.rarity,
      newlyUnlockedMissionId,
      newlyUnlockedMissionName,
      isAct3Finale: m.id === 9,
      allSixLogsCollected: rpg.campaignState.collectedLogs.length >= 6,
    };

    this.callbacks.onMissionVictory(debrief, rewardItem);
  }

  public getRuntimeSnapshot(playerPos: THREE.Vector3): MissionRuntimeSnapshot | null {
    if (!this.activeMission) return null;
    const stage = this.activeMission.stages[this.stageIndex];
    if (!stage) return null;

    const prog = this.objectives.getProgress();
    const core = this.objectives.getCoreIntegrity();
    const bb = this.objectives.getBlackBoxProximity(playerPos);

    return {
      active: !this.finished,
      missionId: this.activeMission.id,
      missionCode: this.activeMission.code,
      act: this.activeMission.act,
      missionName: this.activeMission.name,
      sectorName: this.activeMission.sectorName,
      biome: this.activeMission.biome,
      biomeLabel: BIOME_PROFILES[this.activeMission.biome].label,
      recommendedLevel: this.activeMission.recommendedLevel,
      stageIndex: this.stageIndex,
      stageCount: this.activeMission.stages.length,
      stageType: stage.type,
      objectiveTitle: stage.title,
      objectiveSubtitle: stage.subtitle,
      progressCurrent: Number(prog.current.toFixed(1)),
      progressTarget: prog.target,
      progressFraction: prog.fraction,
      elapsedSec: Math.round(this.missionElapsedSec),
      coreHp: core ? core.hp : null,
      coreMaxHp: core ? core.maxHp : null,
      ventReady: this.objectives.isVentReady(),
      ventCooldownSec: Number(this.objectives.getVentCooldown().toFixed(1)),
      blackBoxPresent: bb.present,
      blackBoxCollected: bb.collected,
      blackBoxDistance: bb.distance,
      blackBoxCanInteract: bb.canInteract,
      extracting: this.isExtracting,
      isBossActive: this.bossAdapter.isBossAlive(),
      killsInMission: this.killsInMission,
      elitesInMission: this.elitesInMission,
    };
  }
}
