import type { BossId } from '../../types/bosses';
import type { MissionId } from '../../types/campaign';
import type {
  BossRushMedal,
  BossRushRecords,
  BossRushResultSnapshot,
  BossRushRuntimeState,
  BossRushSplit,
} from '../../types/endgame';
import type { PlayerRPGState } from '../../types/rpg';

export interface BossRushStageDef {
  bossId: BossId;
  missionId: MissionId;
  label: string;
}

export const BOSS_RUSH_STAGES: readonly BossRushStageDef[] = [
  { bossId: 'warden_07', missionId: 3, label: 'WARDEN-07' },
  { bossId: 'seraph_null', missionId: 6, label: 'SERAPH-NULL' },
  { bossId: 'helios_prime', missionId: 9, label: 'HELIOS PRIME' },
] as const;

export const MEDAL_THRESHOLDS_MS = {
  platinum: 4.5 * 60 * 1000, // < 04:30.000 & 0 deaths
  gold: 6.5 * 60 * 1000, // < 06:30.000
  silver: 9.0 * 60 * 1000, // < 09:00.000
} as const;

export const MEDAL_RANK_ORDER: Record<BossRushMedal, number> = {
  none: 0,
  bronze: 1,
  silver: 2,
  gold: 3,
  platinum: 4,
};

export function computeBossRushMedal(totalTimeMs: number, deaths: number): BossRushMedal {
  if (totalTimeMs <= MEDAL_THRESHOLDS_MS.platinum && deaths === 0) return 'platinum';
  if (totalTimeMs <= MEDAL_THRESHOLDS_MS.gold) return 'gold';
  if (totalTimeMs <= MEDAL_THRESHOLDS_MS.silver) return 'silver';
  return 'bronze';
}

