import { WEAPON_ORDER } from '../weapons/WeaponCatalog';
import {
  DIFFICULTY_CONFIGS,
  RARITY_ORDER,
  type DifficultyTier,
  type ExoSlotType,
  type PlayerRPGState,
  type Rarity,
  type SaveDataPayload,
  type SaveSlotMeta,
  type SkillNodeId,
} from '../../types/rpg';
import { createStarterRPGState } from './ItemGenerator';
import {
  computeEffectiveLoadoutStats,
  computeExoPowerRating,
  computeWeaponPowerRating,
  MAX_PLAYER_LEVEL,
  MAX_UPGRADE_RANK,
  xpRequiredForNextLevel,
} from './RPGCalculator';
import { SKILL_NODE_MAP } from './SkillTreeRegistry';

export const SAVE_SCHEMA_VERSION = 1 as const;
export const SAVE_SLOT_COUNT = 3;
const STORAGE_KEY_PREFIX = 'helios_breach_save_v1_slot_';
const ACTIVE_SLOT_KEY = 'helios_breach_active_slot';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore storage access restrictions
  }
  return null;
}

function isValidRarity(v: unknown): v is Rarity {
  return typeof v === 'string' && (RARITY_ORDER as readonly string[]).includes(v);
}

function isValidDifficulty(v: unknown): v is DifficultyTier {
  return typeof v === 'string' && v in DIFFICULTY_CONFIGS;
}

/**
 * Sanitizes and repairs any loaded or imported RPG payload so corrupted/partial JSON
 * never crashes the engine and always includes Phase 5/6/8 `campaignState`.
 */
