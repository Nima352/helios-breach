import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_PLAYER_LEVEL,
  MAX_UPGRADE_RANK,
  computeEffectiveLoadoutStats,
  computeExoPowerRating,
  computeLevelDeltaScaling,
  computeWeaponPowerRating,
  getReforgeCost,
  getUpgradeCost,
  xpRequiredForNextLevel,
} from './RPGCalculator';
import {
  MOD_BLUEPRINTS,
  createStarterRPGState,
  generateExoGearInstance,
  generateWeaponInstance,
  generateWeaponModInstance,
  reforgeItemAffixes,
  rollRarity,
} from './ItemGenerator';
import {
  SKILL_NODES,
  canUnlockSkillNode,
  getBranchPointsSpent,
  getTotalPointsSpent,
} from './SkillTreeRegistry';
import { SaveManager } from './SaveManager';
import { RARITY_META } from '../../types/rpg';

describe('Phase 4 RPG Core Math & Progression', () => {
  it('computes strictly increasing exponential XP curve from level 1 to 49 and 0 at level 50', () => {
    let prev = 0;
    for (let lvl = 1; lvl < MAX_PLAYER_LEVEL; lvl++) {
      const req = xpRequiredForNextLevel(lvl);
      assert.ok(req > prev, `XP required at level ${lvl} (${req}) must exceed ${prev}`);
      prev = req;
    }
    assert.equal(xpRequiredForNextLevel(MAX_PLAYER_LEVEL), 0);
  });

  it('scales XP bonus (+15%/lvl capped +60%) and threat flag when fighting higher-level enemies', () => {
    const even = computeLevelDeltaScaling(10, 10);
    assert.equal(even.delta, 0);
    assert.equal(even.xpBonusMult, 1);
    assert.equal(even.isHighThreat, false);

    const plus2 = computeLevelDeltaScaling(10, 12);
    assert.ok(Math.abs(plus2.xpBonusMult - 1.3) < 1e-6);
    assert.equal(plus2.isHighThreat, false);

    const plus3 = computeLevelDeltaScaling(10, 13);
    assert.ok(Math.abs(plus3.xpBonusMult - 1.45) < 1e-6);
    assert.equal(plus3.isHighThreat, true);

    const plus8 = computeLevelDeltaScaling(10, 18);
    assert.ok(Math.abs(plus8.xpBonusMult - 1.6) < 1e-6, 'Bonus XP must cap at +60%');
    assert.ok(plus8.enemyDamageOutMult > 1.5);
    assert.ok(plus8.playerDamageOutMult < 1);
  });

  it('calculates upgrade costs with Rift Cores gated at +4, +7, and +10', () => {
    const c1 = getUpgradeCost(0, 5, 'rare');
    assert.equal(c1.riftCores, 0);
    assert.ok(c1.credits > 0 && c1.scrap > 0);

    const c4 = getUpgradeCost(3, 5, 'rare');
    assert.equal(c4.riftCores, 1);

    const c7 = getUpgradeCost(6, 5, 'rare');
    assert.equal(c7.riftCores, 2);

    const c10 = getUpgradeCost(MAX_UPGRADE_RANK - 1, 5, 'legendary');
    assert.equal(c10.riftCores, 3);

    const reforgeLeg = getReforgeCost(10, 'legendary');
    assert.equal(reforgeLeg.riftCores, 1);
  });

  it('aggregates base stats, Exo gear, Weapon upgrades, Mods, and Skill ranks into EffectivePlayerStats', () => {
    const rpg = createStarterRPGState();
    const baseStats = computeEffectiveLoadoutStats(rpg);
    assert.ok(baseStats.powerScore > 0);
    assert.equal(baseStats.maxTurrets, 0);

    // Upgrade carbine to legendary +5 with a mod, and unlock V1(3), E2(3), E3(3), E5(1), E6(1)
    const legCarbine = generateWeaponInstance('carbine', 12, 'legendary');
    legCarbine.upgradeRank = 5;
    legCarbine.powerRating = computeWeaponPowerRating(legCarbine);
    const mod = generateWeaponModInstance(12, 'epic');
    legCarbine.mods[mod.category] = mod;
    rpg.equippedWeapons.carbine = legCarbine;

    rpg.level = 12;
    rpg.skillRanks = { V1: 3, E2: 3, E3: 3, E5: 1, E6: 1 };
    const boosted = computeEffectiveLoadoutStats(rpg);

    assert.ok(boosted.powerScore > baseStats.powerScore);
    assert.ok(boosted.maxHp > baseStats.maxHp);
    assert.ok(boosted.maxShield > baseStats.maxShield);
    assert.ok(boosted.weapons.carbine.damageMult > baseStats.weapons.carbine.damageMult);
    assert.equal(boosted.maxTurrets, 2, 'E5 + E6 Singularity Mesh should allow 2 turrets');
    assert.equal(boosted.singularityMeshEnabled, true);
  });
});

