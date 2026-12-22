import * as THREE from 'three';
import type {
  CombatEventBus,
  Damageable,
  DamageCalloutStyle,
  LockTargetProjection,
  OrdnanceRuntimeState,
  WeaponId,
  WeaponRuntimeState,
} from '../../types/combat';
import type { AABB2D, WeaponHudSnapshot, WeaponSlotSummary } from '../../types/game';
import type { VanguardOperative } from '../entities/VanguardOperative';
import type { SectorController } from '../campaign/SectorBuilder';
import type { IsometricCamera } from '../camera/IsometricCamera';
import { WEAPON_CATALOG, WEAPON_ORDER, createInitialWeaponState } from '../weapons/WeaponCatalog';
import { advanceMeleeCombo, evaluateActiveReload } from './CombatMath';
import { RollingDpsTracker } from './HitStopManager';
import type { ActiveHazardPatch, CombatVFX } from './CombatVFX';
import type { DestructionSystem } from './DestructionSystem';

import type { EffectivePlayerStats, PlayerRPGState } from '../../types/rpg';

export interface CombatCallbacks {
  onCameraShake: (trauma: number) => void;
  onHitStop: (seconds: number) => void;
  onChromaticPulse: (strength: number) => void;
  onKillReward: (kind: Damageable['kind']) => void;
  onHudDirty: () => void;
  onWeaponCrit?: (
    hitPoint: THREE.Vector3,
    targetId: string,
    damageDealt: number,
    forceSolar?: boolean,
  ) => void;
  onBladeFinisher?: (pos: THREE.Vector3, aimYaw: number) => void;
  onConsumeAmbushCloak?: () => boolean;
  isBulletTimeCritBoost?: () => boolean;
  onSingularityDoubleImplode?: (center: THREE.Vector3) => void;
}

interface PendingMissile {
  delay: number;
  spreadIdx: number;
  targetPos: THREE.Vector3;
  targetId: string | null;
  targetRef: Damageable | null;
  isOvercharged: boolean;
}

interface LockEntry {
  target: Damageable;
  count: number;
}

const _muzzle = new THREE.Vector3();
const _eject = new THREE.Vector3();
const _aimFwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _hitPt = new THREE.Vector3();
const _critPos = new THREE.Vector3();
const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function rayIntersectAABB2D(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  box: AABB2D,
  maxDist: number,
): number {
  let tmin = 0;
  let tmax = maxDist;

  if (Math.abs(dx) < 1e-6) {
    if (ox < box.minX || ox > box.maxX) return -1;
  } else {
    const invD = 1 / dx;
    let t1 = (box.minX - ox) * invD;
    let t2 = (box.maxX - ox) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return -1;
  }

  if (Math.abs(dz) < 1e-6) {
    if (oz < box.minZ || oz > box.maxZ) return -1;
  } else {
    const invD = 1 / dz;
    let t1 = (box.minZ - oz) * invD;
    let t2 = (box.maxZ - oz) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return -1;
  }

  return tmin >= 0 ? tmin : -1;
}

function rayIntersectCircle2D(
  ox: number,
  oz: number,
  dx: number,
  dz: number,
  cx: number,
  cz: number,
  radius: number,
  maxDist: number,
): number {
  const fx = ox - cx;
  const fz = oz - cz;
  const b = 2 * (fx * dx + fz * dz);
  const c = fx * fx + fz * fz - radius * radius;
  const disc = b * b - 4 * c;
  if (disc < 0) return -1;
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) * 0.5;
  if (t1 >= 0 && t1 <= maxDist) return t1;
  const t2 = (-b + sqrtD) * 0.5;
  if (t2 >= 0 && t2 <= maxDist) return t2;
  return -1;
}

export class CombatSystem {
  public readonly states: Record<WeaponId, WeaponRuntimeState>;
  public activeWeaponId: WeaponId = 'carbine';
  public previousWeaponId: WeaponId = 'shotgun';
  public deflectActiveTimer = 0; // Pre-wired 160ms parry/deflect window for Phase 3 projectiles!
  public infiniteAmmo = false;

  public readonly ordnance: OrdnanceRuntimeState = {
    activeType: 'frag',
    fragCooldown: 0,
    fragMaxCooldown: 8.0,
    singularityCooldown: 0,
    singularityMaxCooldown: 14.0,
    isAiming: false,
  };

  private readonly dpsTracker = new RollingDpsTracker(3000);
  private fireCooldown = 0;
  private meleeCooldown = 0;
  private readonly meleeCooldownDuration = 0.28;
  private lastHitTimestamp = 0;
  private lastKillTimestamp = 0;

  // Railgun charging & Micro-Pod multi-lock state
  private railChargeSec = 0;
  private lockTimer = 0;
  private readonly locks: LockEntry[] = [];
  private readonly pendingMissiles: PendingMissile[] = [];
  private readonly firePatches: ActiveHazardPatch[] = [];
  private readonly cryoPatches: ActiveHazardPatch[] = [];
  private hazardPatchTickTimer = 0;

  // Tactical laser sightlines (primary + secondary converging Railgun sightline)
  private readonly laserLineA: THREE.Line;
  private readonly laserPosA = new Float32Array(6);
  private readonly laserMatA: THREE.LineBasicMaterial;

  private readonly laserLineB: THREE.Line;
  private readonly laserPosB = new Float32Array(6);
  private readonly laserMatB: THREE.LineBasicMaterial;

  private readonly disposables: Array<{ dispose: () => void }> = [];
  private rpgStats: EffectivePlayerStats | null = null;
  private carbineShotCounter = 0;
  private readonly pendingDoubleImplosions: Array<{ pos: THREE.Vector3; timer: number }> = [];

  public syncRPGStats(rpg: PlayerRPGState, stats: EffectivePlayerStats): void {
    this.rpgStats = stats;
    this.ordnance.fragMaxCooldown = Number((8.0 * stats.grenadeCooldownMult).toFixed(2));
    this.ordnance.singularityMaxCooldown = Number((14.0 * stats.grenadeCooldownMult).toFixed(2));
    for (const wid of WEAPON_ORDER) {
      const cfg = WEAPON_CATALOG[wid];
      const st = this.states[wid];
      const wInst = rpg.equippedWeapons[wid];
      const wEff = stats.weapons[wid];
      st.rarity = wInst.rarity;
      const newMaxAmmo =
        wid === 'plasma_blade'
          ? cfg.magSize
          : Math.max(1, Math.round(cfg.magSize * wEff.magSizeMult));
      if (newMaxAmmo !== st.maxAmmo) {
        const wasFull = st.ammo >= st.maxAmmo;
        st.maxAmmo = newMaxAmmo;
        st.ammo = wasFull ? newMaxAmmo : Math.min(st.ammo, newMaxAmmo);
      }
      const winBonus = wEff.activeReloadWindowBonus * 0.5;
      st.activeReloadWindowStart = Math.max(0.2, cfg.activeReloadStart - winBonus);
      st.activeReloadWindowEnd = Math.min(0.92, cfg.activeReloadEnd + winBonus);
      st.modSlots = [
        {
          slotIndex: 0,
          modId: wInst.mods.barrel?.uid ?? null,
          label: wInst.mods.barrel?.name ?? 'BARREL',
        },
        {
          slotIndex: 1,
          modId: wInst.mods.capacitor?.uid ?? null,
          label: wInst.mods.capacitor?.name ?? 'CAPACITOR',
        },
        {
          slotIndex: 2,
          modId: wInst.mods.core?.uid ?? null,
          label: wInst.mods.core?.name ?? 'CORE',
        },
      ];
    }
  }

  public shaveOrdnanceCooldown(seconds: number): void {
    if (this.ordnance.fragCooldown > 0) {
      this.ordnance.fragCooldown = Math.max(0, this.ordnance.fragCooldown - seconds);
    }
    if (this.ordnance.singularityCooldown > 0) {
      this.ordnance.singularityCooldown = Math.max(
        0,
        this.ordnance.singularityCooldown - seconds,
      );
    }
  }

  public refillActiveMagPercent(ratio: number): void {
    if (this.activeWeaponId === 'plasma_blade') return;
    const st = this.states[this.activeWeaponId];
    const add = Math.max(1, Math.round(st.maxAmmo * ratio));
    st.ammo = Math.min(st.maxAmmo, st.ammo + add);
  }

