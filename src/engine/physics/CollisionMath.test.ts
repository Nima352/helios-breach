import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSettingsForPreset,
  isTargetInMeleeArc,
  raycastAABBs2D,
  resolveCircleAABBs,
  shortestAngleDelta,
} from './CollisionMath';
import type { AABB2D } from '../../types/game';

const sampleWalls: AABB2D[] = [
  { id: 'wall_a', minX: 4, maxX: 6, minZ: -2, maxZ: 2, height: 2.5 },
  { id: 'crate_b', minX: -5, maxX: -3, minZ: 3, maxZ: 5, height: 1.4, isDestructible: true },
];

test('resolveCircleAABBs pushes player cleanly outside wall and allows sliding', () => {
  const res = resolveCircleAABBs({ x: 3.7, z: 0.4 }, 0.6, sampleWalls, 22);
  assert.ok(res.x <= 3.4001, `expected x <= 3.4, got ${res.x}`);
  assert.ok(Math.abs(res.z - 0.4) < 1e-4, 'z should slide unimpeded');
});

test('resolveCircleAABBs clamps player to arena perimeter', () => {
  const res = resolveCircleAABBs({ x: 30, z: -28 }, 0.6, sampleWalls, 22);
  assert.ok(Math.abs(res.x - 21.4) < 1e-4);
  assert.ok(Math.abs(res.z + 21.4) < 1e-4);
});

test('raycastAABBs2D hits nearest obstacle with accurate normal', () => {
  const hit = raycastAABBs2D(0, 0, 1, 0, 20, sampleWalls);
  assert.ok(hit !== null);
  assert.equal(hit.boxId, 'wall_a');
  assert.ok(Math.abs(hit.t - 4) < 1e-4);
  assert.equal(hit.nx, -1);
  assert.equal(hit.nz, 0);
});

test('raycastAABBs2D returns null when ray misses all obstacles', () => {
  const hit = raycastAABBs2D(0, 0, 0, -1, 20, sampleWalls);
  assert.equal(hit, null);
});

test('isTargetInMeleeArc validates 130 degree cone and reach', () => {
  const halfArc = (65 * Math.PI) / 180;
  assert.equal(isTargetInMeleeArc(0, 0, 1, 0, 2.2, 0.5, 0.6, 3.0, halfArc), true);
  assert.equal(isTargetInMeleeArc(0, 0, 1, 0, -2.0, 0.0, 0.5, 3.0, halfArc), false);
  assert.equal(isTargetInMeleeArc(0, 0, 1, 0, 5.0, 0.0, 0.5, 3.0, halfArc), false);
});

test('createSettingsForPreset scales presets monotonically from low to ultra', () => {
  const low = createSettingsForPreset('low');
  const high = createSettingsForPreset('high');
  const ultra = createSettingsForPreset('ultra');

  assert.equal(low.shadowsEnabled, false);
  assert.equal(high.shadowMapSize, 1024);
  assert.equal(ultra.shadowMapSize, 2048);
  assert.ok(low.rainCount < high.rainCount && high.rainCount < ultra.rainCount);
  assert.ok(low.maxDynamicLights < high.maxDynamicLights && high.maxDynamicLights < ultra.maxDynamicLights);
});

test('shortestAngleDelta wraps cleanly across PI boundary', () => {
  const delta = shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
  assert.ok(Math.abs(delta - 0.2) < 1e-5);
});
