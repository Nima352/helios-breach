import type * as THREE from 'three';
import type { ActId } from './campaign';
import type { Damageable } from './combat';
import type { EnemySpawnRequest } from './enemies';

export type BossId = 'warden_07' | 'seraph_null' | 'helios_prime';

export type BossPhaseIndex = 1 | 2 | 3;

export type EndingId = 'purge' | 'ascension' | 'ghost_exit';

export type OverlordItemId =
  | 'solar_purge'
  | 'voidreaver'
  | 'singularity_edge'
  | 'aegis_zero';

export interface BossWeakpoint {
  id: string;
  label: string;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  worldPos: THREE.Vector3;
  radius: number;
  postureBonusOnBreak: number;
  hpChunkRatioOnBreak: number;
}

export interface BossAttackPattern {
  id: string;
  name: string;
  minPhase: BossPhaseIndex;
  cooldownSec: number;
  windupSec: number;
  durationSec: number;
}

export interface BossTelemetrySnapshot {
  bossId: BossId;
  name: string;
  subtitle: string;
  act: ActId;
  level: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  posture: number; // 0..100
  maxPosture: number;
  isStaggered: boolean;
  staggerRemaining: number;
  staggerDuration: number;
  phase: BossPhaseIndex;
  totalPhases: 2 | 3;
  phaseThresholds: number[]; // e.g. [0.5] or [0.6, 0.25] or [0.65, 0.30]
  activeCastName: string | null;
  invulnerableReason: string | null;
  weakpointsRemaining: number;
  weakpointsTotal: number;
  isDying: boolean;
}

export interface BossIntroBannerState {
  bossId: BossId;
  actLabel: string;
  name: string;
  subtitle: string;
  accentHex: string;
  progress: number; // 0..1 over 2.2s
}

export interface ProtocolChoiceState {
  collectedLogsCount: number;
  missingLogMissionCodes: string[];
  ghostExitUnlocked: boolean;
  endingsUnlocked: EndingId[];
  ngPlusUnlocked: boolean;
}

export interface EndingCutsceneSnapshot {
  endingId: EndingId;
  title: string;
  subtitle: string;
  caption: string;
  accentHex: string;
  progress: number; // 0..1
  canSkip: boolean;
}

export interface EndingEpilogueSnapshot {
  endingId: EndingId;
  code: 'A' | 'B' | 'C';
  title: string;
  subtitle: string;
  accentHex: string;
  summaryParagraphs: string[];
  grantedItems: Array<{
    overlordId: OverlordItemId;
    name: string;
    slotLabel: string;
    perkSummary: string;
    newlyGranted: boolean;
  }>;
  stats: {
    level: number;
    powerScore: number;
    totalKills: number;
    sectorsCleared: number;
    logsCollected: number;
    endingsUnlocked: EndingId[];
    ngPlusNewlyUnlocked: boolean;
  };
}

export interface BossAudioHooks {
  onBossIntroRoar(bossId: BossId): void;
  onBossPhaseShift(bossId: BossId, phase: BossPhaseIndex): void;
  onBossTelegraph(kind: 'circle' | 'corridor' | 'laser' | 'ring'): void;
  onBossLaserSweep(active: boolean): void;
  onBossSlam(intensity: number): void;
  onBossStagger(bossId: BossId): void;
  onBossWeakpointBreak(): void;
  onBossDeathExplosion(finalBlast: boolean): void;
  onEndingCinematicCue(endingId: EndingId, stage: 'start' | 'climax' | 'resolve'): void;
}

export interface BossRuntimeContext {
  playerPos: THREE.Vector3;
  playerDashInvulnerable: boolean;
  playerVelocity: THREE.Vector3;
  arenaRadius: number;
  damagePlayer: (
    amount: number,
    sourceX: number,
    sourceZ: number,
    knockback: number,
    status?: 'burn' | 'cryo' | 'acid' | 'void',
  ) => void;
  applyPlayerPull: (pullX: number, pullZ: number) => void;
  triggerPerfectEvadeAtPlayer: () => void;
  spawnLinearProjectile: (
    type: 'crimson_bolt' | 'phase_dart' | 'voltaic_orb',
    sourceId: string,
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    speed: number,
    damage: number,
    parryable: boolean,
  ) => void;
  spawnAddEnemy: (req: EnemySpawnRequest) => string | null;
  spawnGroundHazard: (
    kind: 'burn' | 'cryo',
    x: number,
    z: number,
    radius: number,
    durationSec: number,
  ) => void;
  triggerComms: (scriptId: string) => void;
  onCameraShake: (trauma: number) => void;
  onHitStop: (sec: number) => void;
  onChromaticPulse: (strength: number) => void;
  emitCallout: (
    x: number,
    y: number,
    z: number,
    text: string,
    style: 'crit' | 'stagger' | 'weakpoint' | 'overlord' | 'deflect' | 'evade' | 'armored' | 'solar' | 'singularity',
    subText?: string,
  ) => void;
  checkSolidObstacleRay: (
    ox: number,
    oz: number,
    dx: number,
    dz: number,
    maxDist: number,
  ) => number;
  smashDestructiblesInRadius: (x: number, z: number, radius: number) => void;
  setArenaLightMood: (tintHex: number | null, bloomBoost: number) => void;
  getExtraDamageablesTarget?: () => Damageable[];
}