export function sanitizeRPGState(raw: unknown): PlayerRPGState {
  const starter = createStarterRPGState();
  if (!raw || typeof raw !== 'object') return starter;
  const obj = raw as Partial<PlayerRPGState>;

  const level =
    typeof obj.level === 'number' && Number.isFinite(obj.level)
      ? Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(obj.level)))
      : 1;
  const xpToNext = xpRequiredForNextLevel(level);
  const xp =
    typeof obj.xp === 'number' && Number.isFinite(obj.xp)
      ? Math.max(0, Math.min(xpToNext > 0 ? xpToNext - 1 : 0, Math.floor(obj.xp)))
      : 0;

  const skillRanks: Partial<Record<SkillNodeId, number>> = {};
  let spentPoints = 0;
  if (obj.skillRanks && typeof obj.skillRanks === 'object') {
    for (const [k, v] of Object.entries(obj.skillRanks)) {
      const def = SKILL_NODE_MAP[k as SkillNodeId];
      if (def && typeof v === 'number' && Number.isFinite(v) && v > 0) {
        const clamped = Math.min(def.maxRank, Math.floor(v));
        skillRanks[def.id] = clamped;
        spentPoints += clamped;
      }
    }
  }

  const totalEarned =
    typeof obj.totalSkillPointsEarned === 'number' && Number.isFinite(obj.totalSkillPointsEarned)
      ? Math.max(level, Math.floor(obj.totalSkillPointsEarned))
      : level;
  const skillPoints =
    typeof obj.skillPoints === 'number' && Number.isFinite(obj.skillPoints)
      ? Math.max(0, Math.floor(obj.skillPoints))
      : Math.max(0, totalEarned - spentPoints);

  const currencies = {
    credits: Math.max(0, Math.floor(Number(obj.currencies?.credits ?? starter.currencies.credits) || 0)),
    scrap: Math.max(0, Math.floor(Number(obj.currencies?.scrap ?? starter.currencies.scrap) || 0)),
    riftCores: Math.max(0, Math.floor(Number(obj.currencies?.riftCores ?? starter.currencies.riftCores) || 0)),
  };

  // Validate equipped weapons (guarantee all 6 exist)
  const equippedWeapons = { ...starter.equippedWeapons };
  if (obj.equippedWeapons && typeof obj.equippedWeapons === 'object') {
    for (const wid of WEAPON_ORDER) {
      const cand = obj.equippedWeapons[wid];
      if (cand && typeof cand === 'object' && cand.weaponId === wid) {
        const sanitized = {
          ...starter.equippedWeapons[wid],
          ...cand,
          kind: 'weapon' as const,
          weaponId: wid,
          rarity: isValidRarity(cand.rarity) ? cand.rarity : 'common',
          level: Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(Number(cand.level) || 1))),
          upgradeRank: Math.max(0, Math.min(MAX_UPGRADE_RANK, Math.floor(Number(cand.upgradeRank) || 0))),
          affixes: Array.isArray(cand.affixes) ? cand.affixes : [],
          mods: {
            barrel: cand.mods?.barrel ?? null,
            capacitor: cand.mods?.capacitor ?? null,
            core: cand.mods?.core ?? null,
          },
          locked: Boolean(cand.locked),
        };
        sanitized.powerRating = computeWeaponPowerRating(sanitized);
        equippedWeapons[wid] = sanitized;
      }
    }
  }

  // Validate equipped exo gear
  const equippedExo = { ...starter.equippedExo };
  const exoSlots: ExoSlotType[] = ['exo_frame', 'shield_core', 'neural_implant'];
  if (obj.equippedExo && typeof obj.equippedExo === 'object') {
    for (const slot of exoSlots) {
      const cand = obj.equippedExo[slot];
      if (cand && typeof cand === 'object' && cand.slot === slot) {
        const sanitized = {
          ...starter.equippedExo[slot],
          ...cand,
          kind: 'exo' as const,
          slot,
          rarity: isValidRarity(cand.rarity) ? cand.rarity : 'common',
          level: Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(Number(cand.level) || 1))),
          upgradeRank: Math.max(0, Math.min(MAX_UPGRADE_RANK, Math.floor(Number(cand.upgradeRank) || 0))),
          affixes: Array.isArray(cand.affixes) ? cand.affixes : [],
          locked: Boolean(cand.locked),
        };
        sanitized.powerRating = computeExoPowerRating(sanitized);
        equippedExo[slot] = sanitized;
      }
    }
  }

  const inventory = Array.isArray(obj.inventory)
    ? obj.inventory
        .filter((it) => it && typeof it === 'object' && (it.kind === 'weapon' || it.kind === 'exo'))
        .slice(0, 60)
    : [];

  const modStash = Array.isArray(obj.modStash)
    ? obj.modStash
        .filter((m) => m && typeof m === 'object' && typeof m.uid === 'string')
        .slice(0, 60)
    : starter.modStash;

  const difficulty: DifficultyTier = isValidDifficulty(obj.difficulty) ? obj.difficulty : 'normal';

  const lootFilter = {
    autoPickupMinRarity:
      obj.lootFilter?.autoPickupMinRarity === 'none' ||
      isValidRarity(obj.lootFilter?.autoPickupMinRarity)
        ? obj.lootFilter.autoPickupMinRarity
        : 'none',
    autoScrapBelowRarity:
      obj.lootFilter?.autoScrapBelowRarity === 'none' ||
      isValidRarity(obj.lootFilter?.autoScrapBelowRarity)
        ? obj.lootFilter.autoScrapBelowRarity
        : 'none',
  };

  const rawCamp = obj.campaignState;
  const campaignState = {
    unlockedMissions:
      Array.isArray(rawCamp?.unlockedMissions) && rawCamp.unlockedMissions.length > 0
        ? rawCamp.unlockedMissions.filter((n): n is number => typeof n === 'number')
        : [1],
    completedMissions:
      rawCamp?.completedMissions && typeof rawCamp.completedMissions === 'object'
        ? rawCamp.completedMissions
        : {},
    collectedLogs: Array.isArray(rawCamp?.collectedLogs) ? rawCamp.collectedLogs : [],
    endingsUnlocked: Array.isArray(rawCamp?.endingsUnlocked) ? rawCamp.endingsUnlocked : [],
    bestBossRushTimeMs:
      typeof rawCamp?.bestBossRushTimeMs === 'number' ? rawCamp.bestBossRushTimeMs : null,
    ngPlusOverdrive: Boolean(rawCamp?.ngPlusOverdrive),
  };

  const rawExt = obj.extractionRecords;
  const extractionRecords = {
    bestWave: Math.max(0, Math.floor(Number(rawExt?.bestWave) || 0)),
    totalExtractedValue: Math.max(0, Math.floor(Number(rawExt?.totalExtractedValue) || 0)),
    successfulExtractions: Math.max(0, Math.floor(Number(rawExt?.successfulExtractions) || 0)),
  };

  const rawRush = obj.bossRushRecords;
  const validMedals = ['none', 'bronze', 'silver', 'gold', 'platinum'] as const;
  const bossRushRecords = {
    bestTotalTimeMs:
      typeof rawRush?.bestTotalTimeMs === 'number' && Number.isFinite(rawRush.bestTotalTimeMs)
        ? Math.max(0, rawRush.bestTotalTimeMs)
        : campaignState.bestBossRushTimeMs,
    bestSplitsMs: {
      warden_07:
        typeof rawRush?.bestSplitsMs?.warden_07 === 'number' ? rawRush.bestSplitsMs.warden_07 : null,
      seraph_null:
        typeof rawRush?.bestSplitsMs?.seraph_null === 'number' ? rawRush.bestSplitsMs.seraph_null : null,
      helios_prime:
        typeof rawRush?.bestSplitsMs?.helios_prime === 'number' ? rawRush.bestSplitsMs.helios_prime : null,
    },
    bestMedal:
      rawRush?.bestMedal && (validMedals as readonly string[]).includes(rawRush.bestMedal)
        ? rawRush.bestMedal
        : 'none',
    clears: Math.max(0, Math.floor(Number(rawRush?.clears) || 0)),
  };

  const achievementsUnlocked =
    obj.achievementsUnlocked && typeof obj.achievementsUnlocked === 'object'
      ? { ...obj.achievementsUnlocked }
      : {};

  const rawCareer = obj.careerStats;
  const lifetimeKills = Math.max(
    Math.max(0, Math.floor(Number(obj.totalKills) || 0)),
    Math.max(0, Math.floor(Number(rawCareer?.lifetimeKills) || 0)),
  );
  const careerStats = {
    lifetimeKills,
    elitesSlain: Math.max(0, Math.floor(Number(rawCareer?.elitesSlain) || 0)),
    bossesDefeated: Math.max(0, Math.floor(Number(rawCareer?.bossesDefeated) || 0)),
    parries: Math.max(0, Math.floor(Number(rawCareer?.parries) || 0)),
    perfectEvades: Math.max(0, Math.floor(Number(rawCareer?.perfectEvades) || 0)),
    perfectReloads: Math.max(0, Math.floor(Number(rawCareer?.perfectReloads) || 0)),
    wetArcKills: Math.max(0, Math.floor(Number(rawCareer?.wetArcKills) || 0)),
    maxDamageHit: Math.max(0, Math.floor(Number(rawCareer?.maxDamageHit) || 0)),
    playTimeSec: Math.max(0, Number(rawCareer?.playTimeSec) || 0),
    bestiaryKills:
      rawCareer?.bestiaryKills && typeof rawCareer.bestiaryKills === 'object'
        ? { ...rawCareer.bestiaryKills }
        : {},
  };

  return {
    level,
    xp,
    xpToNext,
    skillPoints,
    totalSkillPointsEarned: totalEarned,
    skillRanks,
    currencies,
    equippedWeapons,
    equippedExo,
    inventory,
    modStash,
    difficulty,
    lootFilter,
    totalKills: Math.max(0, Math.floor(Number(obj.totalKills) || 0)),
    highestWave: Math.max(0, Math.floor(Number(obj.highestWave) || 0)),
    campaignState,
    extractionRecords,
    bossRushRecords,
    achievementsUnlocked,
    careerStats,
    hasSeenIntro: Boolean(obj.hasSeenIntro),
  };
}