export function formatSpeedrunTime(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const mins = Math.floor(safe / 60000);
  const secs = Math.floor((safe % 60000) / 1000);
  const millis = safe % 1000;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function formatDeltaSeconds(deltaMs: number): string {
  const sign = deltaMs <= 0 ? '-' : '+';
  return `${sign}${(Math.abs(deltaMs) / 1000).toFixed(2)}s`;
}

/**
 * MODE 3: APEX BOSS RUSH
 * Timed 3-boss speedrun gauntlet (WARDEN-07 -> SERAPH-NULL -> HELIOS PRIME)
 * with live MM:SS.mmm splits, PB deltas, 12s intermission resupply, and Medal persistence.
 */
export class ApexBossRushMode {
  private state: BossRushRuntimeState = {
    active: false,
    stageIndex: 0,
    totalElapsedMs: 0,
    stageElapsedMs: 0,
    deaths: 0,
    isIntermission: false,
    intermissionRemainingSec: 0,
    splits: [],
    pbTotalMs: null,
  };

  public isActive(): boolean {
    return this.state.active;
  }

  public isIntermission(): boolean {
    return this.state.active && this.state.isIntermission;
  }

  public getCurrentStage(): BossRushStageDef {
    return BOSS_RUSH_STAGES[this.state.stageIndex];
  }

  public getStateSnapshot(): BossRushRuntimeState | null {
    if (!this.state.active) return null;
    return {
      ...this.state,
      splits: this.state.splits.map((s) => ({ ...s })),
    };
  }

  public start(rpg: PlayerRPGState): BossRushStageDef {
    const records = rpg.bossRushRecords;
    const splits: BossRushSplit[] = BOSS_RUSH_STAGES.map((st) => ({
      bossId: st.bossId,
      label: st.label,
      elapsedMs: null,
      pbMs: records?.bestSplitsMs?.[st.bossId] ?? null,
      deltaMs: null,
    }));

    this.state = {
      active: true,
      stageIndex: 0,
      totalElapsedMs: 0,
      stageElapsedMs: 0,
      deaths: 0,
      isIntermission: false,
      intermissionRemainingSec: 0,
      splits,
      pbTotalMs: records?.bestTotalTimeMs ?? rpg.campaignState.bestBossRushTimeMs ?? null,
    };
    return BOSS_RUSH_STAGES[0];
  }

  public stop(): void {
    this.state.active = false;
    this.state.isIntermission = false;
  }

  public update(dt: number, paused: boolean): 'none' | 'advance_stage' {
    if (!this.state.active || paused) return 'none';
    if (this.state.isIntermission) {
      this.state.intermissionRemainingSec = Math.max(0, this.state.intermissionRemainingSec - dt);
      if (this.state.intermissionRemainingSec <= 0) {
        return 'advance_stage';
      }
      return 'none';
    }
    const deltaMs = Math.max(0, dt * 1000);
    this.state.totalElapsedMs += deltaMs;
    this.state.stageElapsedMs += deltaMs;
    return 'none';
  }

  public recordBossDefeated(): 'intermission' | 'victory' {
    const split = this.state.splits[this.state.stageIndex];
    if (split) {
      split.elapsedMs = Math.round(this.state.stageElapsedMs);
      split.deltaMs = split.pbMs !== null ? split.elapsedMs - split.pbMs : null;
    }

    if (this.state.stageIndex < 2) {
      this.state.isIntermission = true;
      this.state.intermissionRemainingSec = 12;
      return 'intermission';
    }
    return 'victory';
  }

  public advanceNextStage(): BossRushStageDef {
    this.state.isIntermission = false;
    this.state.intermissionRemainingSec = 0;
    this.state.stageElapsedMs = 0;
    this.state.stageIndex = Math.min(2, this.state.stageIndex + 1) as 0 | 1 | 2;
    return BOSS_RUSH_STAGES[this.state.stageIndex];
  }

  public recordDeath(): void {
    if (this.state.active) this.state.deaths += 1;
  }

  public finalizeVictory(rpg: PlayerRPGState): BossRushResultSnapshot {
    const totalMs = Math.round(this.state.totalElapsedMs);
    const medal = computeBossRushMedal(totalMs, this.state.deaths);
    const prevRecords: BossRushRecords = rpg.bossRushRecords ?? {
      bestTotalTimeMs: rpg.campaignState.bestBossRushTimeMs ?? null,
      bestSplitsMs: { warden_07: null, seraph_null: null, helios_prime: null },
      bestMedal: 'none',
      clears: 0,
    };

    const isNewPb = prevRecords.bestTotalTimeMs === null || totalMs < prevRecords.bestTotalTimeMs;
    const nextSplits = { ...prevRecords.bestSplitsMs };
    for (const sp of this.state.splits) {
      if (sp.elapsedMs !== null) {
        const prev = nextSplits[sp.bossId];
        if (prev === null || sp.elapsedMs < prev) {
          nextSplits[sp.bossId] = sp.elapsedMs;
        }
      }
    }

    const bestMedal =
      MEDAL_RANK_ORDER[medal] >= MEDAL_RANK_ORDER[prevRecords.bestMedal]
        ? medal
        : prevRecords.bestMedal;

    rpg.bossRushRecords = {
      bestTotalTimeMs: isNewPb ? totalMs : prevRecords.bestTotalTimeMs,
      bestSplitsMs: nextSplits,
      bestMedal,
      clears: prevRecords.clears + 1,
    };
    rpg.campaignState.bestBossRushTimeMs = rpg.bossRushRecords.bestTotalTimeMs;

    const rewardCredits =
      medal === 'platinum' ? 4500 : medal === 'gold' ? 2800 : medal === 'silver' ? 1600 : 900;
    const rewardRiftCores =
      medal === 'platinum' ? 10 : medal === 'gold' ? 6 : medal === 'silver' ? 3 : 2;
    rpg.currencies.credits += rewardCredits;
    rpg.currencies.riftCores += rewardRiftCores;

    const snapshot: BossRushResultSnapshot = {
      totalTimeMs: totalMs,
      medal,
      deaths: this.state.deaths,
      splits: this.state.splits.map((s) => ({ ...s })),
      isNewPb,
      rewardCredits,
      rewardRiftCores,
      ngPlusScaled: Boolean(rpg.campaignState.ngPlusOverdrive),
    };
    this.stop();
    return snapshot;
  }
}
