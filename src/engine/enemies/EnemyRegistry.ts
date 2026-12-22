import type {
  EliteAffixConfig,
  EliteAffixId,
  EnemyArchetypeConfig,
  EnemyArchetypeId,
} from '../../types/enemies';

export const ENEMY_ARCHETYPE_ORDER: EnemyArchetypeId[] = [
  'SWARM_HUSK',
  'STALKER',
  'ACID_SPITTER',
  'RIOT_MECH',
  'SHIELD_DRONE',
  'APEX_BRUTE',
];

export const ELITE_AFFIX_ORDER: EliteAffixId[] = [
  'OVERCLOCKED',
  'CRYO_CARAPACE',
  'VOLTAIC',
  'VAMPIRIC',
  'PHASING',
  'EXPLOSIVE_CORE',
];

export const ENEMY_REGISTRY: Record<EnemyArchetypeId, EnemyArchetypeConfig> = {
  SWARM_HUSK: {
    id: 'SWARM_HUSK',
    displayName: 'SWARM HUSK',
    designation: 'RIFT BIOMECH RUNNER',
    threatCost: 1,
    baseHp: 85,
    baseShield: 0,
    armorMitigation: 0,
    moveSpeed: 6.3,
    turnSpeed: 10.0,
    collisionRadius: 0.56,
    height: 1.55,
    mass: 1.0,
    attackRange: 2.05,
    preferredMinRange: 0,
    preferredMaxRange: 1.7,
    attackCooldown: 1.25,
    windupDuration: 0.28,
    attackDamage: 12,
    weakpointMultiplier: 1.6,
    xpReward: 25,
    creditReward: 18,
    lootWeight: 1.0,
    isFlying: false,
    isBossTier: false,
  },
  STALKER: {
    id: 'STALKER',
    displayName: 'STALKER',
    designation: 'PHASE-CLOAK ASSASSIN',
    threatCost: 3,
    baseHp: 145,
    baseShield: 40,
    armorMitigation: 0.05,
    moveSpeed: 7.4,
    turnSpeed: 13.0,
    collisionRadius: 0.62,
    height: 1.45,
    mass: 1.35,
    attackRange: 3.1,
    preferredMinRange: 3.8,
    preferredMaxRange: 7.5,
    attackCooldown: 1.75,
    windupDuration: 0.48,
    attackDamage: 20,
    weakpointMultiplier: 1.5,
    xpReward: 55,
    creditReward: 42,
    lootWeight: 2.2,
    isFlying: false,
    isBossTier: false,
  },
  ACID_SPITTER: {
    id: 'ACID_SPITTER',
    displayName: 'ACID SPITTER',
    designation: 'ARTILLERY BIO-MORTAR',
    threatCost: 3,
    baseHp: 135,
    baseShield: 0,
    armorMitigation: 0.08,
    moveSpeed: 4.3,
    turnSpeed: 7.5,
    collisionRadius: 0.72,
    height: 1.85,
    mass: 1.6,
    attackRange: 21.0,
    preferredMinRange: 12.0,
    preferredMaxRange: 19.0,
    attackCooldown: 2.85,
    windupDuration: 0.55,
    attackDamage: 16,
    weakpointMultiplier: 1.8,
    xpReward: 50,
    creditReward: 38,
    lootWeight: 2.0,
    isFlying: false,
    isBossTier: false,
  },
  RIOT_MECH: {
    id: 'RIOT_MECH',
    displayName: 'RIOT MECH',
    designation: 'HIJACKED ENFORCER WALKER',
    threatCost: 5,
    baseHp: 320,
    baseShield: 90,
    armorMitigation: 0.15,
    frontShieldMitigation: 0.75,
    frontShieldArcRad: (105 * Math.PI) / 180,
    moveSpeed: 3.15,
    turnSpeed: 2.8,
    collisionRadius: 0.92,
    height: 2.65,
    mass: 4.4,
    attackRange: 17.5,
    preferredMinRange: 6.5,
    preferredMaxRange: 13.5,
    attackCooldown: 2.6,
    windupDuration: 0.52,
    attackDamage: 14,
    weakpointMultiplier: 2.2,
    xpReward: 95,
    creditReward: 75,
    lootWeight: 3.8,
    isFlying: false,
    isBossTier: false,
  },
  SHIELD_DRONE: {
    id: 'SHIELD_DRONE',
    displayName: 'SHIELD DRONE',
    designation: 'TACTICAL AEGIS SENTINEL',
    threatCost: 4,
    baseHp: 115,
    baseShield: 130,
    armorMitigation: 0,
    moveSpeed: 5.5,
    turnSpeed: 9.0,
    collisionRadius: 0.68,
    height: 2.3,
    mass: 1.2,
    attackRange: 10.0,
    preferredMinRange: 6.0,
    preferredMaxRange: 11.0,
    attackCooldown: 3.0,
    windupDuration: 0.4,
    attackDamage: 0,
    weakpointMultiplier: 1.5,
    xpReward: 75,
    creditReward: 65,
    lootWeight: 3.0,
    isFlying: true,
    isBossTier: false,
  },
  APEX_BRUTE: {
    id: 'APEX_BRUTE',
    displayName: 'APEX BRUTE',
    designation: 'RIFT JUGGERNAUT · MINI-BOSS',
    threatCost: 9,
    baseHp: 960,
    baseShield: 220,
    armorMitigation: 0.18,
    moveSpeed: 4.1,
    turnSpeed: 4.2,
    collisionRadius: 1.22,
    height: 3.55,
    mass: 8.5,
    attackRange: 5.6,
    preferredMinRange: 0,
    preferredMaxRange: 4.8,
    attackCooldown: 2.5,
    windupDuration: 0.72,
    attackDamage: 32,
    weakpointMultiplier: 1.75,
    xpReward: 260,
    creditReward: 210,
    lootWeight: 9.0,
    isFlying: false,
    isBossTier: true,
  },
};

