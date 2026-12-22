import type { DamageType } from '../../types/combat';

/**
 * Deterministic hash & periodic value noise shared identically between
 * ProceduralPBR wet-helipad texture generation and RainDeckSector.isPositionWet(x, z)
 * so glossy wet puddles match electrical Arc-SMG synergy 1-to-1!
 */
export function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

export function tileableNoise(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);

  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

export function tileableFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;

  for (let o = 0; o < octaves; o++) {
    sum += tileableNoise(u * period, v * period, period, seed + o * 17) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

/**
 * Evaluates the exact wet puddle mask [0..1] for the 48m x 48m Rain Deck floor
 * (repeat = 7) and central octagonal helipad (radius 10.6m, repeat = 1).
 */
export function sampleDeckWetness(worldX: number, worldZ: number): number {
  const distFromCenter = Math.hypot(worldX, worldZ);
  if (distFromCenter <= 10.5) {
    // Central octagonal plate UV space [-10.6..10.6] -> [0..1]
    const u = (worldX / 21.2) + 0.5;
    const v = (worldZ / 21.2) + 0.5;
    const field = tileableFbm(u, v, 3, 3, 19);
    return Math.max(0, Math.min(1, (field - 0.5) * 6.5));
  }

  // Main 48m x 48m deck slab UV space [-24..24] repeated 7x
  const u = (((worldX + 24) / 48) * 7) % 1;
  const v = (((worldZ + 24) / 48) * 7) % 1;
  const uu = u < 0 ? u + 1 : u;
  const vv = v < 0 ? v + 1 : v;
  const puddleField = tileableFbm(uu, vv, 3, 4, 42);
  return Math.max(0, Math.min(1, (puddleField - 0.51) * 7.5));
}

export interface DamageCalcInput {
  baseDamage: number;
  damageType: DamageType;
  isCrit: boolean;
  critMultiplier: number;
  isOvercharged: boolean;
  targetIsWet: boolean;
  targetIsCryoFrozen: boolean;
  currentShield: number;
  currentHp: number;
}

export interface DamageCalcOutput {
  totalDamage: number;
  shieldDamage: number;
  hpDamage: number;
  remainingShield: number;
  remainingHp: number;
  killed: boolean;
  wasWetSynergy: boolean;
  wasCryoShatter: boolean;
}

/**
 * Pure combat damage resolver shared across dummies, destructibles, and future Phase 3 enemies.
 */
export function resolveDamageCalculation(input: DamageCalcInput): DamageCalcOutput {
  let dmg = input.baseDamage;
  let wasWetSynergy = false;
  let wasCryoShatter = false;

  if (input.isOvercharged) {
    dmg *= 1.2;
  }

  if (input.isCrit) {
    dmg *= input.critMultiplier;
  }

  // Tempest Arc-SMG wet-puddle synergy: 1.5x damage on wet targets!
  if (input.damageType === 'arc' && input.targetIsWet) {
    dmg *= 1.5;
    wasWetSynergy = true;
  }

  // Cryo Shatter synergy: +35% bonus kinetic/explosive/plasma damage against chilled/frozen targets!
  if (
    input.targetIsCryoFrozen &&
    (input.damageType === 'kinetic' || input.damageType === 'explosive' || input.damageType === 'plasma')
  ) {
    dmg *= 1.35;
    wasCryoShatter = true;
  }

  // Arc deals +25% bonus damage to energy shields
  const shieldMult = input.damageType === 'arc' ? 1.25 : 1.0;

  let remainingShield = input.currentShield;
  let remainingHp = input.currentHp;
  let shieldDamage = 0;
  let hpDamage = 0;

  const effectiveTotal = Math.max(1, Math.round(dmg));
  if (remainingShield > 0) {
    const shieldHit = Math.round(effectiveTotal * shieldMult);
    if (shieldHit <= remainingShield) {
      shieldDamage = shieldHit;
      remainingShield -= shieldHit;
    } else {
      shieldDamage = remainingShield;
      const overflowRatio = 1 - remainingShield / Math.max(1, shieldHit);
      remainingShield = 0;
      hpDamage = Math.round(effectiveTotal * overflowRatio);
      remainingHp = Math.max(0, remainingHp - hpDamage);
    }
  } else {
    hpDamage = effectiveTotal;
    remainingHp = Math.max(0, remainingHp - hpDamage);
  }

  return {
    totalDamage: shieldDamage + hpDamage,
    shieldDamage,
    hpDamage,
    remainingShield,
    remainingHp,
    killed: remainingHp <= 0,
    wasWetSynergy,
    wasCryoShatter,
  };
}

/**
 * Evaluates Active Reload press at reloadProgress [0..1].
 */
export function evaluateActiveReload(
  reloadProgress: number,
  windowStart: number,
  windowEnd: number,
  alreadyFailed: boolean,
): 'success' | 'fail' | 'ignored' {
  if (alreadyFailed || reloadProgress < 0.12) return 'ignored';
  if (reloadProgress >= windowStart && reloadProgress <= windowEnd) {
    return 'success';
  }
  return 'fail';
}

/**
 * Multi-stage destructible cover stage classifier:
 * Stage 1: 100%-61% | Stage 2 (Cracked + Rebar): 60%-1% | Stage 3 (Destroyed): 0%
 */
export function getCoverDamageStage(hp: number, maxHp: number): 1 | 2 | 3 {
  if (hp <= 0) return 3;
  const pct = hp / Math.max(1, maxHp);
  if (pct <= 0.6) return 2;
  return 1;
}

/**
 * Computes next Plasma Blade combo step (1 -> 2 -> 3 -> 1) within combo chain window.
 */
export function advanceMeleeCombo(currentStep: 0 | 1 | 2 | 3, comboWindowRemaining: number): 1 | 2 | 3 {
  if (comboWindowRemaining <= 0 || currentStep === 0 || currentStep === 3) {
    return 1;
  }
  return (currentStep + 1) as 2 | 3;
}
