import type {
  AudioSettings,
  MusicBiomeTheme,
  MusicIntensityState,
  ReverbProfileId,
} from '../../types/audio';
import type { BiomeId } from '../../types/campaign';
import type { BossId, BossPhaseIndex, EndingId } from '../../types/bosses';

export const AUDIO_SETTINGS_STORAGE_KEY = 'helios_breach_audio_v1';
export const MAX_AUDIO_VOICES = 36;

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 0.78,
  musicVolume: 0.62,
  sfxVolume: 0.85,
  ambienceVolume: 0.58,
  uiVolume: 0.72,
  spatialMode: 'hrtf',
  dynamicRange: 'full',
  muted: false,
};

export interface BiomeAudioMapping {
  theme: MusicBiomeTheme;
  reverb: ReverbProfileId;
  reverbWet: number;
}

export function clamp01(value: number, fallback = 0): number {
  if (!Number.isFinite(value)) return fallback;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export function sanitizeAudioSettings(raw: Partial<AudioSettings> | null | undefined): AudioSettings {
  const src = raw ?? {};
  return {
    masterVolume: clamp01(src.masterVolume ?? DEFAULT_AUDIO_SETTINGS.masterVolume, DEFAULT_AUDIO_SETTINGS.masterVolume),
    musicVolume: clamp01(src.musicVolume ?? DEFAULT_AUDIO_SETTINGS.musicVolume, DEFAULT_AUDIO_SETTINGS.musicVolume),
    sfxVolume: clamp01(src.sfxVolume ?? DEFAULT_AUDIO_SETTINGS.sfxVolume, DEFAULT_AUDIO_SETTINGS.sfxVolume),
    ambienceVolume: clamp01(
      src.ambienceVolume ?? DEFAULT_AUDIO_SETTINGS.ambienceVolume,
      DEFAULT_AUDIO_SETTINGS.ambienceVolume,
    ),
    uiVolume: clamp01(src.uiVolume ?? DEFAULT_AUDIO_SETTINGS.uiVolume, DEFAULT_AUDIO_SETTINGS.uiVolume),
    spatialMode: src.spatialMode === 'stereo' ? 'stereo' : 'hrtf',
    dynamicRange: src.dynamicRange === 'night' ? 'night' : 'full',
    muted: Boolean(src.muted),
  };
}

export function gainToDb(gain: number, floorDb = -60): number {
  if (!Number.isFinite(gain) || gain <= 0.00001) return floorDb;
  const db = 20 * Math.log10(gain);
  return Math.max(floorDb, Math.min(0, db));
}

export function dbToGain(db: number): number {
  if (!Number.isFinite(db)) return 0;
  if (db <= -80) return 0;
  return Math.pow(10, db / 20);
}

export function jitterRatio(amount: number, rng: () => number = Math.random): number {
  const clamped = Math.max(0, Math.min(0.4, amount));
  return 1 + (rng() * 2 - 1) * clamped;
}

export function resolveBiomeAudioConfig(biomeId: BiomeId): BiomeAudioMapping {
  switch (biomeId) {
    case 'orbital_rain':
      return { theme: 'act1_rain', reverb: 'OPEN_RAIN_DECK', reverbWet: 0.24 };
    case 'cryo_vault':
      return { theme: 'act1_cryo', reverb: 'CRYO_VAULT_STEEL', reverbWet: 0.34 };
    case 'bio_hydroponics':
      return { theme: 'act2_bio', reverb: 'QUARANTINE_CORRIDOR', reverbWet: 0.28 };
    case 'reactor_core':
      return { theme: 'act2_reactor', reverb: 'CRYO_VAULT_STEEL', reverbWet: 0.36 };
    case 'obsidian_archive':
      return { theme: 'act2_archive', reverb: 'OBSIDIAN_CATHEDRAL', reverbWet: 0.44 };
    case 'dark_quarantine':
      return { theme: 'act3_horror', reverb: 'QUARANTINE_CORRIDOR', reverbWet: 0.42 };
    case 'singularity_rift':
      return { theme: 'act3_rift', reverb: 'OBSIDIAN_CATHEDRAL', reverbWet: 0.48 };
  }
}

export function resolveBossTheme(bossId: BossId): MusicBiomeTheme {
  switch (bossId) {
    case 'warden_07':
      return 'boss_warden';
    case 'seraph_null':
      return 'boss_seraph';
    case 'helios_prime':
      return 'boss_helios';
  }
}

export function resolveEndingTheme(endingId: EndingId): MusicBiomeTheme {
  switch (endingId) {
    case 'purge':
      return 'ending_purge';
    case 'ascension':
      return 'ending_ascension';
    case 'ghost_exit':
      return 'ending_ghost';
  }
}

export function computeMusicIntensity(params: {
  isMainMenu: boolean;
  isEnding: boolean;
  hasActiveBoss: boolean;
  bossPhase: BossPhaseIndex;
  inArmory: boolean;
  inCombat: boolean;
  threatRatio: number;
  playerHpRatio: number;
  enemiesAlive: number;
  isHorrorSector: boolean;
}): MusicIntensityState {
  if (params.isMainMenu || params.isEnding) return 'ambient';
  if (params.inArmory) return 'ambient';
  if (params.hasActiveBoss) {
    if (params.bossPhase >= 3 || params.playerHpRatio < 0.32) return 'climax';
    return params.bossPhase >= 2 ? 'combat' : 'tension';
  }
  if (params.enemiesAlive <= 0 && !params.inCombat) {
    return params.isHorrorSector ? 'tension' : 'ambient';
  }
  if (params.threatRatio >= 0.72 || params.playerHpRatio < 0.28 || params.enemiesAlive >= 9) {
    return 'climax';
  }
  if (params.inCombat || params.enemiesAlive >= 3 || params.threatRatio >= 0.32) {
    return 'combat';
  }
  return 'tension';
}

export function computeBulletTimeCutoffHz(timeScale: number, pausedOrArmory: boolean): number {
  if (pausedOrArmory) return 950;
  if (timeScale < 0.85) {
    const t = Math.max(0, Math.min(1, (timeScale - 0.15) / 0.7));
    return 1100 + t * (18000 - 1100);
  }
  return 18500;
}

export function computeThemeBpm(theme: MusicBiomeTheme, phase: BossPhaseIndex = 1): number {
  switch (theme) {
    case 'menu':
      return 68;
    case 'act1_rain':
      return 96;
    case 'act1_cryo':
      return 92;
    case 'act2_bio':
      return 104;
    case 'act2_reactor':
      return 116;
    case 'act2_archive':
      return 84;
    case 'act3_horror':
      return 62;
    case 'act3_rift':
      return 108;
    case 'boss_warden':
      return phase >= 2 ? 132 : 122;
    case 'boss_seraph':
      return phase >= 3 ? 142 : phase >= 2 ? 134 : 126;
    case 'boss_helios':
      return phase >= 3 ? 148 : phase >= 2 ? 138 : 128;
    case 'ending_purge':
      return 74;
    case 'ending_ascension':
      return 78;
    case 'ending_ghost':
      return 70;
  }
}

export interface VoiceLease {
  id: number;
  key: string;
  priority: number;
  startedAtMs: number;
  expiresAtMs: number;
}

/**
 * Pure voice-budget tracker and per-sound cooldown gate.
 * Keeps polyphony strictly bounded at `maxVoices` (default 36) without touching Web Audio nodes.
 */
export class VoiceBudgetManager {
  public readonly maxVoices: number;
  private nextId = 1;
  private active = new Map<number, VoiceLease>();
  private lastPlayedByKey = new Map<string, number>();

  constructor(maxVoices = MAX_AUDIO_VOICES) {
    this.maxVoices = Math.max(4, Math.floor(maxVoices));
  }

  public prune(nowMs: number): void {
    for (const [id, lease] of this.active) {
      if (lease.expiresAtMs <= nowMs) {
        this.active.delete(id);
      }
    }
  }

  public getActiveCount(nowMs: number): number {
    this.prune(nowMs);
    return this.active.size;
  }

  public canPlayCooldown(key: string | undefined, cooldownMs: number | undefined, nowMs: number): boolean {
    if (!key || !cooldownMs || cooldownMs <= 0) return true;
    const prev = this.lastPlayedByKey.get(key);
    if (prev !== undefined && nowMs - prev < cooldownMs) return false;
    return true;
  }

  public acquire(
    nowMs: number,
    durationMs: number,
    options?: { key?: string; cooldownMs?: number; priority?: number },
  ): { leaseId: number | null; evictedId: number | null } {
    this.prune(nowMs);

    const key = options?.key;
    const cooldownMs = options?.cooldownMs ?? 0;
    const priority = options?.priority ?? 1;

    if (!this.canPlayCooldown(key, cooldownMs, nowMs)) {
      return { leaseId: null, evictedId: null };
    }

    let evictedId: number | null = null;
    if (this.active.size >= this.maxVoices) {
      let victim: VoiceLease | null = null;
      for (const lease of this.active.values()) {
        if (!victim) {
          victim = lease;
          continue;
        }
        if (lease.priority < victim.priority) {
          victim = lease;
        } else if (lease.priority === victim.priority && lease.startedAtMs < victim.startedAtMs) {
          victim = lease;
        }
      }
      if (!victim || victim.priority > priority) {
        return { leaseId: null, evictedId: null };
      }
      evictedId = victim.id;
      this.active.delete(victim.id);
    }

    const leaseId = this.nextId++;
    this.active.set(leaseId, {
      id: leaseId,
      key: key ?? `voice_${leaseId}`,
      priority,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + Math.max(40, durationMs),
    });

    if (key) {
      this.lastPlayedByKey.set(key, nowMs);
      if (this.lastPlayedByKey.size > 160) {
        const cutoff = nowMs - 4000;
        for (const [k, ts] of this.lastPlayedByKey) {
          if (ts < cutoff) this.lastPlayedByKey.delete(k);
        }
      }
    }

    return { leaseId, evictedId };
  }

  public release(leaseId: number | null): void {
    if (leaseId === null) return;
    this.active.delete(leaseId);
  }

  public clear(): void {
    this.active.clear();
    this.lastPlayedByKey.clear();
  }
}

export function loadAudioSettings(): AudioSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_AUDIO_SETTINGS };
    const raw = localStorage.getItem(AUDIO_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AUDIO_SETTINGS };
    return sanitizeAudioSettings(JSON.parse(raw) as Partial<AudioSettings>);
  } catch {
    return { ...DEFAULT_AUDIO_SETTINGS };
  }
}

export function saveAudioSettings(settings: AudioSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(AUDIO_SETTINGS_STORAGE_KEY, JSON.stringify(sanitizeAudioSettings(settings)));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
