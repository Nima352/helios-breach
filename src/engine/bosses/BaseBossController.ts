import * as THREE from 'three';
import type { ActId } from '../../types/campaign';
import type {
  BossAudioHooks,
  BossId,
  BossIntroBannerState,
  BossPhaseIndex,
  BossRuntimeContext,
  BossTelemetrySnapshot,
  BossWeakpoint,
} from '../../types/bosses';
import type { Damageable, DamagePacket, DamageResult } from '../../types/combat';
import type { CombatVFX } from '../combat/CombatVFX';
import type { BossTelegraphVFX } from './BossTelegraphVFX';

export const STAGGER_DAMAGE_MULTIPLIER = 1.85;
export const DEFAULT_STAGGER_DURATION_SEC = 4.0;
export const BOSS_INTRO_DURATION_SEC = 2.2;
export const BOSS_PHASE_TRANSITION_SEC = 1.4;
export const BOSS_DEATH_DURATION_SEC = 3.2;

/**
 * Pure helper (unit-tested in BossAndEndings.test.ts):
 * Computes posture increment & whether a posture break occurs.
 */
export function evaluatePostureGain(
  currentPosture: number,
  gain: number,
  alreadyStaggered: boolean,
  maxPosture = 100,
): { nextPosture: number; triggeredStagger: boolean } {
  if (alreadyStaggered || gain <= 0) {
    return { nextPosture: currentPosture, triggeredStagger: false };
  }
  const next = currentPosture + gain;
  if (next >= maxPosture) {
    return { nextPosture: maxPosture, triggeredStagger: true };
  }
  return { nextPosture: next, triggeredStagger: false };
}

/**
 * Pure helper (unit-tested in BossAndEndings.test.ts):
 * Computes target phase index (1 | 2 | 3) based on remaining HP ratio & thresholds.
 */
export function computeBossPhaseFromRatio(
  hpRatio: number,
  thresholds: readonly number[],
): BossPhaseIndex {
  let phase = 1;
  for (let i = 0; i < thresholds.length; i++) {
    if (hpRatio <= thresholds[i]) {
      phase = i + 2;
    }
  }
  return Math.min(3, phase) as BossPhaseIndex;
}

export interface BossConfig {
  bossId: BossId;
  name: string;
  subtitle: string;
  act: ActId;
  actLabel: string;
  accentHex: string;
  level: number;
  baseHp: number;
  baseShield: number;
  radius: number;
  height: number;
  totalPhases: 2 | 3;
  phaseThresholds: number[];
  staggerDurationSec?: number;
}

export interface BossCameraOverride {
  targetX: number;
  targetY: number;
  targetZ: number;
  camOffsetX: number;
  camOffsetY: number;
  camOffsetZ: number;
  blend: number; // 0..1
}

/**
 * Abstract base class for all 3 bespoke multi-phase 3D Act Bosses.
 * Implements `IDamageable` + Posture/Stagger break + Awakening Camera Pan +
 * Phase Transition Shockwaves + Multi-Stage Slow-Motion Death Shatter + clean `.dispose()`.
 */
export abstract class BaseBossController implements Damageable {
  public readonly id: string;
  public readonly kind = 'enemy' as const;
  public readonly position = new THREE.Vector3();
  public readonly radius: number;
  public readonly height: number;
  public hp: number;
  public maxHp: number;
  public shield: number;
  public maxShield: number;
  public isConductive = true;
  public isWet = false;

  public readonly bossId: BossId;
  public readonly config: BossConfig;
  public readonly root = new THREE.Group();

  protected readonly scene: THREE.Scene;
  protected readonly telegraph: BossTelegraphVFX;
  protected readonly vfx: CombatVFX;
  protected readonly audio: BossAudioHooks;
  protected readonly disposables: Array<{ dispose: () => void }> = [];

  protected phase: BossPhaseIndex = 1;
  protected posture = 0;
  protected readonly maxPosture = 100;
  protected isStaggered = false;
  protected staggerTimer = 0;
  protected readonly staggerDuration: number;

  protected introTimer = BOSS_INTRO_DURATION_SEC;
  protected phaseTransitionTimer = 0;
  protected invulnerableReason: string | null = null;
  protected activeCastName: string | null = null;
  protected hitFlashTimer = 0;
  protected yaw = 0;
  protected animTime = 0;

  protected dying = false;
  protected deathTimer = 0;
  protected deathBlastStep = 0;
  protected fullyDefeated = false;