export const ELITE_AFFIX_CATALOG: Record<EliteAffixId, EliteAffixConfig> = {
  OVERCLOCKED: {
    id: 'OVERCLOCKED',
    label: 'OVERCLOCKED',
    shortTag: 'OCLK',
    colorHex: 0xff7b00,
    cssColor: '#ff7b00',
    description: '+35% move & attack cadence with amber thruster trail',
  },
  CRYO_CARAPACE: {
    id: 'CRYO_CARAPACE',
    label: 'CRYO CARAPACE',
    shortTag: 'CRYO',
    colorHex: 0x38bdf8,
    cssColor: '#38bdf8',
    description: 'Chilling 4m aura slows operative 30%; weak to thermal/plasma',
  },
  VOLTAIC: {
    id: 'VOLTAIC',
    label: 'VOLTAIC',
    shortTag: 'VOLT',
    colorHex: 0x00d4ff,
    cssColor: '#00d4ff',
    description: 'Periodically discharges arc shock ring (amplified in puddles)',
  },
  VAMPIRIC: {
    id: 'VAMPIRIC',
    label: 'VAMPIRIC',
    shortTag: 'VAMP',
    colorHex: 0xff2e4c,
    cssColor: '#ff2e4c',
    description: 'Siphons hull integrity on every successful strike',
  },
  PHASING: {
    id: 'PHASING',
    label: 'PHASING',
    shortTag: 'PHSE',
    colorHex: 0x7dd3fc,
    cssColor: '#7dd3fc',
    description: 'Blinks sideways below 55% integrity to evade burst fire',
  },
  EXPLOSIVE_CORE: {
    id: 'EXPLOSIVE_CORE',
    label: 'EXPLOSIVE CORE',
    shortTag: 'CORE',
    colorHex: 0xff5500,
    cssColor: '#ff5500',
    description: 'Overheats for 1.4s on death then detonates (hurts enemies too)',
  },
};

export interface ScaledEnemyStats {
  maxHp: number;
  maxShield: number;
  moveSpeed: number;
  attackCooldown: number;
  attackDamage: number;
  scale: number;
  xpReward: number;
  creditReward: number;
  lootWeight: number;
}

