import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { SpatialHashGrid } from './SpatialHashGrid';
import { NavigationSystem } from './NavigationSystem';
import {
  ENEMY_REGISTRY,
  computeScaledEnemyStats,
  evaluateDirectionalHit,
} from './EnemyRegistry';
import { buildWaveComposition } from './CombatDirector';
import type { AABB2D } from '../../types/game';

describe('Phase 3 Enemy AI Core — SpatialHashGrid', () => {
  it('indexes entities in 4m buckets and returns exact radius matches', () => {
    const grid = new SpatialHashGrid<{ id: string; x: number; z: number; radius: number }>(24, 4.0);
    grid.insert({ id: 'a', x: 0, z: 0, radius: 0.5 });
    grid.insert({ id: 'b', x: 2.5, z: 0, radius: 0.5 });
    grid.insert({ id: 'c', x: 12, z: -8, radius: 0.5 });

    assert.equal(grid.getNodeCount(), 3);

    const nearOrigin: Array<{ id: string; x: number; z: number; radius: number }> = [];
    grid.queryRadius(0, 0, 2.6, nearOrigin);
    assert.deepEqual(
      nearOrigin.map((n) => n.id).sort(),
      ['a', 'b'],
    );

    const tight: Array<{ id: string; x: number; z: number; radius: number }> = [];
    grid.queryRadius(0, 0, 0.8, tight);
    assert.deepEqual(
      tight.map((n) => n.id),
      ['a'],
    );

    grid.clear();
    assert.equal(grid.getNodeCount(), 0);
  });
});

describe('Phase 3 Enemy AI Core — NavigationSystem Flow-Field', () => {
  it('computes flow vectors around obstacles and opens paths immediately after cover destruction', () => {
    const nav = new NavigationSystem();
    const coverBox: AABB2D = {
      id: 'cover-center',
      minX: -1.5,
      maxX: 1.5,
      minZ: -1.5,
      maxZ: 1.5,
      height: 1.4,
      isDestructible: true,
      isCover: true,
      damageStage: 1,
    };

    nav.syncObstacles([coverBox]);
    assert.equal(nav.isWorldBlocked(0, 0), true, 'center cell under intact cover should be blocked');
    assert.equal(nav.isWorldBlocked(6, 0), false, 'open deck cell should be walkable');

    nav.update(0.2, 8, 0, [coverBox]);
    const dir = nav.sampleFlow(-6, 0, { x: 0, z: 0 });
    assert.ok(Math.hypot(dir.x, dir.z) > 0.5, 'flow direction should be non-zero');
    assert.ok(dir.x > 0, 'flow field should steer generally toward +X target');

    // Simulate cover destruction -> markObstaclesDirty + update with stage-3 / empty obstacles
    nav.markObstaclesDirty();
    nav.update(0.016, 8, 0, []);
    assert.equal(nav.isWorldBlocked(0, 0), false, 'destroyed cover cell should immediately open');
  });
});

describe('Phase 3 Enemy AI Core — Directional Armor & Scaling', () => {
  it('scales Elite HP/shield and evaluates Riot Mech front shield vs rear weakpoint vs Railgun pierce', () => {
    const baseStats = computeScaledEnemyStats('RIOT_MECH', 1, false, []);
    const eliteStats = computeScaledEnemyStats('RIOT_MECH', 3, true, ['OVERCLOCKED']);
    assert.ok(eliteStats.maxHp > baseStats.maxHp * 2, 'Wave 3 Elite HP should scale significantly');
    assert.ok(eliteStats.maxShield > baseStats.maxShield, 'Elite should gain bonus shield');
    assert.ok(eliteStats.moveSpeed > baseStats.moveSpeed * 1.3, 'Overclocked Elite should gain +35% speed');

    const mechCfg = ENEMY_REGISTRY.RIOT_MECH;
    const frontArc = mechCfg.frontShieldArcRad ?? (105 * Math.PI) / 180;
    const frontMit = mechCfg.frontShieldMitigation ?? 0.75;

    // Mech facing +Z (facingYaw = 0). Hit coming from +Z (in front of mech) -> frontal shield!
    const frontHit = evaluateDirectionalHit(0, 0, 0, 0, 10, frontArc, frontMit, mechCfg.weakpointMultiplier, false);
    assert.equal(frontHit.hitFrontShield, true);
    assert.equal(frontHit.hitRearWeakpoint, false);
    assert.ok(frontHit.damageMultiplier <= 0.3, 'Front shield should mitigate 75% of kinetic damage');

    // Railgun shot from +Z with bypassFrontShield=true -> bypasses directional shield
    const pierceHit = evaluateDirectionalHit(0, 0, 0, 0, 10, frontArc, frontMit, mechCfg.weakpointMultiplier, true);
    assert.equal(pierceHit.hitFrontShield, false);
    assert.ok(pierceHit.damageMultiplier > frontHit.damageMultiplier * 2);

    // Flank shot from -Z (behind mech) -> rear thermal reactor weakpoint!
    const rearHit = evaluateDirectionalHit(0, 0, 0, 0, -10, frontArc, frontMit, mechCfg.weakpointMultiplier, false);
    assert.equal(rearHit.hitRearWeakpoint, true);
    assert.equal(rearHit.hitFrontShield, false);
    assert.ok(rearHit.damageMultiplier >= 2.0, 'Rear weakpoint should deal >= 2x critical damage');
  });
});

describe('Phase 3 Combat Director — Wave Composition', () => {
  it('builds curated Waves 1–4 and dynamic budget-scaled Wave 5+ rosters', () => {
    const w1 = buildWaveComposition(1);
    assert.ok(w1.some((e) => e.archetypeId === 'SWARM_HUSK'));
    assert.ok(w1.some((e) => e.archetypeId === 'ACID_SPITTER'));

    const w2 = buildWaveComposition(2);
    assert.ok(w2.some((e) => e.archetypeId === 'STALKER'));
    assert.ok(w2.some((e) => e.isElite));

    const w3 = buildWaveComposition(3);
    assert.ok(w3.some((e) => e.archetypeId === 'RIOT_MECH'));
    assert.ok(w3.some((e) => e.archetypeId === 'SHIELD_DRONE'));

    const w4 = buildWaveComposition(4);
    assert.ok(w4.some((e) => e.archetypeId === 'APEX_BRUTE'));

    const w5 = buildWaveComposition(5);
    assert.ok(w5.length >= 6, 'Wave 5 dynamic threat budget should spawn a full squad');
    assert.ok(w5.some((e) => e.isElite), 'Wave 5+ should include Elite threats');
  });
});
