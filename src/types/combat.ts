import type * as THREE from 'three';

export type WeaponId =
  | 'carbine'
  | 'shotgun'
  | 'railgun'
  | 'arc_smg'
  | 'plasma_blade'
  | 'micro_pod';

export type WeaponRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'overlord';

export type DamageType = 'kinetic' | 'thermal' | 'cryo' | 'arc' | 'plasma' | 'explosive';
export type DamageElement = DamageType;

export type OrdnanceType = 'frag' | 'singularity';

export interface OrdnanceRuntimeState {
  activeType: OrdnanceType;
  fragCooldown: number;
  fragMaxCooldown: number;
  singularityCooldown: number;
  singularityMaxCooldown: number;
  isAiming: boolean;
}

export interface WeaponModSlot {
  slotIndex: 0 | 1 | 2;
  modId: string | null;
  label: string;
}

export interface WeaponConfig {
  id: WeaponId;
  slotNumber: 1 | 2 | 3 | 4 | 5 | 6;
  name: string;
  designation: string;
  damageType: DamageType;
  rarity: WeaponRarity;
  magSize: number;
  reserveAmmo: number | null; // null = infinite
  fireRate: number; // shots per second (for automatic / semi)
  reloadTime: number; // seconds
  activeReloadStart: number; // 0..1
  activeReloadEnd: number; // 0..1
  baseDamage: number;
  pellets: number;
  spreadMinRad: number;
  spreadMaxRad: number;
  spreadPerShot: number;
  spreadRecovery: number;
  recoilKick: number;
  recoilPitch: number;
  cameraShake: number;
  hitStopSec: number;
  range: number;
  pierceCount: number;
  critMultiplier: number;
  wetMultiplier: number;
  chargeTimeMin?: number;
  chargeTimeFull?: number;
  maxLocks?: number;
  chainCount?: number;
  chainRadius?: number;
  wetChainRadius?: number;
  shellType: 'brass' | 'shotgun_red' | 'thermal_cell' | 'none';
  accentHex: number;
  muzzleColorHex: number;
  laserColorHex: number;
}

export interface WeaponRuntimeState {
  id: WeaponId;
  ammo: number;
  maxAmmo: number;
  reserveAmmo: number | null;
  isReloading: boolean;
  reloadProgress: number; // 0..1
  activeReloadFailed: boolean;
  activeReloadWindowStart: number;
  activeReloadWindowEnd: number;
  overchargeTimer: number; // >0 grants +20% damage
  chargeProgress: number; // 0..1 for Railgun
  isCharging: boolean;
  lockCount: number; // 0..4 for Micro-Pod
  maxLocks: number;
  comboStep: 0 | 1 | 2 | 3; // Plasma Blade combo
  comboWindowTimer: number;
  spread: number; // normalized 0..1
  rarity: WeaponRarity;
  modSlots: [WeaponModSlot, WeaponModSlot, WeaponModSlot];
}

export interface DamagePacket {
  amount: number;
  damageType: DamageType;
  sourceWeapon: WeaponId;
  origin: THREE.Vector3;
  hitPoint: THREE.Vector3;
  direction: THREE.Vector3;
  isCrit?: boolean;
  isOvercharged?: boolean;
  knockback?: number;
  pierceIndex?: number;
  chainDepth?: number;
  applyBurnDuration?: number;
  applyCryoDuration?: number;
  applyShockDuration?: number;
  bypassFrontShield?: boolean;
  fromDeflect?: boolean;
}

export interface DamageResult {
  appliedDamage: number;
  shieldDamage: number;
  hpDamage: number;
  killed: boolean;
  wasCrit: boolean;
  wasWetSynergy: boolean;
  wasCryoShatter: boolean;
  wasArmored?: boolean;
  remainingHp: number;
  remainingShield: number;
}

export interface Damageable {
  id: string;
  kind: 'dummy' | 'cover' | 'hazard' | 'enemy';
  position: THREE.Vector3;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  isConductive: boolean;
  isWet: boolean;
  isAlive: () => boolean;
  getCritCenter?: (out: THREE.Vector3) => THREE.Vector3;
  applyDamage: (packet: DamagePacket) => DamageResult;
}

export type IDamageable = Damageable;

export interface LockTargetProjection {
  id: string;
  screenX: number;
  screenY: number;
  count: number;
  visible: boolean;
}

export type DamageCalloutStyle =
  | 'kinetic'
  | 'crit'
  | 'arc_wet'
  | 'arc'
  | 'thermal'
  | 'cryo'
  | 'plasma'
  | 'explosive'
  | 'shatter'
  | 'overcharge'
  | 'pierce'
  | 'singularity'
  | 'armored'
  | 'deflect'
  | 'evade'
  | 'acid'
  | 'elite'
  | 'ricochet'
  | 'solar'
  | 'ambush'
  | 'turret'
  | 'levelup'
  | 'legendary'
  | 'overlord'
  | 'stagger'
  | 'weakpoint';

export interface DamageNumberEvent {
  worldX: number;
  worldY: number;
  worldZ: number;
  text: string;
  subText?: string;
  style: DamageCalloutStyle;
  isBold: boolean;
}

export type CombatEventType =
  | 'WEAPON_FIRED'
  | 'SHELL_BOUNCED'
  | 'RELOAD_START'
  | 'ACTIVE_RELOAD_SUCCESS'
  | 'ACTIVE_RELOAD_FAIL'
  | 'MELEE_CLEAVE'
  | 'HIT_IMPACT'
  | 'CRIT_HIT'
  | 'COVER_CRACKED'
  | 'COVER_DESTROYED'
  | 'EXPLOSION'
  | 'CRYO_RUPTURE'
  | 'ARC_CHAIN'
  | 'MISSILE_LOCK'
  | 'MISSILE_LAUNCH'
  | 'WEAPON_SWAP'
  | 'GRENADE_THROW'
  | 'GRENADE_BOUNCE'
  | 'SINGULARITY_DEPLOY'
  | 'SINGULARITY_IMPLODE';

export interface CombatEvent {
  type: CombatEventType;
  position?: { x: number; y: number; z: number };
  weaponId?: WeaponId;
  value?: number;
  comboStep?: number;
  isCrit?: boolean;
  isWet?: boolean;
}

export type CombatEventListener = (event: CombatEvent) => void;

export class CombatEventBus {
  private readonly listeners = new Map<CombatEventType | '*', Set<CombatEventListener>>();

  public on(type: CombatEventType | '*', listener: CombatEventListener): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
    };
  }

  public emit(event: CombatEvent): void {
    const exact = this.listeners.get(event.type);
    if (exact) {
      for (const fn of exact) fn(event);
    }
    const wild = this.listeners.get('*');
    if (wild) {
      for (const fn of wild) fn(event);
    }
  }

  public clear(): void {
    this.listeners.clear();
  }
}
