import type { EndingId, OverlordItemId } from '../../types/bosses';
import type {
  ExoGearInstance,
  InventoryGearItem,
  PlayerRPGState,
  WeaponInstance,
} from '../../types/rpg';
import { computeExoPowerRating, computeWeaponPowerRating, MAX_PLAYER_LEVEL } from './RPGCalculator';

export interface OverlordRewardMeta {
  overlordId: OverlordItemId;
  endingId: EndingId;
  name: string;
  slotLabel: string;
  perkSummary: string;
}

export const OVERLORD_CATALOG: Record<OverlordItemId, OverlordRewardMeta> = {
  solar_purge: {
    overlordId: 'solar_purge',
    endingId: 'purge',
    name: 'SOLAR PURGE',
    slotLabel: 'OVERLORD PULSE CARBINE',
    perkSummary:
      'Every 5th shot fires a superheated golden tracer that detonates in a 3.2m Solar Thermal Burst leaving burning ground.',
  },
  voidreaver: {
    overlordId: 'voidreaver',
    endingId: 'ascension',
    name: 'VOIDREAVER',
    slotLabel: 'OVERLORD VALKYRIE RAILGUN',
    perkSummary:
      'Fully charged piercing rail shots spawn a mini Void Implosion at impact pulling nearby enemies inward.',
  },
  singularity_edge: {
    overlordId: 'singularity_edge',
    endingId: 'ascension',
    name: 'SINGULARITY EDGE',
    slotLabel: 'OVERLORD PLASMA BLADE',
    perkSummary:
      'All 3 combo strikes radiate gold-violet Rift arcs (+30% range) and the 3rd finisher spawns a 1.0s micro-singularity.',
  },
  aegis_zero: {
    overlordId: 'aegis_zero',
    endingId: 'ghost_exit',
    name: 'AEGIS-ZERO',
    slotLabel: 'OVERLORD NEURAL IMPLANT',
    perkSummary:
      '+35% Shield Cap, +25% Crit Damage, -25% Dash & Turret Cooldown + Harmonic Pulse auto-deflects 1 incoming projectile every 8s.',
  },
};

export function getOverlordIdsForEnding(endingId: EndingId): OverlordItemId[] {
  if (endingId === 'purge') return ['solar_purge'];
  if (endingId === 'ascension') return ['voidreaver', 'singularity_edge'];
  return ['aegis_zero'];
}

