import type { ActId } from '../../types/campaign';
import type { EliteAffixId, EnemyArchetypeId, EnemySpawnRequest } from '../../types/enemies';

export interface BossEncounterContext {
  spawnEnemy: (req: EnemySpawnRequest) => string | null;
  triggerComms: (scriptId: string) => void;
  onCameraShake: (trauma: number) => void;
}

export interface ActiveActBossRecord {
  act: ActId;
  enemyId: string;
  bossName: string;
  bossDesignation: string;
  halfHealthTriggered: boolean;
  defeated: boolean;
}

export interface ActBossBlueprint {
  act: ActId;
  bossName: string;
  bossDesignation: string;
  archetypeId: EnemyArchetypeId;
  scaleMult: number;
  hpMult: number;
  affixes: EliteAffixId[];
  reinforcementPacks: Array<{ archetypeId: EnemyArchetypeId; count: number }>;
  halfHealthCommsId: string;
}

export const ACT_BOSS_BLUEPRINTS: Record<ActId, ActBossBlueprint> = {
  1: {
    act: 1,
    bossName: 'WARDEN-07',
    bossDesignation: 'CRYO-MECH PROTOTYPE // ACT I GUARDIAN',
    archetypeId: 'RIOT_MECH',
    scaleMult: 1.48,
    hpMult: 2.35,
    affixes: ['CRYO_CARAPACE', 'OVERCLOCKED'],
    reinforcementPacks: [
      { archetypeId: 'SWARM_HUSK', count: 3 },
      { archetypeId: 'SHIELD_DRONE', count: 1 },
    ],
    halfHealthCommsId: 'boss_half_generic',
  },
  2: {
    act: 2,
    bossName: 'SERAPH-NULL',
    bossDesignation: 'ARCHIVE SENTINEL // ACT II GUARDIAN',
    archetypeId: 'APEX_BRUTE',
    scaleMult: 1.32,
    hpMult: 2.65,
    affixes: ['PHASING', 'VOLTAIC'],
    reinforcementPacks: [
      { archetypeId: 'STALKER', count: 2 },
      { archetypeId: 'SHIELD_DRONE', count: 2 },
    ],
    halfHealthCommsId: 'boss_half_generic',
  },
  3: {
    act: 3,
    bossName: 'HELIOS PRIME',
    bossDesignation: 'RIFT SINGULARITY AVATAR // FINAL BOSS',
    archetypeId: 'APEX_BRUTE',
    scaleMult: 1.5,
    hpMult: 3.2,
    affixes: ['VOLTAIC', 'OVERCLOCKED', 'VAMPIRIC'],
    reinforcementPacks: [
      { archetypeId: 'SHIELD_DRONE', count: 2 },
      { archetypeId: 'STALKER', count: 2 },
      { archetypeId: 'ACID_SPITTER', count: 2 },
    ],
    halfHealthCommsId: 'm9_boss_half',
  },
};

/**
 * PHASE 6 EXPANSION SEAM:
 * Routes Act I (M03), Act II (M06), and Act III (M09) boss climaxes through a single
 * clean adapter so Phase 6 can swap in bespoke multi-phase 3D boss rigs & the 3-Ending
 * Singularity Protocol Terminal with ZERO campaign/engine refactoring.
 */
export class BossEncounterAdapter {
  private activeBoss: ActiveActBossRecord | null = null;
  private act3DefeatedListeners = new Set<() => void>();

  /** Phase 6 hook: subscribe to Act III Finale boss defeat (opens 3-Ending Protocol Terminal). */
  public onAct3BossDefeated(cb: () => void): () => void {
    this.act3DefeatedListeners.add(cb);
    return () => {
      this.act3DefeatedListeners.delete(cb);
    };
  }

  public getActiveBoss(): ActiveActBossRecord | null {
    return this.activeBoss;
  }

  public isBossAlive(): boolean {
    return this.activeBoss !== null && !this.activeBoss.defeated;
  }

  public startActBossEncounter(
    act: ActId,
    spawnPos: { x: number; z: number },
    missionLevel: number,
    ctx: BossEncounterContext,
  ): ActiveActBossRecord | null {
    const bp = ACT_BOSS_BLUEPRINTS[act];
    const enemyId = ctx.spawnEnemy({
      archetypeId: bp.archetypeId,
      x: spawnPos.x,
      z: spawnPos.z,
      level: missionLevel + 2,
      isElite: true,
      affixes: bp.affixes,
      immediate: true,
      customName: bp.bossName,
      customDesignation: bp.bossDesignation,
      scaleMultiplier: bp.scaleMult,
      hpMultiplier: bp.hpMult,
      forceBossBar: true,
    });

    if (!enemyId) return null;

    this.activeBoss = {
      act,
      enemyId,
      bossName: bp.bossName,
      bossDesignation: bp.bossDesignation,
      halfHealthTriggered: false,
      defeated: false,
    };
    ctx.onCameraShake(0.65);
    return this.activeBoss;
  }

  /** Evaluates 50% HP phase transition & reinforcement spawn. */
  public notifyBossHealthRatio(
    enemyId: string,
    hpRatio: number,
    missionLevel: number,
    ctx: BossEncounterContext,
  ): void {
    if (!this.activeBoss || this.activeBoss.enemyId !== enemyId || this.activeBoss.defeated) {
      return;
    }
    if (!this.activeBoss.halfHealthTriggered && hpRatio <= 0.52) {
      this.activeBoss.halfHealthTriggered = true;
      const bp = ACT_BOSS_BLUEPRINTS[this.activeBoss.act];
      ctx.triggerComms(bp.halfHealthCommsId);
      ctx.onCameraShake(0.5);
      for (const pack of bp.reinforcementPacks) {
        for (let i = 0; i < pack.count; i++) {
          ctx.spawnEnemy({
            archetypeId: pack.archetypeId,
            level: missionLevel,
            isElite: false,
            immediate: false,
          });
        }
      }
    }
  }

  /** Marks active boss defeated and fires Phase 6 Act 3 hook if applicable. */
  public notifyEnemyKilled(enemyId: string): boolean {
    if (!this.activeBoss || this.activeBoss.enemyId !== enemyId) {
      return false;
    }
    this.activeBoss.defeated = true;
    if (this.activeBoss.act === 3) {
      for (const cb of this.act3DefeatedListeners) {
        cb();
      }
    }
    return true;
  }

  public forceCompleteBoss(): void {
    if (this.activeBoss) {
      this.activeBoss.defeated = true;
      if (this.activeBoss.act === 3) {
        for (const cb of this.act3DefeatedListeners) {
          cb();
        }
      }
    }
  }

  public reset(): void {
    this.activeBoss = null;
  }
}
