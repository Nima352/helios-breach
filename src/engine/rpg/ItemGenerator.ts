import type { WeaponId } from '../../types/combat';
import { WEAPON_CATALOG, WEAPON_ORDER } from '../weapons/WeaponCatalog';
import {
  RARITY_META,
  type AffixStat,
  type ExoGearInstance,
  type ExoSlotType,
  type InventoryGearItem,
  type ItemAffix,
  type ModSlotCategory,
  type PlayerRPGState,
  type Rarity,
  type WeaponInstance,
  type WeaponModInstance,
} from '../../types/rpg';
import { computeExoPowerRating, computeWeaponPowerRating, xpRequiredForNextLevel } from './RPGCalculator';

let uidCounter = 1;
function nextUid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}`;
}

interface AffixTemplate {
  stat: AffixStat;
  label: string;
  min: number;
  max: number;
  isPct: boolean;
}

const WEAPON_AFFIX_POOL: readonly AffixTemplate[] = [
  { stat: 'damagePct', label: 'Weapon DMG', min: 5, max: 14, isPct: true },
  { stat: 'critChancePct', label: 'Crit Chance', min: 3, max: 9, isPct: true },
  { stat: 'critDamagePct', label: 'Crit DMG', min: 10, max: 28, isPct: true },
  { stat: 'fireRatePct', label: 'Fire Rate', min: 5, max: 14, isPct: true },
  { stat: 'reloadSpeedPct', label: 'Reload Speed', min: 8, max: 20, isPct: true },
  { stat: 'magSizePct', label: 'Mag Capacity', min: 10, max: 25, isPct: true },
  { stat: 'armorPenPct', label: 'Armor Pen', min: 6, max: 18, isPct: true },
  { stat: 'elementalDmgPct', label: 'Elemental DMG', min: 8, max: 22, isPct: true },
];

const EXO_AFFIX_POOL: readonly AffixTemplate[] = [
  { stat: 'maxHpFlat', label: 'Hull Integrity', min: 14, max: 42, isPct: false },
  { stat: 'maxShieldFlat', label: 'Shield Output', min: 10, max: 32, isPct: false },
  { stat: 'moveSpeedPct', label: 'Sprint Velocity', min: 4, max: 11, isPct: true },
  { stat: 'cooldownHastePct', label: 'Tactical Haste', min: 5, max: 15, isPct: true },
  { stat: 'lifeOnKillFlat', label: 'Nanite Siphon / Kill', min: 3, max: 10, isPct: false },
  { stat: 'critChancePct', label: 'Neural Targeting', min: 3, max: 8, isPct: true },
  { stat: 'damagePct', label: 'Combat Sync DMG', min: 4, max: 12, isPct: true },
  { stat: 'salvageLuckPct', label: 'Salvage Luck', min: 8, max: 22, isPct: true },
];

export interface ModBlueprint {
  id: string;
  name: string;
  category: ModSlotCategory;
  description: string;
  affixes: { stat: AffixStat; label: string; baseValue: number; isPct: boolean }[];
  specialEffect?: WeaponModInstance['specialEffect'];
}

/** 15 distinct procedural weapon mods (5 Barrel, 5 Capacitor, 5 Core) */
export const MOD_BLUEPRINTS: readonly ModBlueprint[] = [
  // ── BARREL (5) ──
  {
    id: 'barrel_tungsten_rifling',
    name: 'Tungsten Rifling',
    category: 'barrel',
    description: 'Hardened bore increases base kinetic impact and armor pierce.',
    affixes: [
      { stat: 'damagePct', label: 'Weapon DMG', baseValue: 9, isPct: true },
      { stat: 'armorPenPct', label: 'Armor Pen', baseValue: 10, isPct: true },
    ],
  },
  {
    id: 'barrel_compensated_muzzle',
    name: 'Compensated Brake',
    category: 'barrel',
    description: 'Vented muzzle stabilizer boosts cyclic fire rate and precision.',
    affixes: [
      { stat: 'fireRatePct', label: 'Fire Rate', baseValue: 10, isPct: true },
      { stat: 'critChancePct', label: 'Crit Chance', baseValue: 4, isPct: true },
    ],
  },
  {
    id: 'barrel_rail_accelerator',
    name: 'Magnetic Accelerator',
    category: 'barrel',
    description: 'Secondary coil spikes critical devastation on precision shots.',
    affixes: [
      { stat: 'critDamagePct', label: 'Crit DMG', baseValue: 22, isPct: true },
      { stat: 'armorPenPct', label: 'Armor Pen', baseValue: 8, isPct: true },
    ],
    specialEffect: 'rail_overcharge',
  },
  {
    id: 'barrel_thermite_shroud',
    name: 'Thermite Shroud',
    category: 'barrel',
    description: 'Superheats outgoing ordnance for amplified elemental burn.',
    affixes: [
      { stat: 'elementalDmgPct', label: 'Elemental DMG', baseValue: 16, isPct: true },
      { stat: 'damagePct', label: 'Weapon DMG', baseValue: 6, isPct: true },
    ],
    specialEffect: 'thermal_nova',
  },
  {
    id: 'barrel_cryo_diffuser',
    name: 'Cryo Diffuser',
    category: 'barrel',
    description: 'Sub-zero nozzle increases shatter impact and handling speed.',
    affixes: [
      { stat: 'elementalDmgPct', label: 'Elemental DMG', baseValue: 14, isPct: true },
      { stat: 'reloadSpeedPct', label: 'Reload Speed', baseValue: 10, isPct: true },
    ],
    specialEffect: 'cryo_shatter',
  },

  // ── CAPACITOR (5) ──
  {
    id: 'cap_arc_coil',
    name: 'Voltaic Arc Coil',
    category: 'capacitor',
    description: 'Adds +1 Arc chain jump on conductive hits & boosts elemental output.',
    affixes: [
      { stat: 'elementalDmgPct', label: 'Elemental DMG', baseValue: 14, isPct: true },
    ],
    specialEffect: 'arc_chain_bonus',
  },
  {
    id: 'cap_overclock_cell',
    name: 'Overclock Bus',
    category: 'capacitor',
    description: 'High-discharge rails dramatically accelerate cyclic fire rate.',
    affixes: [
      { stat: 'fireRatePct', label: 'Fire Rate', baseValue: 13, isPct: true },
      { stat: 'reloadSpeedPct', label: 'Reload Speed', baseValue: 9, isPct: true },
    ],
  },
  {
    id: 'cap_drum_matrix',
    name: 'Extended Cell Matrix',
    category: 'capacitor',
    description: 'High-density battery expands magazine capacity & reload cycle.',
    affixes: [
      { stat: 'magSizePct', label: 'Mag Capacity', baseValue: 22, isPct: true },
      { stat: 'reloadSpeedPct', label: 'Reload Speed', baseValue: 8, isPct: true },
    ],
  },
  {
    id: 'cap_active_sync',
    name: 'Active-Sync Regulator',
    category: 'capacitor',
    description: 'Widens Active Reload sweet-spot window and boosts reload tempo.',
    affixes: [
      { stat: 'reloadSpeedPct', label: 'Reload Speed', baseValue: 16, isPct: true },
      { stat: 'damagePct', label: 'Weapon DMG', baseValue: 7, isPct: true },
    ],
    specialEffect: 'active_reload_window',
  },
  {
    id: 'cap_plasma_siphon',
    name: 'Nanite Siphon Cell',
    category: 'capacitor',
    description: 'Weapon kills restore +4 Hull HP and enhance crit calibration.',
    affixes: [
      { stat: 'critChancePct', label: 'Crit Chance', baseValue: 5, isPct: true },
    ],
    specialEffect: 'kinetic_siphon',
  },

  // ── CORE (5) ──
  {
    id: 'core_helios_prism',
    name: 'Helios Prism Core',
    category: 'core',
    description: 'Precision optical core maximizes critical chance and multiplier.',
    affixes: [
      { stat: 'critChancePct', label: 'Crit Chance', baseValue: 6, isPct: true },
      { stat: 'critDamagePct', label: 'Crit DMG', baseValue: 18, isPct: true },
    ],
  },
  {
    id: 'core_breacher_chip',
    name: 'Breacher Firmware',
    category: 'core',
    description: 'Tactical fire-control chip boosts raw weapon damage & mag size.',
    affixes: [
      { stat: 'damagePct', label: 'Weapon DMG', baseValue: 11, isPct: true },
      { stat: 'magSizePct', label: 'Mag Capacity', baseValue: 12, isPct: true },
    ],
  },
  {
    id: 'core_rift_resonator',
    name: 'Rift Resonator',
    category: 'core',
    description: 'Channelled anomaly core amplifies elemental & armor-shredding potency.',
    affixes: [
      { stat: 'elementalDmgPct', label: 'Elemental DMG', baseValue: 18, isPct: true },
      { stat: 'armorPenPct', label: 'Armor Pen', baseValue: 12, isPct: true },
    ],
  },
  {
    id: 'core_vanguard_gyro',
    name: 'Vanguard Ballistic Gyro',
    category: 'core',
    description: 'Balances fire rate, damage, and reload speed for sustained ops.',
    affixes: [
      { stat: 'damagePct', label: 'Weapon DMG', baseValue: 7, isPct: true },
      { stat: 'fireRatePct', label: 'Fire Rate', baseValue: 8, isPct: true },
      { stat: 'reloadSpeedPct', label: 'Reload Speed', baseValue: 8, isPct: true },
    ],
  },
  {
    id: 'core_sentinel_link',
    name: 'Sentinel Telemetry Core',
    category: 'core',
    description: 'Links weapon targeting telemetry to boost crit damage and capacity.',
    affixes: [
      { stat: 'critDamagePct', label: 'Crit DMG', baseValue: 24, isPct: true },
      { stat: 'magSizePct', label: 'Mag Capacity', baseValue: 14, isPct: true },
    ],
  },
] as const;

const WEAPON_PREFIXES: Record<Rarity, readonly string[]> = {
  common: ['MK-I', 'STD', 'ISSUE'],
  uncommon: ['TUNED', 'RECON', 'FIELD'],
  rare: ['MILSPEC', 'STRIKER', 'VANGUARD'],
  epic: ['RIFT-FORGED', 'APEX', 'OBSIDIAN'],
  legendary: ['HELIOS-0', 'SOLARIS', 'HYPERION'],
  overlord: ['OVERLORD', 'ARCHITECT', 'SINGULARITY'],
};

const LEGENDARY_WEAPON_PERKS: Record<WeaponId, string> = {
  carbine: 'SOLAR HARMONICS: Sustained fire locks tight high-velocity bursts.',
  shotgun: 'THERMAL BREACHER: Superheated buckshot shreds heavy armor.',
  railgun: 'EVENT HORIZON: Penetrates heavy carapace with solar resonance.',
  arc_smg: 'STORM CONDUIT: Arc bolts surge violently through wet deck puddles.',
  plasma_blade: 'AETHER EDGE: Overcharged plasma emitter widens kinetic cleaves.',
  micro_pod: 'SWARM MATRIX: Synchronized seeker salvos track multiple hostiles.',
};

const EXO_NAMES: Record<ExoSlotType, readonly string[]> = {
  exo_frame: ['Aegis Chassis', 'Bastion Carapace', 'Titan Exo-Rig', 'Valkyrie Frame'],
  shield_core: ['Phase Barrier Cell', 'Helios Flux Core', 'Pulse Capacitor', 'Bastion Aegis Core'],
  neural_implant: ['Optic Sync Rig', 'Specter Cortex', 'Tactical Link Mk-IV', 'Helios Neural Matrix'],
};

/** Roll weighted rarity given luck bonus and optional minimum rarity floor. */
export function rollRarity(
  luckBonus = 0,
  minRarity: Rarity = 'common',
  rng: () => number = Math.random,
): Rarity {
  const luck = Math.max(0, luckBonus);
  const weights: Record<Rarity, number> = {
    common: 44,
    uncommon: 30 * (1 + luck * 0.25),
    rare: 16 * (1 + luck * 0.65),
    epic: 7.5 * (1 + luck * 1.15),
    legendary: 2.5 * (1 + luck * 1.65),
    overlord: 0,
  };

  const order: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  const minIdx = order.indexOf(minRarity);
  for (let i = 0; i < minIdx; i++) {
    weights[order[i]] = 0;
  }

  let total = 0;
  for (const r of order) total += weights[r];
  let pick = rng() * total;
  for (const r of order) {
    pick -= weights[r];
    if (pick <= 0) return r;
  }
  return minRarity;
}

export function generateAffixes(
  pool: readonly AffixTemplate[],
  count: number,
  rarity: Rarity,
  level: number,
  rng: () => number = Math.random,
): ItemAffix[] {
  const chosen: ItemAffix[] = [];
  const available = [...pool];
  const rarityScale = RARITY_META[rarity].powerMult;
  const levelScale = 1 + Math.min(0.65, (level - 1) * 0.015);

  for (let i = 0; i < count && available.length > 0; i++) {
    const idx = Math.floor(rng() * available.length);
    const tpl = available.splice(idx, 1)[0];
    const raw = tpl.min + rng() * (tpl.max - tpl.min);
    const value = Math.max(1, Math.round(raw * rarityScale * (tpl.isPct ? 1 : levelScale)));
    chosen.push({
      stat: tpl.stat,
      label: tpl.label,
      value,
      isPct: tpl.isPct,
    });
  }
  return chosen;
}

export function generateWeaponInstance(
  weaponId: WeaponId,
  level: number,
  rarity: Rarity,
  rng: () => number = Math.random,
): WeaponInstance {
  const baseDef = WEAPON_CATALOG[weaponId];
  const prefixes = WEAPON_PREFIXES[rarity];
  const prefix = prefixes[Math.floor(rng() * prefixes.length)];
  const affixes = generateAffixes(
    WEAPON_AFFIX_POOL,
    RARITY_META[rarity].affixCount,
    rarity,
    level,
    rng,
  );
  const inst: WeaponInstance = {
    uid: nextUid('wpn'),
    kind: 'weapon',
    weaponId,
    name: `${prefix} ${baseDef.name}`,
    rarity,
    level: Math.max(1, Math.min(50, Math.round(level))),
    upgradeRank: 0,
    powerRating: 0,
    affixes,
    mods: { barrel: null, capacitor: null, core: null },
    locked: rarity === 'legendary',
    legendaryPerk: rarity === 'legendary' ? LEGENDARY_WEAPON_PERKS[weaponId] : undefined,
  };
  inst.powerRating = computeWeaponPowerRating(inst);
  return inst;
}

export function generateExoGearInstance(
  slot: ExoSlotType,
  level: number,
  rarity: Rarity,
  rng: () => number = Math.random,
): ExoGearInstance {
  const prefixes = WEAPON_PREFIXES[rarity];
  const prefix = prefixes[Math.floor(rng() * prefixes.length)];
  const names = EXO_NAMES[slot];
  const baseName = names[Math.floor(rng() * names.length)];
  const rm = RARITY_META[rarity].powerMult;
  const lvl = Math.max(1, Math.min(50, Math.round(level)));

  let baseHp = 0;
  let baseShield = 0;
  let baseArmor = 0;
  let baseStatLabel = '';

  if (slot === 'exo_frame') {
    baseHp = Math.round((22 + lvl * 5.2) * rm);
    baseArmor = Math.round((12 + lvl * 2.4) * rm);
    baseStatLabel = `+${baseHp} HP · +${baseArmor} ARMOR`;
  } else if (slot === 'shield_core') {
    baseShield = Math.round((24 + lvl * 4.8) * rm);
    baseArmor = Math.round((5 + lvl * 1.0) * rm);
    baseStatLabel = `+${baseShield} SHIELD`;
  } else {
    baseHp = Math.round((8 + lvl * 1.8) * rm);
    baseShield = Math.round((10 + lvl * 2.0) * rm);
    baseStatLabel = `+${baseHp} HP · +${baseShield} SHIELD`;
  }

  const affixes = generateAffixes(
    EXO_AFFIX_POOL,
    Math.max(1, RARITY_META[rarity].affixCount),
    rarity,
    lvl,
    rng,
  );

  const inst: ExoGearInstance = {
    uid: nextUid('exo'),
    kind: 'exo',
    slot,
    name: `${prefix} ${baseName}`,
    rarity,
    level: lvl,
    upgradeRank: 0,
    powerRating: 0,
    baseStatLabel,
    baseHp,
    baseShield,
    baseArmor,
    affixes,
    locked: rarity === 'legendary',
    legendaryPerk:
      rarity === 'legendary'
        ? 'HELIOS INTEGRITY: Reinforced prototype nanolattice.'
        : undefined,
  };
  inst.powerRating = computeExoPowerRating(inst);
  return inst;
}

export function generateWeaponModInstance(
  level: number,
  rarity: Rarity,
  category?: ModSlotCategory,
  rng: () => number = Math.random,
): WeaponModInstance {
  const pool = category
    ? MOD_BLUEPRINTS.filter((b) => b.category === category)
    : MOD_BLUEPRINTS;
  const bp = pool[Math.floor(rng() * pool.length)];
  const rm = RARITY_META[rarity].powerMult;
  const affixes: ItemAffix[] = bp.affixes.map((a) => ({
    stat: a.stat,
    label: a.label,
    value: Math.max(1, Math.round(a.baseValue * rm)),
    isPct: a.isPct,
  }));

  return {
    uid: nextUid('mod'),
    blueprintId: bp.id,
    name: bp.name,
    category: bp.category,
    rarity,
    level: Math.max(1, Math.min(50, Math.round(level))),
    description: bp.description,
    affixes,
    specialEffect: bp.specialEffect,
    locked: rarity === 'legendary',
  };
}

export function generateRandomGearDrop(
  level: number,
  rarity: Rarity,
  rng: () => number = Math.random,
): InventoryGearItem {
  // 65% weapon, 35% exo gear
  if (rng() < 0.65) {
    const wid = WEAPON_ORDER[Math.floor(rng() * WEAPON_ORDER.length)];
    return generateWeaponInstance(wid, level, rarity, rng);
  }
  const slots: ExoSlotType[] = ['exo_frame', 'shield_core', 'neural_implant'];
  const slot = slots[Math.floor(rng() * slots.length)];
  return generateExoGearInstance(slot, level, rarity, rng);
}

export function reforgeItemAffixes<T extends InventoryGearItem>(
  item: T,
  rng: () => number = Math.random,
): T {
  const pool = item.kind === 'weapon' ? WEAPON_AFFIX_POOL : EXO_AFFIX_POOL;
  const count = Math.max(1, RARITY_META[item.rarity].affixCount);
  const nextAffixes = generateAffixes(pool, count, item.rarity, item.level, rng);
  return {
    ...item,
    affixes: nextAffixes,
  };
}

export function createStarterRPGState(): PlayerRPGState {
  const equippedWeapons = {} as Record<WeaponId, WeaponInstance>;
  for (const wid of WEAPON_ORDER) {
    const baseDef = WEAPON_CATALOG[wid];
    const inst: WeaponInstance = {
      uid: `starter_wpn_${wid}`,
      kind: 'weapon',
      weaponId: wid,
      name: `STD ${baseDef.name}`,
      rarity: 'common',
      level: 1,
      upgradeRank: 0,
      powerRating: 0,
      affixes: [],
      mods: { barrel: null, capacitor: null, core: null },
      locked: false,
    };
    inst.powerRating = computeWeaponPowerRating(inst);
    equippedWeapons[wid] = inst;
  }

  const makeStarterExo = (slot: ExoSlotType, name: string): ExoGearInstance => {
    const baseHp = slot === 'exo_frame' ? 24 : slot === 'neural_implant' ? 8 : 0;
    const baseShield = slot === 'shield_core' ? 24 : slot === 'neural_implant' ? 10 : 0;
    const baseArmor = slot === 'exo_frame' ? 14 : slot === 'shield_core' ? 6 : 0;
    const inst: ExoGearInstance = {
      uid: `starter_exo_${slot}`,
      kind: 'exo',
      slot,
      name,
      rarity: 'common',
      level: 1,
      upgradeRank: 0,
      powerRating: 0,
      baseStatLabel:
        slot === 'exo_frame'
          ? `+${baseHp} HP · +${baseArmor} ARMOR`
          : slot === 'shield_core'
            ? `+${baseShield} SHIELD`
            : `+${baseHp} HP · +${baseShield} SHIELD`,
      baseHp,
      baseShield,
      baseArmor,
      affixes: [],
      locked: false,
    };
    inst.powerRating = computeExoPowerRating(inst);
    return inst;
  };

  return {
    level: 1,
    xp: 0,
    xpToNext: xpRequiredForNextLevel(1),
    skillPoints: 1,
    totalSkillPointsEarned: 1,
    skillRanks: {},
    currencies: {
      credits: 250,
      scrap: 20,
      riftCores: 1,
    },
    equippedWeapons,
    equippedExo: {
      exo_frame: makeStarterExo('exo_frame', 'STD Bastion Carapace'),
      shield_core: makeStarterExo('shield_core', 'STD Phase Barrier Cell'),
      neural_implant: makeStarterExo('neural_implant', 'STD Optic Sync Rig'),
    },
    inventory: [],
    modStash: [
      {
        uid: 'starter_mod_tungsten',
        blueprintId: 'barrel_tungsten_rifling',
        name: 'Tungsten Rifling',
        category: 'barrel',
        rarity: 'uncommon',
        level: 1,
        description: 'Hardened bore increases base kinetic impact and armor pierce.',
        affixes: [
          { stat: 'damagePct', label: 'Weapon DMG', value: 10, isPct: true },
          { stat: 'armorPenPct', label: 'Armor Pen', value: 11, isPct: true },
        ],
        locked: false,
      },
    ],
    difficulty: 'normal',
    lootFilter: {
      autoPickupMinRarity: 'none',
      autoScrapBelowRarity: 'none',
    },
    totalKills: 0,
    highestWave: 0,
    campaignState: {
      unlockedMissions: [1],
      completedMissions: {},
      collectedLogs: [],
      endingsUnlocked: [],
      bestBossRushTimeMs: null,
    },
    extractionRecords: {
      bestWave: 0,
      totalExtractedValue: 0,
      successfulExtractions: 0,
    },
    bossRushRecords: {
      bestTotalTimeMs: null,
      bestSplitsMs: {
        warden_07: null,
        seraph_null: null,
        helios_prime: null,
      },
      bestMedal: 'none',
      clears: 0,
    },
    achievementsUnlocked: {},
    careerStats: {
      lifetimeKills: 0,
      elitesSlain: 0,
      bossesDefeated: 0,
      parries: 0,
      perfectEvades: 0,
      perfectReloads: 0,
      wetArcKills: 0,
      maxDamageHit: 0,
      playTimeSec: 0,
      bestiaryKills: {},
    },
    hasSeenIntro: false,
  };
}