export function createOverlordItem(
  overlordId: OverlordItemId,
  playerLevel: number,
): InventoryGearItem {
  const scaledLevel = Math.min(MAX_PLAYER_LEVEL, Math.max(35, Math.floor(playerLevel)));

  if (overlordId === 'solar_purge') {
    const item: WeaponInstance = {
      uid: `overlord_solar_purge`,
      kind: 'weapon',
      weaponId: 'carbine',
      name: 'SOLAR PURGE',
      rarity: 'overlord',
      level: scaledLevel,
      upgradeRank: 0,
      powerRating: 0,
      affixes: [
        { stat: 'damagePct', label: 'Weapon Damage', value: 32, isPct: true },
        { stat: 'elementalDmgPct', label: 'Solar Burn DMG', value: 36, isPct: true },
        { stat: 'critChancePct', label: 'Crit Chance', value: 14, isPct: true },
        { stat: 'fireRatePct', label: 'Fire Rate', value: 16, isPct: true },
      ],
      mods: { barrel: null, capacitor: null, core: null },
      locked: true,
      overlordId: 'solar_purge',
      legendaryPerk:
        'SOLAR PURGE: Every 5th shot detonates in a 3.2m Solar Thermal Burst leaving burning ground.',
    };
    item.powerRating = computeWeaponPowerRating(item);
    return item;
  }

  if (overlordId === 'voidreaver') {
    const item: WeaponInstance = {
      uid: `overlord_voidreaver`,
      kind: 'weapon',
      weaponId: 'railgun',
      name: 'VOIDREAVER',
      rarity: 'overlord',
      level: scaledLevel,
      upgradeRank: 0,
      powerRating: 0,
      affixes: [
        { stat: 'damagePct', label: 'Weapon Damage', value: 38, isPct: true },
        { stat: 'critDamagePct', label: 'Crit Damage', value: 45, isPct: true },
        { stat: 'armorPenPct', label: 'Armor Pierce', value: 30, isPct: true },
        { stat: 'reloadSpeedPct', label: 'Charge Cycling', value: 22, isPct: true },
      ],
      mods: { barrel: null, capacitor: null, core: null },
      locked: true,
      overlordId: 'voidreaver',
      legendaryPerk:
        'VOIDREAVER: Fully charged piercing rail shots spawn a mini Void Implosion pulling enemies inward.',
    };
    item.powerRating = computeWeaponPowerRating(item);
    return item;
  }

  if (overlordId === 'singularity_edge') {
    const item: WeaponInstance = {
      uid: `overlord_singularity_edge`,
      kind: 'weapon',
      weaponId: 'plasma_blade',
      name: 'SINGULARITY EDGE',
      rarity: 'overlord',
      level: scaledLevel,
      upgradeRank: 0,
      powerRating: 0,
      affixes: [
        { stat: 'damagePct', label: 'Blade Damage', value: 40, isPct: true },
        { stat: 'critChancePct', label: 'Crit Chance', value: 18, isPct: true },
        { stat: 'critDamagePct', label: 'Crit Damage', value: 38, isPct: true },
        { stat: 'lifeOnKillFlat', label: 'Rift Siphon', value: 18, isPct: false },
      ],
      mods: { barrel: null, capacitor: null, core: null },
      locked: true,
      overlordId: 'singularity_edge',
      legendaryPerk:
        'SINGULARITY EDGE: Gold-violet Rift arcs (+30% range); 3rd combo finisher spawns a 1.0s micro-singularity.',
    };
    item.powerRating = computeWeaponPowerRating(item);
    return item;
  }

  // AEGIS-ZERO (Overlord Neural Implant)
  const exo: ExoGearInstance = {
    uid: `overlord_aegis_zero`,
    kind: 'exo',
    slot: 'neural_implant',
    name: 'AEGIS-ZERO',
    rarity: 'overlord',
    level: scaledLevel,
    upgradeRank: 0,
    powerRating: 0,
    baseStatLabel: 'HARMONIC NEURAL CROWN',
    baseHp: Math.round(42 + scaledLevel * 2.4),
    baseShield: Math.round(88 + scaledLevel * 4.2),
    baseArmor: Math.round(24 + scaledLevel * 1.1),
    affixes: [
      { stat: 'critDamagePct', label: 'Crit Damage', value: 25, isPct: true },
      { stat: 'cooldownHastePct', label: 'Harmonic Haste', value: 25, isPct: true },
      { stat: 'maxShieldFlat', label: 'Aegis Reserve', value: 95, isPct: false },
      { stat: 'moveSpeedPct', label: 'Synaptic Velocity', value: 10, isPct: true },
    ],
    locked: true,
    overlordId: 'aegis_zero',
    legendaryPerk:
      'AEGIS-ZERO: +35% Shield Cap, +25% Crit DMG, -25% Dash & Turret CD + Harmonic Pulse auto-deflects 1 projectile every 8s.',
  };
  exo.powerRating = computeExoPowerRating(exo);
  return exo;
}

export function playerOwnsOverlordItem(
  rpg: PlayerRPGState,
  overlordId: OverlordItemId,
): boolean {
  for (const w of Object.values(rpg.equippedWeapons)) {
    if (w.overlordId === overlordId) return true;
  }
  for (const e of Object.values(rpg.equippedExo)) {
    if (e.overlordId === overlordId) return true;
  }
  for (const it of rpg.inventory) {
    if (it.overlordId === overlordId) return true;
  }
  return false;
}

/**
 * Grants the Overlord prototype item(s) for the chosen ending into inventory
 * without ever duplicating already-owned Overlord items.
 */
export function grantEndingOverlordRewards(
  rpg: PlayerRPGState,
  endingId: EndingId,
): Array<{
  overlordId: OverlordItemId;
  name: string;
  slotLabel: string;
  perkSummary: string;
  newlyGranted: boolean;
}> {
  const ids = getOverlordIdsForEnding(endingId);
  const results: Array<{
    overlordId: OverlordItemId;
    name: string;
    slotLabel: string;
    perkSummary: string;
    newlyGranted: boolean;
  }> = [];

  for (const oid of ids) {
    const meta = OVERLORD_CATALOG[oid];
    const owned = playerOwnsOverlordItem(rpg, oid);
    if (!owned) {
      const item = createOverlordItem(oid, rpg.level);
      rpg.inventory.unshift(item);
    }
    results.push({
      overlordId: oid,
      name: meta.name,
      slotLabel: meta.slotLabel,
      perkSummary: meta.perkSummary,
      newlyGranted: !owned,
    });
  }
  return results;
}
