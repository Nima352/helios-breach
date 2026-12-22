import type { WeaponId } from '../../types/combat';
import { WEAPON_ORDER } from '../weapons/WeaponCatalog';
import {
  DIFFICULTY_CONFIGS,
  RARITY_META,
  type AffixStat,
  type DifficultyTier,
  type EffectivePlayerStats,
  type EffectiveWeaponStats,
  type ExoGearInstance,
  type PlayerRPGState,
  type SkillNodeId,
  type WeaponInstance,
} from '../../types/rpg';
import { getTotalPointsSpent } from './SkillTreeRegistry';

export const MAX_PLAYER_LEVEL = 50;
export const MAX_UPGRADE_RANK = 10;
export const RESPEC_CREDIT_COST = 250;

/** Exponential XP curve for levels 1..50 */
export function xpRequiredForNextLevel(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  if (clamped >= MAX_PLAYER_LEVEL) return 0;
  return Math.round(135 * Math.pow(clamped, 1.48) + 65 * clamped);
}

/**
 * Level-delta scaling when engaging higher-level enemies.
 * - Bonus XP: +15% per level above player, capped at +60%.
 * - Enemy outgoing damage & player damage mitigation scale cleanly when delta > 0.
 */
export function computeLevelDeltaScaling(
  playerLevel: number,
  enemyLevel: number,
): {
  delta: number;
  xpBonusMult: number;
  playerDamageOutMult: number;
  enemyDamageOutMult: number;
  isHighThreat: boolean;
} {
  const delta = Math.floor(enemyLevel) - Math.floor(playerLevel);
  if (delta <= 0) {
    const overLevelAdvantage = Math.min(0.25, Math.abs(delta) * 0.05);
    return {
      delta,
      xpBonusMult: Math.max(0.55, 1 + delta * 0.08),
      playerDamageOutMult: 1 + overLevelAdvantage,
      enemyDamageOutMult: Math.max(0.75, 1 - overLevelAdvantage * 0.6),
      isHighThreat: false,
    };
  }
  const xpBonusMult = 1 + Math.min(0.6, delta * 0.15);
  const enemyDamageOutMult = 1 + Math.min(0.75, delta * 0.14);
  const playerDamageOutMult = 1 / (1 + Math.min(0.55, delta * 0.1));
  return {
    delta,
    xpBonusMult,
    playerDamageOutMult,
    enemyDamageOutMult,
    isHighThreat: delta >= 3,
  };
}

/** Upgrade cost for bringing an item from `currentRank` to `currentRank + 1` (max +10). */
export function getUpgradeCost(
  currentRank: number,
  itemLevel: number,
  rarity: WeaponInstance['rarity'],
): { credits: number; scrap: number; riftCores: number } {
  const nextRank = currentRank + 1;
  const rarityFactor = RARITY_META[rarity].powerMult;
  const credits = Math.round((85 + itemLevel * 22 + nextRank * 55) * rarityFactor);
  const scrap = Math.round((5 + itemLevel * 1.1 + nextRank * 3.5) * Math.sqrt(rarityFactor));
  // Rift Core required at +4, +7, +10
  let riftCores = 0;
  if (nextRank === 4) riftCores = 1;
  else if (nextRank === 7) riftCores = 2;
  else if (nextRank === 10) riftCores = 3;
  return { credits, scrap, riftCores };
}

export function getReforgeCost(
  itemLevel: number,
  rarity: WeaponInstance['rarity'],
): { credits: number; scrap: number; riftCores: number } {
  const rarityFactor = RARITY_META[rarity].powerMult;
  return {
    credits: Math.round((120 + itemLevel * 24) * rarityFactor),
    scrap: Math.round((8 + itemLevel * 1.2) * rarityFactor),
    riftCores: rarity === 'legendary' || rarity === 'overlord' ? 1 : 0,
  };
}

