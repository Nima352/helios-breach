import type {
  AchievementDef,
  AchievementId,
  AchievementToast,
  BestiaryEntry,
  CareerStats,
} from '../../types/endgame';
import type { PlayerRPGState } from '../../types/rpg';

export const ACHIEVEMENT_CATALOG: readonly AchievementDef[] = [
  { id: 'FIRST_DROP', title: 'ORBITAL INSERTION', description: 'Complete the Drop-Pod Cold Open on Rain Deck 01.', category: 'campaign', accentHex: '#ff8a24', goal: 1, iconKind: 'drop' },
  { id: 'PERFECT_SYNAPSE', title: 'PERFECT SYNAPSE', description: 'Land 10 Perfect Active Reloads.', category: 'combat', accentHex: '#00e5ff', goal: 10, iconKind: 'reload' },
  { id: 'BLADE_MIRROR', title: 'BLADE MIRROR', description: 'Deflect 15 projectiles with the Plasma Blade.', category: 'combat', accentHex: '#38f2ff', goal: 15, iconKind: 'blade' },
  { id: 'UNTOUCHABLE', title: 'UNTOUCHABLE', description: 'Trigger 25 Perfect Evades with Jet-Dash.', category: 'combat', accentHex: '#38bdf8', goal: 25, iconKind: 'evade' },
  { id: 'CONDUCTIVE_STORM', title: 'CONDUCTIVE STORM', description: 'Eliminate 30 enemies via Wet-Puddle Arc synergy.', category: 'combat', accentHex: '#00d4ff', goal: 30, iconKind: 'arc' },
  { id: 'SINGULARITY_HARVEST', title: 'SINGULARITY HARVEST', description: 'Pull 5+ hostiles into a single Singularity Grenade.', category: 'combat', accentHex: '#a855f7', goal: 1, iconKind: 'void' },
  { id: 'RAILGUN_PIERCE', title: 'RAILGUN PIERCE', description: 'Pierce 3+ targets with one charged Valkyrie shot.', category: 'combat', accentHex: '#38f2ff', goal: 1, iconKind: 'rail' },
  { id: 'APEX_SLAYER', title: 'APEX SLAYER', description: 'Defeat an Apex Brute mini-boss.', category: 'combat', accentHex: '#ff2e4c', goal: 1, iconKind: 'skull' },
  { id: 'FORGE_MASTER', title: 'FORGE MASTER', description: 'Upgrade any weapon or Exo-Gear to +5 or higher.', category: 'rpg', accentHex: '#ff9d00', goal: 1, iconKind: 'forge' },
  { id: 'CAPSTONE_ARCHITECT', title: 'CAPSTONE ARCHITECT', description: 'Unlock any Tier 4 Capstone Skill node.', category: 'rpg', accentHex: '#ffd700', goal: 1, iconKind: 'star' },
  { id: 'SOLAR_LEGEND', title: 'SOLAR LEGEND', description: 'Acquire your first Legendary or Overlord item.', category: 'rpg', accentHex: '#ff9d00', goal: 1, iconKind: 'sun' },
  { id: 'CRYOGENIC_FALL', title: 'CRYOGENIC FALL', description: 'Defeat WARDEN-07 in Act I.', category: 'campaign', accentHex: '#ff7a18', goal: 1, iconKind: 'skull' },
  { id: 'ARCHON_SHATTERED', title: 'ARCHON SHATTERED', description: 'Defeat SERAPH-NULL in Act II.', category: 'campaign', accentHex: '#00e5ff', goal: 1, iconKind: 'star' },
  { id: 'INTO_THE_DARK', title: 'INTO THE DARK', description: 'Clear Mission 7 (Dark Quarantine) on Veteran+.', category: 'campaign', accentHex: '#ff2e4c', goal: 1, iconKind: 'void' },
  { id: 'SINGULARITY_BREAKER', title: 'SINGULARITY BREAKER', description: 'Defeat HELIOS PRIME in Act III.', category: 'campaign', accentHex: '#ffd700', goal: 1, iconKind: 'sun' },
  { id: 'GHOST_ARCHITECT', title: 'GHOST ARCHITECT', description: 'Decrypt all 6 Black-Box Logs.', category: 'campaign', accentHex: '#00e5ff', goal: 6, iconKind: 'star' },
  { id: 'TRINITY_OF_FATES', title: 'TRINITY OF FATES', description: 'Unlock all 3 Campaign Endings (A, B, and C).', category: 'endgame', accentHex: '#ffd700', goal: 3, iconKind: 'crown' },
  { id: 'DEEP_EXTRACTOR', title: 'DEEP EXTRACTOR', description: 'Extract from Rift Extraction at Wave 10+.', category: 'endgame', accentHex: '#10b981', goal: 1, iconKind: 'drop' },
  { id: 'APEX_SPEEDRUNNER', title: 'APEX SPEEDRUNNER', description: 'Clear Apex Boss Rush with Gold or Platinum Medal.', category: 'endgame', accentHex: '#ffd700', goal: 1, iconKind: 'crown' },
  { id: 'NO_HIT_APEX', title: 'NO-HIT APEX', description: 'Defeat any Act Boss without taking Integrity damage.', category: 'endgame', accentHex: '#38f2ff', goal: 1, iconKind: 'blade' },
] as const;

