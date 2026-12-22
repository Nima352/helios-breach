import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUDIO_SETTINGS,
  VoiceBudgetManager,
  computeBulletTimeCutoffHz,
  computeMusicIntensity,
  computeThemeBpm,
  dbToGain,
  gainToDb,
  resolveBiomeAudioConfig,
  resolveBossTheme,
  resolveEndingTheme,
  sanitizeAudioSettings,
} from './AudioMath';
import type { BiomeId } from '../../types/campaign';

describe('AudioMath — Core DSP, Budgeting & Mapping', () => {
  it('converts between linear gain and dBFS safely', () => {
    assert.equal(Math.round(gainToDb(1)), 0);
    assert.ok(Math.abs(gainToDb(0.5) - -6.02) < 0.1);
    assert.equal(gainToDb(0), -60);
    assert.equal(gainToDb(-1), -60);
    assert.ok(Math.abs(dbToGain(0) - 1) < 0.001);
    assert.ok(Math.abs(dbToGain(-6) - 0.501) < 0.01);
    assert.equal(dbToGain(-90), 0);
  });

  it('sanitizes malformed or out-of-range AudioSettings safely', () => {
    const clean = sanitizeAudioSettings({
      masterVolume: 4.5,
      musicVolume: -0.5,
      sfxVolume: Number.NaN,
      spatialMode: 'stereo',
      dynamicRange: 'night',
      muted: true,
    });
    assert.equal(clean.masterVolume, 1);
    assert.equal(clean.musicVolume, 0);
    assert.equal(clean.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume);
    assert.equal(clean.spatialMode, 'stereo');
    assert.equal(clean.dynamicRange, 'night');
    assert.equal(clean.muted, true);
  });

  it('enforces maxVoices cap and evicts lowest priority voice when saturated', () => {
    const mgr = new VoiceBudgetManager(6);
    const ids: number[] = [];
    for (let i = 0; i < 6; i++) {
      const r = mgr.acquire(1000 + i, 500, { key: `k${i}`, priority: i === 2 ? 1 : 5 });
      assert.ok(r.leaseId !== null);
      ids.push(r.leaseId);
    }
    assert.equal(mgr.getActiveCount(1010), 6);

    // High-priority incoming voice evicts lowest priority voice (i === 2)
    const high = mgr.acquire(1020, 500, { key: 'boss', priority: 9 });
    assert.ok(high.leaseId !== null);
    assert.equal(high.evictedId, ids[2]);
    assert.equal(mgr.getActiveCount(1020), 6);

    // Lower-priority incoming voice is rejected instead of evicting higher priority
    const low = mgr.acquire(1030, 500, { key: 'shell', priority: 1 });
    assert.equal(low.leaseId, null);
    assert.equal(low.evictedId, null);
  });

  it('gates rapid spam via per-key micro-cooldown throttling', () => {
    const mgr = new VoiceBudgetManager(12);
    const first = mgr.acquire(100, 120, { key: 'carbine', cooldownMs: 45 });
    assert.ok(first.leaseId !== null);

    const blocked = mgr.acquire(125, 120, { key: 'carbine', cooldownMs: 45 });
    assert.equal(blocked.leaseId, null);

    const allowed = mgr.acquire(160, 120, { key: 'carbine', cooldownMs: 45 });
    assert.ok(allowed.leaseId !== null);
  });

  it('computes Bullet-Time and Pause/Armory low-pass filter cutoffs', () => {
    assert.equal(computeBulletTimeCutoffHz(1.0, false), 18500);
    assert.equal(computeBulletTimeCutoffHz(1.0, true), 950);
    const slowCutoff = computeBulletTimeCutoffHz(0.2, false);
    assert.ok(slowCutoff >= 1100 && slowCutoff < 3000);
  });

  it('maps every biome, boss, and ending to a distinct theme and reverb profile', () => {
    const biomes: BiomeId[] = [
      'orbital_rain',
      'cryo_vault',
      'bio_hydroponics',
      'reactor_core',
      'obsidian_archive',
      'dark_quarantine',
      'singularity_rift',
    ];
    for (const b of biomes) {
      const cfg = resolveBiomeAudioConfig(b);
      assert.ok(cfg.theme.length > 0);
      assert.ok(cfg.reverb.length > 0);
      assert.ok(cfg.reverbWet > 0 && cfg.reverbWet < 0.7);
      assert.ok(computeThemeBpm(cfg.theme) >= 60);
    }

    assert.equal(resolveBossTheme('warden_07'), 'boss_warden');
    assert.equal(resolveBossTheme('seraph_null'), 'boss_seraph');
    assert.equal(resolveBossTheme('helios_prime'), 'boss_helios');
    assert.ok(computeThemeBpm('boss_helios', 3) > computeThemeBpm('boss_helios', 1));

    assert.equal(resolveEndingTheme('purge'), 'ending_purge');
    assert.equal(resolveEndingTheme('ascension'), 'ending_ascension');
    assert.equal(resolveEndingTheme('ghost_exit'), 'ending_ghost');
  });

  it('transitions adaptive music intensity across menu, horror, combat, and climax', () => {
    const base = {
      isMainMenu: false,
      isEnding: false,
      hasActiveBoss: false,
      bossPhase: 1 as const,
      inArmory: false,
      inCombat: false,
      threatRatio: 0,
      playerHpRatio: 1,
      enemiesAlive: 0,
      isHorrorSector: false,
    };
    assert.equal(computeMusicIntensity({ ...base, isMainMenu: true }), 'ambient');
    assert.equal(computeMusicIntensity({ ...base, isHorrorSector: true }), 'tension');
    assert.equal(computeMusicIntensity({ ...base, inCombat: true, enemiesAlive: 4 }), 'combat');
    assert.equal(computeMusicIntensity({ ...base, inCombat: true, playerHpRatio: 0.2 }), 'climax');
    assert.equal(computeMusicIntensity({ ...base, hasActiveBoss: true, bossPhase: 3 }), 'climax');
  });
});
