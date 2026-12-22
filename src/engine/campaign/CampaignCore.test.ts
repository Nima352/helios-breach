import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BIOME_PROFILES,
  MISSION_REGISTRY,
  COMMS_SCRIPTS,
  ENCRYPTED_LOGS,
  computeMissionRank,
  getMissionById,
  getNextMissionId,
  isRankBetter,
} from './MissionRegistry';
import { NarrativeSystem } from './NarrativeSystem';
import { ACT_BOSS_BLUEPRINTS, BossEncounterAdapter } from './BossEncounterAdapter';
import { SaveManager, type StorageLike } from '../rpg/SaveManager';
import { createStarterRPGState } from '../rpg/ItemGenerator';
import type { CampaignAudioHooks } from '../../types/campaign';

const noopAudio: CampaignAudioHooks = {
  onRadioStatic: () => {},
  onHackTick: () => {},
  onObjectiveComplete: () => {},
  onNodeDestroyed: () => {},
  onLogDecrypted: () => {},
  onVentFlush: () => {},
  onExtractionTick: () => {},
  onMissionComplete: () => {},
  onMissionFailed: () => {},
};

class MemoryStorage implements StorageLike {
  private map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
  removeItem(k: string): void {
    this.map.delete(k);
  }
}

describe('Phase 5 Story Campaign Registry & Biome Profiles', () => {
  it('defines all 9 missions cleanly across 3 acts with valid scripts and biome profiles', () => {
    assert.equal(MISSION_REGISTRY.length, 9);

    for (let id = 1; id <= 9; id++) {
      const m = getMissionById(id as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9);
      assert.equal(m.id, id);
      assert.equal(m.act, id <= 3 ? 1 : id <= 6 ? 2 : 3);
      assert.ok(BIOME_PROFILES[m.biome], `Biome profile missing for ${m.biome}`);
      assert.ok(COMMS_SCRIPTS[m.introCommsId], `Intro comms missing for M${id}`);
      assert.ok(COMMS_SCRIPTS[m.victoryCommsId], `Victory comms missing for M${id}`);
      assert.ok(m.stages.length >= 2, `M${id} should have multi-stage objectives`);
    }

    assert.equal(getNextMissionId(1), 2);
    assert.equal(getNextMissionId(8), 9);
    assert.equal(getNextMissionId(9), null);
  });

  it('places 6 unique Black-Box Encrypted Logs across M2, M3, M4, M5, M7, and M8', () => {
    assert.equal(ENCRYPTED_LOGS.length, 6);
    const missionIds = ENCRYPTED_LOGS.map((l) => l.missionId).sort((a, b) => a - b);
    assert.deepEqual(missionIds, [2, 3, 4, 5, 7, 8]);

    for (const log of ENCRYPTED_LOGS) {
      const m = getMissionById(log.missionId);
      assert.equal(m.blackBoxLogId, log.id);
      assert.ok(m.blackBoxPosition, `M${m.id} must have a 3D blackBoxPosition`);
      assert.ok(log.transcript.length >= 2);
      assert.ok(log.transcript.join(' ').length > 60);
    }
  });

  it('computes deterministic Tactical Ranks (S/A/B/C) and rank comparisons', () => {
    assert.equal(computeMissionRank(80, 120, 40, 1.0), 'S');
    assert.equal(computeMissionRank(130, 120, 140, 0.9), 'A');
    assert.equal(computeMissionRank(170, 120, 190, 0.8), 'B');
    assert.equal(computeMissionRank(300, 120, 500, 0.2), 'C');

    assert.equal(isRankBetter('S', 'A'), true);
    assert.equal(isRankBetter('A', 'B'), true);
    assert.equal(isRankBetter('B', 'S'), false);
    assert.equal(isRankBetter('A', 'A'), false);
  });
});