export const BESTIARY_CATALOG: readonly BestiaryEntry[] = [
  { id: 'SWARM_HUSK', name: 'SWARM HUSK', classification: 'HOSTILE UNIT', threatRating: 'LOW', weakpointMult: '1.5x HEAD', recommendedWeapons: 'ARC-SMG · PYRE-12', counterplay: 'Lure across wet conductive puddles and chain lightning across the pack.', accentHex: '#ff2e4c' },
  { id: 'STALKER', name: 'PHANTOM STALKER', classification: 'HOSTILE UNIT', threatRating: 'HIGH', weakpointMult: '1.8x VISOR', recommendedWeapons: 'PLASMA BLADE · RAILGUN', counterplay: 'Listen for the uncloak shriek behind you; dash sideways or parry the lunge.', accentHex: '#fb7185' },
  { id: 'ACID_SPITTER', name: 'ACID SPITTER', classification: 'HOSTILE UNIT', threatRating: 'MODERATE', weakpointMult: '1.7x SAC', recommendedWeapons: 'M9 CARBINE · MICRO-POD', counterplay: 'Clear lime-green mortar telegraphs early; punish while reloading sac.', accentHex: '#84cc16' },
  { id: 'RIOT_MECH', name: 'RIOT MECH', classification: 'HOSTILE UNIT', threatRating: 'HIGH', weakpointMult: '2.0x REAR CORE', recommendedWeapons: 'VALKYRIE RAILGUN · FRAG', counterplay: 'Flank the directional riot shield or pierce straight through with charged Railgun.', accentHex: '#ff7b00' },
  { id: 'SHIELD_DRONE', name: 'SHIELD DRONE', classification: 'HOSTILE UNIT', threatRating: 'MODERATE', weakpointMult: '1.6x EMITTER', recommendedWeapons: 'ARC-SMG · RAILGUN', counterplay: 'Prioritize drones immediately to break Aegis tethers reinforcing heavies.', accentHex: '#00d4ff' },
  { id: 'APEX_BRUTE', name: 'APEX BRUTE', classification: 'HOSTILE UNIT', threatRating: 'EXTREME', weakpointMult: '2.1x SPINE', recommendedWeapons: 'PYRE-12 · SINGULARITY', counterplay: 'Perfect-evade seismic charge slams to gain reflex window on exposed spine.', accentHex: '#ff2e4c' },
  { id: 'warden_07', name: 'WARDEN-07 // EXCAVATOR', classification: 'ACT BOSS', threatRating: 'APEX', weakpointMult: '2.5x HYDRAULICS', recommendedWeapons: 'RAILGUN · PYRE-12', counterplay: 'Break shoulder weakpoints to trigger posture stagger and melt core HP.', accentHex: '#ff7a18' },
  { id: 'seraph_null', name: 'SERAPH-NULL // ARCHON', classification: 'ACT BOSS', threatRating: 'APEX', weakpointMult: '2.4x PRISMS', recommendedWeapons: 'ARC-SMG · MICRO-POD', counterplay: 'Parry plasma volleys during orbiting laser phase and shatter crystal nodes.', accentHex: '#00e5ff' },
  { id: 'helios_prime', name: 'HELIOS PRIME // SINGULARITY', classification: 'ACT BOSS', threatRating: 'APEX', weakpointMult: '2.8x ASTROLABE', recommendedWeapons: 'OVERLORD ARSENAL', counterplay: 'Resist gravity pulls with Jet-Dash and shatter astrolabe rings during Phase 3.', accentHex: '#ffd700' },
] as const;

export function ensureCareerStats(rpg: PlayerRPGState): CareerStats {
  if (!rpg.careerStats) {
    rpg.careerStats = {
      lifetimeKills: rpg.totalKills ?? 0,
      elitesSlain: 0,
      bossesDefeated: 0,
      parries: 0,
      perfectEvades: 0,
      perfectReloads: 0,
      wetArcKills: 0,
      maxDamageHit: 0,
      playTimeSec: 0,
      bestiaryKills: {},
    };
  }
  if (!rpg.achievementsUnlocked) {
    rpg.achievementsUnlocked = {};
  }
  return rpg.careerStats;
}