/**
 * Pure deterministic stat scaler for enemy level, Elite multiplier (+65% HP, +18% scale),
 * and Elite Affix modifiers.
 */
export function computeScaledEnemyStats(
  archetypeId: EnemyArchetypeId,
  level: number,
  isElite: boolean,
  affixes: readonly EliteAffixId[],
): ScaledEnemyStats {
  const cfg = ENEMY_REGISTRY[archetypeId];
  const lvl = Math.max(1, Math.floor(level));
  const lvlMult = 1 + (lvl - 1) * 0.16;
  const eliteHpMult = isElite ? 1.65 : 1.0;
  const eliteShieldMult = isElite ? 1.45 : 1.0;
  const hasOverclock = affixes.includes('OVERCLOCKED');
  const hasCryo = affixes.includes('CRYO_CARAPACE');

  const maxHp = Math.round(cfg.baseHp * lvlMult * eliteHpMult);
  const baseShield = cfg.baseShield > 0 ? cfg.baseShield : isElite && hasCryo ? 60 : 0;
  const maxShield = Math.round(baseShield * lvlMult * eliteShieldMult);
  const moveSpeed = cfg.moveSpeed * (hasOverclock ? 1.35 : 1.0);
  const attackCooldown = cfg.attackCooldown / (hasOverclock ? 1.35 : 1.0);
  const attackDamage = Math.round(cfg.attackDamage * (1 + (lvl - 1) * 0.1) * (isElite ? 1.2 : 1.0));
  const scale = isElite ? 1.18 : 1.0;

  return {
    maxHp,
    maxShield,
    moveSpeed,
    attackCooldown,
    attackDamage,
    scale,
    xpReward: Math.round(cfg.xpReward * (1 + (lvl - 1) * 0.2) * (isElite ? 2.2 : 1.0)),
    creditReward: Math.round(cfg.creditReward * (1 + (lvl - 1) * 0.18) * (isElite ? 2.1 : 1.0)),
    lootWeight: cfg.lootWeight * (isElite ? 2.5 : 1.0),
  };
}

export interface DirectionalHitEvaluation {
  hitFrontShield: boolean;
  hitRearWeakpoint: boolean;
  damageMultiplier: number;
}

/**
 * Pure directional shield / weakpoint evaluation (used by Riot Mech front ballistic shield
 * and rear exposed reactor vent, plus unit tests).
 */
export function evaluateDirectionalHit(
  enemyYaw: number,
  enemyX: number,
  enemyZ: number,
  originX: number,
  originZ: number,
  frontArcRad: number,
  frontMitigation: number,
  rearWeakpointMult: number,
  bypassFrontShield: boolean,
): DirectionalHitEvaluation {
  const toOriginX = originX - enemyX;
  const toOriginZ = originZ - enemyZ;
  const dist = Math.hypot(toOriginX, toOriginZ);
  if (dist < 1e-4) {
    return { hitFrontShield: false, hitRearWeakpoint: false, damageMultiplier: 1.0 };
  }

  const fwdX = Math.sin(enemyYaw);
  const fwdZ = Math.cos(enemyYaw);
  const dot = (toOriginX * fwdX + toOriginZ * fwdZ) / dist;
  const frontCos = Math.cos(frontArcRad * 0.5);
  const rearCos = -Math.cos((110 * Math.PI) / 180 * 0.5); // Rear 110° reactor vent cone

  if (dot <= rearCos) {
    return {
      hitFrontShield: false,
      hitRearWeakpoint: true,
      damageMultiplier: rearWeakpointMult,
    };
  }
  if (dot >= frontCos && !bypassFrontShield) {
    return {
      hitFrontShield: true,
      hitRearWeakpoint: false,
      damageMultiplier: Math.max(0.1, 1 - frontMitigation),
    };
  }
  return { hitFrontShield: false, hitRearWeakpoint: false, damageMultiplier: 1.0 };
}