  protected readonly weakpoints: BossWeakpoint[] = [];
  protected readonly extraDamageables: Damageable[] = [];
  protected readonly bossLight: THREE.PointLight;
  protected pendingPhaseShiftCtx: BossRuntimeContext | null = null;

  constructor(
    scene: THREE.Scene,
    telegraph: BossTelegraphVFX,
    vfx: CombatVFX,
    audio: BossAudioHooks,
    config: BossConfig,
    spawnPos: { x: number; z: number },
  ) {
    this.scene = scene;
    this.telegraph = telegraph;
    this.vfx = vfx;
    this.audio = audio;
    this.config = config;
    this.bossId = config.bossId;
    this.id = `boss_${config.bossId}_${Math.floor(Math.random() * 9999)}`;

    const lvlScale = 1 + Math.max(0, config.level - 1) * 0.125;
    this.maxHp = Math.round(config.baseHp * lvlScale);
    this.hp = this.maxHp;
    this.maxShield = Math.round(config.baseShield * lvlScale);
    this.shield = this.maxShield;
    this.radius = config.radius;
    this.height = config.height;
    this.staggerDuration = config.staggerDurationSec ?? DEFAULT_STAGGER_DURATION_SEC;

    this.position.set(spawnPos.x, 0, spawnPos.z);
    this.root.position.copy(this.position);
    this.scene.add(this.root);

    this.bossLight = new THREE.PointLight(new THREE.Color(config.accentHex).getHex(), 4.5, 16, 1.5);
    this.bossLight.position.set(0, config.height * 0.65, 0);
    this.root.add(this.bossLight);

    this.audio.onBossIntroRoar(this.bossId);
  }

  protected track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  public isAlive(): boolean {
    return !this.dying && !this.fullyDefeated && this.hp > 0;
  }

  public isFullyDefeated(): boolean {
    return this.fullyDefeated;
  }

  public isDying(): boolean {
    return this.dying;
  }

  public getExtraDamageables(): Damageable[] {
    return this.extraDamageables;
  }