export function getAchievementProgress(id: AchievementId, rpg: PlayerRPGState): number {
  const c = rpg.careerStats;
  const camp = rpg.campaignState;
  switch (id) {
    case 'FIRST_DROP':
      return rpg.hasSeenIntro || rpg.achievementsUnlocked?.FIRST_DROP ? 1 : 0;
    case 'PERFECT_SYNAPSE':
      return c?.perfectReloads ?? 0;
    case 'BLADE_MIRROR':
      return c?.parries ?? 0;
    case 'UNTOUCHABLE':
      return c?.perfectEvades ?? 0;
    case 'CONDUCTIVE_STORM':
      return c?.wetArcKills ?? 0;
    case 'APEX_SLAYER':
      return c?.bestiaryKills?.APEX_BRUTE ?? 0;
    case 'GHOST_ARCHITECT':
      return camp.collectedLogs.length;
    case 'TRINITY_OF_FATES':
      return camp.endingsUnlocked.length;
    case 'DEEP_EXTRACTOR':
      return (rpg.extractionRecords?.bestWave ?? 0) >= 10 &&
        (rpg.extractionRecords?.successfulExtractions ?? 0) > 0
        ? 1
        : 0;
    case 'APEX_SPEEDRUNNER':
      return rpg.bossRushRecords?.bestMedal === 'gold' ||
        rpg.bossRushRecords?.bestMedal === 'platinum'
        ? 1
        : 0;
    default:
      return rpg.achievementsUnlocked?.[id] ? 1 : 0;
  }
}

export class AchievementSystem {
  private toasts: AchievementToast[] = [];
  private onUnlockChime?: () => void;

  constructor(onUnlockChime?: () => void) {
    this.onUnlockChime = onUnlockChime;
  }

  public getToasts(): AchievementToast[] {
    return this.toasts.map((t) => ({ ...t }));
  }

  public update(dt: number): void {
    for (let i = this.toasts.length - 1; i >= 0; i--) {
      this.toasts[i].ttl -= dt;
      if (this.toasts[i].ttl <= 0) {
        this.toasts.splice(i, 1);
      }
    }
  }

  public unlock(rpg: PlayerRPGState, id: AchievementId): boolean {
    if (!rpg.achievementsUnlocked) rpg.achievementsUnlocked = {};
    if (rpg.achievementsUnlocked[id]) return false;

    const def = ACHIEVEMENT_CATALOG.find((a) => a.id === id);
    if (!def) return false;
    rpg.achievementsUnlocked[id] = Date.now();
    this.toasts.push({
      id,
      title: def.title,
      description: def.description,
      accentHex: def.accentHex,
      ttl: 4.5,
      maxTtl: 4.5,
    });
    if (this.toasts.length > 3) this.toasts.shift();
    this.onUnlockChime?.();
    return true;
  }

  public checkStatAchievements(rpg: PlayerRPGState): void {
    const c = ensureCareerStats(rpg);
    if (c.perfectReloads >= 10) this.unlock(rpg, 'PERFECT_SYNAPSE');
    if (c.parries >= 15) this.unlock(rpg, 'BLADE_MIRROR');
    if (c.perfectEvades >= 25) this.unlock(rpg, 'UNTOUCHABLE');
    if (c.wetArcKills >= 30) this.unlock(rpg, 'CONDUCTIVE_STORM');
    if ((c.bestiaryKills.APEX_BRUTE ?? 0) >= 1) this.unlock(rpg, 'APEX_SLAYER');
    if (rpg.campaignState.collectedLogs.length >= 6) this.unlock(rpg, 'GHOST_ARCHITECT');
    if (rpg.campaignState.endingsUnlocked.length >= 3) this.unlock(rpg, 'TRINITY_OF_FATES');
    if (
      (rpg.extractionRecords?.bestWave ?? 0) >= 10 &&
      (rpg.extractionRecords?.successfulExtractions ?? 0) > 0
    ) {
      this.unlock(rpg, 'DEEP_EXTRACTOR');
    }
    if (
      rpg.bossRushRecords?.bestMedal === 'gold' ||
      rpg.bossRushRecords?.bestMedal === 'platinum'
    ) {
      this.unlock(rpg, 'APEX_SPEEDRUNNER');
    }
    if (
      (rpg.skillRanks.V6 ?? 0) > 0 ||
      (rpg.skillRanks.S6 ?? 0) > 0 ||
      (rpg.skillRanks.E6 ?? 0) > 0
    ) {
      this.unlock(rpg, 'CAPSTONE_ARCHITECT');
    }
  }
}
