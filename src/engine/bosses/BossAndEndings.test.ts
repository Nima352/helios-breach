import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBossPhaseFromRatio,
  evaluatePostureGain,
  STAGGER_DAMAGE_MULTIPLIER,
} from './BaseBossController';
import { buildProtocolChoiceState } from '../campaign/EndingSequenceController';
import { ENCRYPTED_LOGS } from '../campaign/MissionRegistry';
import {
  createOverlordItem,
  grantEndingOverlordRewards,
  playerOwnsOverlordItem,
} from '../rpg/OverlordItems';
import { createStarterRPGState } from '../rpg/ItemGenerator';
import { computeEffectiveLoadoutStats } from '../rpg/RPGCalculator';
import { SaveManager, type StorageLike } from '../rpg/SaveManager';
import type { ExoGearInstance, WeaponInstance } from '../../types/rpg';

class MemoryStorage implements StorageLike {
  private readonly store = new Map<string, string>();
  getItem(key: string): string | null {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.store.set(key, value);
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
}

describe('Phase 6 Boss Posture & Multi-Phase Thresholds', () => {
  it('accumulates posture cleanly and triggers stagger at 100 without double-triggering while staggered', () => {
    const step1 = evaluatePostureGain(0, 42, false);
    assert.equal(step1.nextPosture, 42);
    assert.equal(step1.triggeredStagger, false);

    const step2 = evaluatePostureGain(step1.nextPosture, 65, false);
    assert.equal(step2.nextPosture, 100);
    assert.equal(step2.triggeredStagger, true);

    // Already staggered bosses do not re-trigger posture break
    const step3 = evaluatePostureGain(100, 35, true);
    assert.equal(step3.nextPosture, 100);
    assert.equal(step3.triggeredStagger, false);
    assert.equal(STAGGER_DAMAGE_MULTIPLIER, 1.85);
  });

  it('transitions phases accurately across all 3 Act Boss HP thresholds', () => {
    // WARDEN-07 (2 phases: [0.5])
    assert.equal(computeBossPhaseFromRatio(0.95, [0.5]), 1);
    assert.equal(computeBossPhaseFromRatio(0.5, [0.5]), 2);
    assert.equal(computeBossPhaseFromRatio(0.12, [0.5]), 2);

    // SERAPH-NULL (3 phases: [0.6, 0.25])
    assert.equal(computeBossPhaseFromRatio(0.8, [0.6, 0.25]), 1);
    assert.equal(computeBossPhaseFromRatio(0.6, [0.6, 0.25]), 2);
    assert.equal(computeBossPhaseFromRatio(0.25, [0.6, 0.25]), 3);

    // HELIOS PRIME (3 phases: [0.65, 0.3])
    assert.equal(computeBossPhaseFromRatio(0.7, [0.65, 0.3]), 1);
    assert.equal(computeBossPhaseFromRatio(0.64, [0.65, 0.3]), 2);
    assert.equal(computeBossPhaseFromRatio(0.3, [0.65, 0.3]), 3);
  });
});

describe('Phase 6 Final Protocol Choice Strict 6/6 Log Lock Gate', () => {
  it('strictly locks Ending C (ghost_exit) when 0/6 or 5/6 Black-Box Logs are collected', () => {
    const rpg = createStarterRPGState();
    const state0 = buildProtocolChoiceState(rpg);
    assert.equal(state0.collectedLogsCount, 0);
    assert.equal(state0.ghostExitUnlocked, false);
    assert.equal(state0.missingLogMissionCodes.length, 6);

    // Collect 5 of 6 logs — must still be locked and report the exact 1 missing mission code
    rpg.campaignState.collectedLogs = ENCRYPTED_LOGS.slice(0, 5).map((l) => l.id);
    const state5 = buildProtocolChoiceState(rpg);
    assert.equal(state5.collectedLogsCount, 5);
    assert.equal(state5.ghostExitUnlocked, false);
    assert.deepEqual(state5.missingLogMissionCodes, [ENCRYPTED_LOGS[5].missionCode]);
  });

  it('unlocks Ending C (ghost_exit) only when all 6/6 Black-Box Logs are collected', () => {
    const rpg = createStarterRPGState();
    rpg.campaignState.collectedLogs = ENCRYPTED_LOGS.map((l) => l.id);
    const state6 = buildProtocolChoiceState(rpg);
    assert.equal(state6.collectedLogsCount, 6);
    assert.equal(state6.ghostExitUnlocked, true);
    assert.equal(state6.missingLogMissionCodes.length, 0);
  });
});

describe('Phase 6 Overlord Rewards, Combat Stat Perks & SaveManager Persistence', () => {
  it('grants distinct Overlord items per ending without duplicates and scales level >= 35', () => {
    const rpg = createStarterRPGState();
    rpg.level = 18;

    const purgeRewards = grantEndingOverlordRewards(rpg, 'purge');
    assert.equal(purgeRewards.length, 1);
    assert.equal(purgeRewards[0].overlordId, 'solar_purge');
    assert.equal(purgeRewards[0].newlyGranted, true);
    const solarPurgeItem = rpg.inventory.find((it) => it.overlordId === 'solar_purge');
    assert.ok(solarPurgeItem);
    assert.equal(solarPurgeItem.rarity, 'overlord');
    assert.equal(solarPurgeItem.level, 35);
    assert.equal(playerOwnsOverlordItem(rpg, 'solar_purge'), true);

    // Repeating same ending should NOT duplicate the item in stash
    const countBefore = rpg.inventory.length;
    const repeatPurge = grantEndingOverlordRewards(rpg, 'purge');
    assert.equal(repeatPurge.length, 1);
    assert.equal(repeatPurge[0].newlyGranted, false);
    assert.equal(rpg.inventory.length, countBefore);

    // Ascension grants BOTH VOIDREAVER + SINGULARITY EDGE
    const ascRewards = grantEndingOverlordRewards(rpg, 'ascension');
    assert.equal(ascRewards.length, 2);
    assert.equal(playerOwnsOverlordItem(rpg, 'voidreaver'), true);
    assert.equal(playerOwnsOverlordItem(rpg, 'singularity_edge'), true);

    // Ghost Exit grants AEGIS-ZERO
    const ghostRewards = grantEndingOverlordRewards(rpg, 'ghost_exit');
    assert.equal(ghostRewards.length, 1);
    assert.equal(ghostRewards[0].overlordId, 'aegis_zero');
    assert.equal(playerOwnsOverlordItem(rpg, 'aegis_zero'), true);
  });

  it('applies real AEGIS-ZERO and SINGULARITY EDGE combat multipliers in RPGCalculator', () => {
    const baseRpg = createStarterRPGState();
    const baseStats = computeEffectiveLoadoutStats(baseRpg);
    assert.equal(baseStats.aegisZeroHarmonicEnabled, false);

    const overlordRpg = createStarterRPGState();
    overlordRpg.equippedExo.neural_implant = createOverlordItem(
      'aegis_zero',
      40,
    ) as ExoGearInstance;
    overlordRpg.equippedWeapons.plasma_blade = createOverlordItem(
      'singularity_edge',
      40,
    ) as WeaponInstance;

    const boostStats = computeEffectiveLoadoutStats(overlordRpg);
    assert.equal(boostStats.aegisZeroHarmonicEnabled, true);
    assert.ok(boostStats.maxShield > baseStats.maxShield * 1.35);
    assert.ok(boostStats.dashCooldownMult < baseStats.dashCooldownMult);
    assert.ok(boostStats.turretCooldownSec < baseStats.turretCooldownSec);
    assert.ok(boostStats.bladeRadiusMult >= baseStats.bladeRadiusMult * 1.29);
    assert.equal(boostStats.equippedOverlordWeapons.plasma_blade, 'singularity_edge');
  });

  it('persists endingsUnlocked, ngPlusOverdrive, and overlord items across SaveManager reload and JSON export/import', () => {
    const storage = new MemoryStorage();
    const mgr = new SaveManager(storage);
    const rpg = createStarterRPGState();
    rpg.level = 36;
    rpg.campaignState.endingsUnlocked = ['purge', 'ghost_exit'];
    rpg.campaignState.ngPlusOverdrive = true;
    grantEndingOverlordRewards(rpg, 'ghost_exit');

    mgr.saveSlot(rpg, 0);
    const loaded = mgr.loadSlot(0);
    assert.equal(loaded.existed, true);
    assert.deepEqual(loaded.rpg.campaignState.endingsUnlocked, ['purge', 'ghost_exit']);
    assert.equal(loaded.rpg.campaignState.ngPlusOverdrive, true);
    assert.equal(playerOwnsOverlordItem(loaded.rpg, 'aegis_zero'), true);

    const exportedJson = mgr.serialize(loaded.rpg, 0);
    assert.ok(exportedJson.length > 0);
    const imported = mgr.deserialize(exportedJson);
    assert.equal(imported.ok, true);
    if (imported.ok) {
      assert.deepEqual(imported.payload.rpg.campaignState.endingsUnlocked, ['purge', 'ghost_exit']);
      assert.equal(imported.payload.rpg.campaignState.ngPlusOverdrive, true);
      assert.equal(playerOwnsOverlordItem(imported.payload.rpg, 'aegis_zero'), true);
    }
  });
});
