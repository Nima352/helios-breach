import * as THREE from 'three';
import type { ActId } from '../../types/campaign';
import type {
  BossAudioHooks,
  BossId,
  BossIntroBannerState,
  BossRuntimeContext,
  BossTelemetrySnapshot,
} from '../../types/bosses';
import type { Damageable } from '../../types/combat';
import type { CombatVFX } from '../combat/CombatVFX';
import type { BaseBossController, BossCameraOverride } from './BaseBossController';
import { BossTelegraphVFX } from './BossTelegraphVFX';
import { HeliosPrimeBoss } from './HeliosPrimeBoss';
import { SeraphNullBoss } from './SeraphNullBoss';
import { Warden07Boss } from './Warden07Boss';

export function getBossIdForAct(act: ActId): BossId {
  if (act === 1) return 'warden_07';
  if (act === 2) return 'seraph_null';
  return 'helios_prime';
}

export interface StandaloneBossOptions {
  spawnPos?: { x: number; z: number };
  arenaRadius?: number;
}

/**
 * PHASE 6 BESPOKE BOSS ENCOUNTER ENGINE & ADAPTER:
 * Manages lifecycle, pooled GLSL telegraph VFX, Phase 8 `spawnStandaloneBoss()` hook,
 * Act III `onAct3BossDefeated()` terminal hook, and strict `.dispose()` memory hygiene.
 */
export class BespokeBossManager {
  private readonly scene: THREE.Scene;
  private readonly vfx: CombatVFX;
  private readonly audio: BossAudioHooks;
  private readonly telegraph: BossTelegraphVFX;

  private activeBoss: BaseBossController | null = null;
  private notifiedDefeat = false;
  private arenaRadiusOverride = 18.5;

  private readonly defeatListeners = new Set<(bossId: BossId, pos: THREE.Vector3) => void>();
  private readonly act3DefeatedListeners = new Set<() => void>();

  constructor(scene: THREE.Scene, vfx: CombatVFX, audio: BossAudioHooks) {
    this.scene = scene;
    this.vfx = vfx;
    this.audio = audio;
    this.telegraph = new BossTelegraphVFX(scene);
  }

  public onBossDefeated(cb: (bossId: BossId, pos: THREE.Vector3) => void): () => void {
    this.defeatListeners.add(cb);
    return () => {
      this.defeatListeners.delete(cb);
    };
  }

  public onAct3BossDefeated(cb: () => void): () => void {
    this.act3DefeatedListeners.add(cb);
    return () => {
      this.act3DefeatedListeners.delete(cb);
    };
  }

  /** Spawns an Act I/II/III Campaign Boss. */
  public spawnActBoss(
    act: ActId,
    level: number,
    spawnPos: { x: number; z: number } = { x: 0, z: -8 },
    arenaRadius = 18.5,
  ): BaseBossController {
    return this.spawnStandaloneBoss(getBossIdForAct(act), level, {
      spawnPos,
      arenaRadius,
    });
  }

  /**
   * PHASE 8 APEX BOSS RUSH HOOK & LAB DEV ENTRYPOINT:
   * Spawns any of the 3 bespoke multi-phase Act Bosses cleanly in any arena.
   */
  public spawnStandaloneBoss(
    bossId: BossId,
    level: number,
    options: StandaloneBossOptions = {},
  ): BaseBossController {
    this.clearBoss();
    const spawnPos = options.spawnPos ?? { x: 0, z: -8.5 };
    this.arenaRadiusOverride = options.arenaRadius ?? 18.5;
    this.notifiedDefeat = false;

    if (bossId === 'warden_07') {
      this.activeBoss = new Warden07Boss(
        this.scene,
        this.telegraph,
        this.vfx,
        this.audio,
        level,
        spawnPos,
      );
    } else if (bossId === 'seraph_null') {
      this.activeBoss = new SeraphNullBoss(
        this.scene,
        this.telegraph,
        this.vfx,
        this.audio,
        level,
        spawnPos,
      );
    } else {
      this.activeBoss = new HeliosPrimeBoss(
        this.scene,
        this.telegraph,
        this.vfx,
        this.audio,
        level,
        spawnPos,
      );
    }

    return this.activeBoss;
  }

  public getActiveBoss(): BaseBossController | null {
    return this.activeBoss;
  }

  public hasActiveBoss(): boolean {
    return this.activeBoss !== null && !this.activeBoss.isFullyDefeated();
  }

  public isBossAlive(): boolean {
    return this.activeBoss !== null && this.activeBoss.isAlive();
  }

  public getDamageables(): Damageable[] {
    if (!this.activeBoss || this.activeBoss.isFullyDefeated()) return [];
    const list: Damageable[] = [];
    if (this.activeBoss.isAlive()) {
      list.push(this.activeBoss);
    }
    const extras = this.activeBoss.getExtraDamageables();
    for (let i = 0; i < extras.length; i++) {
      if (extras[i].isAlive()) {
        list.push(extras[i]);
      }
    }
    return list;
  }

  public getTelemetrySnapshot(): BossTelemetrySnapshot | null {
    if (!this.activeBoss || this.activeBoss.isFullyDefeated()) return null;
    return this.activeBoss.getTelemetrySnapshot();
  }

  public getIntroBanner(): BossIntroBannerState | null {
    if (!this.activeBoss || this.activeBoss.isFullyDefeated()) return null;
    return this.activeBoss.getIntroBanner();
  }

  public getIntroCameraOverride(): BossCameraOverride | null {
    if (!this.activeBoss || this.activeBoss.isFullyDefeated()) return null;
    return this.activeBoss.getIntroCameraOverride();
  }

  // --- Tactical Lab Test Suite Controls ---
  public forceNextPhase(ctx: BossRuntimeContext): boolean {
    if (!this.activeBoss || !this.activeBoss.isAlive()) return false;
    this.activeBoss.forceNextPhase(ctx);
    return true;
  }

  public forceInstantStagger(): boolean {
    if (!this.activeBoss || !this.activeBoss.isAlive()) return false;
    this.activeBoss.triggerStagger(4.0, 'SYSTEM STAGGERED');
    return true;
  }

  public setBossLowHp(): boolean {
    if (!this.activeBoss || !this.activeBoss.isAlive()) return false;
    this.activeBoss.setHpFraction(0.05);
    return true;
  }

  public update(dt: number, elapsedTime: number, ctx: BossRuntimeContext): void {
    this.telegraph.update(dt, elapsedTime);
    if (!this.activeBoss) return;

    const effectiveCtx: BossRuntimeContext = {
      ...ctx,
      arenaRadius: this.arenaRadiusOverride || ctx.arenaRadius,
    };

    this.activeBoss.update(dt, elapsedTime, effectiveCtx);

    if (this.activeBoss.isFullyDefeated() && !this.notifiedDefeat) {
      this.notifiedDefeat = true;
      const defeatedId = this.activeBoss.bossId;
      const defeatedPos = this.activeBoss.position.clone();
      for (const cb of this.defeatListeners) {
        cb(defeatedId, defeatedPos);
      }
      if (defeatedId === 'helios_prime') {
        for (const cb of this.act3DefeatedListeners) {
          cb();
        }
      }
      // Cleanly dispose defeated rig immediately after shatter completes
      this.clearBoss();
    }
  }

  public clearBoss(): void {
    if (this.activeBoss) {
      this.activeBoss.dispose();
      this.activeBoss = null;
    }
    this.telegraph.clearAll();
    this.audio.onBossLaserSweep(false);
    this.notifiedDefeat = false;
  }

  public dispose(): void {
    this.clearBoss();
    this.telegraph.dispose();
  }
}