export class SaveManager {
  private readonly storage: StorageLike | null;
  private activeSlotIndex = 0;
  private lastSaveBytes = 0;

  constructor(storage?: StorageLike | null) {
    this.storage = storage === undefined ? getDefaultStorage() : storage;
    if (this.storage) {
      const savedIdx = Number(this.storage.getItem(ACTIVE_SLOT_KEY));
      if (Number.isInteger(savedIdx) && savedIdx >= 0 && savedIdx < SAVE_SLOT_COUNT) {
        this.activeSlotIndex = savedIdx;
      }
    }
  }

  public getActiveSlotIndex(): number {
    return this.activeSlotIndex;
  }

  public setActiveSlotIndex(slotIndex: number): void {
    const clamped = Math.max(0, Math.min(SAVE_SLOT_COUNT - 1, Math.floor(slotIndex)));
    this.activeSlotIndex = clamped;
    try {
      this.storage?.setItem(ACTIVE_SLOT_KEY, String(clamped));
    } catch {
      // Ignore quota errors
    }
  }

  public getLastSaveSizeKb(): number {
    return this.lastSaveBytes / 1024;
  }

  private slotKey(slotIndex: number): string {
    return `${STORAGE_KEY_PREFIX}${slotIndex}`;
  }

  public serialize(rpg: PlayerRPGState, slotIndex = this.activeSlotIndex): string {
    const payload: SaveDataPayload = {
      schemaVersion: SAVE_SCHEMA_VERSION,
      savedAt: Date.now(),
      slotIndex,
      rpg,
    };
    return JSON.stringify(payload);
  }

