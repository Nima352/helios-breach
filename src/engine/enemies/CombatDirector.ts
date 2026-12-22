import type {
  ArenaMode,
  EliteAffixId,
  EnemyArchetypeId,
  EnemyDeathEvent,
  EnemySpawnRequest,
  RunSummarySnapshot,
  WaveDirectorState,
} from '../../types/enemies';
import { ELITE_AFFIX_ORDER, ENEMY_REGISTRY } from './EnemyRegistry';

export interface WaveCompositionEntry {
  archetypeId: EnemyArchetypeId;
  level: number;
  isElite: boolean;
  affixes: EliteAffixId[];
  delaySec: number;
}

/**
 * Pure deterministic Threat-Budget Wave Composer (unit-tested in EnemyAI.test.ts).
 * - Wave 1: Swarm Husk packs + 1 Acid Spitter (spacing & puddle Arc combos)
 * - Wave 2: Introduces Stalker flankers + first Elite variant
 * - Wave 3: Introduces Riot Mech + Shield Drone synergy squad
 * - Wave 4: Mini-Boss Wave! 1 Apex Brute + escort pack
 * - Wave 5+: Dynamic Threat-Budget Escalation (budget = 10 + wave * 5) with rising level & multi-affix Elites
 */
export function buildWaveComposition(
  wave: number,
  rng: () => number = Math.random,
): WaveCompositionEntry[] {
  const w = Math.max(1, Math.floor(wave));
  const level = Math.max(1, Math.floor(1 + (w - 1) * 0.75));
  const list: WaveCompositionEntry[] = [];

  const pickAffixes = (count: number): EliteAffixId[] => {
    const pool = [...ELITE_AFFIX_ORDER];
    const picked: EliteAffixId[] = [];
    for (let i = 0; i < count && pool.length > 0; i++) {
      const idx = Math.floor(rng() * pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    return picked;
  };

  if (w === 1) {
    for (let i = 0; i < 6; i++) {
      list.push({ archetypeId: 'SWARM_HUSK', level: 1, isElite: false, affixes: [], delaySec: i * 0.45 });
    }
    list.push({ archetypeId: 'ACID_SPITTER', level: 1, isElite: false, affixes: [], delaySec: 2.0 });
    return list;
  }

  if (w === 2) {
    for (let i = 0; i < 5; i++) {
      list.push({ archetypeId: 'SWARM_HUSK', level: 1, isElite: false, affixes: [], delaySec: i * 0.4 });
    }
    list.push({ archetypeId: 'STALKER', level: 2, isElite: false, affixes: [], delaySec: 1.4 });
    list.push({ archetypeId: 'STALKER', level: 2, isElite: true, affixes: pickAffixes(1), delaySec: 2.6 });
    list.push({ archetypeId: 'ACID_SPITTER', level: 2, isElite: false, affixes: [], delaySec: 2.2 });
    return list;
  }

  if (w === 3) {
    list.push({ archetypeId: 'RIOT_MECH', level: 2, isElite: false, affixes: [], delaySec: 0.6 });
    list.push({ archetypeId: 'SHIELD_DRONE', level: 2, isElite: false, affixes: [], delaySec: 0.9 });
    for (let i = 0; i < 4; i++) {
      list.push({ archetypeId: 'SWARM_HUSK', level: 2, isElite: false, affixes: [], delaySec: 0.5 + i * 0.4 });
    }
    list.push({ archetypeId: 'ACID_SPITTER', level: 2, isElite: true, affixes: pickAffixes(1), delaySec: 2.2 });
    list.push({ archetypeId: 'STALKER', level: 2, isElite: false, affixes: [], delaySec: 2.8 });
    return list;
  }

  if (w === 4) {
    // Mini-Boss Wave: 1 Apex Brute + synergistic escort
    list.push({
      archetypeId: 'APEX_BRUTE',
      level: 3,
      isElite: true,
      affixes: pickAffixes(1),
      delaySec: 0.6,
    });
    list.push({ archetypeId: 'SHIELD_DRONE', level: 3, isElite: false, affixes: [], delaySec: 1.2 });
    for (let i = 0; i < 4; i++) {
      list.push({ archetypeId: 'SWARM_HUSK', level: 3, isElite: false, affixes: [], delaySec: 1.5 + i * 0.45 });
    }
    list.push({ archetypeId: 'ACID_SPITTER', level: 3, isElite: false, affixes: [], delaySec: 2.6 });
    return list;
  }

  // Wave 5+: Dynamic Threat-Budget Escalation (budget = 10 + wave * 5)
  let budget = 10 + w * 5;
  let delay = 0.4;

  // Periodic Dual-Brute pressure on every 3rd wave past Wave 4 (Wave 7, 10, 13...)
  if ((w - 4) % 3 === 0 && budget >= ENEMY_REGISTRY.APEX_BRUTE.threatCost * 2) {
    for (let b = 0; b < 2; b++) {
      list.push({
        archetypeId: 'APEX_BRUTE',
        level,
        isElite: b === 0,
        affixes: b === 0 ? pickAffixes(2) : [],
        delaySec: delay,
      });
      budget -= ENEMY_REGISTRY.APEX_BRUTE.threatCost;
      delay += 1.4;
    }
  } else if (budget >= ENEMY_REGISTRY.APEX_BRUTE.threatCost && w % 2 === 0) {
    list.push({
      archetypeId: 'APEX_BRUTE',
      level,
      isElite: true,
      affixes: pickAffixes(2),
      delaySec: delay,
    });
    budget -= ENEMY_REGISTRY.APEX_BRUTE.threatCost;
    delay += 1.1;
  }

  const weightedPool: EnemyArchetypeId[] = [
    'SWARM_HUSK',
    'SWARM_HUSK',
    'SWARM_HUSK',
    'STALKER',
    'STALKER',
    'ACID_SPITTER',
    'ACID_SPITTER',
    'RIOT_MECH',
    'SHIELD_DRONE',
  ];

  let safety = 0;
  let elitesAdded = 0;
  const maxElites = Math.min(4, 1 + Math.floor(w / 2));

  while (budget > 0 && safety < 60) {
    safety++;
    const pick =
      budget < 3
        ? 'SWARM_HUSK'
        : weightedPool[Math.floor(rng() * weightedPool.length)];
    const cost = ENEMY_REGISTRY[pick].threatCost;
    if (cost > budget) continue;

    const makeElite = elitesAdded < maxElites && pick !== 'SWARM_HUSK' && rng() < 0.34;
    if (makeElite) elitesAdded++;
    const affixCount = makeElite ? (w >= 6 && rng() < 0.55 ? 2 : 1) : 0;

    list.push({
      archetypeId: pick,
      level,
      isElite: makeElite,
      affixes: affixCount > 0 ? pickAffixes(affixCount) : [],
      delaySec: delay,
    });

    budget -= cost;
    delay += pick === 'SWARM_HUSK' ? 0.32 : 0.65;
  }

  return list;
}

export interface CombatDirectorCallbacks {
  onSpawnEnemy: (req: EnemySpawnRequest) => boolean;
  onWaveBreatherStart: (nextWave: number, restockHazards: boolean) => void;
  onWaveStart: (wave: number) => void;
}

export class CombatDirector {
  private arenaMode: ArenaMode = 'skirmish';
  private wave = 1;
  private wavePhase: 'active' | 'breather' | 'range' = 'active';
  private breatherRemaining = 0;
  private waveElapsed = 0;
  private pendingQueue: WaveCompositionEntry[] = [];

  private totalKills = 0;
  private elitesSlain = 0;
  private comboCount = 0;
  private comboTimer = 0;
  private bestCombo = 0;
  private deflectsCount = 0;
  private perfectEvadesCount = 0;
  private totalXpEarned = 0;

  private aiPaused = false;
  private godMode = false;
  private difficultyLevelOffset = 0;
  private difficultyEliteBonus = 0;
  private playerBaseLevel = 1;

  constructor(private readonly callbacks: CombatDirectorCallbacks) {}

  public setDifficultyScaling(
    playerLevel: number,
    enemyLevelOffset: number,
    eliteChanceBonus: number,
  ): void {
    this.playerBaseLevel = Math.max(1, Math.floor(playerLevel));
    this.difficultyLevelOffset = enemyLevelOffset;
    this.difficultyEliteBonus = eliteChanceBonus;
  }

  public getWaveNumber(): number {
    return this.wave;
  }

  public getArenaMode(): ArenaMode {
    return this.arenaMode;
  }

  public isAiPaused(): boolean {
    return this.aiPaused;
  }

  public isGodMode(): boolean {
    return this.godMode;
  }

  public toggleAiPaused(): void {
    this.aiPaused = !this.aiPaused;
  }

  public toggleGodMode(): void {
    this.godMode = !this.godMode;
  }

  public startSkirmish(): void {
    this.arenaMode = 'skirmish';
    this.wave = 1;
    this.totalKills = 0;
    this.elitesSlain = 0;
    this.comboCount = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.deflectsCount = 0;
    this.perfectEvadesCount = 0;
    this.totalXpEarned = 0;
    this.beginWave(1);
  }

  public enterRangeMode(): void {
    this.arenaMode = 'range';
    this.wavePhase = 'range';
    this.pendingQueue.length = 0;
    this.breatherRemaining = 0;
  }

  public enterCampaignMode(): void {
    this.arenaMode = 'campaign';
    this.wavePhase = 'range';
    this.pendingQueue.length = 0;
    this.breatherRemaining = 0;
  }

  public holdForDecision(waveCleared: number): void {
    this.wave = waveCleared;
    this.wavePhase = 'breather';
    this.pendingQueue.length = 0;
    this.breatherRemaining = 999; // Held by RiftExtractionMode decision timer
  }

  public jumpToWave(waveNum: number): void {
    this.arenaMode = 'skirmish';
    this.beginWave(Math.max(1, Math.floor(waveNum)));
  }


  private beginWave(waveNum: number): void {
    this.wave = waveNum;
    this.wavePhase = 'active';
    this.waveElapsed = 0;
    this.breatherRemaining = 0;
    const baseEntries = buildWaveComposition(waveNum);
    const levelBoost = Math.max(0, this.playerBaseLevel - 1) + this.difficultyLevelOffset;
    this.pendingQueue = baseEntries.map((entry) => {
      let isElite = entry.isElite;
      let affixes = entry.affixes;
      if (
        !isElite &&
        entry.archetypeId !== 'SWARM_HUSK' &&
        this.difficultyEliteBonus > 0 &&
        Math.random() < this.difficultyEliteBonus
      ) {
        isElite = true;
        affixes = [ELITE_AFFIX_ORDER[Math.floor(Math.random() * ELITE_AFFIX_ORDER.length)]];
      }
      return {
        ...entry,
        level: Math.max(1, Math.min(55, entry.level + levelBoost)),
        isElite,
        affixes,
      };
    });
    this.callbacks.onWaveStart(waveNum);
  }

  public recordEnemyKilled(evt: EnemyDeathEvent): void {
    this.totalKills++;
    if (evt.isElite) this.elitesSlain++;
    this.comboCount++;
    this.comboTimer = 4.5;
    if (this.comboCount > this.bestCombo) {
      this.bestCombo = this.comboCount;
    }
    this.totalXpEarned += evt.xpReward;
  }

  public recordDeflect(): void {
    this.deflectsCount++;
    this.comboCount++;
    this.comboTimer = 4.5;
    if (this.comboCount > this.bestCombo) this.bestCombo = this.comboCount;
  }

  public recordPerfectEvade(): void {
    this.perfectEvadesCount++;
  }

  public getComboMultiplier(): number {
    return 1 + Math.min(4, Math.floor(this.comboCount / 3)) * 0.25;
  }

  public spawnLabEnemy(
    archetypeId: EnemyArchetypeId,
    count: number,
    forceElite: boolean,
    affix: EliteAffixId | 'RANDOM',
  ): void {
    const level = Math.max(1, this.wave);
    for (let i = 0; i < count; i++) {
      let affixes: EliteAffixId[] = [];
      if (forceElite) {
        if (affix === 'RANDOM') {
          affixes = [ELITE_AFFIX_ORDER[Math.floor(Math.random() * ELITE_AFFIX_ORDER.length)]];
        } else {
          affixes = [affix];
        }
      }
      // Spawn in clear flanking arcs around the central helipad so player sees lab units immediately
      const baseAngle =
        archetypeId === 'RIOT_MECH'
          ? -0.85
          : archetypeId === 'SHIELD_DRONE'
            ? -0.45
            : archetypeId === 'APEX_BRUTE'
              ? 0.72
              : archetypeId === 'ACID_SPITTER'
                ? 1.25
                : -1.35 + (i / Math.max(1, count)) * 2.7;
      const angle = baseAngle + (i > 0 ? i * 0.32 : 0);
      const dist = archetypeId === 'ACID_SPITTER' ? 10.5 : 6.4 + (i % 2) * 1.4;
      this.callbacks.onSpawnEnemy({
        archetypeId,
        x: Math.sin(angle) * dist,
        z: 2.2 - Math.cos(angle) * dist,
        level,
        isElite: forceElite,
        affixes,
        immediate: true,
      });
    }
  }

  public update(dt: number, activeHostiles: number, pendingDrops: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
      }
    }

    if (this.arenaMode !== 'skirmish' || this.aiPaused) return;

    if (this.wavePhase === 'breather') {
      this.breatherRemaining -= dt;
      if (this.breatherRemaining <= 0) {
        this.beginWave(this.wave + 1);
      }
      return;
    }

    // Drip-feed wave spawns according to delaySec
    this.waveElapsed += dt;
    for (let i = this.pendingQueue.length - 1; i >= 0; i--) {
      if (this.waveElapsed >= this.pendingQueue[i].delaySec) {
        const entry = this.pendingQueue[i];
        const spawned = this.callbacks.onSpawnEnemy({
          archetypeId: entry.archetypeId,
          level: entry.level,
          isElite: entry.isElite,
          affixes: entry.affixes,
          immediate: false,
        });
        if (spawned) {
          this.pendingQueue.splice(i, 1);
        }
      }
    }

    // Check wave completion -> enter 3.5s tactical breather
    if (this.pendingQueue.length === 0 && activeHostiles === 0 && pendingDrops === 0) {
      this.wavePhase = 'breather';
      this.breatherRemaining = 3.5;
      const nextWave = this.wave + 1;
      const restockHazards = nextWave % 2 === 1;
      this.callbacks.onWaveBreatherStart(nextWave, restockHazards);
    }
  }

  public getStateSnapshot(activeHostiles: number, pendingDrops: number): WaveDirectorState {
    return {
      arenaMode: this.arenaMode,
      wave: this.wave,
      wavePhase: this.wavePhase,
      breatherRemaining: Number(Math.max(0, this.breatherRemaining).toFixed(1)),
      activeHostiles,
      pendingSpawns: this.pendingQueue.length + pendingDrops,
      totalKills: this.totalKills,
      elitesSlain: this.elitesSlain,
      comboCount: this.comboCount,
      comboMultiplier: this.getComboMultiplier(),
      comboTimer: this.comboTimer,
      bestCombo: this.bestCombo,
      deflectsCount: this.deflectsCount,
      perfectEvadesCount: this.perfectEvadesCount,
      totalXpEarned: this.totalXpEarned,
      aiPaused: this.aiPaused,
      godMode: this.godMode,
    };
  }

  public getRunSummary(): RunSummarySnapshot {
    return {
      waveReached: this.wave,
      totalKills: this.totalKills,
      elitesSlain: this.elitesSlain,
      deflects: this.deflectsCount,
      perfectEvades: this.perfectEvadesCount,
      bestCombo: this.bestCombo,
      totalXpEarned: this.totalXpEarned,
    };
  }
}
