import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceMeleeCombo,
  evaluateActiveReload,
  getCoverDamageStage,
  resolveDamageCalculation,
  sampleDeckWetness,
} from './CombatMath';
import { WEAPON_CATALOG, WEAPON_ORDER, createInitialWeaponState } from '../weapons/WeaponCatalog';
import { HitStopManager, RollingDpsTracker } from './HitStopManager';

test('WEAPON_CATALOG defines all 6 weapons with valid specs and 3 mod slots', () => {
  assert.equal(WEAPON_ORDER.length, 6);
  assert.equal(WEAPON_CATALOG.micro_pod.maxLocks, 6);
  for (const id of WEAPON_ORDER) {
    const cfg = WEAPON_CATALOG[id];
    assert.ok(cfg.magSize > 0);
    assert.ok(cfg.baseDamage > 0);
    const rt = createInitialWeaponState(id);
    assert.equal(rt.ammo, cfg.magSize);
    assert.equal(rt.modSlots.length, 3);
  }
});

test('resolveDamageCalculation applies Arc Wet x1.5 synergy and Shield bonus', () => {
  const res = resolveDamageCalculation({
    baseDamage: 20,
    damageType: 'arc',
    isCrit: false,
    critMultiplier: 1.6,
    isOvercharged: false,
    targetIsWet: true,
    targetIsCryoFrozen: false,
    currentShield: 100,
    currentHp: 100,
  });
  assert.equal(res.wasWetSynergy, true);
  // 20 * 1.5 (wet) = 30 -> * 1.25 (arc vs shield) = 38
  assert.equal(res.shieldDamage, 38);
  assert.equal(res.remainingShield, 62);
  assert.equal(res.hpDamage, 0);
});

test('resolveDamageCalculation applies Cryo Shatter +35% and Overcharge +20% and Crit', () => {
  const res = resolveDamageCalculation({
    baseDamage: 100,
    damageType: 'kinetic',
    isCrit: true,
    critMultiplier: 1.75,
    isOvercharged: true,
    targetIsWet: false,
    targetIsCryoFrozen: true,
    currentShield: 0,
    currentHp: 500,
  });
  assert.equal(res.wasCryoShatter, true);
  // 100 * 1.2 * 1.75 * 1.35 = 283.5 -> 284
  assert.equal(res.hpDamage, 284);
  assert.equal(res.remainingHp, 216);
});

test('evaluateActiveReload validates sweet spot 0.55..0.72 and lockout on miss', () => {
  assert.equal(evaluateActiveReload(0.05, 0.55, 0.72, false), 'ignored');
  assert.equal(evaluateActiveReload(0.62, 0.55, 0.72, false), 'success');
  assert.equal(evaluateActiveReload(0.42, 0.55, 0.72, false), 'fail');
  assert.equal(evaluateActiveReload(0.62, 0.55, 0.72, true), 'ignored');
});

test('getCoverDamageStage transitions cleanly at 60% and 0% HP', () => {
  assert.equal(getCoverDamageStage(180, 180), 1);
  assert.equal(getCoverDamageStage(110, 180), 1);
  assert.equal(getCoverDamageStage(108, 180), 2);
  assert.equal(getCoverDamageStage(1, 180), 2);
  assert.equal(getCoverDamageStage(0, 180), 3);
});

test('advanceMeleeCombo progresses 1 -> 2 -> 3 -> 1 and resets when expired', () => {
  assert.equal(advanceMeleeCombo(0, 0), 1);
  assert.equal(advanceMeleeCombo(1, 0.4), 2);
  assert.equal(advanceMeleeCombo(2, 0.4), 3);
  assert.equal(advanceMeleeCombo(3, 0.4), 1);
  assert.equal(advanceMeleeCombo(2, 0), 1);
});

test('sampleDeckWetness returns bounded [0..1] values and identifies puddle vs dry zones', () => {
  let wetCount = 0;
  let dryCount = 0;
  for (let x = -18; x <= 18; x += 2) {
    for (let z = -18; z <= 18; z += 2) {
      const w = sampleDeckWetness(x, z);
      assert.ok(w >= 0 && w <= 1, `wetness out of bounds: ${w}`);
      if (w >= 0.45) wetCount++;
      else dryCount++;
    }
  }
  assert.ok(wetCount > 15, 'expected multiple wet puddle zones on rain deck');
  assert.ok(dryCount > 15, 'expected multiple damp/dry zones on rain deck');
});

test('HitStopManager dilates time to 0.03x and recovers cleanly after duration', () => {
  const hs = new HitStopManager(0.03);
  assert.equal(hs.step(0.016), 1.0);
  hs.trigger(0.055);
  assert.equal(hs.isActive(), true);
  assert.equal(hs.step(0.02), 0.03);
  assert.equal(hs.isActive(), true);
  assert.equal(hs.step(0.04), 0.03); // final step consumes remaining 0.035s
  assert.equal(hs.isActive(), false);
  assert.equal(hs.step(0.016), 1.0);
});

test('RollingDpsTracker aggregates 3-second sliding window accurately', () => {
  const dps = new RollingDpsTracker(3000);
  dps.record(150, 1000);
  dps.record(150, 2000);
  assert.equal(dps.getDps(2500), 100); // 300 dmg / 3s = 100 DPS
  assert.equal(dps.getDps(4500), 50); // first 150 expired, 150 / 3s = 50 DPS
  assert.equal(dps.getDps(6000), 0); // all expired
});
