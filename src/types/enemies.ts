import type * as THREE from 'three';

export type EnemyArchetypeId =
  | 'SWARM_HUSK'
  | 'STALKER'
  | 'ACID_SPITTER'
  | 'RIOT_MECH'
  | 'SHIELD_DRONE'
  | 'APEX_BRUTE';

export type EliteAffixId =
  | 'OVERCLOCKED'
  | 'CRYO_CARAPACE'
  | 'VOLTAIC'
  | 'VAMPIRIC'
  | 'PHASING'
  | 'EXPLOSIVE_CORE';

export type EnemyState =
  | 'spawning'
  | 'idle'
  | 'chase'
  | 'flank'
  | 'kite'
  | 'support'
  | 'cloak_reposition'
  | 'telegraph'
  | 'attack'
  | 'charge'
  | 'recover'
  | 'staggered'
  | 'dying'
  | 'dead';

export type EnemyProjectileType = 'acid_mortar' | 'crimson_bolt' | 'phase_dart' | 'voltaic_orb';

export type ArenaMode = 'skirmish' | 'range' | 'campaign';

export interface EnemyArchetypeConfig {
  id: EnemyArchetypeId;
  displayName: string;
  designation: string;
  threatCost: number;
  baseHp: number;
  baseShield: number;
  armorMitigation: number; // 0..0.75 baseline hull mitigation
  frontShieldMitigation?: number; // Riot Mech directional shield
  frontShieldArcRad?: number;
  moveSpeed: number;
  turnSpeed: number;
  collisionRadius: number;
  height: number;
  mass: number; // affects knockback & singularity pull resistance
  attackRange: number;
  preferredMinRange: number;
  preferredMaxRange: number;
  attackCooldown: number;
  windupDuration: number;
  attackDamage: number;
  weakpointMultiplier: number;
  xpReward: number;
  creditReward: number;
  lootWeight: number;
  isFlying: boolean;
  isBossTier: boolean;
}

export interface EliteAffixConfig {
  id: EliteAffixId;
  label: string;
  shortTag: string;
  colorHex: number;
  cssColor: string;
  description: string;
}

export interface EnemyDeathEvent {
  enemyId: string;
  position: { x: number; y: number; z: number };
  archetypeId: EnemyArchetypeId;
  isElite: boolean;
  affixes: EliteAffixId[];
  level: number;
  xpReward: number;
  creditReward: number;
  lootWeight: number;
}

export interface WaveDirectorState {
  arenaMode: ArenaMode;
  wave: number;
  wavePhase: 'active' | 'breather' | 'range';
  breatherRemaining: number;
  activeHostiles: number;
  pendingSpawns: number;
  totalKills: number;
  elitesSlain: number;
  comboCount: number;
  comboMultiplier: number;
  comboTimer: number;
  bestCombo: number;
  deflectsCount: number;
  perfectEvadesCount: number;
  totalXpEarned: number;
  aiPaused: boolean;
  godMode: boolean;
}

export interface BossThreatSnapshot {
  enemyId: string;
  name: string;
  designation: string;
  archetypeId: EnemyArchetypeId;
  isBoss: boolean;
  isElite: boolean;
  level: number;
  affixes: EliteAffixId[];
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
}

export interface ThreatIndicator {
  id: string;
  edgeX: number; // 0..1 normalized screen position along safe inset border
  edgeY: number;
  angleRad: number;
  isBoss: boolean;
  isElite: boolean;
  isMortar: boolean;
  distance: number;
}

export interface EnemyWorldBarProjection {
  id: string;
  screenX: number;
  screenY: number;
  hpFrac: number;
  shieldFrac: number;
  hasShield: boolean;
  isElite: boolean;
  isBoss: boolean;
  isStunned: boolean;
  isWet: boolean;
  isBurning: boolean;
  isCryo: boolean;
  isTethered: boolean;
  label?: string;
}

export interface RunSummarySnapshot {
  waveReached: number;
  totalKills: number;
  elitesSlain: number;
  deflects: number;
  perfectEvades: number;
  bestCombo: number;
  totalXpEarned: number;
}

export interface PlayerHitFeedback {
  amount: number;
  sourceX: number;
  sourceZ: number;
  knockback?: number;
  isAcid?: boolean;
  isShock?: boolean;
  bypassIframes?: boolean;
}

export interface EnemySpawnRequest {
  archetypeId: EnemyArchetypeId;
  x?: number;
  z?: number;
  level?: number;
  isElite?: boolean;
  affixes?: EliteAffixId[];
  immediate?: boolean;
  /** Optional Phase 5/6 Act Boss Guardian metadata overrides */
  customName?: string;
  customDesignation?: string;
  scaleMultiplier?: number;
  hpMultiplier?: number;
  forceBossBar?: boolean;
}

export interface EnemyPositionRef {
  id: string;
  archetypeId: EnemyArchetypeId;
  position: THREE.Vector3;
  radius: number;
  alive: boolean;
  isElite: boolean;
  isBoss: boolean;
  threatScore: number;
}
