import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeExtractionPayout,
  computeRiskMultiplier,
  getTargetMutatorCount,
  pickNextMutator,
  RIFT_MUTATOR_ORDER,
} from './RiftExtractionMode';
import {
  computeBossRushMedal,
  formatDeltaSeconds,
  formatSpeedrunTime,
} from './ApexBossRushMode';
import {
  ACHIEVEMENT_CATALOG,
  BESTIARY_CATALOG,
  getAchievementProgress,
} from '../progression/AchievementSystem';
import { SaveManager } from '../rpg/SaveManager';
import { createStarterRPGState } from '../rpg/ItemGenerator';

test('Rift Extraction risk multiplier and mutator tiers escalate correctly', () => {
  assert.equal(computeRiskMultiplier(1), 1.0);
  assert.equal(computeRiskMultiplier(5), 1.0);
  assert.equal(computeRiskMultiplier(6), 1.5);
  assert.equal(computeRiskMultiplier(10), 1.5);
  assert.equal(computeRiskMultiplier(11), 2.25);
  assert.equal(computeRiskMultiplier(16), 3.5);

  assert.equal(getTargetMutatorCount(5), 0);
  assert.equal(getTargetMutatorCount(6), 1);
  assert.equal(getTargetMutatorCount(11), 2);
});

test('pickNextMutator avoids duplicates until exhausted', () => {
  const picked = pickNextMutator(['STORM_SURGE', 'GLASS_CANNON'], () => 0);
  assert.notEqual(picked, 'STORM_SURGE');
  assert.notEqual(picked, 'GLASS_CANNON');
  assert.ok(RIFT_MUTATOR_ORDER.includes(picked));
});

test('computeExtractionPayout banks 100% + bonus on extract and 50% + best item on KIA', () => {
  const stash = {
    active: true,
    startBiome: 'biome_shift' as const,
    activeBiome: 'orbital_rain' as const,
    wave: 10,
    riskMultiplier: 1.5,
    activeMutators: ['STORM_SURGE' as const],
    credits: 1000,
    scrap: 100,
    riftCores: 4,
    xp: 2000,
    items: [],
    bestItemName: 'SOLAR EDGE',
    bestItemRarity: 'legendary' as const,
  };
  const recs = { bestWave: 5, totalExtractedValue: 0, successfulExtractions: 0 };

  const win = computeExtractionPayout(stash, true, recs);
  assert.equal(win.extracted, true);
  assert.equal(win.newBestWave, true);
  assert.ok(win.creditsAwarded > stash.credits);
  assert.ok(win.riftCoresAwarded > stash.riftCores);

  const kia = computeExtractionPayout(stash, false, recs);
  assert.equal(kia.extracted, false);
  assert.equal(kia.creditsAwarded, 500);
  assert.equal(kia.scrapAwarded, 50);
  assert.equal(kia.riftCoresAwarded, 2);
  assert.equal(kia.xpAwarded, 1000);
  assert.equal(kia.itemsAwardedCount, 1);
  assert.equal(kia.keptBestItemName, 'SOLAR EDGE');
});

test('Apex Boss Rush medal thresholds and speedrun formatting', () => {
  assert.equal(computeBossRushMedal(4 * 60 * 1000, 0), 'platinum');
  assert.equal(computeBossRushMedal(4 * 60 * 1000, 1), 'gold');
  assert.equal(computeBossRushMedal(6 * 60 * 1000, 0), 'gold');
  assert.equal(computeBossRushMedal(8 * 60 * 1000, 0), 'silver');
  assert.equal(computeBossRushMedal(12 * 60 * 1000, 2), 'bronze');

  assert.equal(formatSpeedrunTime(65432), '01:05.432');
  assert.equal(formatDeltaSeconds(-2340), '-2.34s');
  assert.equal(formatDeltaSeconds(1500), '+1.50s');
});

test('Achievement & Bestiary catalogs have exact v1.0 counts and progress reads', () => {
  assert.equal(ACHIEVEMENT_CATALOG.length, 20);
  assert.equal(BESTIARY_CATALOG.length, 9);

  const rpg = createStarterRPGState();
  rpg.careerStats!.perfectReloads = 7;
  assert.equal(getAchievementProgress('PERFECT_SYNAPSE', rpg), 7);
  rpg.campaignState.collectedLogs = ['LOG_01', 'LOG_02', 'LOG_03'];
  assert.equal(getAchievementProgress('GHOST_ARCHITECT', rpg), 3);
});

test('SaveManager migrates legacy pre-v1.0 JSON safely without losing progress', () => {
  const manager = new SaveManager(null);
  const legacy = createStarterRPGState() as unknown as Record<string, unknown>;
  legacy.level = 17;
  legacy.totalKills = 420;
  delete legacy.extractionRecords;
  delete legacy.bossRushRecords;
  delete legacy.achievementsUnlocked;
  delete legacy.careerStats;
  delete legacy.hasSeenIntro;

  const result = manager.deserialize(JSON.stringify(legacy));
  assert.equal(result.ok, true);
  if (!result.ok) return;

  assert.equal(result.payload.rpg.level, 17);
  assert.equal(result.payload.rpg.totalKills, 420);
  assert.ok(result.payload.rpg.extractionRecords);
  assert.ok(result.payload.rpg.bossRushRecords);
  assert.ok(result.payload.rpg.achievementsUnlocked);
  assert.ok(result.payload.rpg.careerStats);
  assert.equal(typeof result.payload.rpg.hasSeenIntro, 'boolean');
});