describe('Phase 4 Procedural Loot, Mods & Reforging', () => {
  it('provides 15 weapon mod blueprints spanning barrel, capacitor, and core slots', () => {
    assert.equal(MOD_BLUEPRINTS.length, 15);
    const barrels = MOD_BLUEPRINTS.filter((m) => m.category === 'barrel').length;
    const caps = MOD_BLUEPRINTS.filter((m) => m.category === 'capacitor').length;
    const cores = MOD_BLUEPRINTS.filter((m) => m.category === 'core').length;
    assert.equal(barrels, 5);
    assert.equal(caps, 5);
    assert.equal(cores, 5);
  });

  it('generates weapons and exo gear with exact rarity affix counts and legendary perks', () => {
    const commonW = generateWeaponInstance('shotgun', 4, 'common');
    assert.equal(commonW.affixes.length, RARITY_META.common.affixCount);
    assert.equal(commonW.legendaryPerk, undefined);

    const legW = generateWeaponInstance('railgun', 15, 'legendary');
    assert.equal(legW.affixes.length, RARITY_META.legendary.affixCount);
    assert.ok(typeof legW.legendaryPerk === 'string' && legW.legendaryPerk.length > 5);

    const epicExo = generateExoGearInstance('shield_core', 10, 'epic');
    assert.equal(epicExo.affixes.length, RARITY_META.epic.affixCount);
    assert.equal(epicExo.powerRating, computeExoPowerRating(epicExo));

    const reforged = reforgeItemAffixes(legW);
    assert.equal(reforged.affixes.length, legW.affixes.length);
  });

  it('respects boss minimum rarity floor when rolling rarities', () => {
    for (let i = 0; i < 40; i++) {
      const r = rollRarity(0, 'rare');
      assert.ok(r === 'rare' || r === 'epic' || r === 'legendary');
    }
  });
});

describe('Phase 4 Skill Tree (18 Nodes, 3 Branches & Tier Gates)', () => {
  it('defines 18 skill nodes across vanguard, specter, and engineer', () => {
    assert.equal(SKILL_NODES.length, 18);
    assert.equal(SKILL_NODES.filter((n) => n.branch === 'vanguard').length, 6);
    assert.equal(SKILL_NODES.filter((n) => n.branch === 'specter').length, 6);
    assert.equal(SKILL_NODES.filter((n) => n.branch === 'engineer').length, 6);
  });

  it('enforces tier gates (0 / 3 / 6 / 9) and prerequisite chains cleanly', () => {
    const ranks: Partial<Record<(typeof SKILL_NODES)[number]['id'], number>> = {};
    // Tier 1 is open with 0 spent
    assert.equal(canUnlockSkillNode('E2', ranks, 1).ok, true);
    // Tier 2 E3 requires 3 pts in engineer + E2
    assert.equal(canUnlockSkillNode('E3', ranks, 1).ok, false);

    ranks.E2 = 3;
    assert.equal(getBranchPointsSpent(ranks, 'engineer'), 3);
    assert.equal(canUnlockSkillNode('E3', ranks, 1).ok, true);
    // Tier 3 E5 requires 6 pts in engineer + E3
    assert.equal(canUnlockSkillNode('E5', ranks, 1).ok, false);

    ranks.E3 = 3;
    assert.equal(getBranchPointsSpent(ranks, 'engineer'), 6);
    assert.equal(canUnlockSkillNode('E5', ranks, 1).ok, true);

    ranks.E5 = 2;
    ranks.E1 = 1;
    assert.equal(getBranchPointsSpent(ranks, 'engineer'), 9);
    assert.equal(getTotalPointsSpent(ranks), 9);
    assert.equal(canUnlockSkillNode('E6', ranks, 1).ok, true);
    assert.equal(canUnlockSkillNode('E6', ranks, 0).ok, false);
  });
});

describe('Phase 4 SaveManager Serialization & Corruption Sanitization', () => {
  it('round-trips full RPG state including campaignState and rejects invalid JSON safely', () => {
    const mgr = new SaveManager();
    const state = createStarterRPGState();
    state.level = 14;
    state.currencies = { credits: 4200, scrap: 310, riftCores: 9 };
    state.skillRanks = { E2: 3, E3: 3, E5: 1 };
    state.campaignState.unlockedMissions = [1, 2, 3];
    state.campaignState.collectedLogs = ['LOG_HELIOS_01'];

    const json = mgr.serialize(state, 1);
    const parsed = mgr.deserialize(json);
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.payload.schemaVersion, 1);
      assert.equal(parsed.payload.rpg.level, 14);
      assert.equal(parsed.payload.rpg.currencies.credits, 4200);
      assert.equal(parsed.payload.rpg.skillRanks.E5, 1);
      assert.deepEqual(parsed.payload.rpg.campaignState.unlockedMissions, [1, 2, 3]);
      assert.deepEqual(parsed.payload.rpg.campaignState.collectedLogs, ['LOG_HELIOS_01']);
    }

    const broken = mgr.deserialize('{not valid json');
    assert.equal(broken.ok, false);

    const wrongSchema = mgr.deserialize(JSON.stringify({ schemaVersion: 99, rpg: {} }));
    assert.equal(wrongSchema.ok, false);
  });
});