  constructor(
    scene: THREE.Scene,
    private readonly sector: SectorController,
    private readonly destruction: DestructionSystem,
    private readonly vfx: CombatVFX,
    private readonly events: CombatEventBus,
    private readonly callbacks: CombatCallbacks,
  ) {
    this.states = {
      carbine: createInitialWeaponState('carbine'),
      shotgun: createInitialWeaponState('shotgun'),
      railgun: createInitialWeaponState('railgun'),
      arc_smg: createInitialWeaponState('arc_smg'),
      plasma_blade: createInitialWeaponState('plasma_blade'),
      micro_pod: createInitialWeaponState('micro_pod'),
    };

    const geoA = new THREE.BufferGeometry();
    geoA.setAttribute('position', new THREE.BufferAttribute(this.laserPosA, 3));
    this.laserMatA = new THREE.LineBasicMaterial({
      color: 0xff3b1f,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.laserLineA = new THREE.Line(geoA, this.laserMatA);
    this.laserLineA.frustumCulled = false;
    scene.add(this.laserLineA);

    const geoB = new THREE.BufferGeometry();
    geoB.setAttribute('position', new THREE.BufferAttribute(this.laserPosB, 3));
    this.laserMatB = new THREE.LineBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.laserLineB = new THREE.Line(geoB, this.laserMatB);
    this.laserLineB.frustumCulled = false;
    this.laserLineB.visible = false;
    scene.add(this.laserLineB);

    this.disposables.push(geoA, this.laserMatA, geoB, this.laserMatB);
  }

  public getActiveState(): WeaponRuntimeState {
    return this.states[this.activeWeaponId];
  }

  public isParryWindowActive(): boolean {
    return this.deflectActiveTimer > 0;
  }

  public toggleInfiniteAmmo(): void {
    this.infiniteAmmo = !this.infiniteAmmo;
    if (this.infiniteAmmo) {
      for (const id of WEAPON_ORDER) {
        this.states[id].ammo = this.states[id].maxAmmo;
        this.states[id].isReloading = false;
        this.states[id].reloadProgress = 0;
      }
    }
    this.callbacks.onHudDirty();
  }

  public toggleOrdnanceType(): void {
    this.ordnance.activeType = this.ordnance.activeType === 'frag' ? 'singularity' : 'frag';
    this.events.emit({ type: 'WEAPON_SWAP' });
    this.callbacks.onHudDirty();
  }

  public getRollingDps(nowMs: number): number {
    return this.dpsTracker.getDps(nowMs);
  }

  public recordExternalDamage(amount: number, nowMs: number): void {
    if (amount > 0) {
      this.dpsTracker.record(amount, nowMs);
    }
  }

  public handleGrenadeInput(
    grenadeHeld: boolean,
    grenadeJustReleased: boolean,
    operative: VanguardOperative,
    aimWorld: THREE.Vector3 | null,
  ): void {
    const cd =
      this.ordnance.activeType === 'frag'
        ? this.ordnance.fragCooldown
        : this.ordnance.singularityCooldown;
    const ready = cd <= 0;

    if (grenadeHeld && ready && aimWorld) {
      this.ordnance.isAiming = true;
      operative.getMuzzleWorldPosition(_muzzle);
      this.vfx.updateGrenadePreview(_muzzle, aimWorld, this.ordnance.activeType, true);
    } else if (grenadeJustReleased) {
      this.ordnance.isAiming = false;
      this.vfx.updateGrenadePreview(_muzzle, _muzzle, this.ordnance.activeType, false);
      if (ready && aimWorld) {
        operative.getMuzzleWorldPosition(_muzzle);
        this.vfx.spawnThrownGrenade(_muzzle, aimWorld, this.ordnance.activeType);
        if (this.ordnance.activeType === 'frag') {
          this.ordnance.fragCooldown = this.ordnance.fragMaxCooldown;
        } else {
          this.ordnance.singularityCooldown = this.ordnance.singularityMaxCooldown;
        }
        this.events.emit({
          type: 'GRENADE_THROW',
          position: { x: operative.position.x, y: 1.3, z: operative.position.z },
        });
        this.callbacks.onHudDirty();
      }
    } else if (!grenadeHeld && this.ordnance.isAiming) {
      this.ordnance.isAiming = false;
      this.vfx.updateGrenadePreview(_muzzle, _muzzle, this.ordnance.activeType, false);
    }
  }

  public getCameraZoomFactor(): number {
    const st = this.states.railgun;
    if (this.activeWeaponId === 'railgun' && st.isCharging) {
      return 1 - st.chargeProgress * 0.05; // Tight 5% railgun focus pull-in!
    }
    return 1.0;
  }

  public selectWeapon(id: WeaponId, operative: VanguardOperative): void {
    if (id === this.activeWeaponId) return;
    // Cancel active charge / missile paint cleanly on swap
    this.states.railgun.isCharging = false;
    this.states.railgun.chargeProgress = 0;
    this.railChargeSec = 0;
    this.clearLocks();

    this.previousWeaponId = this.activeWeaponId;
    this.activeWeaponId = id;
    this.fireCooldown = Math.min(this.fireCooldown, 0.12);
    operative.setActiveWeapon(id);
    this.events.emit({ type: 'WEAPON_SWAP', weaponId: id });
    this.callbacks.onHudDirty();
  }

  public cycleWeapon(dir: -1 | 1, operative: VanguardOperative): void {
    const idx = WEAPON_ORDER.indexOf(this.activeWeaponId);
    const next = WEAPON_ORDER[(idx + dir + WEAPON_ORDER.length) % WEAPON_ORDER.length];
    this.selectWeapon(next, operative);
  }

  public swapPreviousWeapon(operative: VanguardOperative): void {
    this.selectWeapon(this.previousWeaponId, operative);
  }

  public handleReloadPress(operative: VanguardOperative): void {
    if (this.activeWeaponId === 'plasma_blade') return;
    const st = this.getActiveState();
    const cfg = WEAPON_CATALOG[this.activeWeaponId];

    if (st.isReloading) {
      // Active Reload timing check!
      const verdict = evaluateActiveReload(
        st.reloadProgress,
        st.activeReloadWindowStart,
        st.activeReloadWindowEnd,
        st.activeReloadFailed,
      );
      if (verdict === 'success') {
        const wEff = this.rpgStats?.weapons[this.activeWeaponId];
        const extraDur = wEff?.overchargeExtraDurationSec ?? 0;
        const extraPct = Math.round(20 + (wEff?.overchargeBonusMult ?? 0) * 100);
        st.isReloading = false;
        st.reloadProgress = 0;
        st.ammo = st.maxAmmo;
        st.activeReloadFailed = false;
        st.overchargeTimer = 3.5 + extraDur;
        this.events.emit({ type: 'ACTIVE_RELOAD_SUCCESS', weaponId: this.activeWeaponId });
        this.vfx.emitDamageNumber({
          worldX: operative.position.x,
          worldY: 2.35,
          worldZ: operative.position.z,
          text: 'PERFECT RELOAD',
          subText: `OVERCHARGED +${extraPct}%`,
          style: 'overcharge',
          isBold: true,
        });
        this.vfx.spawnShockwaveRing(operative.position.x, operative.position.z, 0x00e5ff, 1.7);
        this.callbacks.onHudDirty();
      } else if (verdict === 'fail') {
        st.activeReloadFailed = true;
        // Slight 0.35s reload jam penalty on missed sweet-spot
        st.reloadProgress = Math.max(0.05, st.reloadProgress - 0.35 / cfg.reloadTime);
        this.vfx.emitDamageNumber({
          worldX: operative.position.x,
          worldY: 2.3,
          worldZ: operative.position.z,
          text: 'RELOAD JAM',
          subText: '+0.35s',
          style: 'thermal',
          isBold: false,
        });
        this.events.emit({ type: 'ACTIVE_RELOAD_FAIL', weaponId: this.activeWeaponId });
        this.callbacks.onHudDirty();
      }
      return;
    }

    if (st.ammo >= st.maxAmmo) return;

    this.startReload(operative);
  }

  private startReload(operative: VanguardOperative): void {
    const st = this.getActiveState();
    if (st.isReloading || this.activeWeaponId === 'plasma_blade') return;
    st.isReloading = true;
    st.reloadProgress = 0;
    st.activeReloadFailed = false;
    st.isCharging = false;
    st.chargeProgress = 0;
    this.railChargeSec = 0;
    this.clearLocks();

    // Eject physical 3D spent magazine onto the wet deck!
    operative.getEjectWorldPosition(_eject);
    _right.set(Math.cos(operative.aimYaw), 0, -Math.sin(operative.aimYaw));
    this.vfx.spawnEjectedMag(_eject, _right);

    this.events.emit({ type: 'RELOAD_START', weaponId: this.activeWeaponId });
    this.callbacks.onHudDirty();
  }

  private clearLocks(): void {
    this.locks.length = 0;
    this.states.micro_pod.lockCount = 0;
    this.lockTimer = 0;
  }

  public getLockProjections(
    isoCamera: IsometricCamera,
    width: number,
    height: number,
    out: LockTargetProjection[],
  ): LockTargetProjection[] {
    out.length = 0;
    if (this.activeWeaponId !== 'micro_pod' || this.locks.length === 0) return out;
    const screen = { x: 0, y: 0, visible: false };
    for (let i = 0; i < this.locks.length; i++) {
      const entry = this.locks[i];
      if (!entry.target.isAlive()) continue;
      _tmpA.set(entry.target.position.x, entry.target.height * 0.65, entry.target.position.z);
      isoCamera.projectWorldToScreen(_tmpA, width, height, screen);
      if (screen.visible) {
        out.push({
          id: entry.target.id,
          screenX: screen.x,
          screenY: screen.y,
          count: entry.count,
          visible: true,
        });
      }
    }
    return out;
  }

  /**
   * Executes Helios Plasma Blade 3-Hit Combo (from Slot 5 Left-Click OR Quick-Melee Right-Click / F).
   * Returns lunge velocity scalar to apply to operative (> 0 if cleaved).
   */
  public tryPlasmaBladeSlash(
    operative: VanguardOperative,
    damageables: Damageable[],
    nowMs: number,
  ): number {
    if (this.meleeCooldown > 0) return 0;

    const bladeState = this.states.plasma_blade;
    const nextStep = advanceMeleeCombo(bladeState.comboStep, bladeState.comboWindowTimer);
    bladeState.comboStep = nextStep;
    bladeState.comboWindowTimer = 0.65;
    bladeState.ammo = nextStep;

    this.meleeCooldown = nextStep === 3 ? 0.44 : this.meleeCooldownDuration;
    this.deflectActiveTimer = 0.16; // Clean 160ms parry/deflect window on every slash!

    const overcharged = this.getActiveState().overchargeTimer > 0 || bladeState.overchargeTimer > 0;
    operative.triggerMeleeCombo(nextStep);
    this.vfx.spawnPlasmaSlash(operative.position, operative.aimYaw, nextStep, overcharged);

    const isSingularityEdge =
      this.rpgStats?.equippedOverlordWeapons.plasma_blade === 'singularity_edge';
    if (nextStep === 3) {
      // Hit 3 Finisher leaves burning cyan/gold plasma floor scar + shockwave ring!
      this.vfx.spawnScorchDecal(operative.position.x, operative.position.z, 2.25, 22);
      this.vfx.spawnShockwaveRing(
        operative.position.x,
        operative.position.z,
        isSingularityEdge ? 0xffd700 : 0x00e5ff,
        isSingularityEdge ? 5.2 : 4.1,
      );
      if (isSingularityEdge) {
        const fx = operative.position.x + Math.sin(operative.aimYaw) * 2.4;
        const fz = operative.position.z + Math.cos(operative.aimYaw) * 2.4;
        this.vfx.spawnSingularityVortex(new THREE.Vector3(fx, 0.5, fz), 5.2, 1.0);
        this.vfx.emitDamageNumber({
          worldX: fx,
          worldY: 2.1,
          worldZ: fz,
          text: 'SINGULARITY EDGE',
          subText: 'RIFT VORTEX',
          style: 'overlord',
          isBold: true,
        });
      }
      this.callbacks.onBladeFinisher?.(operative.position, operative.aimYaw);
    }

    const cfg = WEAPON_CATALOG.plasma_blade;
    const bladeRadiusMult = this.rpgStats?.bladeRadiusMult ?? 1.0;
    const bladeDmgMult =
      (this.rpgStats?.bladeDamageMult ?? 1.0) *
      (this.rpgStats?.weapons.plasma_blade.damageMult ?? 1.0);
    const slashRadius = (nextStep === 3 ? 3.85 : 3.35) * bladeRadiusMult;
    const halfArcCos = nextStep === 3 ? -0.78 : 0.25; // 270 deg spin vs ~130 deg frontal arc
    const ambushCrit = this.callbacks.onConsumeAmbushCloak?.() ?? false;
    const dmgBase =
      (nextStep === 3 ? cfg.baseDamage * 1.6 : nextStep === 2 ? cfg.baseDamage * 1.25 : cfg.baseDamage) *
      bladeDmgMult *
      (ambushCrit ? 2.0 : 1.0);

    operative.getAimForward(_aimFwd);
    let hitCount = 0;

    for (let i = 0; i < damageables.length; i++) {
      const target = damageables[i];
      if (!target.isAlive()) continue;
      const dx = target.position.x - operative.position.x;
      const dz = target.position.z - operative.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > slashRadius + target.radius) continue;

      if (dist > 0.05) {
        const dot = (dx * _aimFwd.x + dz * _aimFwd.z) / dist;
        if (dot < halfArcCos) continue;
      }

      const dir = _tmpA.set(dx, 0.15, dz).normalize();
      _hitPt.set(target.position.x, 1.15, target.position.z);
      const res = target.applyDamage({
        amount: dmgBase,
        damageType: 'plasma',
        sourceWeapon: 'plasma_blade',
        origin: operative.position.clone(),
        hitPoint: _hitPt.clone(),
        direction: dir.clone(),
        isOvercharged: overcharged,
        knockback: nextStep === 3 ? 6.5 : 3.2,
      });

      if (res.appliedDamage > 0) {
        hitCount++;
        this.lastHitTimestamp = nowMs;
        this.dpsTracker.record(res.appliedDamage, nowMs);
        this.vfx.spawnSparks(_hitPt, _up, 0x00e5ff, nextStep === 3 ? 16 : 9, 4, 10);
        this.vfx.emitDamageNumber({
          worldX: target.position.x,
          worldY: target.height + 0.45,
          worldZ: target.position.z,
          text: `${res.appliedDamage}`,
          subText: res.wasCryoShatter
            ? 'SHATTER!'
            : nextStep === 3
              ? 'SPIN CLEAVE'
              : overcharged
                ? 'OVERCHARGE'
                : undefined,
          style: res.wasCryoShatter ? 'shatter' : 'plasma',
          isBold: nextStep === 3 || res.wasCryoShatter,
        });
        if (res.killed) {
          this.lastKillTimestamp = nowMs;
          this.callbacks.onKillReward(target.kind);
        }
      }
    }

    this.events.emit({
      type: 'MELEE_CLEAVE',
      position: { x: operative.position.x, y: 1.1, z: operative.position.z },
      weaponId: 'plasma_blade',
      comboStep: nextStep,
      value: hitCount,
    });

    this.callbacks.onCameraShake(nextStep === 3 ? 0.52 : hitCount > 0 ? 0.32 : 0.18);
    if (hitCount > 0) {
      this.callbacks.onHitStop(nextStep === 3 ? 0.048 : 0.028);
      if (nextStep === 3) this.callbacks.onChromaticPulse(0.6);
    }

    this.callbacks.onHudDirty();
    return nextStep === 1 ? 10.5 : nextStep === 2 ? 7.0 : 5.0;
  }

  public handleTrigger(
    dt: number,
    fireHeld: boolean,
    fireJustPressed: boolean,
    fireJustReleased: boolean,
    operative: VanguardOperative,
    aimWorld: THREE.Vector3 | null,
    staticColliders: AABB2D[],
    damageables: Damageable[],
    nowMs: number,
  ): number {
    const wid = this.activeWeaponId;
    const st = this.states[wid];
    const cfg = WEAPON_CATALOG[wid];

    // Slot 5: Helios Plasma Blade Left-Click swings 3-hit combo!
    if (wid === 'plasma_blade') {
      if (fireJustPressed || (fireHeld && this.meleeCooldown <= 0)) {
        return this.tryPlasmaBladeSlash(operative, damageables, nowMs);
      }
      return 0;
    }

    if (st.isReloading) return 0;

    // Auto-reload if trying to fire on empty mag
    if (st.ammo <= 0) {
      if (fireJustPressed || fireHeld) {
        this.startReload(operative);
      }
      return 0;
    }

    // Slot 3: Valkyrie Railgun — Hold to charge (0.30s min, 0.55s full), release to fire piercing beam!
    if (wid === 'railgun') {
      if (fireHeld && this.fireCooldown <= 0) {
        st.isCharging = true;
        this.railChargeSec += dt;
        const fullTime = cfg.chargeTimeFull ?? 0.55;
        st.chargeProgress = Math.min(1, this.railChargeSec / fullTime);
      } else if ((fireJustReleased || !fireHeld) && st.isCharging) {
        const minTime = cfg.chargeTimeMin ?? 0.3;
        if (this.railChargeSec >= minTime) {
          this.fireRailgun(operative, st.chargeProgress, staticColliders, damageables, nowMs);
        }
        st.isCharging = false;
        st.chargeProgress = 0;
        this.railChargeSec = 0;
        this.callbacks.onHudDirty();
      }
      return 0;
    }

    // Slot 6: Oblivion Micro-Pod — Hold to paint up to 4 locks, release to launch curving swarm salvo!
    if (wid === 'micro_pod') {
      if (fireHeld && this.fireCooldown <= 0) {
        this.updateMicroPodLocking(dt, operative, aimWorld, damageables);
      } else if (fireJustReleased || (!fireHeld && this.locks.length > 0)) {
        if (this.locks.length > 0) {
          this.launchMicroPodSalvo(operative, nowMs);
        } else if (fireJustReleased && aimWorld) {
          // Quick tap fires a single unguided curving rocket at cursor!
          this.launchSingleMicroMissile(operative, aimWorld);
        }
      }
      return 0;
    }

    // Slots 1, 2, 4: Carbine, Shotgun, Arc-SMG
    if (fireHeld && this.fireCooldown <= 0) {
      if (wid === 'carbine') {
        this.fireBallisticWeapon(operative, 'carbine', staticColliders, damageables, nowMs);
      } else if (wid === 'shotgun') {
        this.fireShotgun(operative, staticColliders, damageables, nowMs);
      } else if (wid === 'arc_smg') {
        this.fireArcSmg(operative, staticColliders, damageables, nowMs);
      }
    }
    return 0;
  }

  private fireBallisticWeapon(
    operative: VanguardOperative,
    wid: 'carbine',
    staticColliders: AABB2D[],
    damageables: Damageable[],
    nowMs: number,
  ): void {
    const cfg = WEAPON_CATALOG[wid];
    const st = this.states[wid];
    if (!this.infiniteAmmo) st.ammo = Math.max(0, st.ammo - 1);
    const frMult = this.rpgStats?.weapons[wid].fireRateMult ?? 1.0;
    this.fireCooldown = 1 / (cfg.fireRate * frMult);

    const overcharged = st.overchargeTimer > 0;
    operative.getMuzzleWorldPosition(_muzzle);
    operative.getEjectWorldPosition(_eject);
    operative.getAimForward(_aimFwd);
    _right.set(Math.cos(operative.aimYaw), 0, -Math.sin(operative.aimYaw));

    const spreadRad = cfg.spreadMinRad + st.spread * (cfg.spreadMaxRad - cfg.spreadMinRad);
    const angleOffset = (Math.random() - 0.5) * 2 * spreadRad;
    const cos = Math.cos(angleOffset);
    const sin = Math.sin(angleOffset);
    _rayDir.set(_aimFwd.x * cos - _aimFwd.z * sin, 0, _aimFwd.x * sin + _aimFwd.z * cos).normalize();

    st.spread = Math.min(1, st.spread + cfg.spreadPerShot);
    operative.triggerRecoil(cfg.recoilKick, cfg.recoilPitch);
    this.vfx.spawnMuzzleFlash(_muzzle, overcharged ? 0x38e8ff : cfg.muzzleColorHex, 0.95);
    this.vfx.spawnShell(_eject, _right, 'brass');
    this.callbacks.onCameraShake(cfg.cameraShake);
    this.events.emit({ type: 'WEAPON_FIRED', weaponId: wid });

    this.carbineShotCounter++;
    const hasSolarPurge = this.rpgStats?.equippedOverlordWeapons.carbine === 'solar_purge';
    const isSolarPurgeRound = Boolean(hasSolarPurge && this.carbineShotCounter % 5 === 0);

    this.castSingleShot(
      _muzzle,
      _rayDir,
      cfg.range,
      isSolarPurgeRound ? cfg.baseDamage * 1.65 : cfg.baseDamage,
      isSolarPurgeRound ? 'thermal' : cfg.damageType,
      wid,
      overcharged,
      isSolarPurgeRound ? 0xffd700 : overcharged ? 0x7defff : 0xffb85c,
      isSolarPurgeRound ? 1.85 : 1.0,
      staticColliders,
      damageables,
      nowMs,
      false,
    );

    if (isSolarPurgeRound) {
      // SOLAR PURGE Overlord Passive: 3.2m golden thermal burst + burning ground!
      this.vfx.spawnExplosion(_hitPt.x, 0.5, _hitPt.z, 3.2, 0xffd700);
      this.vfx.spawnFirePatch(_hitPt.x, _hitPt.z, 2.6, 4.5);
      for (let i = 0; i < damageables.length; i++) {
        const t = damageables[i];
        if (!t.isAlive()) continue;
        if (Math.hypot(t.position.x - _hitPt.x, t.position.z - _hitPt.z) <= 3.2 + t.radius) {
          t.applyDamage({
            amount: cfg.baseDamage * 1.35 * (this.rpgStats?.weapons.carbine.damageMult ?? 1),
            damageType: 'thermal',
            sourceWeapon: 'carbine',
            origin: _hitPt.clone(),
            hitPoint: t.position.clone().setY(1.0),
            direction: _rayDir.clone(),
            isOvercharged: true,
            applyBurnDuration: 3.5,
          });
        }
      }
      this.vfx.emitDamageNumber({
        worldX: _hitPt.x,
        worldY: 2.0,
        worldZ: _hitPt.z,
        text: 'SOLAR PURGE',
        subText: 'THERMAL BURST',
        style: 'overlord',
        isBold: true,
      });
    }

    if (st.ammo === 0) this.startReload(operative);
    this.callbacks.onHudDirty();
  }

  private fireShotgun(
    operative: VanguardOperative,
    staticColliders: AABB2D[],
    damageables: Damageable[],
    nowMs: number,
  ): void {
    const cfg = WEAPON_CATALOG.shotgun;
    const st = this.states.shotgun;
    if (!this.infiniteAmmo) st.ammo = Math.max(0, st.ammo - 1);
    this.fireCooldown = 1 / cfg.fireRate;

    const overcharged = st.overchargeTimer > 0;
    operative.getMuzzleWorldPosition(_muzzle);
    operative.getEjectWorldPosition(_eject);
    operative.getAimForward(_aimFwd);
    _right.set(Math.cos(operative.aimYaw), 0, -Math.sin(operative.aimYaw));

    st.spread = Math.min(1, st.spread + cfg.spreadPerShot);
    operative.triggerRecoil(cfg.recoilKick, cfg.recoilPitch);
    this.vfx.spawnMuzzleFlash(_muzzle, 0xff6a00, 1.65);
    this.vfx.spawnShell(_eject, _right, 'shotgun_red');
    this.vfx.spawnSmoke(_muzzle, 0x9ca3af, 3, 0.28, 1.05, 0.45);
    this.callbacks.onCameraShake(cfg.cameraShake);
    this.events.emit({ type: 'WEAPON_FIRED', weaponId: 'shotgun' });

    const halfCone = cfg.spreadMinRad * 0.5;
    let totalHits = 0;

    // Aggregate per-target damage so 9 pellets show crisp combined callouts instead of 9 overlapping numbers!
    const perTargetDmg = new Map<Damageable, { total: number; shatter: boolean; killed: boolean }>();

    for (let p = 0; p < cfg.pellets; p++) {
      // Stratified fan + micro jitter for consistent lethal 18° spread pattern
      const frac = cfg.pellets > 1 ? p / (cfg.pellets - 1) - 0.5 : 0;
      const ang = frac * 2 * halfCone + (Math.random() - 0.5) * 0.04;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      _rayDir.set(_aimFwd.x * cos - _aimFwd.z * sin, 0, _aimFwd.x * sin + _aimFwd.z * cos).normalize();

      const hit = this.traceFirstHit(_muzzle, _rayDir, cfg.range, staticColliders, damageables, false);
      _hitPt.copy(_muzzle).addScaledVector(_rayDir, hit.dist);
      this.vfx.spawnTracer(_muzzle, _hitPt, overcharged ? 0x7defff : 0xff7b29, 0.9, 0.085);

      if (hit.target) {
        totalHits++;
        const falloff = 1 - (hit.dist / cfg.range) * 0.35;
        const res = hit.target.applyDamage({
          amount: cfg.baseDamage * falloff,
          damageType: 'thermal',
          sourceWeapon: 'shotgun',
          origin: _muzzle.clone(),
          hitPoint: _hitPt.clone(),
          direction: _rayDir.clone(),
          isOvercharged: overcharged,
          knockback: 1.2,
          applyBurnDuration: 3.5,
        });

        const entry = perTargetDmg.get(hit.target) ?? { total: 0, shatter: false, killed: false };
        entry.total += res.appliedDamage;
        entry.shatter = entry.shatter || res.wasCryoShatter;
        entry.killed = entry.killed || res.killed;
        perTargetDmg.set(hit.target, entry);

        this.vfx.spawnSparks(_hitPt, _tmpA.copy(_rayDir).negate(), 0xff6a00, 3, 2.5, 7.5);
        // Leave small sizzling incendiary ember patch on deck beneath target
        if (p === 4) {
          this.vfx.spawnFirePatch(hit.target.position.x, hit.target.position.z, 1.35, 3.0);
        }
      } else if (hit.hitWall) {
        this.vfx.spawnSparks(_hitPt, _tmpA.copy(_rayDir).negate(), 0xff7a24, 2, 2, 5.5);
      }
    }

    for (const [target, agg] of perTargetDmg) {
      if (agg.total > 0) {
        this.lastHitTimestamp = nowMs;
        this.dpsTracker.record(agg.total, nowMs);
        this.vfx.emitDamageNumber({
          worldX: target.position.x,
          worldY: target.height + 0.5,
          worldZ: target.position.z,
          text: `${agg.total}`,
          subText: agg.shatter ? 'SHATTER!' : overcharged ? 'OVERCHARGE' : 'IGNITE',
          style: agg.shatter ? 'shatter' : 'thermal',
          isBold: true,
        });
        if (agg.killed) {
          this.lastKillTimestamp = nowMs;
          this.callbacks.onKillReward(target.kind);
        }
      }
    }

    if (totalHits >= 3) {
      this.callbacks.onHitStop(cfg.hitStopSec);
    }
    if (st.ammo === 0) this.startReload(operative);
    this.callbacks.onHudDirty();
  }

  private fireRailgun(
    operative: VanguardOperative,
    chargeRatio: number,
    staticColliders: AABB2D[],
    damageables: Damageable[],
    nowMs: number,
  ): void {
    const cfg = WEAPON_CATALOG.railgun;
    const st = this.states.railgun;
    if (!this.infiniteAmmo) st.ammo = Math.max(0, st.ammo - 1);
    this.fireCooldown = 1 / cfg.fireRate;

    const overcharged = st.overchargeTimer > 0;
    operative.getMuzzleWorldPosition(_muzzle);
    operative.getEjectWorldPosition(_eject);
    operative.getAimForward(_aimFwd);
    _right.set(Math.cos(operative.aimYaw), 0, -Math.sin(operative.aimYaw));

    operative.triggerRecoil(cfg.recoilKick, cfg.recoilPitch);
    this.vfx.spawnMuzzleFlash(_muzzle, 0x8beeff, 2.0);
    this.vfx.spawnShell(_eject, _right, 'thermal_cell');
    this.callbacks.onCameraShake(cfg.cameraShake);
    this.callbacks.onChromaticPulse(0.75);
    this.events.emit({ type: 'WEAPON_FIRED', weaponId: 'railgun', value: chargeRatio });

    // Determine furthest solid stopping wall (immovable architecture or Stage 1 intact cover!)
    let beamMaxDist = cfg.range;
    for (let i = 0; i < staticColliders.length; i++) {
      const box = staticColliders[i];
      if (box.isDummy || box.isHazard) continue;
      // Railgun PIERCES Stage 2 damaged concrete cover, stopping only on intact Stage 1 cover or solid steel walls!
      if (box.isCover && box.damageStage === 2) continue;
      const t = rayIntersectAABB2D(_muzzle.x, _muzzle.z, _aimFwd.x, _aimFwd.z, box, beamMaxDist);
      if (t >= 0 && t < beamMaxDist) {
        beamMaxDist = t;
      }
    }

    // Collect all damageables intersected along the piercing beam up to beamMaxDist (plus intact cover at end)
    const pierced: Array<{ target: Damageable; dist: number; isCrit: boolean }> = [];
    for (let i = 0; i < damageables.length; i++) {
      const target = damageables[i];
      if (!target.isAlive()) continue;
      const t = rayIntersectCircle2D(
        _muzzle.x,
        _muzzle.z,
        _aimFwd.x,
        _aimFwd.z,
        target.position.x,
        target.position.z,
        target.radius + 0.16,
        beamMaxDist + 0.6,
      );
      if (t >= 0) {
        // Crit detection if ray passes tight through center core of dummy
        let isCrit = false;
        if (target.kind === 'dummy') {
          const px = _muzzle.x + _aimFwd.x * t - target.position.x;
          const pz = _muzzle.z + _aimFwd.z * t - target.position.z;
          isCrit = Math.hypot(px, pz) <= target.radius * 0.52;
        }
        pierced.push({ target, dist: t, isCrit });
      }
    }
    pierced.sort((a, b) => a.dist - b.dist);

    const powerScale = 0.65 + chargeRatio * 0.55; // 65% at min charge -> 120% at full charge!
    const maxPierce = cfg.pierceCount;
    let hitsApplied = 0;

    for (let i = 0; i < Math.min(maxPierce, pierced.length); i++) {
      const item = pierced[i];
      _hitPt.copy(_muzzle).addScaledVector(_aimFwd, item.dist);
      const res = item.target.applyDamage({
        amount: cfg.baseDamage * powerScale,
        damageType: 'kinetic',
        sourceWeapon: 'railgun',
        origin: _muzzle.clone(),
        hitPoint: _hitPt.clone(),
        direction: _aimFwd.clone(),
        isCrit: item.isCrit,
        isOvercharged: overcharged,
        knockback: 5.5,
        pierceIndex: i,
      });

      if (res.appliedDamage > 0) {
        hitsApplied++;
        this.lastHitTimestamp = nowMs;
        this.dpsTracker.record(res.appliedDamage, nowMs);
        this.vfx.spawnSparks(_hitPt, _tmpA.copy(_aimFwd).negate(), 0x8beeff, 14, 5, 13);

        const subParts: string[] = [];
        if (hitsApplied >= 2) subParts.push(`PIERCE x${hitsApplied}`);
        if (res.wasCrit) subParts.push('CRIT!');
        if (res.wasCryoShatter) subParts.push('SHATTER!');
        if (overcharged && subParts.length === 0) subParts.push('OVERCHARGE');

        const style: DamageCalloutStyle = res.wasCryoShatter
          ? 'shatter'
          : hitsApplied >= 2
            ? 'pierce'
            : res.wasCrit
              ? 'crit'
              : 'kinetic';

        this.vfx.emitDamageNumber({
          worldX: item.target.position.x,
          worldY: item.target.height + 0.55,
          worldZ: item.target.position.z,
          text: `${res.appliedDamage}`,
          subText: subParts.length > 0 ? subParts.join(' · ') : undefined,
          style,
          isBold: true,
        });

        if (res.killed) {
          this.lastKillTimestamp = nowMs;
          this.callbacks.onKillReward(item.target.kind);
        }
      }
    }

    const endPt = _tmpB.copy(_muzzle).addScaledVector(_aimFwd, beamMaxDist);
    this.vfx.spawnRailgunBeam(_muzzle, endPt, overcharged);
    this.vfx.spawnScorchDecal(endPt.x, endPt.z, 1.0, 20);

    // VOIDREAVER Overlord Passive: fully charged piercing rail shots spawn mini Void Implosion!
    const hasVoidreaver = this.rpgStats?.equippedOverlordWeapons.railgun === 'voidreaver';
    if (hasVoidreaver && chargeRatio >= 0.85) {
      const implPt =
        pierced.length > 0
          ? new THREE.Vector3(pierced[0].target.position.x, 0.5, pierced[0].target.position.z)
          : new THREE.Vector3(endPt.x, 0.5, endPt.z);
      this.vfx.spawnSingularityVortex(implPt, 4.8, 1.2);
      this.vfx.emitDamageNumber({
        worldX: implPt.x,
        worldY: 2.2,
        worldZ: implPt.z,
        text: 'VOIDREAVER',
        subText: 'VOID IMPLOSION',
        style: 'overlord',
        isBold: true,
      });
    }

    if (hitsApplied > 0) {
      this.callbacks.onHitStop(cfg.hitStopSec);
    }
    if (st.ammo === 0) this.startReload(operative);
    this.callbacks.onHudDirty();
  }

  private fireArcSmg(
    operative: VanguardOperative,
    staticColliders: AABB2D[],
    damageables: Damageable[],
    nowMs: number,
  ): void {
    const cfg = WEAPON_CATALOG.arc_smg;
    const st = this.states.arc_smg;
    if (!this.infiniteAmmo) st.ammo = Math.max(0, st.ammo - 1);
    this.fireCooldown = 1 / cfg.fireRate;

    const overcharged = st.overchargeTimer > 0;
    operative.getMuzzleWorldPosition(_muzzle);
    operative.getAimForward(_aimFwd);

    const spreadRad = cfg.spreadMinRad + st.spread * (cfg.spreadMaxRad - cfg.spreadMinRad);
    const angleOffset = (Math.random() - 0.5) * 2 * spreadRad;
    const cos = Math.cos(angleOffset);
    const sin = Math.sin(angleOffset);
    _rayDir.set(_aimFwd.x * cos - _aimFwd.z * sin, 0, _aimFwd.x * sin + _aimFwd.z * cos).normalize();

    st.spread = Math.min(1, st.spread + cfg.spreadPerShot);
    operative.triggerRecoil(cfg.recoilKick, cfg.recoilPitch);
    this.vfx.spawnMuzzleFlash(_muzzle, 0x38bdf8, 0.85);
    this.callbacks.onCameraShake(cfg.cameraShake);
    this.events.emit({ type: 'WEAPON_FIRED', weaponId: 'arc_smg' });

    const hit = this.traceFirstHit(_muzzle, _rayDir, cfg.range, staticColliders, damageables, true);
    _hitPt.copy(_muzzle).addScaledVector(_rayDir, hit.dist);
    this.vfx.spawnArcLightning(_muzzle, _hitPt, overcharged ? 0xfbbf24 : 0x67e8f9, 0.16, 0.11);

    if (hit.target) {
      const targetWet = this.sector.isPositionWet(hit.target.position.x, hit.target.position.z);
      const res = hit.target.applyDamage({
        amount: cfg.baseDamage,
        damageType: 'arc',
        sourceWeapon: 'arc_smg',
        origin: _muzzle.clone(),
        hitPoint: _hitPt.clone(),
        direction: _rayDir.clone(),
        isCrit: hit.isCrit,
        isOvercharged: overcharged,
        applyShockDuration: 1.2,
      });

      if (res.appliedDamage > 0) {
        this.lastHitTimestamp = nowMs;
        this.dpsTracker.record(res.appliedDamage, nowMs);
        this.vfx.spawnSparks(_hitPt, _tmpA.copy(_rayDir).negate(), 0x38e8ff, 6, 3, 8);
        if (targetWet) {
          this.vfx.spawnPuddleElectricRipple(hit.target.position.x, hit.target.position.z, 2.5);
        }

        this.vfx.emitDamageNumber({
          worldX: hit.target.position.x + (Math.random() - 0.5) * 0.35,
          worldY: hit.target.height + 0.4,
          worldZ: hit.target.position.z,
          text: `${res.appliedDamage}`,
          subText: res.wasWetSynergy ? 'WET x1.5' : res.wasCrit ? 'CRIT!' : undefined,
          style: res.wasWetSynergy ? 'arc_wet' : 'arc',
          isBold: res.wasWetSynergy || res.wasCrit,
        });

        if (res.killed) {
          this.lastKillTimestamp = nowMs;
          this.callbacks.onKillReward(hit.target.kind);
        }

        // Chain lightning to up to 2 nearby targets (6.5m dry / 9.0m wet puddle synergy!)
        const chainRange = targetWet ? (cfg.wetChainRadius ?? 9.0) : (cfg.chainRadius ?? 6.5);
        const maxChains = cfg.chainCount ?? 2;
        const chained: Array<{ t: Damageable; d: number }> = [];
        for (let i = 0; i < damageables.length; i++) {
          const other = damageables[i];
          if (other.id === hit.target.id || !other.isAlive() || other.kind === 'cover') continue;
          const dist = Math.hypot(
            other.position.x - hit.target.position.x,
            other.position.z - hit.target.position.z,
          );
          if (dist <= chainRange) chained.push({ t: other, d: dist });
        }
        chained.sort((a, b) => a.d - b.d);

        const srcPt = _tmpB.set(hit.target.position.x, hit.target.height * 0.65, hit.target.position.z);
        for (let c = 0; c < Math.min(maxChains, chained.length); c++) {
          const dstTarget = chained[c].t;
          const dstPt = new THREE.Vector3(dstTarget.position.x, dstTarget.height * 0.65, dstTarget.position.z);
          this.vfx.spawnArcLightning(srcPt, dstPt, 0x8beeff, 0.32, 0.16);
          if (this.sector.isPositionWet(dstTarget.position.x, dstTarget.position.z)) {
            this.vfx.spawnPuddleElectricRipple(dstTarget.position.x, dstTarget.position.z, 2.2);
          }

          const cRes = dstTarget.applyDamage({
            amount: cfg.baseDamage * 0.72,
            damageType: 'arc',
            sourceWeapon: 'arc_smg',
            origin: srcPt.clone(),
            hitPoint: dstPt,
            direction: _tmpA.subVectors(dstPt, srcPt).normalize().clone(),
            isOvercharged: overcharged,
            chainDepth: c + 1,
            applyShockDuration: 1.0,
          });
          if (cRes.appliedDamage > 0) {
            this.dpsTracker.record(cRes.appliedDamage, nowMs);
            this.vfx.emitDamageNumber({
              worldX: dstTarget.position.x,
              worldY: dstTarget.height + 0.4,
              worldZ: dstTarget.position.z,
              text: `${cRes.appliedDamage}`,
              subText: cRes.wasWetSynergy ? 'WET CHAIN' : 'CHAIN',
              style: cRes.wasWetSynergy ? 'arc_wet' : 'arc',
              isBold: cRes.wasWetSynergy,
            });
            if (cRes.killed) {
              this.lastKillTimestamp = nowMs;
              this.callbacks.onKillReward(dstTarget.kind);
            }
          }
        }
      }
    } else if (hit.hitWall) {
      this.vfx.spawnSparks(_hitPt, _tmpA.copy(_rayDir).negate(), 0x38e8ff, 4, 2.5, 6);
    }

    if (st.ammo === 0) this.startReload(operative);
    this.callbacks.onHudDirty();
  }

  private updateMicroPodLocking(
    dt: number,
    operative: VanguardOperative,
    aimWorld: THREE.Vector3 | null,
    damageables: Damageable[],
  ): void {
    const st = this.states.micro_pod;
    const maxLocks = this.infiniteAmmo
      ? (WEAPON_CATALOG.micro_pod.maxLocks ?? 6)
      : Math.min(st.ammo, WEAPON_CATALOG.micro_pod.maxLocks ?? 6);
    if (st.lockCount >= maxLocks) return;

    this.lockTimer -= dt;
    if (this.lockTimer > 0) return;

    // Pick best target near aim cursor (or along operative aim cone)
    let bestTarget: Damageable | null = null;
    let bestScore = Infinity;

    operative.getAimForward(_aimFwd);
    for (let i = 0; i < damageables.length; i++) {
      const t = damageables[i];
      if (!t.isAlive()) continue;
      const distFromPlayer = Math.hypot(
        t.position.x - operative.position.x,
        t.position.z - operative.position.z,
      );
      if (distFromPlayer > WEAPON_CATALOG.micro_pod.range) continue;

      let score = distFromPlayer;
      if (aimWorld) {
        const distFromCursor = Math.hypot(t.position.x - aimWorld.x, t.position.z - aimWorld.z);
        if (distFromCursor > 6.8) continue;
        // Prefer dummies & hazards slightly over concrete cover, and prefer painting un-locked targets first
        const existing = this.locks.find((l) => l.target.id === t.id);
        const stackPenalty = existing ? existing.count * 2.2 : 0;
        const kindBonus = t.kind === 'dummy' ? -1.4 : t.kind === 'hazard' ? -0.9 : 0.6;
        score = distFromCursor + stackPenalty + kindBonus;
      } else {
        const dx = t.position.x - operative.position.x;
        const dz = t.position.z - operative.position.z;
        const dot = (dx * _aimFwd.x + dz * _aimFwd.z) / Math.max(0.01, distFromPlayer);
        if (dot < 0.7) continue;
        score = distFromPlayer;
      }

      if (score < bestScore) {
        bestScore = score;
        bestTarget = t;
      }
    }

    if (bestTarget) {
      const existing = this.locks.find((l) => l.target.id === bestTarget!.id);
      if (existing) {
        existing.count += 1;
      } else {
        this.locks.push({ target: bestTarget, count: 1 });
      }
      st.lockCount += 1;
      this.lockTimer = 0.16;
      this.events.emit({ type: 'MISSILE_LOCK', weaponId: 'micro_pod', value: st.lockCount });
      this.callbacks.onHudDirty();
    }
  }

  private launchMicroPodSalvo(operative: VanguardOperative, _nowMs: number): void {
    const st = this.states.micro_pod;
    const cfg = WEAPON_CATALOG.micro_pod;
    const overcharged = st.overchargeTimer > 0;
    let launched = 0;

    for (let i = 0; i < this.locks.length; i++) {
      const entry = this.locks[i];
      for (let k = 0; k < entry.count; k++) {
        if (!this.infiniteAmmo) {
          if (st.ammo <= 0) break;
          st.ammo -= 1;
        }
        this.pendingMissiles.push({
          delay: launched * 0.06, // Crisp 60ms staggered micro-salvo launches!
          spreadIdx: launched,
          targetPos: new THREE.Vector3(
            entry.target.position.x,
            entry.target.height * 0.65,
            entry.target.position.z,
          ),
          targetId: entry.target.id,
          targetRef: entry.target,
          isOvercharged: overcharged,
        });
        launched++;
      }
    }

    this.clearLocks();
    this.fireCooldown = 1 / cfg.fireRate;
    operative.triggerRecoil(cfg.recoilKick, cfg.recoilPitch);
    this.callbacks.onCameraShake(cfg.cameraShake);
    if (!this.infiniteAmmo && st.ammo === 0) this.startReload(operative);
    this.callbacks.onHudDirty();
  }

  private launchSingleMicroMissile(operative: VanguardOperative, aimWorld: THREE.Vector3): void {
    const st = this.states.micro_pod;
    if (!this.infiniteAmmo && st.ammo <= 0) return;
    const cfg = WEAPON_CATALOG.micro_pod;
    if (!this.infiniteAmmo) st.ammo -= 1;
    this.fireCooldown = 1 / cfg.fireRate;
    this.pendingMissiles.push({
      delay: 0,
      spreadIdx: 0,
      targetPos: new THREE.Vector3(aimWorld.x, 0.5, aimWorld.z),
      targetId: null,
      targetRef: null,
      isOvercharged: st.overchargeTimer > 0,
    });
    operative.triggerRecoil(cfg.recoilKick, cfg.recoilPitch);
    if (!this.infiniteAmmo && st.ammo === 0) this.startReload(operative);
    this.callbacks.onHudDirty();
  }

  private castSingleShot(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    range: number,
    damage: number,
    damageType: 'kinetic' | 'thermal' | 'cryo' | 'arc' | 'plasma' | 'explosive',
    wid: WeaponId,
    overcharged: boolean,
    tracerColor: number,
    tracerThickness: number,
    staticColliders: AABB2D[],
    damageables: Damageable[],
    nowMs: number,
    ignoreStage2Cover: boolean,
  ): void {
    const hit = this.traceFirstHit(origin, dir, range, staticColliders, damageables, ignoreStage2Cover);
    _hitPt.copy(origin).addScaledVector(dir, hit.dist);
    this.vfx.spawnTracer(origin, _hitPt, tracerColor, tracerThickness, 0.072);

    if (hit.target) {
      const wEff = this.rpgStats?.weapons[wid];
      const ambushCrit = this.callbacks.onConsumeAmbushCloak?.() ?? false;
      const bulletCritBoost = this.callbacks.isBulletTimeCritBoost?.() ? 0.4 : 0;
      const rolledCrit =
        ambushCrit ||
        hit.isCrit ||
        Math.random() < (wEff?.critChance ?? 0.1) + bulletCritBoost;
      let scaledDamage = damage * (wEff?.damageMult ?? 1.0);
      if (overcharged && wEff) {
        scaledDamage *= 1 + wEff.overchargeBonusMult;
      }
      if (ambushCrit) {
        scaledDamage *= 2.0;
      } else if (rolledCrit && !hit.isCrit && wEff) {
        scaledDamage *= wEff.critDamageMult * 0.72;
      }
      // V5 Execute Protocol: bonus damage vs targets below 30% HP
      if (
        this.rpgStats &&
        this.rpgStats.executeDamageBonus > 0 &&
        hit.target.maxHp > 0 &&
        hit.target.hp / hit.target.maxHp < 0.3
      ) {
        scaledDamage *= 1 + this.rpgStats.executeDamageBonus;
      }

      const res = hit.target.applyDamage({
        amount: scaledDamage,
        damageType,
        sourceWeapon: wid,
        origin: origin.clone(),
        hitPoint: _hitPt.clone(),
        direction: dir.clone(),
        isCrit: rolledCrit,
        isOvercharged: overcharged,
        knockback: 1.5,
      });

      if (res.appliedDamage > 0) {
        this.lastHitTimestamp = nowMs;
        this.dpsTracker.record(res.appliedDamage, nowMs);
        this.vfx.spawnSparks(
          _hitPt,
          _tmpA.copy(dir).negate(),
          ambushCrit ? 0x00e5ff : res.wasCrit ? 0xff3b30 : 0xffaa33,
          res.wasCrit ? 10 : 6,
          3.5,
          9.0,
        );

        const style: DamageCalloutStyle = ambushCrit
          ? 'ambush'
          : res.wasCryoShatter
            ? 'shatter'
            : res.wasCrit
              ? 'crit'
              : overcharged
                ? 'overcharge'
                : 'kinetic';
        this.vfx.emitDamageNumber({
          worldX: hit.target.position.x + (Math.random() - 0.5) * 0.25,
          worldY: hit.target.height + 0.45,
          worldZ: hit.target.position.z,
          text: `${res.appliedDamage}`,
          subText: ambushCrit
            ? 'AMBUSH 2X!'
            : res.wasCryoShatter
              ? 'SHATTER!'
              : res.wasCrit
                ? 'CRIT!'
                : overcharged
                  ? 'OVERCHARGE'
                  : undefined,
          style,
          isBold: res.wasCrit || res.wasCryoShatter || ambushCrit,
        });

        this.events.emit({
          type: res.wasCrit ? 'CRIT_HIT' : 'HIT_IMPACT',
          position: { x: _hitPt.x, y: _hitPt.y, z: _hitPt.z },
          isCrit: res.wasCrit,
        });

        if (res.wasCrit && hit.target.kind === 'enemy') {
          this.callbacks.onWeaponCrit?.(_hitPt, hit.target.id, res.appliedDamage, false);
        }

        if (res.killed) {
          this.lastKillTimestamp = nowMs;
          this.callbacks.onKillReward(hit.target.kind);
        }
      }
    } else if (hit.hitWall) {
      this.vfx.spawnSparks(_hitPt, _tmpA.copy(dir).negate(), 0xffaa33, 5, 2.5, 6.5);
    }
  }

  private traceFirstHit(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number,
    staticColliders: AABB2D[],
    damageables: Damageable[],
    ignoreStage2Cover: boolean,
  ): { dist: number; target: Damageable | null; isCrit: boolean; hitWall: boolean } {
    let closest = maxRange;
    let hitWall = false;

    // Static immovable walls / Drop-Pod / cargo containers
    for (let i = 0; i < staticColliders.length; i++) {
      const box = staticColliders[i];
      if (box.isDummy || box.isHazard || box.isCover) continue;
      const t = rayIntersectAABB2D(origin.x, origin.z, dir.x, dir.z, box, closest);
      if (t >= 0 && t < closest) {
        closest = t;
        hitWall = true;
      }
    }

    let hitTarget: Damageable | null = null;
    let isCrit = false;

    for (let i = 0; i < damageables.length; i++) {
      const target = damageables[i];
      if (!target.isAlive()) continue;
      if (ignoreStage2Cover && target.kind === 'cover' && this.destruction.getCoverStage(target.id) === 2) {
        continue;
      }

      const t = rayIntersectCircle2D(
        origin.x,
        origin.z,
        dir.x,
        dir.z,
        target.position.x,
        target.position.z,
        target.radius,
        closest,
      );
      if (t >= 0 && t < closest) {
        closest = t;
        hitTarget = target;
        hitWall = false;
        if (target.kind === 'dummy' && target.getCritCenter) {
          target.getCritCenter(_critPos);
          const px = origin.x + dir.x * t - _critPos.x;
          const pz = origin.z + dir.z * t - _critPos.z;
          isCrit = Math.hypot(px, pz) <= target.radius * 0.42;
        } else {
          isCrit = false;
        }
      }
    }

    return { dist: closest, target: hitTarget, isCrit, hitWall };
  }

  public updateLaserSight(
    operative: VanguardOperative,
    colliders: AABB2D[],
    visible: boolean,
  ): void {
    const wid = this.activeWeaponId;
    if (!visible || wid === 'plasma_blade') {
      this.laserLineA.visible = false;
      this.laserLineB.visible = false;
      return;
    }

    const cfg = WEAPON_CATALOG[wid];
    const st = this.states[wid];
    operative.getMuzzleWorldPosition(_muzzle);
    operative.getAimForward(_aimFwd);

    let maxDist = cfg.range;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (wid === 'railgun' && box.isCover && box.damageStage === 2) continue;
      const t = rayIntersectAABB2D(_muzzle.x, _muzzle.z, _aimFwd.x, _aimFwd.z, box, maxDist);
      if (t >= 0 && t < maxDist) maxDist = t;
    }

    // Valkyrie Railgun converging twin charge sightlines!
    if (wid === 'railgun' && st.isCharging) {
      const spread = (1 - st.chargeProgress) * 0.14;
      this.laserLineA.visible = true;
      this.laserLineB.visible = true;
      this.laserMatA.color.setHex(st.chargeProgress > 0.8 ? 0x00e5ff : 0xff3b30);
      this.laserMatB.color.setHex(st.chargeProgress > 0.8 ? 0x00e5ff : 0xff3b30);
      this.laserMatA.opacity = 0.45 + st.chargeProgress * 0.5;
      this.laserMatB.opacity = 0.45 + st.chargeProgress * 0.5;

      for (const [sign, posArr, line] of [
        [-1, this.laserPosA, this.laserLineA],
        [1, this.laserPosB, this.laserLineB],
      ] as const) {
        const ang = sign * spread;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const dx = _aimFwd.x * c - _aimFwd.z * s;
        const dz = _aimFwd.x * s + _aimFwd.z * c;
        posArr[0] = _muzzle.x;
        posArr[1] = _muzzle.y;
        posArr[2] = _muzzle.z;
        posArr[3] = _muzzle.x + dx * maxDist;
        posArr[4] = _muzzle.y;
        posArr[5] = _muzzle.z + dz * maxDist;
        (line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
      return;
    }

    this.laserLineB.visible = false;
    this.laserLineA.visible = true;
    this.laserMatA.color.setHex(st.overchargeTimer > 0 ? 0x00e5ff : cfg.laserColorHex);
    this.laserMatA.opacity = 0.38;
    this.laserPosA[0] = _muzzle.x;
    this.laserPosA[1] = _muzzle.y;
    this.laserPosA[2] = _muzzle.z;
    this.laserPosA[3] = _muzzle.x + _aimFwd.x * maxDist;
    this.laserPosA[4] = _muzzle.y;
    this.laserPosA[5] = _muzzle.z + _aimFwd.z * maxDist;
    (this.laserLineA.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public update(
    dt: number,
    operative: VanguardOperative,
    damageables: Damageable[],
    nowMs: number,
  ): void {
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.meleeCooldown > 0) this.meleeCooldown = Math.max(0, this.meleeCooldown - dt);
    if (this.deflectActiveTimer > 0) this.deflectActiveTimer = Math.max(0, this.deflectActiveTimer - dt);
    if (this.ordnance.fragCooldown > 0) {
      this.ordnance.fragCooldown = Math.max(0, this.ordnance.fragCooldown - dt);
    }
    if (this.ordnance.singularityCooldown > 0) {
      this.ordnance.singularityCooldown = Math.max(0, this.ordnance.singularityCooldown - dt);
    }

    // Update all weapon runtime timers (reloads, spread decay, overcharge, combo decay)
    for (const id of WEAPON_ORDER) {
      const st = this.states[id];
      const cfg = WEAPON_CATALOG[id];

      if (st.spread > 0) {
        st.spread = Math.max(0, st.spread - dt * cfg.spreadRecovery);
      }
      if (st.overchargeTimer > 0) {
        st.overchargeTimer = Math.max(0, st.overchargeTimer - dt);
      }
      if (st.comboWindowTimer > 0) {
        st.comboWindowTimer = Math.max(0, st.comboWindowTimer - dt);
        if (st.comboWindowTimer <= 0) {
          st.comboStep = 0;
          st.ammo = st.maxAmmo;
        }
      }
      if (st.isReloading) {
        st.reloadProgress += dt / cfg.reloadTime;
        if (st.reloadProgress >= 1) {
          st.isReloading = false;
          st.reloadProgress = 0;
          st.ammo = st.maxAmmo;
          st.activeReloadFailed = false;
          this.events.emit({ type: 'ACTIVE_RELOAD_SUCCESS', weaponId: id, value: 0 });
          this.callbacks.onHudDirty();
        }
      }
    }

    // Staggered Micro-Pod swarm launches
    for (let i = this.pendingMissiles.length - 1; i >= 0; i--) {
      const pm = this.pendingMissiles[i];
      pm.delay -= dt;
      if (pm.delay <= 0) {
        this.pendingMissiles.splice(i, 1);
        operative.getMuzzleWorldPosition(_muzzle);
        this.vfx.spawnHomingMissile(
          _muzzle,
          pm.spreadIdx,
          pm.targetPos,
          pm.targetId,
          pm.targetRef,
          pm.isOvercharged,
        );
        this.events.emit({ type: 'MISSILE_LAUNCH', weaponId: 'micro_pod' });
      }
    }

    // Process Homing Missile detonations
    const detonations = this.vfx.drainMissileDetonations();
    for (let i = 0; i < detonations.length; i++) {
      const det = detonations[i];
      const p = det.position;
      this.vfx.spawnScorchDecal(p.x, p.z, 1.9, 26);
      this.vfx.spawnShockwaveRing(p.x, p.z, 0xff8a24, 3.8);
      this.vfx.spawnSparks(p, _up, 0xffaa33, 22, 4.5, 11.5);
      this.vfx.spawnSmoke(p, 0x4b5563, 6, 0.5, 2.2, 0.9);
      this.vfx.spawnDynamicLight(p, 0xff7a18, 30, 14, 0.24, 3);
      this.callbacks.onCameraShake(0.4);
      this.callbacks.onHitStop(0.025);
      this.events.emit({ type: 'EXPLOSION', position: { x: p.x, y: p.y, z: p.z }, value: 0.75 });

      const blastR = 3.6;
      const baseDmg = WEAPON_CATALOG.micro_pod.baseDamage;
      for (let j = 0; j < damageables.length; j++) {
        const t = damageables[j];
        if (!t.isAlive()) continue;
        const dist = Math.hypot(t.position.x - p.x, t.position.z - p.z);
        if (dist <= blastR + t.radius) {
          const falloff = 1 - (dist / (blastR + t.radius)) * 0.45;
          const res = t.applyDamage({
            amount: baseDmg * falloff,
            damageType: 'explosive',
            sourceWeapon: 'micro_pod',
            origin: p.clone(),
            hitPoint: new THREE.Vector3(t.position.x, 1.0, t.position.z),
            direction: _tmpA.set(t.position.x - p.x, 0.25, t.position.z - p.z).normalize().clone(),
            isOvercharged: det.isOvercharged,
            knockback: 4.0 * falloff,
          });
          if (res.appliedDamage > 0) {
            this.lastHitTimestamp = nowMs;
            this.dpsTracker.record(res.appliedDamage, nowMs);
            this.vfx.emitDamageNumber({
              worldX: t.position.x,
              worldY: t.height + 0.5,
              worldZ: t.position.z,
              text: `${res.appliedDamage}`,
              subText: res.wasCryoShatter ? 'SHATTER!' : det.isOvercharged ? 'OVERCHARGE' : undefined,
              style: res.wasCryoShatter ? 'shatter' : 'explosive',
              isBold: true,
            });
            if (res.killed) {
              this.lastKillTimestamp = nowMs;
              this.callbacks.onKillReward(t.kind);
            }
          }
        }
      }
    }

    // Process Thrown Grenade Detonations (HE-Frag Cluster & Singularity Pulse)
    const gDets = this.vfx.drainGrenadeDetonations();
    for (let i = 0; i < gDets.length; i++) {
      const gd = gDets[i];
      const p = gd.position;
      if (gd.type === 'frag') {
        this.vfx.spawnScorchDecal(p.x, p.z, 2.8, 30);
        this.vfx.spawnShockwaveRing(p.x, p.z, 0xff6a00, 5.4);
        this.vfx.spawnSparks(p, _up, 0xff8a24, 34, 5.5, 14.0);
        this.vfx.spawnDebris(p, 0x3b4452, 16, 0.7, 1.4);
        this.vfx.spawnSmoke(p, 0x4b5563, 8, 0.65, 2.7, 1.0);
        this.vfx.spawnDynamicLight(p, 0xff6a00, 42, 18, 0.3, 3);
        // 6 secondary cluster spark bursts around perimeter
        for (let s = 0; s < 6; s++) {
          const ang = (s / 6) * Math.PI * 2;
          const sp = _tmpB.set(p.x + Math.cos(ang) * 1.9, 0.35, p.z + Math.sin(ang) * 1.9);
          this.vfx.spawnSparks(sp, _up, 0xfbbf24, 7, 3.5, 9.5);
        }
        this.callbacks.onCameraShake(0.68);
        this.callbacks.onHitStop(0.05);
        this.callbacks.onChromaticPulse(0.75);
        this.events.emit({ type: 'EXPLOSION', position: { x: p.x, y: p.y, z: p.z }, value: 1.0 });
        const fragR = 5.0 * (this.rpgStats?.grenadeRadiusMult ?? 1.0);
        this.applyRadialOrdnanceDamage(p, fragR, 145, 'explosive', 'FRAG CLUSTER', damageables, nowMs);
      } else {
        const singR = 7.2 * (this.rpgStats?.grenadeRadiusMult ?? 1.0);
        this.vfx.spawnSingularityVortex(p, singR, 1.8);
        this.events.emit({ type: 'SINGULARITY_DEPLOY', position: { x: p.x, y: p.y, z: p.z } });
        this.callbacks.onCameraShake(0.28);
      }
    }

    // Process E6 Singularity Mesh double-implosions
    for (let i = this.pendingDoubleImplosions.length - 1; i >= 0; i--) {
      const item = this.pendingDoubleImplosions[i];
      item.timer -= dt;
      if (item.timer <= 0) {
        this.pendingDoubleImplosions.splice(i, 1);
        const p = item.pos;
        this.vfx.spawnShockwaveRing(p.x, p.z, 0x00e5ff, 6.8);
        this.vfx.spawnSparks(p, _up, 0x00e5ff, 26, 5.0, 12.0);
        this.applyRadialOrdnanceDamage(p, 6.5, 115, 'explosive', 'SINGULARITY ECHO', damageables, nowMs, 'singularity');
        this.callbacks.onSingularityDoubleImplode?.(p);
      }
    }

    // Process Singularity Vortex Implosions (collapse shockwave!)
    const implosions = this.vfx.drainSingularityImplosions();
    for (let i = 0; i < implosions.length; i++) {
      const p = implosions[i];
      if (this.rpgStats?.singularityMeshEnabled) {
        this.pendingDoubleImplosions.push({ pos: p.clone(), timer: 0.45 });
        this.callbacks.onSingularityDoubleImplode?.(p);
      }
      this.vfx.spawnScorchDecal(p.x, p.z, 2.6, 26);
      this.vfx.spawnShockwaveRing(p.x, p.z, 0xa855f7, 6.2);
      this.vfx.spawnShockwaveRing(p.x, p.z, 0x00e5ff, 4.4);
      this.vfx.spawnSparks(p, _up, 0xa855f7, 32, 6.0, 14.0);
      this.vfx.spawnSparks(p, _up, 0x00e5ff, 18, 5.0, 11.5);
      this.vfx.spawnDynamicLight(p, 0xa855f7, 45, 20, 0.32, 3);
      this.callbacks.onCameraShake(0.72);
      this.callbacks.onHitStop(0.055);
      this.callbacks.onChromaticPulse(0.95);
      this.events.emit({ type: 'SINGULARITY_IMPLODE', position: { x: p.x, y: p.y, z: p.z } });
      this.applyRadialOrdnanceDamage(p, 6.4, 130, 'explosive', 'SINGULARITY', damageables, nowMs, 'singularity');
    }

    // Tick persistent Thermite Fire & Cryo Floor Patches against nearby targets/barrels
    this.hazardPatchTickTimer -= dt;
    if (this.hazardPatchTickTimer <= 0) {
      this.hazardPatchTickTimer = 0.5;
      this.vfx.getActiveFirePatches(this.firePatches);
      this.vfx.getActiveCryoPatches(this.cryoPatches);

      for (let i = 0; i < this.firePatches.length; i++) {
        const fp = this.firePatches[i];
        for (let j = 0; j < damageables.length; j++) {
          const t = damageables[j];
          if (!t.isAlive() || t.kind === 'cover') continue;
          const dist = Math.hypot(t.position.x - fp.x, t.position.z - fp.z);
          if (dist <= fp.radius + t.radius) {
            const res = t.applyDamage({
              amount: 8,
              damageType: 'thermal',
              sourceWeapon: 'shotgun',
              origin: _tmpA.set(fp.x, 0.4, fp.z).clone(),
              hitPoint: new THREE.Vector3(t.position.x, 0.7, t.position.z),
              direction: _up.clone(),
              applyBurnDuration: 2.5,
            });
            if (res.appliedDamage > 0 && t.kind === 'dummy') {
              this.vfx.emitDamageNumber({
                worldX: t.position.x,
                worldY: t.height + 0.35,
                worldZ: t.position.z,
                text: `${res.appliedDamage}`,
                subText: 'THERMITE',
                style: 'thermal',
                isBold: false,
              });
            }
          }
        }
      }

      for (let i = 0; i < this.cryoPatches.length; i++) {
        const cp = this.cryoPatches[i];
        for (let j = 0; j < damageables.length; j++) {
          const t = damageables[j];
          if (!t.isAlive() || t.kind !== 'dummy') continue;
          const dist = Math.hypot(t.position.x - cp.x, t.position.z - cp.z);
          if (dist <= cp.radius + t.radius) {
            t.applyDamage({
              amount: 2,
              damageType: 'cryo',
              sourceWeapon: 'shotgun',
              origin: _tmpA.set(cp.x, 0.4, cp.z).clone(),
              hitPoint: new THREE.Vector3(t.position.x, 0.7, t.position.z),
              direction: _up.clone(),
              applyCryoDuration: 2.0,
            });
          }
        }
      }
    }
  }

  public getHudSnapshot(): WeaponHudSnapshot {
    const activeCfg = WEAPON_CATALOG[this.activeWeaponId];
    const activeSt = this.states[this.activeWeaponId];
    const slots: WeaponSlotSummary[] = WEAPON_ORDER.map((id) => {
      const cfg = WEAPON_CATALOG[id];
      const st = this.states[id];
      return {
        id,
        slotNumber: cfg.slotNumber,
        name: cfg.name,
        designation: cfg.designation,
        damageType: cfg.damageType,
        rarity: st.rarity,
        ammo: st.ammo,
        maxAmmo: st.maxAmmo,
        isReloading: st.isReloading,
        overcharged: st.overchargeTimer > 0,
        modCount: st.modSlots.filter((m) => m.modId !== null).length,
      };
    });

    return {
      activeWeaponId: this.activeWeaponId,
      activeConfigName: activeCfg.name,
      activeDesignation: activeCfg.designation,
      activeDamageType: activeCfg.damageType,
      activeState: { ...activeSt, modSlots: [...activeSt.modSlots] as WeaponRuntimeState['modSlots'] },
      slots,
      meleeReady: this.meleeCooldown <= 0,
      meleeCooldownProgress: Math.max(0, Math.min(1, 1 - this.meleeCooldown / this.meleeCooldownDuration)),
      ordnance: { ...this.ordnance },
      infiniteAmmo: this.infiniteAmmo,
      lastHitTimestamp: this.lastHitTimestamp,
      lastKillTimestamp: this.lastKillTimestamp,
    };
  }

  private applyRadialOrdnanceDamage(
    center: THREE.Vector3,
    radius: number,
    baseDamage: number,
    damageType: 'explosive',
    label: string,
    damageables: Damageable[],
    nowMs: number,
    calloutStyle: DamageCalloutStyle = 'explosive',
  ): void {
    for (let j = 0; j < damageables.length; j++) {
      const t = damageables[j];
      if (!t.isAlive()) continue;
      const dist = Math.hypot(t.position.x - center.x, t.position.z - center.z);
      if (dist > radius + t.radius) continue;
      const falloff = 1 - (dist / (radius + t.radius)) * 0.4;
      const res = t.applyDamage({
        amount: baseDamage * falloff,
        damageType,
        sourceWeapon: 'micro_pod',
        origin: center.clone(),
        hitPoint: new THREE.Vector3(t.position.x, 1.0, t.position.z),
        direction: _tmpA.set(t.position.x - center.x, 0.25, t.position.z - center.z).normalize().clone(),
        knockback: 6.5 * falloff,
      });
      if (res.appliedDamage > 0) {
        this.lastHitTimestamp = nowMs;
        this.dpsTracker.record(res.appliedDamage, nowMs);
        this.vfx.emitDamageNumber({
          worldX: t.position.x,
          worldY: t.height + 0.55,
          worldZ: t.position.z,
          text: `${res.appliedDamage}`,
          subText: res.wasCryoShatter ? 'SHATTER!' : label,
          style: res.wasCryoShatter ? 'shatter' : calloutStyle,
          isBold: true,
        });
        if (res.killed) {
          this.lastKillTimestamp = nowMs;
          this.callbacks.onKillReward(t.kind);
        }
      }
    }
  }

  public getLastHitTimestamp(): number {
    return this.lastHitTimestamp;
  }

  public resetAllWeapons(): void {
    for (const id of WEAPON_ORDER) {
      const fresh = createInitialWeaponState(id);
      Object.assign(this.states[id], fresh);
    }
    this.fireCooldown = 0;
    this.meleeCooldown = 0;
    this.railChargeSec = 0;
    this.ordnance.fragCooldown = 0;
    this.ordnance.singularityCooldown = 0;
    this.ordnance.isAiming = false;
    this.dpsTracker.clear();
    this.clearLocks();
    this.pendingMissiles.length = 0;
    this.callbacks.onHudDirty();
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.laserLineA.parent?.remove(this.laserLineA);
    this.laserLineB.parent?.remove(this.laserLineB);
  }
}