/** Power rating of a single WeaponInstance (+8% per upgrade rank + mod bonuses). */
export function computeWeaponPowerRating(weapon: WeaponInstance): number {
  const rarityMult = RARITY_META[weapon.rarity].powerMult;
  const levelBase = 24 + weapon.level * 12.5;
  const upgradeMult = 1 + weapon.upgradeRank * 0.08;
  let modPower = 0;
  for (const mod of Object.values(weapon.mods)) {
    if (mod) {
      modPower += (8 + mod.level * 2.5) * RARITY_META[mod.rarity].powerMult;
    }
  }
  return Math.round(levelBase * rarityMult * upgradeMult + modPower);
}

export function computeExoPowerRating(exo: ExoGearInstance): number {
  const rarityMult = RARITY_META[exo.rarity].powerMult;
  const levelBase = 20 + exo.level * 11;
  const upgradeMult = 1 + exo.upgradeRank * 0.08;
  return Math.round(levelBase * rarityMult * upgradeMult);
}

function sumAffix(affixes: { stat: AffixStat; value: number }[], stat: AffixStat): number {
  let total = 0;
  for (const a of affixes) {
    if (a.stat === stat) total += a.value;
  }
  return total;
}

export function computeEffectiveLoadoutStats(rpg: PlayerRPGState): EffectivePlayerStats {
  const r = (id: SkillNodeId): number => rpg.skillRanks[id] ?? 0;

  // Gather global Exo affixes
  const exoList = [
    rpg.equippedExo.exo_frame,
    rpg.equippedExo.shield_core,
    rpg.equippedExo.neural_implant,
  ];
  const exoAffixes = exoList.flatMap((e) => e.affixes);

  // Base HP/Shield scales with player level + Exo gear
  const baseHp = 100 + (rpg.level - 1) * 8;
  const baseShield = 60 + (rpg.level - 1) * 5;

  let exoHp = 0;
  let exoShield = 0;
  let exoArmor = 0;
  let exoPowerTotal = 0;
  for (const exo of exoList) {
    const upgradeMult = 1 + exo.upgradeRank * 0.08;
    exoHp += exo.baseHp * upgradeMult;
    exoShield += exo.baseShield * upgradeMult;
    exoArmor += exo.baseArmor * upgradeMult;
    exoPowerTotal += computeExoPowerRating(exo);
  }

  const aegisZeroEquipped = rpg.equippedExo.neural_implant.overlordId === 'aegis_zero';
  const singularityEdgeEquipped =
    rpg.equippedWeapons.plasma_blade.overlordId === 'singularity_edge';

  const maxHp = Math.round(baseHp + exoHp + sumAffix(exoAffixes, 'maxHpFlat'));
  const rawShield = baseShield + exoShield + sumAffix(exoAffixes, 'maxShieldFlat');
  const maxShield = Math.round(
    rawShield * (1 + r('E2') * 0.2) * (aegisZeroEquipped ? 1.35 : 1.0),
  );
  const armorDamageReduction = Math.min(0.55, exoArmor / (exoArmor + 140));

  const moveSpeedMult = 1 + r('S1') * 0.08 + sumAffix(exoAffixes, 'moveSpeedPct') / 100;
  const cooldownHaste = sumAffix(exoAffixes, 'cooldownHastePct') / 100;
  const dashCooldownMult = Math.max(
    0.34,
    ((1 - r('S1') * 0.14) / (1 + cooldownHaste)) * (aegisZeroEquipped ? 0.75 : 1.0),
  );
  const bladeDamageMult = 1 + r('S2') * 0.2 + sumAffix(exoAffixes, 'damagePct') / 100;
  const bladeRadiusMult = (1 + r('S2') * 0.12) * (singularityEdgeEquipped ? 1.3 : 1.0);
  const grenadeCooldownMult = Math.max(0.32, (1 - r('E4') * 0.18) / (1 + cooldownHaste));
  const grenadeRadiusMult = 1 + r('E4') * 0.15;

  const reactiveAegisRank = r('E3');
  const shieldRegenDelayMult =
    reactiveAegisRank === 0
      ? 1.0
      : reactiveAegisRank === 1
        ? 0.8
        : reactiveAegisRank === 2
          ? 0.68
          : 0.55;

  const salvageRank = r('E1');
  const magnetRadius = 3.8 * (1 + salvageRank * 0.22);
  const currencyGainMult = 1 + salvageRank * 0.14;
  const diffCfg = DIFFICULTY_CONFIGS[rpg.difficulty];
  const rarityLuckBonus =
    salvageRank * 0.15 +
    sumAffix(exoAffixes, 'salvageLuckPct') / 100 +
    diffCfg.rarityLuckBonus;

  const lifeOnKill = Math.round(sumAffix(exoAffixes, 'lifeOnKillFlat'));

  const ricochetRank = r('V3');
  const ricochetDamageRatio =
    ricochetRank === 1 ? 0.45 : ricochetRank === 2 ? 0.65 : ricochetRank >= 3 ? 0.85 : 0;

  const executeRank = r('V5');
  const executeDamageBonus = executeRank === 1 ? 0.28 : executeRank >= 2 ? 0.45 : 0;

  const reflexDilationRank = r('S4');
  const reflexDilationSec =
    reflexDilationRank === 1 ? 0.4 : reflexDilationRank === 2 ? 0.58 : reflexDilationRank >= 3 ? 0.75 : 0;

  const ghostShroudRank = r('S5');
  const ghostShroudSec = ghostShroudRank === 1 ? 2.2 : ghostShroudRank >= 2 ? 2.8 : 0;

  const turretRank = r('E5');
  const turretDurationSec = turretRank >= 2 ? 22 : 18;
  const turretCooldownSec =
    ((turretRank >= 2 ? 21 : 24) / (1 + cooldownHaste * 0.5)) * (aegisZeroEquipped ? 0.75 : 1.0);
  const singularityMeshEnabled = r('E6') > 0;
  const maxTurrets = turretRank > 0 ? (singularityMeshEnabled ? 2 : 1) : 0;

  // Global weapon bonuses from Exo + Skills
  const globalDamagePct = r('V1') * 12 + sumAffix(exoAffixes, 'damagePct');
  const globalArmorPenPct = r('V1') * 10 + sumAffix(exoAffixes, 'armorPenPct');
  const globalCritChancePct = r('V2') * 7 + sumAffix(exoAffixes, 'critChancePct');
  const globalCritDmgPct = r('V2') * 18 + sumAffix(exoAffixes, 'critDamagePct');
  const globalMagSizePct = r('V4') * 18 + sumAffix(exoAffixes, 'magSizePct');
  const globalElementalPct = r('E2') * 16 + sumAffix(exoAffixes, 'elementalDmgPct');
  const globalFireRatePct = sumAffix(exoAffixes, 'fireRatePct');
  const globalReloadPct = sumAffix(exoAffixes, 'reloadSpeedPct');

  const overchargeRank = r('V4');
  const overchargeBonusMult = overchargeRank * 0.1;
  const overchargeExtraDurationSec = overchargeRank * 1.2;

  const weapons = {} as Record<WeaponId, EffectiveWeaponStats>;
  let weaponPowerSum = 0;

  for (const wid of WEAPON_ORDER) {
    const inst = rpg.equippedWeapons[wid];
    const rarityMeta = RARITY_META[inst.rarity];
    const modList = Object.values(inst.mods).filter((m): m is NonNullable<typeof m> => m !== null);
    const localAffixes = [...inst.affixes, ...modList.flatMap((m) => m.affixes)];

    // Base weapon power scaling from rarity + item level + +0..+10 upgrade rank
    const levelScale = 1 + (inst.level - 1) * 0.075;
    const upgradeScale = 1 + inst.upgradeRank * 0.08;
    const basePowerMult = rarityMeta.powerMult * levelScale * upgradeScale;

    const damagePct = globalDamagePct + sumAffix(localAffixes, 'damagePct');
    const critChancePct = 10 + globalCritChancePct + sumAffix(localAffixes, 'critChancePct');
    const critDmgPct = 70 + globalCritDmgPct + sumAffix(localAffixes, 'critDamagePct');
    const fireRatePct = globalFireRatePct + sumAffix(localAffixes, 'fireRatePct');
    const reloadPct = globalReloadPct + sumAffix(localAffixes, 'reloadSpeedPct');
    const magSizePct = globalMagSizePct + sumAffix(localAffixes, 'magSizePct');
    const armorPenPct = globalArmorPenPct + sumAffix(localAffixes, 'armorPenPct');
    const elementalPct = globalElementalPct + sumAffix(localAffixes, 'elementalDmgPct');

    let arcChainBonus = 0;
    let activeReloadWindowBonus = 0;
    let kineticSiphonHp = 0;
    for (const mod of modList) {
      if (mod.specialEffect === 'arc_chain_bonus') arcChainBonus += 1;
      if (mod.specialEffect === 'active_reload_window') activeReloadWindowBonus += 0.08;
      if (mod.specialEffect === 'kinetic_siphon') kineticSiphonHp += 4;
    }

    const powerRating = computeWeaponPowerRating(inst);
    weaponPowerSum += powerRating;

    weapons[wid] = {
      weaponId: wid,
      rarity: inst.rarity,
      rarityHex: rarityMeta.hex,
      level: inst.level,
      upgradeRank: inst.upgradeRank,
      powerRating,
      damageMult: basePowerMult * (1 + damagePct / 100),
      critChance: Math.min(0.85, Math.max(0.05, critChancePct / 100)),
      critDamageMult: 1 + critDmgPct / 100,
      fireRateMult: Math.min(2.2, 1 + fireRatePct / 100),
      reloadSpeedMult: Math.min(2.2, 1 + reloadPct / 100),
      magSizeMult: Math.min(2.5, 1 + magSizePct / 100),
      armorPen: Math.min(0.85, Math.max(0, armorPenPct / 100)),
      elementalDmgMult: 1 + elementalPct / 100,
      overchargeBonusMult,
      overchargeExtraDurationSec,
      arcChainBonus,
      activeReloadWindowBonus,
      kineticSiphonHp,
    };
  }

  const avgWeaponPower = weaponPowerSum / WEAPON_ORDER.length;
  const skillPower = getTotalPointsSpent(rpg.skillRanks) * 14;
  const powerScore = Math.round(rpg.level * 18 + avgWeaponPower * 2.2 + exoPowerTotal * 0.85 + skillPower);

  return {
    level: rpg.level,
    powerScore,
    maxHp,
    maxShield,
    armorDamageReduction,
    moveSpeedMult,
    dashCooldownMult,
    bladeDamageMult,
    bladeRadiusMult,
    grenadeCooldownMult,
    grenadeRadiusMult,
    shieldRegenDelayMult,
    magnetRadius,
    currencyGainMult,
    rarityLuckBonus,
    lifeOnKill,
    ricochetRank,
    ricochetDamageRatio,
    executeRank,
    executeDamageBonus,
    solarBreachEnabled: r('V6') > 0,
    afterimageRank: r('S3'),
    reflexDilationRank,
    reflexDilationSec,
    ghostShroudRank,
    ghostShroudSec,
    aetherReaperEnabled: r('S6') > 0,
    reactiveAegisRank,
    ordnanceRecyclerRank: r('E4'),
    turretRank,
    turretDurationSec,
    turretCooldownSec,
    maxTurrets,
    singularityMeshEnabled,
    aegisZeroHarmonicEnabled: aegisZeroEquipped,
    equippedOverlordWeapons: {
      carbine: rpg.equippedWeapons.carbine.overlordId,
      shotgun: rpg.equippedWeapons.shotgun.overlordId,
      railgun: rpg.equippedWeapons.railgun.overlordId,
      arc_smg: rpg.equippedWeapons.arc_smg.overlordId,
      plasma_blade: rpg.equippedWeapons.plasma_blade.overlordId,
      micro_pod: rpg.equippedWeapons.micro_pod.overlordId,
    },
    weapons,
  };
}

export function getRecommendedWaveLevel(
  playerLevel: number,
  waveNumber: number,
  difficulty: DifficultyTier,
): number {
  const offset = DIFFICULTY_CONFIGS[difficulty].enemyLevelOffset;
  const waveProgression = Math.max(0, waveNumber - 1);
  return Math.max(1, Math.min(55, playerLevel + offset + Math.floor(waveProgression * 0.5)));
}