describe('Phase 5 NarrativeSystem & Radio Comms Queue', () => {
  it('queues radio lines, advances typewriter reveal, and skips cleanly with [X]', () => {
    let staticCount = 0;
    const nar = new NarrativeSystem({
      ...noopAudio,
      onRadioStatic: () => {
        staticCount++;
      },
    });

    nar.triggerScript('m6_twist', true);
    assert.equal(nar.isActive(), true);
    assert.equal(staticCount, 1);

    const snap0 = nar.getSnapshot();
    assert.ok(snap0 !== null);
    assert.ok(snap0.fullText.length > 10);
    assert.ok(snap0.queueRemaining >= 1);

    // Advance partway -> typewriter reveals partial text
    nar.update(1.2);
    const snapMid = nar.getSnapshot();
    assert.ok(snapMid !== null);
    assert.ok(snapMid.revealedText.length > 5);

    // Skip current line -> immediately jumps to next queued line
    const firstText = snap0.fullText;
    nar.skipCurrent();
    const snapNext = nar.getSnapshot();
    assert.ok(snapNext !== null);
    assert.notEqual(snapNext.fullText, firstText);

    // Drain remaining queue
    for (let i = 0; i < 6; i++) {
      nar.skipCurrent();
    }
    assert.equal(nar.isActive(), false);
    assert.equal(nar.getSnapshot(), null);
  });
});

describe('Phase 5 BossEncounterAdapter (Phase 6 Seam)', () => {
  it('spawns Act I/II/III bosses, triggers 50% reinforcements, and fires Act 3 defeat hook', () => {
    const adapter = new BossEncounterAdapter();
    assert.equal(ACT_BOSS_BLUEPRINTS[1].bossName, 'WARDEN-07');
    assert.equal(ACT_BOSS_BLUEPRINTS[2].bossName, 'SERAPH-NULL');
    assert.equal(ACT_BOSS_BLUEPRINTS[3].bossName, 'HELIOS PRIME');

    const spawnedReqs: string[] = [];
    const triggeredComms: string[] = [];
    let act3DefeatedFired = false;
    adapter.onAct3BossDefeated(() => {
      act3DefeatedFired = true;
    });

    const bossRec = adapter.startActBossEncounter(3, { x: 0, z: -12 }, 32, {
      spawnEnemy: (req) => {
        spawnedReqs.push(req.customName ?? req.archetypeId);
        return req.customName ? 'boss_99' : 'add_1';
      },
      triggerComms: (id) => triggeredComms.push(id),
      onCameraShake: () => {},
    });

    assert.equal(bossRec?.enemyId, 'boss_99');
    assert.equal(bossRec?.bossName, 'HELIOS PRIME');
    assert.equal(adapter.isBossAlive(), true);
    assert.equal(spawnedReqs[0], 'HELIOS PRIME');

    // Dropping below 50% HP triggers reinforcement pack once
    adapter.notifyBossHealthRatio('boss_99', 0.45, 32, {
      spawnEnemy: (req) => {
        spawnedReqs.push(req.archetypeId);
        return 'add_2';
      },
      triggerComms: (id) => triggeredComms.push(id),
      onCameraShake: () => {},
    });
    assert.ok(spawnedReqs.length > 1);

    // Killing boss marks it defeated and fires Act 3 hook
    const wasBoss = adapter.notifyEnemyKilled('boss_99');
    assert.equal(wasBoss, true);
    assert.equal(adapter.isBossAlive(), false);
    assert.equal(act3DefeatedFired, true);
  });
});

describe('Phase 5 SaveManager Campaign Persistence', () => {
  it('persists unlocked missions, best ranks/times, and decrypted Black-Box logs across reload', () => {
    const storage = new MemoryStorage();
    const sm1 = new SaveManager(storage);
    const state = createStarterRPGState();
    state.campaignState.unlockedMissions = [1, 2, 3, 4];
    state.campaignState.completedMissions['1'] = { bestRank: 'S', bestTimeMs: 74200 };
    state.campaignState.completedMissions['2'] = { bestRank: 'A', bestTimeMs: 112000 };
    state.campaignState.collectedLogs = ['LOG_01', 'LOG_02'];
    sm1.saveSlot(state, 0);

    // Simulate full browser reload with fresh SaveManager reading storage
    const sm2 = new SaveManager(storage);
    const loaded = sm2.loadSlot(0);
    assert.equal(loaded.existed, true);
    assert.deepEqual(loaded.rpg.campaignState.unlockedMissions, [1, 2, 3, 4]);
    assert.equal(loaded.rpg.campaignState.completedMissions['1'].bestRank, 'S');
    assert.equal(loaded.rpg.campaignState.completedMissions['1'].bestTimeMs, 74200);
    assert.deepEqual(loaded.rpg.campaignState.collectedLogs, ['LOG_01', 'LOG_02']);
  });
});