  public deserialize(json: string): { ok: true; payload: SaveDataPayload } | { ok: false; error: string } {
    try {
      const parsed = JSON.parse(json) as Partial<SaveDataPayload>;
      if (!parsed || typeof parsed !== 'object') {
        return { ok: false, error: 'Invalid save JSON object' };
      }
      if (
        parsed.schemaVersion !== undefined &&
        parsed.schemaVersion !== SAVE_SCHEMA_VERSION
      ) {
        return {
          ok: false,
          error: `Unsupported save schema version (${String(parsed.schemaVersion)})`,
        };
      }
      const rawRpg = parsed.rpg ?? parsed;
      const sanitized = sanitizeRPGState(rawRpg);
      return {
        ok: true,
        payload: {
          schemaVersion: SAVE_SCHEMA_VERSION,
          savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
          slotIndex:
            typeof parsed.slotIndex === 'number'
              ? Math.max(0, Math.min(SAVE_SLOT_COUNT - 1, parsed.slotIndex))
              : this.activeSlotIndex,
          rpg: sanitized,
        },
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Malformed JSON',
      };
    }
  }

  public saveSlot(rpg: PlayerRPGState, slotIndex = this.activeSlotIndex): boolean {
    const json = this.serialize(rpg, slotIndex);
    this.lastSaveBytes = json.length;
    if (!this.storage) return false;
    try {
      this.storage.setItem(this.slotKey(slotIndex), json);
      return true;
    } catch {
      return false;
    }
  }

  public loadSlot(slotIndex = this.activeSlotIndex): { rpg: PlayerRPGState; existed: boolean } {
    if (!this.storage) {
      return { rpg: createStarterRPGState(), existed: false };
    }
    const raw = this.storage.getItem(this.slotKey(slotIndex));
    if (!raw) {
      return { rpg: createStarterRPGState(), existed: false };
    }
    this.lastSaveBytes = raw.length;
    const res = this.deserialize(raw);
    if (!res.ok) {
      return { rpg: createStarterRPGState(), existed: false };
    }
    return { rpg: res.payload.rpg, existed: true };
  }

  public deleteSlot(slotIndex = this.activeSlotIndex): void {
    try {
      this.storage?.removeItem(this.slotKey(slotIndex));
    } catch {
      // Ignore
    }
    if (slotIndex === this.activeSlotIndex) {
      this.lastSaveBytes = 0;
    }
  }

  public listSlots(): SaveSlotMeta[] {
    const metas: SaveSlotMeta[] = [];
    for (let i = 0; i < SAVE_SLOT_COUNT; i++) {
      const raw = this.storage?.getItem(this.slotKey(i)) ?? null;
      if (!raw) {
        metas.push({
          slotIndex: i,
          exists: false,
          level: 1,
          powerScore: 0,
          difficulty: 'normal',
          credits: 0,
          updatedAt: 0,
          sizeBytes: 0,
        });
        continue;
      }
      const res = this.deserialize(raw);
      if (!res.ok) {
        metas.push({
          slotIndex: i,
          exists: false,
          level: 1,
          powerScore: 0,
          difficulty: 'normal',
          credits: 0,
          updatedAt: 0,
          sizeBytes: 0,
        });
        continue;
      }
      const stats = computeEffectiveLoadoutStats(res.payload.rpg);
      metas.push({
        slotIndex: i,
        exists: true,
        level: res.payload.rpg.level,
        powerScore: stats.powerScore,
        difficulty: res.payload.rpg.difficulty,
        credits: res.payload.rpg.currencies.credits,
        updatedAt: res.payload.savedAt,
        sizeBytes: raw.length,
      });
    }
    return metas;
  }
}