  public getCritCenter(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.position.x, this.height * 0.62, this.position.z);
  }

  public getIntroBanner(): BossIntroBannerState | null {
    if (this.introTimer <= 0 || this.dying) return null;
    return {
      bossId: this.bossId,
      actLabel: this.config.actLabel,
      name: this.config.name,
      subtitle: this.config.subtitle,
      accentHex: this.config.accentHex,
      progress: 1 - this.introTimer / BOSS_INTRO_DURATION_SEC,
    };
  }

  public getIntroCameraOverride(): BossCameraOverride | null {
    if (this.introTimer <= 0 || this.dying) return null;
    const p = 1 - this.introTimer / BOSS_INTRO_DURATION_SEC;
    // Smooth bell curve: pan onto boss (0..0.28), hold framing (0.28..0.72), glide back (0.72..1.0)
    const blend =
      p < 0.25 ? p / 0.25 : p > 0.72 ? Math.max(0, (1 - p) / 0.28) : 1.0;
    return {
      targetX: this.position.x,
      targetY: this.height * 0.45,
      targetZ: this.position.z,
      camOffsetX: 9.5,
      camOffsetY: 11.5,
      camOffsetZ: 12.0,
      blend: blend * blend * (3 - 2 * blend),
    };
  }

  public applyDamage(packet: DamagePacket): DamageResult {
    if (!this.isAlive()) {
      return {
        appliedDamage: 0,
        shieldDamage: 0,
        hpDamage: 0,
        killed: false,
        wasCrit: false,
        wasWetSynergy: false,
        wasCryoShatter: false,
        remainingHp: 0,
        remainingShield: 0,
      };
    }

    // Invulnerable during phase shield/roar
    if (this.invulnerableReason !== null || this.phaseTransitionTimer > 0) {
      this.pendingPhaseShiftCtx?.emitCallout(
        packet.hitPoint.x,
        packet.hitPoint.y + 0.8,
        packet.hitPoint.z,
        'IMMUNE',
        'armored',
        this.invulnerableReason ?? 'PHASE SHIFT',
      );
      return {
        appliedDamage: 0,
        shieldDamage: 0,
        hpDamage: 0,
        killed: false,
        wasCrit: false,
        wasWetSynergy: false,
        wasCryoShatter: false,
        wasArmored: true,
        remainingHp: this.hp,
        remainingShield: this.shield,
      };
    }

    let dmg = packet.amount;
    let wasCrit = Boolean(packet.isCrit);

    if (this.isStaggered) {
      dmg *= STAGGER_DAMAGE_MULTIPLIER;
      wasCrit = true;
    }

    // Deflected Cyan Boss Projectiles deal huge shield shred & massive Posture!
    let postureGain = Math.min(4.2, dmg / Math.max(40, this.maxHp * 0.012));
    if (packet.fromDeflect) {
      dmg = Math.max(dmg, this.maxHp * 0.045);
      postureGain = 35;
      if (this.shield > 0) {
        this.shield = Math.max(0, this.shield - this.maxShield * 0.45);
      }
      this.pendingPhaseShiftCtx?.emitCallout(
        this.position.x,
        this.height + 0.7,
        this.position.z,
        'PARRY COUNTER!',
        'deflect',
        '+35% POSTURE',
      );
    }

    const totalDmg = Math.max(1, Math.round(dmg));
    let shieldDamage = 0;
    let hpDamage = 0;

    if (this.shield > 0) {
      const shieldMult = packet.damageType === 'arc' || packet.damageType === 'plasma' ? 1.35 : 1.0;
      const eff = Math.round(totalDmg * shieldMult);
      shieldDamage = Math.min(this.shield, eff);
      this.shield -= shieldDamage;
      const overflow = Math.max(0, eff - shieldDamage);
      hpDamage = Math.min(this.hp, Math.round(overflow / shieldMult));
    } else {
      hpDamage = Math.min(this.hp, totalDmg);
    }

    this.hp = Math.max(0, this.hp - hpDamage);
    this.hitFlashTimer = 0.09;
    this.addPosture(postureGain);

    // Check phase progression
    if (this.hp > 0) {
      const targetPhase = computeBossPhaseFromRatio(
        this.hp / this.maxHp,
        this.config.phaseThresholds,
      );
      if (targetPhase > this.phase && this.pendingPhaseShiftCtx) {
        this.enterPhase(targetPhase, this.pendingPhaseShiftCtx);
      }
    }

    let killed = false;
    if (this.hp <= 0 && !this.dying) {
      killed = true;
      this.beginDeathSequence();
    }

    return {
      appliedDamage: shieldDamage + hpDamage,
      shieldDamage,
      hpDamage,
      killed,
      wasCrit,
      wasWetSynergy: false,
      wasCryoShatter: false,
      remainingHp: this.hp,
      remainingShield: this.shield,
    };
  }

  public addPosture(amount: number): void {
    if (!this.isAlive() || this.invulnerableReason !== null) return;
    const res = evaluatePostureGain(this.posture, amount, this.isStaggered, this.maxPosture);
    this.posture = res.nextPosture;
    if (res.triggeredStagger) {
      this.triggerStagger(this.staggerDuration, 'SYSTEM STAGGERED');
    }
  }

  public triggerStagger(durationSec = this.staggerDuration, label = 'SYSTEM STAGGERED'): void {
    if (!this.isAlive()) return;
    this.isStaggered = true;
    this.posture = this.maxPosture;
    this.staggerTimer = durationSec;
    this.activeCastName = null;
    this.telegraph.hideAllLasers();
    this.audio.onBossStagger(this.bossId);
    this.onEnterStagger();
    if (this.pendingPhaseShiftCtx) {
      this.pendingPhaseShiftCtx.onHitStop(0.06);
      this.pendingPhaseShiftCtx.onCameraShake(0.45);
      this.pendingPhaseShiftCtx.onChromaticPulse(0.5);
      this.pendingPhaseShiftCtx.emitCallout(
        this.position.x,
        this.height + 1.0,
        this.position.z,
        label,
        'stagger',
        '1.85x DAMAGE',
      );
    }
    this.vfx.spawnHitSparks(
      new THREE.Vector3(this.position.x, this.height * 0.5, this.position.z),
      new THREE.Vector3(0, 1, 0),
      0xffd700,
      20,
    );
  }

  protected enterPhase(nextPhase: BossPhaseIndex, ctx: BossRuntimeContext): void {
    if (nextPhase <= this.phase) return;
    this.phase = nextPhase;
    this.phaseTransitionTimer = BOSS_PHASE_TRANSITION_SEC;
    this.isStaggered = false;
    this.staggerTimer = 0;
    this.posture = Math.min(this.posture, 30);
    this.activeCastName = `PHASE ${nextPhase} OVERDRIVE`;
    this.telegraph.clearAll();

    // Push player safely back on phase transition shockwave
    const dx = ctx.playerPos.x - this.position.x;
    const dz = ctx.playerPos.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 8.5 && dist > 0.01) {
      ctx.applyPlayerPull((dx / dist) * 14, (dz / dist) * 14);
    }

    this.telegraph.spawnEnergyRing(
      this.position.x,
      this.position.z,
      11,
      14,
      0,
      new THREE.Color(this.config.accentHex).getHex(),
      1.2,
    );
    ctx.onCameraShake(0.65);
    ctx.onChromaticPulse(0.6);
    this.audio.onBossPhaseShift(this.bossId, nextPhase);
    this.onPhaseEntered(nextPhase, ctx);
  }

  // --- Lab Dev Tools Controls ---
  public forceNextPhase(ctx: BossRuntimeContext): void {
    if (!this.isAlive()) return;
    const nextIdx = Math.min(this.config.totalPhases, this.phase + 1) as BossPhaseIndex;
    if (nextIdx > this.phase) {
      const thresh = this.config.phaseThresholds[nextIdx - 2] ?? 0.3;
      this.hp = Math.min(this.hp, Math.max(1, Math.round(this.maxHp * (thresh - 0.02))));
      this.shield = 0;
      this.enterPhase(nextIdx, ctx);
    }
  }

  public setHpFraction(fraction: number): void {
    if (!this.isAlive()) return;
    this.invulnerableReason = null;
    this.shield = 0;
    this.hp = Math.max(1, Math.round(this.maxHp * Math.max(0.01, Math.min(1, fraction))));
  }

  protected beginDeathSequence(): void {
    this.dying = true;
    this.deathTimer = 0;
    this.deathBlastStep = 0;
    this.isStaggered = false;
    this.activeCastName = null;
    this.invulnerableReason = null;
    this.telegraph.clearAll();
    this.audio.onBossDeathExplosion(false);
    this.pendingPhaseShiftCtx?.onHitStop(0.09);
    this.pendingPhaseShiftCtx?.onCameraShake(0.75);
    this.onDeathStart();
  }

  public update(dt: number, elapsedTime: number, ctx: BossRuntimeContext): void {
    this.pendingPhaseShiftCtx = ctx;
    this.animTime = elapsedTime;
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);

    // 1. Multi-stage slow-motion boss death shatter
    if (this.dying) {
      this.deathTimer += dt;
      this.updateDeathAnimation(dt, elapsedTime, ctx);
      const stepTarget = Math.floor(this.deathTimer / 0.55);
      if (stepTarget > this.deathBlastStep && this.deathTimer < BOSS_DEATH_DURATION_SEC - 0.4) {
        this.deathBlastStep = stepTarget;
        const ox = this.position.x + (Math.random() - 0.5) * 2.4;
        const oy = 0.8 + Math.random() * (this.height * 0.75);
        const oz = this.position.z + (Math.random() - 0.5) * 2.4;
        this.vfx.spawnExplosion(
          new THREE.Vector3(ox, oy, oz),
          3.4,
          new THREE.Color(this.config.accentHex).getHex(),
        );
        this.telegraph.spawnWreckageBurst(ox, oy, oz, 6);
        this.audio.onBossDeathExplosion(false);
        ctx.onCameraShake(0.45);
        ctx.onHitStop(0.04);
      }

      if (this.deathTimer >= BOSS_DEATH_DURATION_SEC && !this.fullyDefeated) {
        this.fullyDefeated = true;
        this.vfx.spawnExplosion(
          new THREE.Vector3(this.position.x, this.height * 0.5, this.position.z),
          7.0,
          0xffd700,
        );
        this.telegraph.spawnWreckageBurst(this.position.x, this.height * 0.5, this.position.z, 22);
        this.audio.onBossDeathExplosion(true);
        ctx.onCameraShake(0.95);
        ctx.onChromaticPulse(0.85);
        ctx.setArenaLightMood(null, 1.0);
        this.root.visible = false;
      }
      return;
    }

    // 2. Boss Awakening Intro Pan (2.2s)
    if (this.introTimer > 0) {
      this.introTimer = Math.max(0, this.introTimer - dt);
      this.facePoint(ctx.playerPos.x, ctx.playerPos.z, dt * 4);
      this.updateRigVisuals(dt, elapsedTime, true);
      return;
    }

    // 3. Phase Transition Shockwave Hold (1.4s)
    if (this.phaseTransitionTimer > 0) {
      this.phaseTransitionTimer = Math.max(0, this.phaseTransitionTimer - dt);
      if (this.phaseTransitionTimer <= 0) {
        this.activeCastName = null;
      }
      this.updateRigVisuals(dt, elapsedTime, false);
      return;
    }

    // 4. Staggered Break State (4.0s vulnerable window)
    if (this.isStaggered) {
      this.staggerTimer -= dt;
      if (Math.random() < dt * 7) {
        this.vfx.spawnHitSparks(
          new THREE.Vector3(
            this.position.x + (Math.random() - 0.5) * 1.6,
            this.height * 0.45,
            this.position.z + (Math.random() - 0.5) * 1.6,
          ),
          new THREE.Vector3(0, 1, 0),
          0xffd700,
          4,
        );
      }
      if (this.staggerTimer <= 0) {
        this.isStaggered = false;
        this.staggerTimer = 0;
        this.posture = 0;
        this.onExitStagger();
      }
      this.updateRigVisuals(dt, elapsedTime, false);
      return;
    }

    // Slow posture decay while active (keeps sustained pressure rewarding)
    if (this.posture > 0) {
      this.posture = Math.max(0, this.posture - dt * 1.6);
    }

    // 5. Evaluate pooled Expanding Energy Rings against Player (Jet-Dash i-frames!)
    this.checkEnergyRingsAgainstPlayer(ctx);

    // 6. Subclass boss AI & articulated rig update
    this.updateBossAI(dt, elapsedTime, ctx);
    this.updateRigVisuals(dt, elapsedTime, false);
  }

  protected checkEnergyRingsAgainstPlayer(ctx: BossRuntimeContext): void {
    const rings = this.telegraph.getActiveRings();
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (!r.active || r.damage <= 0) continue;
      const dist = Math.hypot(ctx.playerPos.x - r.x, ctx.playerPos.z - r.z);
      const bandDist = Math.abs(dist - r.currentRadius);
      if (bandDist <= r.bandThickness * 0.6) {
        if (ctx.playerDashInvulnerable) {
          if (!r.evadedPlayer) {
            r.evadedPlayer = true;
            ctx.triggerPerfectEvadeAtPlayer();
          }
        } else if (!r.hitPlayer) {
          r.hitPlayer = true;
          ctx.damagePlayer(r.damage, r.x, r.z, 7.5);
        }
      }
    }
  }

  protected facePoint(tx: number, tz: number, lerpAlpha: number): void {
    const targetYaw = Math.atan2(tx - this.position.x, tz - this.position.z);
    let delta = targetYaw - this.yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    this.yaw += delta * Math.min(1, lerpAlpha);
    this.root.rotation.y = this.yaw;
  }

  protected clampToArena(margin = 2.6, arenaRadius = 18.5): void {
    const maxR = Math.max(6, arenaRadius - margin);
    const len = Math.hypot(this.position.x, this.position.z);
    if (len > maxR) {
      this.position.x = (this.position.x / len) * maxR;
      this.position.z = (this.position.z / len) * maxR;
    }
    this.root.position.set(this.position.x, this.root.position.y, this.position.z);
  }

  public getTelemetrySnapshot(): BossTelemetrySnapshot {
    const remainingWp = this.weakpoints.filter((w) => !w.destroyed).length;
    return {
      bossId: this.bossId,
      name: this.config.name,
      subtitle: this.config.subtitle,
      act: this.config.act,
      level: this.config.level,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      shield: Math.ceil(this.shield),
      maxShield: this.maxShield,
      posture: Math.round(this.posture),
      maxPosture: this.maxPosture,
      isStaggered: this.isStaggered,
      staggerRemaining: Number(Math.max(0, this.staggerTimer).toFixed(1)),
      staggerDuration: this.staggerDuration,
      phase: this.phase,
      totalPhases: this.config.totalPhases,
      phaseThresholds: this.config.phaseThresholds,
      activeCastName: this.activeCastName,
      invulnerableReason: this.invulnerableReason,
      weakpointsRemaining: remainingWp,
      weakpointsTotal: this.weakpoints.length,
      isDying: this.dying,
    };
  }

  protected abstract updateBossAI(
    dt: number,
    elapsedTime: number,
    ctx: BossRuntimeContext,
  ): void;

  protected abstract updateRigVisuals(
    dt: number,
    elapsedTime: number,
    isIntro: boolean,
  ): void;

  protected onPhaseEntered(_phase: BossPhaseIndex, _ctx: BossRuntimeContext): void {}
  protected onEnterStagger(): void {}
  protected onExitStagger(): void {}
  protected onDeathStart(): void {}
  protected updateDeathAnimation(_dt: number, _elapsedTime: number, _ctx: BossRuntimeContext): void {}

  public dispose(): void {
    this.telegraph.clearAll();
    this.root.parent?.remove(this.root);
    for (const item of this.disposables) {
      item.dispose();
    }
    this.disposables.length = 0;
  }
}
