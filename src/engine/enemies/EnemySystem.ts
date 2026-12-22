import * as THREE from 'three';
import type {
  Damageable,
  DamagePacket,
  DamageResult,
} from '../../types/combat';
import type {
  BossThreatSnapshot,
  EliteAffixId,
  EnemyArchetypeId,
  EnemyDeathEvent,
  EnemySpawnRequest,
  EnemyState,
  EnemyWorldBarProjection,
  PlayerHitFeedback,
  ThreatIndicator,
} from '../../types/enemies';
import type { AABB2D } from '../../types/game';
import { resolveCircleAABBs, shortestAngleDelta } from '../physics/CollisionMath';
import { resolveDamageCalculation } from '../combat/CombatMath';
import type { CombatVFX } from '../combat/CombatVFX';
import type { DestructionSystem } from '../combat/DestructionSystem';
import type { SectorController } from '../campaign/SectorBuilder';
import {
  computeScaledEnemyStats,
  ENEMY_REGISTRY,
  evaluateDirectionalHit,
} from './EnemyRegistry';
import { EnemyMeshFactory, type ProceduralEnemyRig } from './EnemyMeshFactory';
import { EliteAffixSystem, type EliteVisualAttachment } from './EliteAffixSystem';
import { SpatialHashGrid, type SpatialItem } from './SpatialHashGrid';
import { NavigationSystem, type FlowVector2D } from './NavigationSystem';
import type { EnemyProjectileSystem, MortarTargetInfo } from './EnemyProjectileSystem';
import type { EnemyAudioHooks } from './EnemyAudioHooks';

const MAX_ACTIVE_ENEMIES = 48;
const MAX_TETHER_BEAMS = 12;
const MAX_TELEGRAPH_VISUALS = 18;
const MAX_ATTACK_TOKENS = 4;

interface ActiveEnemy extends SpatialItem {
  id: string;
  archetypeId: EnemyArchetypeId;
  level: number;
  isElite: boolean;
  affixes: EliteAffixId[];
  customName?: string;
  customDesignation?: string;
  forceBossBar?: boolean;
  state: EnemyState;
  stateTimer: number;
  rig: ProceduralEnemyRig;
  eliteVis: EliteVisualAttachment;

  // Spatial & kinematics
  position: THREE.Vector3;
  vx: number;
  vz: number;
  yaw: number;
  x: number;
  z: number;
  radius: number;
  height: number;
  mass: number;
  moveSpeed: number;
  scale: number;

  // Vitality & shields
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  tetherBonusShield: number;
  tetheredByDroneId: string | null;
  tetheredAllyIds: string[];

  // Combat & AI timers
  attackDamage: number;
  attackCooldown: number;
  attackCooldownTimer: number;
  cloakCooldownTimer: number;
  specialMode: 'rush' | 'slam' | 'volley' | 'none';
  volleyRemaining: number;
  volleyShotTimer: number;
  chargeDirX: number;
  chargeDirZ: number;
  flankSign: -1 | 1;
  hasAttackToken: boolean;
  stridePhase: number;
  stepDustTimer: number;

  // Status effects & feedback
  hitFlashTimer: number;
  burnTimer: number;
  burnTickTimer: number;
  cryoTimer: number;
  shockTimer: number;
  stunTimer: number;
  isWet: boolean;
  isCloaked: boolean;
  counterWindowTimer: number;

  // Elite Affix timers
  voltaicTimer: number;
  voltaicWindup: number;
  phasingCooldown: number;
  explosiveCountdown: number;
  overclockSparkTimer: number;

  // Rewards & death state
  xpReward: number;
  creditReward: number;
  lootWeight: number;
  deathTimer: number;
  deathVelY: number;
  deathTriggered: boolean;
  damageable: Damageable;
}

interface DropTelegraphSlot {
  active: boolean;
  req: EnemySpawnRequest;
  x: number;
  z: number;
  age: number;
  duration: number;
  ringMesh: THREE.Mesh;
  beamMesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface AttackTelegraphVisual {
  active: boolean;
  ownerId: string;
  kind: 'ring' | 'triangle' | 'lane' | 'laser';
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
}

interface TetherBeamVisual {
  line: THREE.Line;
  pos: Float32Array;
  mat: THREE.LineBasicMaterial;
}

export interface EnemySystemCallbacks {
  onEnemyKilled: (event: EnemyDeathEvent) => void;
  onPlayerHit: (hit: PlayerHitFeedback) => void;
  onPerfectEvade: (x: number, y: number, z: number) => void;
  onCameraShake: (trauma: number) => void;
  onHitStop: (sec: number) => void;
  onDamageRecorded: (amount: number, nowMs: number) => void;
  onBossHealthUpdate?: (enemyId: string, hpRatio: number) => void;
}

const _flowVec: FlowVector2D = { x: 0, z: 0 };
const _projVec = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpOrigin = new THREE.Vector3();
const _tmpHit = new THREE.Vector3();
const _neighborBuf: ActiveEnemy[] = [];
const _mortarBuf: MortarTargetInfo[] = [];

export class EnemySystem {
  public readonly group = new THREE.Group();
  public readonly spatialGrid = new SpatialHashGrid<ActiveEnemy>(24, 4);

  private readonly factory: EnemyMeshFactory;
  private readonly eliteSystem = new EliteAffixSystem();
  private readonly enemies: ActiveEnemy[] = [];
  private readonly dropTelegraphs: DropTelegraphSlot[] = [];
  private readonly telegraphVisuals: AttackTelegraphVisual[] = [];
  private readonly tetherBeams: TetherBeamVisual[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private nextEnemySeq = 1;
  private activeAttackTokens = 0;
  private difficultyHpMult = 1.0;
  private difficultyDamageMult = 1.0;
  private playerCloaked = false;

  public setDifficultyMultipliers(hpMult: number, dmgMult: number): void {
    this.difficultyHpMult = Math.max(0.5, hpMult);
    this.difficultyDamageMult = Math.max(0.5, dmgMult);
  }

  public setPlayerCloaked(cloaked: boolean): void {
    this.playerCloaked = cloaked;
  }

  public isPlayerCloaked(): boolean {
    return this.playerCloaked;
  }

  // Shared geometries for telegraphs
  private readonly ringTeleGeo: THREE.RingGeometry;
  private readonly triTeleGeo: THREE.RingGeometry;
  private readonly laneTeleGeo: THREE.PlaneGeometry;
  private readonly beamDropGeo: THREE.CylinderGeometry;

  constructor(
    scene: THREE.Scene,
    mats: import('../materials/ProceduralPBR').MaterialLibrary,
    private readonly sector: SectorController,
    private readonly destruction: DestructionSystem,
    private readonly nav: NavigationSystem,
    private readonly projectiles: EnemyProjectileSystem,
    private readonly vfx: CombatVFX,
    private readonly audio: EnemyAudioHooks,
    private readonly callbacks: EnemySystemCallbacks,
  ) {
    scene.add(this.group);
    this.factory = new EnemyMeshFactory(mats);

    this.ringTeleGeo = this.track(new THREE.RingGeometry(0.74, 1.0, 28));
    this.triTeleGeo = this.track(new THREE.RingGeometry(0.62, 1.0, 3));
    this.laneTeleGeo = this.track(new THREE.PlaneGeometry(1.0, 1.0));
    this.beamDropGeo = this.track(new THREE.CylinderGeometry(0.18, 0.42, 14, 8, 1, true));

    // Pre-allocate 14 Drop-In Rift Spawn Telegraphs
    for (let i = 0; i < 14; i++) {
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xff2e4c,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      const ringMesh = new THREE.Mesh(this.ringTeleGeo, mat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.075;
      ringMesh.visible = false;

      const beamMesh = new THREE.Mesh(this.beamDropGeo, mat);
      beamMesh.position.y = 7.0;
      beamMesh.visible = false;

      this.group.add(ringMesh, beamMesh);
      this.dropTelegraphs.push({
        active: false,
        req: { archetypeId: 'SWARM_HUSK' },
        x: 0,
        z: 0,
        age: 0,
        duration: 0.85,
        ringMesh,
        beamMesh,
        mat,
      });
    }

    // Pre-allocate attack telegraph visual slots (rings, triangles, Brute rush lanes, Riot Mech lasers)
    for (let i = 0; i < MAX_TELEGRAPH_VISUALS; i++) {
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xff2e4c,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      const mesh = new THREE.Mesh(this.ringTeleGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.telegraphVisuals.push({
        active: false,
        ownerId: '',
        kind: 'ring',
        mesh,
        mat,
      });
    }

    // Pre-allocate 12 Shield Drone segmented cyan energy tether beams
    for (let i = 0; i < MAX_TETHER_BEAMS; i++) {
      const pos = new Float32Array(6 * 3); // 6 vertices for subtle segmented energy wave
      const geo = this.track(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = this.track(
        new THREE.LineBasicMaterial({
          color: 0x00d4ff,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.visible = false;
      this.group.add(line);
      this.tetherBeams.push({ line, pos, mat });
    }
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  public getActiveCount(): number {
    let n = 0;
    for (let i = 0; i < this.enemies.length; i++) {
      const st = this.enemies[i].state;
      if (st !== 'dead' && st !== 'dying') n++;
    }
    return n;
  }

  public getPendingDropCount(): number {
    let n = 0;
    for (let i = 0; i < this.dropTelegraphs.length; i++) {
      if (this.dropTelegraphs[i].active) n++;
    }
    return n;
  }

  public getDamageables(out: Damageable[]): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state !== 'dead' && e.state !== 'dying') {
        out.push(e.damageable);
      }
    }
  }

  public countEnemiesNearPoint(x: number, z: number, radius: number): number {
    let count = 0;
    const r2 = radius * radius;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state === 'dead' || e.state === 'dying') continue;
      const dx = e.x - x;
      const dz = e.z - z;
      if (dx * dx + dz * dz <= r2) {
        count++;
      }
    }
    return count;
  }

  /**
   * Queues a 0.85s Rift/Orbital Drop Telegraph (or immediate spawn if requested) along perimeter/target coordinates.
   */
  public queueSpawn(req: EnemySpawnRequest): boolean {
    return this.queueSpawnWithId(req) !== null;
  }

  /**
   * Campaign/Boss-aware spawn helper that returns the actual enemyId when spawned immediately,
   * or 'pending' when queued behind a drop telegraph, or null if the active cap is full.
   */
  public queueSpawnWithId(req: EnemySpawnRequest): string | null {
    if (this.enemies.length + this.getPendingDropCount() >= MAX_ACTIVE_ENEMIES) {
      return null;
    }

    const spawnPos = this.resolveSafeSpawnPoint(req.x, req.z);
    if (req.immediate) {
      const spawned = this.spawnImmediate({ ...req, x: spawnPos.x, z: spawnPos.z });
      return spawned.id;
    }

    for (let i = 0; i < this.dropTelegraphs.length; i++) {
      const slot = this.dropTelegraphs[i];
      if (!slot.active) {
        slot.active = true;
        slot.req = { ...req, x: spawnPos.x, z: spawnPos.z };
        slot.x = spawnPos.x;
        slot.z = spawnPos.z;
        slot.age = 0;
        slot.duration = 0.85;
        slot.mat.color.setHex(req.isElite ? 0xff7b00 : req.archetypeId === 'APEX_BRUTE' ? 0xff2e4c : 0xff2e4c);
        slot.ringMesh.position.set(spawnPos.x, 0.075, spawnPos.z);
        slot.ringMesh.scale.setScalar(req.archetypeId === 'APEX_BRUTE' ? 2.1 : 1.25);
        slot.ringMesh.visible = true;
        slot.beamMesh.position.set(spawnPos.x, 7.0, spawnPos.z);
        slot.beamMesh.visible = true;
        return 'pending';
      }
    }

    // Fallback if all 14 telegraphs busy: spawn immediately
    const spawned = this.spawnImmediate({ ...req, x: spawnPos.x, z: spawnPos.z });
    return spawned.id;
  }

  private resolveSafeSpawnPoint(reqX?: number, reqZ?: number): { x: number; z: number } {
    if (reqX !== undefined && reqZ !== undefined) {
      return {
        x: Math.max(-20.5, Math.min(20.5, reqX)),
        z: Math.max(-20.5, Math.min(20.5, reqZ)),
      };
    }

    // Perimeter deck gates / dark flanks away from center drop-pod
    const gates: Array<[number, number]> = [
      [-17.5, -16.5],
      [0, -18.5],
      [17.5, -16.5],
      [18.5, -2.5],
      [18.0, 12.5],
      [6.5, 18.0],
      [-7.5, 18.0],
      [-18.5, 12.5],
      [-18.5, -3.5],
    ];
    for (let attempt = 0; attempt < 6; attempt++) {
      const [gx, gz] = gates[Math.floor(Math.random() * gates.length)];
      const x = gx + (Math.random() - 0.5) * 3.4;
      const z = gz + (Math.random() - 0.5) * 3.4;
      if (!this.nav.isWorldBlocked(x, z)) {
        return { x, z };
      }
    }
    return { x: 0, z: -17.5 };
  }

  private spawnImmediate(req: EnemySpawnRequest): ActiveEnemy {
    const cfg = ENEMY_REGISTRY[req.archetypeId];
    const level = Math.max(1, req.level ?? 1);
    const isElite = Boolean(req.isElite);
    const affixes: EliteAffixId[] = isElite ? [...(req.affixes ?? [])] : [];
    const rawStats = computeScaledEnemyStats(req.archetypeId, level, isElite, affixes);
    const hpBoost = Math.max(0.5, req.hpMultiplier ?? 1.0);
    const scaleBoost = Math.max(0.75, req.scaleMultiplier ?? 1.0);
    const stats = {
      ...rawStats,
      scale: rawStats.scale * scaleBoost,
      maxHp: Math.round(rawStats.maxHp * this.difficultyHpMult * hpBoost),
      maxShield: Math.round(rawStats.maxShield * this.difficultyHpMult * hpBoost),
      attackDamage: Math.round(rawStats.attackDamage * this.difficultyDamageMult),
    };

    const rig = this.factory.createRig(req.archetypeId);
    const radius = cfg.collisionRadius * stats.scale;
    const height = cfg.height * stats.scale;
    const eliteVis = this.eliteSystem.createAttachment(radius, height);
    this.eliteSystem.configureAttachment(eliteVis, isElite, affixes, radius, height);
    rig.root.add(eliteVis.group);

    const spawnX = req.x ?? 0;
    const spawnZ = req.z ?? -16;
    rig.root.position.set(spawnX, 0, spawnZ);
    rig.bodyGroup.scale.setScalar(stats.scale);
    this.group.add(rig.root);

    const id = `enemy_${this.nextEnemySeq++}`;
    const pos = new THREE.Vector3(spawnX, 0, spawnZ);

    const enemy: ActiveEnemy = {
      id,
      archetypeId: req.archetypeId,
      level,
      isElite,
      affixes,
      customName: req.customName,
      customDesignation: req.customDesignation,
      forceBossBar: req.forceBossBar,
      state: 'spawning',
      stateTimer: 0.3,
      rig,
      eliteVis,
      position: pos,
      vx: 0,
      vz: 0,
      yaw: Math.atan2(-spawnX, -spawnZ),
      x: spawnX,
      z: spawnZ,
      radius,
      height,
      mass: cfg.mass * (isElite ? 1.25 : 1.0),
      moveSpeed: stats.moveSpeed,
      scale: stats.scale,
      hp: stats.maxHp,
      maxHp: stats.maxHp,
      shield: stats.maxShield,
      maxShield: stats.maxShield,
      tetherBonusShield: 0,
      tetheredByDroneId: null,
      tetheredAllyIds: [],
      attackDamage: stats.attackDamage,
      attackCooldown: stats.attackCooldown,
      attackCooldownTimer: 0.45 + Math.random() * 0.6,
      cloakCooldownTimer: 3.5 + Math.random() * 2.5,
      specialMode: 'none',
      volleyRemaining: 0,
      volleyShotTimer: 0,
      chargeDirX: 0,
      chargeDirZ: 1,
      flankSign: Math.random() < 0.5 ? -1 : 1,
      hasAttackToken: false,
      stridePhase: Math.random() * Math.PI * 2,
      stepDustTimer: 0,
      hitFlashTimer: 0,
      burnTimer: 0,
      burnTickTimer: 0,
      cryoTimer: 0,
      shockTimer: 0,
      stunTimer: 0,
      isWet: this.sector.isPositionWet(spawnX, spawnZ),
      isCloaked: false,
      counterWindowTimer: 0,
      voltaicTimer: 3.2 + Math.random() * 1.5,
      voltaicWindup: 0,
      phasingCooldown: 0,
      explosiveCountdown: 0,
      overclockSparkTimer: 0,
      xpReward: stats.xpReward,
      creditReward: stats.creditReward,
      lootWeight: stats.lootWeight,
      deathTimer: 0,
      deathVelY: 0,
      deathTriggered: false,
      damageable: null as unknown as Damageable,
    };

    enemy.damageable = {
      id,
      kind: 'enemy',
      position: enemy.position,
      radius: enemy.radius,
      height: enemy.height,
      hp: enemy.hp,
      maxHp: enemy.maxHp,
      shield: enemy.shield,
      maxShield: enemy.maxShield,
      isConductive: true,
      isWet: enemy.isWet,
      isAlive: () => enemy.state !== 'dead' && enemy.state !== 'dying',
      getCritCenter: (out) => {
        if (enemy.archetypeId === 'RIOT_MECH') {
          return out.set(
            enemy.x - Math.sin(enemy.yaw) * 0.6,
            1.8 * enemy.scale,
            enemy.z - Math.cos(enemy.yaw) * 0.6,
          );
        }
        if (enemy.archetypeId === 'ACID_SPITTER') {
          return out.set(
            enemy.x - Math.sin(enemy.yaw) * 0.2,
            1.28 * enemy.scale,
            enemy.z - Math.cos(enemy.yaw) * 0.2,
          );
        }
        return out.set(enemy.x, enemy.height * 0.78, enemy.z);
      },
      applyDamage: (packet) => this.applyDamageToEnemy(enemy, packet),
    };

    this.enemies.push(enemy);

    // Impact puddle ripple & spawn burst
    this.vfx.spawnPuddleRipple(spawnX, spawnZ, isElite ? 0xff7b00 : 0xff2e4c);
    this.vfx.spawnImpactSparks(spawnX, 0.35, spawnZ, 0, 1, 0, isElite ? 0xff7b00 : 0xff2e4c, 12);
    if (isElite || cfg.isBossTier) {
      this.audio.onEliteSpawn(req.archetypeId, spawnX, spawnZ);
    }

    return enemy;
  }

  private applyDamageToEnemy(enemy: ActiveEnemy, packet: DamagePacket): DamageResult {
    if (enemy.state === 'dead' || enemy.state === 'dying') {
      return {
        appliedDamage: 0,
        shieldDamage: 0,
        hpDamage: 0,
        killed: false,
        wasCrit: false,
        wasWetSynergy: false,
        wasCryoShatter: false,
        remainingHp: 0,
        remainingShield: 0,
      };
    }

    const cfg = ENEMY_REGISTRY[enemy.archetypeId];
    let amount = packet.amount;
    let isCrit = Boolean(packet.isCrit);
    let wasArmored = false;
    let weakpointTag: string | undefined;

    // 1. Directional Ballistic Shield & Rear Reactor Vent (RIOT_MECH)
    if (enemy.archetypeId === 'RIOT_MECH' && cfg.frontShieldArcRad && cfg.frontShieldMitigation) {
      const bypass =
        Boolean(packet.bypassFrontShield) ||
        packet.sourceWeapon === 'railgun' ||
        packet.damageType === 'arc' ||
        packet.damageType === 'explosive' ||
        (packet.chainDepth ?? 0) > 0;

      const dirEval = evaluateDirectionalHit(
        enemy.yaw,
        enemy.x,
        enemy.z,
        packet.origin.x,
        packet.origin.z,
        cfg.frontShieldArcRad,
        cfg.frontShieldMitigation,
        cfg.weakpointMultiplier,
        bypass,
      );

      if (dirEval.hitRearWeakpoint) {
        amount *= dirEval.damageMultiplier;
        isCrit = true;
        weakpointTag = 'REACTOR CRIT!';
      } else if (dirEval.hitFrontShield) {
        amount *= dirEval.damageMultiplier;
        isCrit = false;
        wasArmored = true;
        this.vfx.spawnImpactSparks(
          packet.hitPoint.x,
          packet.hitPoint.y,
          packet.hitPoint.z,
          -packet.direction.x,
          0.4,
          -packet.direction.z,
          0xe0f2fe,
          12,
        );
      }
    }

    // 2. Stalker Counter-Stagger during flicker / lunge recovery (1.5x)
    if (enemy.archetypeId === 'STALKER' && (enemy.isCloaked || enemy.counterWindowTimer > 0)) {
      amount *= cfg.weakpointMultiplier;
      isCrit = true;
      weakpointTag = 'COUNTER!';
      enemy.isCloaked = false;
      enemy.stunTimer = Math.max(enemy.stunTimer, 0.75);
    }

    // 3. Acid Spitter bulbous back-sac weakpoint (1.8x when hit high or from rear/flank)
    if (enemy.archetypeId === 'ACID_SPITTER') {
      const dx = packet.origin.x - enemy.x;
      const dz = packet.origin.z - enemy.z;
      const d = Math.max(0.01, Math.hypot(dx, dz));
      const dot = (dx * Math.sin(enemy.yaw) + dz * Math.cos(enemy.yaw)) / d;
      if (dot < 0.15 || packet.hitPoint.y >= 1.1 * enemy.scale) {
        amount *= cfg.weakpointMultiplier;
        isCrit = true;
        weakpointTag = 'SAC WEAKPOINT!';
      }
    }

    // 4. Apex Brute stunned exposed thermal vents (1.75x)
    if (enemy.archetypeId === 'APEX_BRUTE' && enemy.state === 'staggered') {
      amount *= cfg.weakpointMultiplier;
      isCrit = true;
      weakpointTag = 'EXPOSED VENTS!';
    }

    // 5. Cryo Carapace Elite weakness to Thermal / Plasma / Blade (+35% break)
    if (
      enemy.affixes.includes('CRYO_CARAPACE') &&
      (packet.damageType === 'thermal' ||
        packet.damageType === 'plasma' ||
        packet.sourceWeapon === 'plasma_blade')
    ) {
      amount *= 1.35;
    }

    // Baseline armor mitigation (bypassed by railgun/plasma/crit)
    if (!isCrit && !wasArmored && cfg.armorMitigation > 0 && packet.damageType === 'kinetic') {
      amount *= 1 - cfg.armorMitigation;
    }

    // Core damage resolution (handles Wet Arc x1.5, Cryo Shatter +35%, Overcharge +20%, Shield absorption)
    const calc = resolveDamageCalculation({
      baseDamage: amount,
      damageType: packet.damageType,
      isCrit,
      critMultiplier: packet.isCrit && !weakpointTag ? 1.55 : 1.0,
      isOvercharged: Boolean(packet.isOvercharged),
      targetIsWet: enemy.isWet,
      targetIsCryoFrozen: enemy.cryoTimer > 0,
      currentShield: enemy.shield,
      currentHp: enemy.hp,
    });

    const prevShield = enemy.shield;
    enemy.shield = calc.remainingShield;
    enemy.hp = calc.remainingHp;
    enemy.damageable.shield = enemy.shield;
    enemy.damageable.hp = enemy.hp;
    enemy.hitFlashTimer = 0.065;

    // Emit Shield Break callout
    if (prevShield > 0 && enemy.shield <= 0) {
      this.vfx.emitDamageNumber({
        worldX: enemy.x,
        worldY: enemy.height + 0.55,
        worldZ: enemy.z,
        text: 'SHIELD BREAK!',
        style: 'plasma',
        isBold: true,
      });
      this.vfx.spawnImpactSparks(enemy.x, enemy.height * 0.6, enemy.z, 0, 1, 0, 0x00e5ff, 14);
    }

    // Armored / Weakpoint callout
    if (wasArmored) {
      this.vfx.emitDamageNumber({
        worldX: packet.hitPoint.x,
        worldY: packet.hitPoint.y + 0.45,
        worldZ: packet.hitPoint.z,
        text: `${calc.totalDamage}`,
        subText: 'ARMORED',
        style: 'armored',
        isBold: false,
      });
    } else if (weakpointTag) {
      this.vfx.emitDamageNumber({
        worldX: packet.hitPoint.x,
        worldY: packet.hitPoint.y + 0.55,
        worldZ: packet.hitPoint.z,
        text: `${calc.totalDamage}`,
        subText: weakpointTag,
        style: 'crit',
        isBold: true,
      });
    }

    // Apply elemental durations
    if (packet.applyBurnDuration && packet.applyBurnDuration > 0) {
      enemy.burnTimer = Math.max(enemy.burnTimer, packet.applyBurnDuration);
    }
    if (packet.applyCryoDuration && packet.applyCryoDuration > 0) {
      enemy.cryoTimer = Math.max(enemy.cryoTimer, packet.applyCryoDuration);
      // Mini-freeze light archetypes
      if (enemy.archetypeId === 'SWARM_HUSK' || enemy.archetypeId === 'STALKER') {
        enemy.stunTimer = Math.max(enemy.stunTimer, 0.9);
      }
    }
    if (packet.applyShockDuration && packet.applyShockDuration > 0) {
      enemy.shockTimer = Math.max(enemy.shockTimer, packet.applyShockDuration);
    }

    // Physical knockback scaled inversely by mass!
    if (packet.knockback && packet.knockback > 0 && enemy.state !== 'charge') {
      const impulse = packet.knockback / Math.max(1, enemy.mass);
      enemy.vx += packet.direction.x * impulse;
      enemy.vz += packet.direction.z * impulse;
    }

    // Elite PHASING affix: blink sideways once below 55% HP!
    if (
      enemy.hp > 0 &&
      enemy.affixes.includes('PHASING') &&
      enemy.phasingCooldown <= 0 &&
      enemy.hp <= enemy.maxHp * 0.55
    ) {
      this.triggerPhasingBlink(enemy);
    }

    this.callbacks.onDamageRecorded(calc.totalDamage, performance.now());

    if ((enemy.forceBossBar || cfg.isBossTier) && this.callbacks.onBossHealthUpdate) {
      this.callbacks.onBossHealthUpdate(enemy.id, Math.max(0, enemy.hp / Math.max(1, enemy.maxHp)));
    }

    // Handle lethal damage
    if (calc.killed) {
      this.beginEnemyDeath(enemy, packet.direction);
    }

    return {
      appliedDamage: calc.totalDamage,
      shieldDamage: calc.shieldDamage,
      hpDamage: calc.hpDamage,
      killed: calc.killed,
      wasCrit: isCrit,
      wasWetSynergy: calc.wasWetSynergy,
      wasCryoShatter: calc.wasCryoShatter,
      wasArmored,
      remainingHp: enemy.hp,
      remainingShield: enemy.shield,
    };
  }

  private triggerPhasingBlink(enemy: ActiveEnemy): void {
    enemy.phasingCooldown = 9.0;
    const sideAngle = enemy.yaw + (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
    const blinkDist = 4.8;
    const targetX = Math.max(-20, Math.min(20, enemy.x + Math.sin(sideAngle) * blinkDist));
    const targetZ = Math.max(-20, Math.min(20, enemy.z + Math.cos(sideAngle) * blinkDist));

    this.vfx.spawnImpactSparks(enemy.x, 1.0, enemy.z, 0, 1, 0, 0x7dd3fc, 14);
    if (!this.nav.isWorldBlocked(targetX, targetZ)) {
      enemy.x = targetX;
      enemy.z = targetZ;
      enemy.position.set(targetX, 0, targetZ);
      enemy.rig.root.position.set(targetX, 0, targetZ);
    }
    this.vfx.spawnImpactSparks(enemy.x, 1.0, enemy.z, 0, 1, 0, 0x00e5ff, 14);
    this.vfx.emitDamageNumber({
      worldX: enemy.x,
      worldY: enemy.height + 0.5,
      worldZ: enemy.z,
      text: 'PHASE BLINK',
      style: 'arc',
      isBold: false,
    });
  }

  private beginEnemyDeath(enemy: ActiveEnemy, hitDir: THREE.Vector3): void {
    if (enemy.deathTriggered) return;
    enemy.deathTriggered = true;
    this.releaseAttackToken(enemy);

    // Clear telegraph visual owned by this enemy
    this.clearTelegraphFor(enemy.id);

    // Elite EXPLOSIVE_CORE: freeze briefly in 1.4s pulsing overheat countdown before detonating!
    if (enemy.affixes.includes('EXPLOSIVE_CORE')) {
      enemy.state = 'dying';
      enemy.explosiveCountdown = 1.4;
      enemy.deathTimer = 1.5;
      enemy.vx = 0;
      enemy.vz = 0;
      this.vfx.emitDamageNumber({
        worldX: enemy.x,
        worldY: enemy.height + 0.6,
        worldZ: enemy.z,
        text: 'CORE CRITICAL!',
        style: 'thermal',
        isBold: true,
      });
      this.audio.onTelegraph(enemy.archetypeId, enemy.x, enemy.z, 1.3);
    } else {
      enemy.state = 'dying';
      enemy.deathTimer = 0.36;
      const launch = enemy.archetypeId === 'SWARM_HUSK' ? 7.5 : 3.5;
      enemy.vx = hitDir.x * launch;
      enemy.vz = hitDir.z * launch;
      enemy.deathVelY = enemy.archetypeId === 'SWARM_HUSK' ? 4.2 : 1.5;
      this.triggerDeathBurstEffects(enemy);
    }

    // Shield Drone EMP Chain Overload: shatter tethered allies' shields + 1.2s stun!
    if (enemy.archetypeId === 'SHIELD_DRONE') {
      this.triggerShieldDroneOverload(enemy);
    }

    // Acid Spitter Sac Rupture: explosive corrosive splash damaging nearby enemies!
    if (enemy.archetypeId === 'ACID_SPITTER') {
      this.projectiles.spawnAcidPool(enemy.x, enemy.z, 2.6, 5.0);
      this.vfx.spawnShockwave(enemy.x, enemy.z, 3.6, 0x84cc16);
      this.spatialGrid.queryRadius(enemy.x, enemy.z, 3.8, _neighborBuf, enemy.id);
      for (let i = 0; i < _neighborBuf.length; i++) {
        const other = _neighborBuf[i];
        if (!other.damageable.isAlive()) continue;
        _tmpOrigin.set(enemy.x, 1.0, enemy.z);
        _tmpHit.set(other.x, 1.0, other.z);
        _tmpDir.set(other.x - enemy.x, 0, other.z - enemy.z).normalize();
        other.damageable.applyDamage({
          amount: 55,
          damageType: 'explosive',
          sourceWeapon: 'carbine',
          origin: _tmpOrigin,
          hitPoint: _tmpHit,
          direction: _tmpDir,
          bypassFrontShield: true,
        });
      }
    }

    // Emit typed Phase 4 RPG Death Event immediately
    this.callbacks.onEnemyKilled({
      enemyId: enemy.id,
      position: { x: enemy.x, y: 0.6, z: enemy.z },
      archetypeId: enemy.archetypeId,
      isElite: enemy.isElite,
      affixes: [...enemy.affixes],
      level: enemy.level,
      xpReward: enemy.xpReward,
      creditReward: enemy.creditReward,
      lootWeight: enemy.lootWeight,
    });
  }

  private triggerShieldDroneOverload(drone: ActiveEnemy): void {
    this.vfx.spawnShockwave(drone.x, drone.z, 6.5, 0x00d4ff);
    this.vfx.spawnImpactSparks(drone.x, 2.0, drone.z, 0, 1, 0, 0x00d4ff, 28);
    this.audio.onShieldOverload(drone.x, drone.z);
    this.callbacks.onHitStop(0.045);
    this.callbacks.onCameraShake(0.35);

    for (let i = 0; i < this.enemies.length; i++) {
      const ally = this.enemies[i];
      if (ally.tetheredByDroneId === drone.id && ally.damageable.isAlive()) {
        ally.tetheredByDroneId = null;
        ally.shield = 0;
        ally.tetherBonusShield = 0;
        ally.damageable.shield = 0;
        ally.stunTimer = Math.max(ally.stunTimer, 1.2);
        ally.state = 'staggered';
        ally.stateTimer = 1.2;
        this.vfx.spawnArcLightning(
          _tmpOrigin.set(drone.x, 2.0, drone.z),
          _tmpHit.set(ally.x, ally.height * 0.6, ally.z),
          0x00d4ff,
          0.32,
          0.22,
        );
        this.vfx.emitDamageNumber({
          worldX: ally.x,
          worldY: ally.height + 0.6,
          worldZ: ally.z,
          text: 'OVERLOADED!',
          style: 'arc_wet',
          isBold: true,
        });
      }
    }
    drone.tetheredAllyIds.length = 0;
  }

  private triggerDeathBurstEffects(enemy: ActiveEnemy): void {
    const accent =
      enemy.archetypeId === 'ACID_SPITTER'
        ? 0x84cc16
        : enemy.archetypeId === 'SHIELD_DRONE'
          ? 0x00d4ff
          : enemy.archetypeId === 'APEX_BRUTE'
            ? 0xff7b00
            : 0xff2e4c;

    this.vfx.spawnImpactSparks(enemy.x, enemy.height * 0.55, enemy.z, 0, 1, 0, accent, enemy.isElite ? 26 : 16);
    this.vfx.spawnDebrisBurst(
      enemy.x,
      enemy.height * 0.45,
      enemy.z,
      enemy.archetypeId === 'APEX_BRUTE' ? 18 : 8,
      0x262c38,
      5.5,
    );
    this.vfx.spawnIchorSplat(enemy.x, enemy.z, enemy.radius * 1.45);
    if (enemy.isElite || enemy.archetypeId === 'APEX_BRUTE') {
      this.vfx.spawnScorchDecal(enemy.x, enemy.z, enemy.radius * 1.6);
      this.vfx.spawnShockwave(enemy.x, enemy.z, 4.2, accent);
      this.callbacks.onHitStop(0.055);
      this.callbacks.onCameraShake(0.45);
    }
    this.audio.onEnemyDeath(enemy.archetypeId, enemy.x, enemy.z, enemy.isElite);
  }

  private detonateExplosiveCore(enemy: ActiveEnemy, playerX: number, playerZ: number, playerInvulnerable: boolean): void {
    const blastR = 5.2;
    this.vfx.spawnExplosion(enemy.x, 1.0, enemy.z, blastR, 0xff5500);
    this.vfx.spawnScorchDecal(enemy.x, enemy.z, 2.8);
    this.callbacks.onCameraShake(0.55);
    this.callbacks.onHitStop(0.05);
    this.audio.onBruteSlam(enemy.x, enemy.z);

    // Damage nearby ENEMIES too (tactical chain bombing!)
    this.spatialGrid.queryRadius(enemy.x, enemy.z, blastR, _neighborBuf, enemy.id);
    for (let i = 0; i < _neighborBuf.length; i++) {
      const other = _neighborBuf[i];
      if (!other.damageable.isAlive()) continue;
      _tmpOrigin.set(enemy.x, 1.0, enemy.z);
      _tmpHit.set(other.x, 1.0, other.z);
      _tmpDir.set(other.x - enemy.x, 0, other.z - enemy.z).normalize();
      const res = other.damageable.applyDamage({
        amount: 145,
        damageType: 'explosive',
        sourceWeapon: 'carbine',
        origin: _tmpOrigin,
        hitPoint: _tmpHit,
        direction: _tmpDir,
        knockback: 11,
        bypassFrontShield: true,
      });
      this.vfx.emitDamageNumber({
        worldX: other.x,
        worldY: other.height + 0.5,
        worldZ: other.z,
        text: `${res.appliedDamage}`,
        subText: 'CORE BLAST!',
        style: 'explosive',
        isBold: true,
      });
    }

    // Check player blast radius
    const dp = Math.hypot(playerX - enemy.x, playerZ - enemy.z);
    if (dp <= blastR) {
      if (playerInvulnerable) {
        this.callbacks.onPerfectEvade(playerX, 1.4, playerZ);
      } else {
        this.callbacks.onPlayerHit({
          amount: 28,
          sourceX: enemy.x,
          sourceZ: enemy.z,
          knockback: 10,
        });
      }
    }
  }

  public applySingularityPull(sx: number, sz: number, radius: number, strength: number, dt: number): void {
    this.spatialGrid.queryRadius(sx, sz, radius, _neighborBuf);
    for (let i = 0; i < _neighborBuf.length; i++) {
      const e = _neighborBuf[i];
      if (e.state === 'dead' || e.state === 'dying') continue;
      const dx = sx - e.x;
      const dz = sz - e.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.25 || dist > radius) continue;

      const pullResist = e.archetypeId === 'APEX_BRUTE' ? 0.22 : 1 / Math.max(0.8, e.mass * 0.72);
      const pullForce = strength * (1 - dist / radius) * pullResist;
      const nx = dx / dist;
      const nz = dz / dist;
      // Tangential swirl spins Riot Mechs around exposing rear vents!
      e.vx += (nx * pullForce - nz * pullForce * 0.32) * dt;
      e.vz += (nz * pullForce + nx * pullForce * 0.32) * dt;
      if (e.archetypeId === 'RIOT_MECH') {
        e.yaw += dt * 3.8;
      }
    }
  }

  /**
   * Returns movement speed multiplier (0.7 when inside a Cryo Carapace Elite's 4m chill aura).
   */
  public getPlayerChillMultiplier(playerX: number, playerZ: number): number {
    this.spatialGrid.queryRadius(playerX, playerZ, 4.2, _neighborBuf);
    for (let i = 0; i < _neighborBuf.length; i++) {
      const e = _neighborBuf[i];
      if (e.damageable.isAlive() && e.affixes.includes('CRYO_CARAPACE')) {
        const d = Math.hypot(e.x - playerX, e.z - playerZ);
        if (d <= 4.0) return 0.7;
      }
    }
    return 1.0;
  }

  public getTopThreatSnapshot(): BossThreatSnapshot | null {
    let best: ActiveEnemy | null = null;
    let bestScore = -1;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.damageable.isAlive()) continue;
      const cfg = ENEMY_REGISTRY[e.archetypeId];
      if (!cfg.isBossTier && !e.isElite && !e.forceBossBar) continue;
      const score = (e.forceBossBar ? 5000 : 0) + (cfg.isBossTier ? 1000 : 0) + (e.isElite ? 200 : 0) + e.hp;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }

    if (!best) return null;
    const cfg = ENEMY_REGISTRY[best.archetypeId];
    return {
      enemyId: best.id,
      name: best.customName ?? cfg.displayName,
      designation: best.customDesignation ?? cfg.designation,
      archetypeId: best.archetypeId,
      isBoss: Boolean(best.forceBossBar || cfg.isBossTier),
      isElite: best.isElite,
      level: best.level,
      affixes: [...best.affixes],
      hp: Math.ceil(best.hp),
      maxHp: best.maxHp,
      shield: Math.ceil(best.shield),
      maxShield: best.maxShield,
    };
  }

  /**
   * Projects damaged/elite enemy overhead mini HP/Shield bars AND off-screen Threat Chevrons
   * without triggering React reconciliation inside the 60 FPS loop!
   */
  public collectOverlayProjections(
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    playerX: number,
    playerZ: number,
    outBars: EnemyWorldBarProjection[],
    outIndicators: ThreatIndicator[],
  ): void {
    outBars.length = 0;
    outIndicators.length = 0;

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.damageable.isAlive() || e.isCloaked) continue;

      _projVec.set(e.x, e.height + 0.45, e.z).project(camera);
      const inFront = _projVec.z >= -1 && _projVec.z <= 1;
      const onScreen = inFront && Math.abs(_projVec.x) <= 0.96 && Math.abs(_projVec.y) <= 0.94;

      if (onScreen) {
        const damaged = e.hp < e.maxHp || e.shield < e.maxShield || e.isElite || e.archetypeId === 'APEX_BRUTE' || e.tetheredByDroneId !== null;
        if (damaged) {
          outBars.push({
            id: e.id,
            screenX: (_projVec.x * 0.5 + 0.5) * width,
            screenY: (-_projVec.y * 0.5 + 0.5) * height,
            hpFrac: Math.max(0, Math.min(1, e.hp / Math.max(1, e.maxHp))),
            shieldFrac: e.maxShield > 0 ? Math.max(0, Math.min(1, e.shield / e.maxShield)) : 0,
            hasShield: e.maxShield > 0 && e.shield > 0,
            isElite: e.isElite,
            isBoss: e.archetypeId === 'APEX_BRUTE',
            isStunned: e.stunTimer > 0 || e.state === 'staggered',
            isWet: e.isWet,
            isBurning: e.burnTimer > 0,
            isCryo: e.cryoTimer > 0,
            isTethered: e.tetheredByDroneId !== null,
          });
        }
      } else {
        // Off-screen edge chevron indicator
        let nx = _projVec.x;
        let ny = -_projVec.y; // screen Y down
        if (!inFront) {
          nx = -nx;
          ny = -ny;
        }
        const len = Math.max(0.001, Math.hypot(nx, ny));
        nx /= len;
        ny /= len;
        const margin = 0.44;
        const scale = margin / Math.max(Math.abs(nx), Math.abs(ny), 0.001);
        outIndicators.push({
          id: e.id,
          edgeX: 0.5 + nx * scale,
          edgeY: 0.5 + ny * scale,
          angleRad: Math.atan2(ny, nx),
          isBoss: e.archetypeId === 'APEX_BRUTE',
          isElite: e.isElite,
          isMortar: false,
          distance: Math.hypot(e.x - playerX, e.z - playerZ),
        });
      }
    }

    // Add off-screen incoming mortar warnings
    this.projectiles.getActiveMortarTargets(_mortarBuf);
    for (let i = 0; i < _mortarBuf.length; i++) {
      const m = _mortarBuf[i];
      _projVec.set(m.x, 0.2, m.z).project(camera);
      const onScreen = _projVec.z >= -1 && _projVec.z <= 1 && Math.abs(_projVec.x) <= 0.94 && Math.abs(_projVec.y) <= 0.92;
      if (!onScreen) {
        let nx = _projVec.x;
        let ny = -_projVec.y;
        if (_projVec.z > 1) {
          nx = -nx;
          ny = -ny;
        }
        const len = Math.max(0.001, Math.hypot(nx, ny));
        nx /= len;
        ny /= len;
        const scale = 0.44 / Math.max(Math.abs(nx), Math.abs(ny), 0.001);
        outIndicators.push({
          id: m.id,
          edgeX: 0.5 + nx * scale,
          edgeY: 0.5 + ny * scale,
          angleRad: Math.atan2(ny, nx),
          isBoss: false,
          isElite: false,
          isMortar: true,
          distance: Math.hypot(m.x - playerX, m.z - playerZ),
        });
      }
    }
  }

  private tryAcquireAttackToken(enemy: ActiveEnemy): boolean {
    if (enemy.hasAttackToken) return true;
    if (enemy.archetypeId === 'APEX_BRUTE' || enemy.isElite) {
      enemy.hasAttackToken = true;
      this.activeAttackTokens++;
      return true;
    }
    if (this.activeAttackTokens < MAX_ATTACK_TOKENS) {
      enemy.hasAttackToken = true;
      this.activeAttackTokens++;
      return true;
    }
    return false;
  }

  private releaseAttackToken(enemy: ActiveEnemy): void {
    if (enemy.hasAttackToken) {
      enemy.hasAttackToken = false;
      this.activeAttackTokens = Math.max(0, this.activeAttackTokens - 1);
    }
  }

  private getOrAllocTelegraph(ownerId: string, kind: AttackTelegraphVisual['kind']): AttackTelegraphVisual | null {
    for (let i = 0; i < this.telegraphVisuals.length; i++) {
      if (this.telegraphVisuals[i].active && this.telegraphVisuals[i].ownerId === ownerId) {
        return this.telegraphVisuals[i];
      }
    }
    for (let i = 0; i < this.telegraphVisuals.length; i++) {
      if (!this.telegraphVisuals[i].active) {
        const tv = this.telegraphVisuals[i];
        tv.active = true;
        tv.ownerId = ownerId;
        tv.kind = kind;
        tv.mesh.geometry =
          kind === 'triangle'
            ? this.triTeleGeo
            : kind === 'lane' || kind === 'laser'
              ? this.laneTeleGeo
              : this.ringTeleGeo;
        tv.mesh.visible = true;
        return tv;
      }
    }
    return null;
  }

  private clearTelegraphFor(ownerId: string): void {
    for (let i = 0; i < this.telegraphVisuals.length; i++) {
      if (this.telegraphVisuals[i].active && this.telegraphVisuals[i].ownerId === ownerId) {
        this.telegraphVisuals[i].active = false;
        this.telegraphVisuals[i].ownerId = '';
        this.telegraphVisuals[i].mesh.visible = false;
      }
    }
  }

  public clearAll(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      this.group.remove(this.enemies[i].rig.root);
    }
    this.enemies.length = 0;
    this.activeAttackTokens = 0;
    this.spatialGrid.clear();

    for (let i = 0; i < this.dropTelegraphs.length; i++) {
      this.dropTelegraphs[i].active = false;
      this.dropTelegraphs[i].ringMesh.visible = false;
      this.dropTelegraphs[i].beamMesh.visible = false;
    }
    for (let i = 0; i < this.telegraphVisuals.length; i++) {
      this.telegraphVisuals[i].active = false;
      this.telegraphVisuals[i].ownerId = '';
      this.telegraphVisuals[i].mesh.visible = false;
    }
    for (let i = 0; i < this.tetherBeams.length; i++) {
      this.tetherBeams[i].line.visible = false;
    }
  }

  public update(
    dt: number,
    elapsedTime: number,
    cameraQuat: THREE.Quaternion,
    playerX: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    playerRadius: number,
    playerInvulnerable: boolean,
    colliders: readonly AABB2D[],
    aiPaused: boolean,
  ): void {
    // 1. Update Drop-In Rift Spawn Telegraphs
    for (let i = 0; i < this.dropTelegraphs.length; i++) {
      const slot = this.dropTelegraphs[i];
      if (!slot.active) continue;
      if (!aiPaused) {
        slot.age += dt;
      }
      const t = Math.min(1, slot.age / slot.duration);
      slot.mat.opacity = 0.25 + Math.sin(t * Math.PI) * 0.72;
      slot.ringMesh.rotation.z = elapsedTime * 3.2;
      const baseScale = slot.req.archetypeId === 'APEX_BRUTE' ? 2.1 : 1.25;
      slot.ringMesh.scale.setScalar(baseScale * (1.35 - t * 0.45));
      slot.beamMesh.scale.set(1.2 - t * 0.7, 1, 1.2 - t * 0.7);

      if (slot.age >= slot.duration) {
        slot.active = false;
        slot.ringMesh.visible = false;
        slot.beamMesh.visible = false;
        this.spawnImmediate(slot.req);
      }
    }

    // 2. Rebuild O(1) 2D Spatial Hash Grid once per tick
    this.spatialGrid.clear();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.state !== 'dead') {
        e.x = e.position.x;
        e.z = e.position.z;
        this.spatialGrid.insert(e);
      }
    }

    // Reset Shield Drone tether visuals before re-evaluating active beams
    let usedTethers = 0;
    for (let i = 0; i < this.tetherBeams.length; i++) {
      this.tetherBeams[i].line.visible = false;
    }

    // 3. Simulate every active enemy
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      // Handle dying animation / Explosive Core countdown
      if (e.state === 'dying') {
        if (e.explosiveCountdown > 0) {
          e.explosiveCountdown -= dt;
          const prog = 1 - Math.max(0, e.explosiveCountdown) / 1.4;
          e.rig.bodyGroup.position.x = (Math.random() - 0.5) * 0.14;
          e.rig.bodyGroup.position.z = (Math.random() - 0.5) * 0.14;
          this.factory.applyMaterialState(e.rig, Math.floor(elapsedTime * 18) % 2 === 0 ? 'flash' : 'normal');
          this.eliteSystem.updateVisuals(e.eliteVis, elapsedTime, cameraQuat, e.affixes, 0, prog);

          if (e.explosiveCountdown <= 0) {
            this.detonateExplosiveCore(e, playerX, playerZ, playerInvulnerable);
            e.state = 'dead';
            this.group.remove(e.rig.root);
            this.enemies.splice(i, 1);
          }
          continue;
        }

        e.deathTimer -= dt;
        e.position.x += e.vx * dt;
        e.position.z += e.vz * dt;
        e.deathVelY -= 16 * dt;
        e.rig.bodyGroup.position.y = Math.max(0, e.rig.bodyGroup.position.y + e.deathVelY * dt);
        e.rig.bodyGroup.rotation.x += dt * 4.5;
        e.rig.bodyGroup.scale.setScalar(Math.max(0.05, e.scale * (e.deathTimer / 0.36)));
        e.rig.root.position.set(e.position.x, 0, e.position.z);

        if (e.deathTimer <= 0) {
          e.state = 'dead';
          this.group.remove(e.rig.root);
          this.enemies.splice(i, 1);
        }
        continue;
      }

      // Status effect decay & visual state
      e.isWet = !ENEMY_REGISTRY[e.archetypeId].isFlying && this.sector.isPositionWet(e.x, e.z);
      e.damageable.isWet = e.isWet;
      e.rig.wetFeetRing.visible = e.isWet && !e.isCloaked;
      e.rig.aegisHaloMesh.visible = e.shield > 0 && !e.isCloaked;
      if (e.rig.aegisHaloMesh.visible) {
        e.rig.aegisHaloMesh.rotation.y = elapsedTime * 1.4;
      }

      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      if (e.cryoTimer > 0) e.cryoTimer = Math.max(0, e.cryoTimer - dt);
      if (e.shockTimer > 0) e.shockTimer = Math.max(0, e.shockTimer - dt);
      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
      if (e.counterWindowTimer > 0) e.counterWindowTimer = Math.max(0, e.counterWindowTimer - dt);
      if (e.phasingCooldown > 0) e.phasingCooldown = Math.max(0, e.phasingCooldown - dt);

      // Burn DoT ticks
      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnTickTimer -= dt;
        if (e.burnTickTimer <= 0) {
          e.burnTickTimer = 0.45;
          this.vfx.spawnImpactSparks(e.x, e.height * 0.65, e.z, 0, 1, 0, 0xff6a00, 4);
          _tmpOrigin.set(e.x, 1, e.z);
          _tmpHit.set(e.x, e.height * 0.6, e.z);
          _tmpDir.set(0, 1, 0);
          e.damageable.applyDamage({
            amount: 11,
            damageType: 'thermal',
            sourceWeapon: 'shotgun',
            origin: _tmpOrigin,
            hitPoint: _tmpHit,
            direction: _tmpDir,
            bypassFrontShield: true,
          });
          if (!e.damageable.isAlive()) continue;
        }
      }

      // Apply pooled material state override (zero cloning!)
      if (e.hitFlashTimer > 0) {
        this.factory.applyMaterialState(e.rig, 'flash');
      } else if (e.isCloaked) {
        this.factory.applyMaterialState(e.rig, 'cloak');
      } else if (e.cryoTimer > 0) {
        this.factory.applyMaterialState(e.rig, 'cryo');
      } else {
        this.factory.applyMaterialState(e.rig, 'normal');
      }

      // Pause AI movement/attacks when Lab AI PAUSE is active (still animate hit flash & idle!)
      if (aiPaused) {
        this.animateRig(e, dt, elapsedTime, 0);
        this.eliteSystem.updateVisuals(e.eliteVis, elapsedTime, cameraQuat, e.affixes, 0, 0);
        continue;
      }

      // Elite VOLTAIC & OVERCLOCKED runtime loops
      let voltaicProg = 0;
      if (e.isElite && e.affixes.includes('OVERCLOCKED')) {
        e.overclockSparkTimer -= dt;
        if (e.overclockSparkTimer <= 0 && Math.hypot(e.vx, e.vz) > 1.5) {
          e.overclockSparkTimer = 0.14;
          this.vfx.spawnImpactSparks(e.x, 0.45, e.z, -e.vx * 0.1, 0.4, -e.vz * 0.1, 0xff7b00, 2);
        }
      }
      if (e.isElite && e.affixes.includes('VOLTAIC') && e.state !== 'spawning') {
        if (e.voltaicWindup > 0) {
          e.voltaicWindup -= dt;
          voltaicProg = 1 - Math.max(0, e.voltaicWindup) / 0.6;
          if (e.voltaicWindup <= 0) {
            this.fireVoltaicDischarge(e, playerX, playerZ, playerInvulnerable);
            e.voltaicTimer = 4.5;
          }
        } else {
          e.voltaicTimer -= dt;
          if (e.voltaicTimer <= 0) {
            e.voltaicWindup = 0.6;
            this.audio.onTelegraph(e.archetypeId, e.x, e.z, 0.9);
          }
        }
      }

      this.eliteSystem.updateVisuals(e.eliteVis, elapsedTime, cameraQuat, e.affixes, voltaicProg, 0);

      // Step AI state machine
      this.stepEnemyAI(
        e,
        dt,
        elapsedTime,
        playerX,
        playerZ,
        playerVx,
        playerVz,
        playerRadius,
        playerInvulnerable,
        colliders,
      );

      // Update Shield Drone cyan tether beams (up to 2 allies within 10m!)
      if (e.archetypeId === 'SHIELD_DRONE' && e.state !== 'spawning' && e.stunTimer <= 0) {
        usedTethers = this.updateShieldDroneTethers(e, dt, elapsedTime, usedTethers);
      }

      // Sync Transform & procedural animation
      e.rig.root.position.set(e.position.x, 0, e.position.z);
      e.rig.root.rotation.y = e.yaw;
      e.x = e.position.x;
      e.z = e.position.z;

      const moveMag = Math.hypot(e.vx, e.vz);
      this.animateRig(e, dt, elapsedTime, moveMag);
    }
  }

  private fireVoltaicDischarge(
    e: ActiveEnemy,
    playerX: number,
    playerZ: number,
    playerInvulnerable: boolean,
  ): void {
    this.vfx.spawnShockwave(e.x, e.z, 4.4, 0x00d4ff);
    this.vfx.spawnImpactSparks(e.x, 1.1, e.z, 0, 1, 0, 0x00d4ff, 14);
    const dx = playerX - e.x;
    const dz = playerZ - e.z;
    const dist = Math.hypot(dx, dz);

    // Launch a parryable voltaic orb toward Kael-04
    if (dist > 0.2) {
      this.projectiles.spawnLinearProjectile(
        'voltaic_orb',
        e.id,
        e.x,
        1.15,
        e.z,
        dx / dist,
        dz / dist,
        13.5,
        15,
      );
    }

    // Immediate close-range arc shock (amplified 1.5x if player stands in a wet puddle!)
    const playerWet = this.sector.isPositionWet(playerX, playerZ);
    const shockR = playerWet ? 5.6 : 4.2;
    if (dist <= shockR) {
      this.vfx.spawnArcLightning(
        _tmpOrigin.set(e.x, 1.1, e.z),
        _tmpHit.set(playerX, 1.1, playerZ),
        playerWet ? 0x38f2ff : 0x7defff,
        playerWet ? 0.36 : 0.24,
        0.2,
      );
      if (playerInvulnerable) {
        this.callbacks.onPerfectEvade(playerX, 1.4, playerZ);
      } else {
        this.callbacks.onPlayerHit({
          amount: playerWet ? 21 : 14,
          sourceX: e.x,
          sourceZ: e.z,
          isShock: true,
        });
      }
    }
  }

  private updateShieldDroneTethers(
    drone: ActiveEnemy,
    dt: number,
    elapsedTime: number,
    usedBeams: number,
  ): number {
    this.spatialGrid.queryRadius(drone.x, drone.z, 10.2, _neighborBuf, drone.id);

    // Prioritize Apex Brute -> Riot Mech -> Elites -> highest threat allies
    const candidates: ActiveEnemy[] = [];
    for (let i = 0; i < _neighborBuf.length; i++) {
      const a = _neighborBuf[i];
      if (!a.damageable.isAlive() || a.archetypeId === 'SHIELD_DRONE') continue;
      if (a.tetheredByDroneId !== null && a.tetheredByDroneId !== drone.id) continue;
      candidates.push(a);
    }
    candidates.sort((a, b) => {
      const sa = ENEMY_REGISTRY[a.archetypeId].threatCost + (a.isElite ? 4 : 0);
      const sb = ENEMY_REGISTRY[b.archetypeId].threatCost + (b.isElite ? 4 : 0);
      return sb - sa;
    });

    // Clear old ownership if ally moved out of 10.5m
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (a.tetheredByDroneId === drone.id) {
        const d = Math.hypot(a.x - drone.x, a.z - drone.z);
        if (d > 10.8 || !a.damageable.isAlive()) {
          a.tetheredByDroneId = null;
        }
      }
    }

    drone.tetheredAllyIds.length = 0;
    const maxLinks = Math.min(2, candidates.length);
    for (let k = 0; k < maxLinks; k++) {
      const ally = candidates[k];
      ally.tetheredByDroneId = drone.id;
      drone.tetheredAllyIds.push(ally.id);

      // Grant & regenerate Aegis Shield (+40% of ally maxHp pool)
      const bonusCap = Math.round(ally.maxHp * 0.4);
      const targetMaxShield = Math.max(ally.maxShield, bonusCap);
      if (ally.maxShield < targetMaxShield) {
        ally.maxShield = targetMaxShield;
        ally.damageable.maxShield = targetMaxShield;
      }
      ally.shield = Math.min(ally.maxShield, ally.shield + 28 * dt);
      ally.damageable.shield = ally.shield;

      // Render segmented cyan energy tether beam
      if (usedBeams < this.tetherBeams.length) {
        const beam = this.tetherBeams[usedBeams++];
        beam.line.visible = true;
        const ax = drone.x;
        const ay = 2.15;
        const az = drone.z;
        const bx = ally.x;
        const by = ally.height * 0.62;
        const bz = ally.z;
        for (let s = 0; s < 6; s++) {
          const t = s / 5;
          const wave = s === 0 || s === 5 ? 0 : Math.sin(elapsedTime * 14 + s * 1.6 + k) * 0.14;
          beam.pos[s * 3] = ax + (bx - ax) * t + wave;
          beam.pos[s * 3 + 1] = ay + (by - ay) * t + Math.sin(t * Math.PI) * 0.25;
          beam.pos[s * 3 + 2] = az + (bz - az) * t - wave;
        }
        (beam.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    }

    return usedBeams;
  }

  private stepEnemyAI(
    e: ActiveEnemy,
    dt: number,
    elapsedTime: number,
    playerX: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    playerRadius: number,
    playerInvulnerable: boolean,
    colliders: readonly AABB2D[],
  ): void {
    const cfg = ENEMY_REGISTRY[e.archetypeId];
    const slowMult = e.cryoTimer > 0 ? 0.45 : e.shockTimer > 0 ? 0.65 : 1.0;
    const speed = e.moveSpeed * slowMult;

    if (e.attackCooldownTimer > 0) e.attackCooldownTimer -= dt;
    if (e.cloakCooldownTimer > 0) e.cloakCooldownTimer -= dt;

    // 0. Spawning grace animation (0.3s)
    if (e.state === 'spawning') {
      e.stateTimer -= dt;
      const t = 1 - Math.max(0, e.stateTimer) / 0.3;
      e.rig.bodyGroup.scale.setScalar(e.scale * (0.25 + 0.75 * t));
      if (e.stateTimer <= 0) {
        e.rig.bodyGroup.scale.setScalar(e.scale);
        e.state = cfg.isFlying ? 'support' : e.archetypeId === 'ACID_SPITTER' ? 'kite' : 'chase';
      }
      return;
    }

    // 1. Staggered / Stunned recovery
    if (e.stunTimer > 0 || e.state === 'staggered') {
      e.stateTimer -= dt;
      e.vx *= Math.exp(-8 * dt);
      e.vz *= Math.exp(-8 * dt);
      this.integrateEnemyPosition(e, dt, colliders, cfg.isFlying);
      if (e.stunTimer <= 0 && e.stateTimer <= 0) {
        e.state = 'chase';
      }
      return;
    }

    const dxP = playerX - e.x;
    const dzP = playerZ - e.z;
    const distToPlayer = Math.hypot(dxP, dzP);
    const dirToPlayerX = distToPlayer > 0.01 ? dxP / distToPlayer : 0;
    const dirToPlayerZ = distToPlayer > 0.01 ? dzP / distToPlayer : 1;
    const desiredYawToPlayer = Math.atan2(dirToPlayerX, dirToPlayerZ);

    // 2. Active Attack / Telegraph / Charge states
    if (e.state === 'cloak_reposition') {
      e.stateTimer -= dt;
      e.isCloaked = true;
      // Sprint invisibly to a flanking angle 4.8m beside/behind Kael-04
      const flankAngle = desiredYawToPlayer + Math.PI + e.flankSign * 0.95;
      const goalX = Math.max(-20.5, Math.min(20.5, playerX + Math.sin(flankAngle) * 4.8));
      const goalZ = Math.max(-20.5, Math.min(20.5, playerZ + Math.cos(flankAngle) * 4.8));
      const tx = goalX - e.x;
      const tz = goalZ - e.z;
      const td = Math.hypot(tx, tz);
      if (td > 0.4) {
        e.vx = (tx / td) * speed * 1.75;
        e.vz = (tz / td) * speed * 1.75;
        e.yaw = Math.atan2(tx, tz);
      }
      this.integrateEnemyPosition(e, dt, colliders, false);

      if (e.stateTimer <= 0 || td < 1.1) {
        e.isCloaked = false;
        e.state = 'telegraph';
        e.stateTimer = cfg.windupDuration; // 480ms triangular arrival warning ring!
        e.counterWindowTimer = 0.7;
        e.yaw = desiredYawToPlayer;
        e.chargeDirX = dirToPlayerX;
        e.chargeDirZ = dirToPlayerZ;
        this.audio.onTelegraph('STALKER', e.x, e.z, 1.0);
      }
      return;
    }

    if (e.state === 'telegraph') {
      e.stateTimer -= dt;
      e.vx *= Math.exp(-10 * dt);
      e.vz *= Math.exp(-10 * dt);
      this.integrateEnemyPosition(e, dt, colliders, cfg.isFlying);

      // Track player slightly during early windup (except Brute rush lane locks direction!)
      if (e.archetypeId !== 'APEX_BRUTE' || e.specialMode !== 'rush') {
        const yawDelta = shortestAngleDelta(e.yaw, desiredYawToPlayer);
        e.yaw += yawDelta * Math.min(1, dt * cfg.turnSpeed * 0.7);
      }

      this.updateAttackTelegraphVisual(e, elapsedTime, playerX, playerZ);

      if (e.stateTimer <= 0) {
        this.clearTelegraphFor(e.id);
        this.executeTelegraphedAttack(
          e,
          playerX,
          playerZ,
          playerVx,
          playerVz,
          playerRadius,
          playerInvulnerable,
        );
      }
      return;
    }

    if (e.state === 'charge') {
      // APEX_BRUTE Bull Rush OR Stalker / Husk lunge!
      e.stateTimer -= dt;
      const rushSpeed = e.archetypeId === 'APEX_BRUTE' ? 16.5 : 15.0;
      e.vx = e.chargeDirX * rushSpeed;
      e.vz = e.chargeDirZ * rushSpeed;

      // APEX_BRUTE smashes straight through destructible concrete cover into flying rubble!
      if (e.archetypeId === 'APEX_BRUTE') {
        this.smashDestructibleCoverInPath(e);
      }

      const prevX = e.position.x;
      const prevZ = e.position.z;
      this.integrateEnemyPosition(e, dt, colliders, false);
      const moved = Math.hypot(e.position.x - prevX, e.position.z - prevZ);

      // Hit solid perimeter wall during Brute Bull Rush -> STUNNED 1.4s with exposed vents (1.75x)!
      if (
        e.archetypeId === 'APEX_BRUTE' &&
        e.stateTimer < 0.72 &&
        (Math.abs(e.position.x) > 21.3 || Math.abs(e.position.z) > 21.3 || moved < rushSpeed * dt * 0.25)
      ) {
        this.releaseAttackToken(e);
        e.state = 'staggered';
        e.stunTimer = 1.4;
        e.stateTimer = 1.4;
        e.vx = -e.chargeDirX * 3.0;
        e.vz = -e.chargeDirZ * 3.0;
        this.vfx.spawnShockwave(e.position.x, e.position.z, 4.0, 0xff7b00);
        this.vfx.spawnDebrisBurst(e.position.x, 1.4, e.position.z, 14, 0x333c4b, 7.0);
        this.vfx.emitDamageNumber({
          worldX: e.position.x,
          worldY: 3.8,
          worldZ: e.position.z,
          text: 'WALL STUN!',
          subText: 'VENTS EXPOSED 1.75x',
          style: 'thermal',
          isBold: true,
        });
        this.callbacks.onCameraShake(0.5);
        this.audio.onBruteSlam(e.position.x, e.position.z);
        return;
      }

      // Check player collision during charge / lunge
      const hitDist = Math.hypot(playerX - e.position.x, playerZ - e.position.z);
      if (hitDist <= e.radius + playerRadius + 0.45) {
        if (playerInvulnerable) {
          this.callbacks.onPerfectEvade(playerX, 1.4, playerZ);
        } else {
          this.callbacks.onPlayerHit({
            amount: e.attackDamage,
            sourceX: e.position.x,
            sourceZ: e.position.z,
            knockback: e.archetypeId === 'APEX_BRUTE' ? 14 : 6,
          });
          this.applyVampiricHeal(e, e.attackDamage);
          this.releaseAttackToken(e);
          e.state = 'recover';
          e.stateTimer = 0.55;
          e.attackCooldownTimer = e.attackCooldown;
          return;
        }
      }

      if (e.stateTimer <= 0) {
        this.releaseAttackToken(e);
        e.state = 'recover';
        e.stateTimer = e.archetypeId === 'STALKER' ? 0.55 : 0.45;
        if (e.archetypeId === 'STALKER') e.counterWindowTimer = 0.65;
        e.attackCooldownTimer = e.attackCooldown;
      }
      return;
    }

    if (e.state === 'attack') {
      // RIOT_MECH 3-round crimson plasma volley
      e.vx *= Math.exp(-8 * dt);
      e.vz *= Math.exp(-8 * dt);
      this.integrateEnemyPosition(e, dt, colliders, false);
      const yawDelta = shortestAngleDelta(e.yaw, desiredYawToPlayer);
      e.yaw += yawDelta * Math.min(1, dt * cfg.turnSpeed);

      e.volleyShotTimer -= dt;
      if (e.volleyShotTimer <= 0 && e.volleyRemaining > 0) {
        e.volleyRemaining--;
        e.volleyShotTimer = 0.16;
        const spread = (Math.random() - 0.5) * 0.08;
        const sx = Math.sin(e.yaw + spread);
        const sz = Math.cos(e.yaw + spread);
        this.projectiles.spawnLinearProjectile(
          'crimson_bolt',
          e.id,
          e.x + sx * 1.05 + Math.cos(e.yaw) * 0.5,
          1.65 * e.scale,
          e.z + sz * 1.05 - Math.sin(e.yaw) * 0.5,
          sx,
          sz,
          16.5,
          e.attackDamage,
        );
        this.vfx.spawnImpactSparks(e.x + sx * 1.1, 1.65, e.z + sz * 1.1, sx, 0, sz, 0xff2e4c, 5);
        this.audio.onEnemyAttack('RIOT_MECH', e.x, e.z, 0.9);
      }

      if (e.volleyRemaining <= 0) {
        this.releaseAttackToken(e);
        e.state = 'recover';
        e.stateTimer = 0.5;
        e.attackCooldownTimer = e.attackCooldown;
      }
      return;
    }

    if (e.state === 'recover') {
      e.stateTimer -= dt;
      e.vx *= Math.exp(-9 * dt);
      e.vz *= Math.exp(-9 * dt);
      this.integrateEnemyPosition(e, dt, colliders, cfg.isFlying);
      if (e.stateTimer <= 0) {
        e.state = cfg.isFlying ? 'support' : e.archetypeId === 'ACID_SPITTER' ? 'kite' : 'chase';
      }
      return;
    }

    // 3. Movement Steering: Flow-Field + Boids Separation + Role-Specific Tactics!
    let steerX = 0;
    let steerZ = 0;

    if (e.archetypeId === 'SHIELD_DRONE') {
      // Hover near highest-threat allied unit while keeping distance from player
      const anchor = this.findHighestThreatAlly(e);
      if (anchor) {
        const ax = anchor.x - e.x;
        const az = anchor.z - e.z;
        const ad = Math.hypot(ax, az);
        if (ad > 4.2) {
          steerX += (ax / ad) * 1.1;
          steerZ += (az / ad) * 1.1;
        } else {
          // Orbit smoothly around ally
          steerX += (-az / Math.max(0.1, ad)) * 0.55;
          steerZ += (ax / Math.max(0.1, ad)) * 0.55;
        }
      }
      if (distToPlayer < 7.5) {
        steerX -= dirToPlayerX * 1.15;
        steerZ -= dirToPlayerZ * 1.15;
      }
    } else if (e.archetypeId === 'ACID_SPITTER') {
      // Maintain 12m-19m artillery standoff
      if (distToPlayer < cfg.preferredMinRange) {
        steerX -= dirToPlayerX * 1.1;
        steerZ -= dirToPlayerZ * 1.1;
        steerX += -dirToPlayerZ * e.flankSign * 0.4;
        steerZ += dirToPlayerX * e.flankSign * 0.4;
      } else if (distToPlayer > cfg.preferredMaxRange) {
        this.nav.sampleFlow(e.x, e.z, _flowVec);
        steerX += _flowVec.x;
        steerZ += _flowVec.z;
      } else {
        // Strafe slowly for firing angle
        steerX += -dirToPlayerZ * e.flankSign * 0.55;
        steerZ += dirToPlayerX * e.flankSign * 0.55;
      }
    } else if (e.archetypeId === 'STALKER') {
      // Lateral flank orbit perpendicular to player aim!
      this.nav.sampleFlow(e.x, e.z, _flowVec);
      const perpX = -dirToPlayerZ * e.flankSign;
      const perpZ = dirToPlayerX * e.flankSign;
      if (distToPlayer > 7.5) {
        steerX += _flowVec.x * 0.75 + perpX * 0.55;
        steerZ += _flowVec.z * 0.75 + perpZ * 0.55;
      } else if (distToPlayer < 4.2) {
        steerX += -dirToPlayerX * 0.5 + perpX * 0.85;
        steerZ += -dirToPlayerZ * 0.5 + perpZ * 0.85;
      } else {
        steerX += perpX * 0.95;
        steerZ += perpZ * 0.95;
      }

      // Trigger Phase-Cloak Ambush every 6-8s!
      if (e.cloakCooldownTimer <= 0 && distToPlayer < 16.5 && this.tryAcquireAttackToken(e)) {
        e.cloakCooldownTimer = 6.2 + Math.random() * 1.8;
        e.state = 'cloak_reposition';
        e.stateTimer = 0.85;
        e.isCloaked = true;
        this.vfx.spawnImpactSparks(e.x, 0.9, e.z, 0, 1, 0, 0x38bdf8, 12);
        return;
      }
    } else if (e.archetypeId === 'RIOT_MECH') {
      // Steady armored advance keeping shield facing player
      if (distToPlayer > cfg.preferredMinRange) {
        this.nav.sampleFlow(e.x, e.z, _flowVec);
        steerX += _flowVec.x;
        steerZ += _flowVec.z;
      } else {
        steerX += -dirToPlayerZ * e.flankSign * 0.35;
        steerZ += dirToPlayerX * e.flankSign * 0.35;
      }
    } else {
      // SWARM_HUSK & APEX_BRUTE: Flow-Field convergence + Boids crescent wrap!
      this.nav.sampleFlow(e.x, e.z, _flowVec);
      if (Math.hypot(_flowVec.x, _flowVec.z) > 0.05) {
        steerX += _flowVec.x;
        steerZ += _flowVec.z;
      } else {
        steerX += dirToPlayerX;
        steerZ += dirToPlayerZ;
      }
      if (e.archetypeId === 'SWARM_HUSK' && distToPlayer < 6.5 && distToPlayer > 2.2) {
        // Fan out into a flanking crescent around Kael-04!
        steerX += -dirToPlayerZ * e.flankSign * 0.48;
        steerZ += dirToPlayerX * e.flankSign * 0.48;
      }
    }

    // O(1) Boids Separation via SpatialHashGrid (zero O(N²) loops!)
    const sepRadius = e.radius * 2.4 + 0.9;
    this.spatialGrid.queryRadius(e.x, e.z, sepRadius, _neighborBuf, e.id);
    let sepX = 0;
    let sepZ = 0;
    for (let j = 0; j < _neighborBuf.length; j++) {
      const other = _neighborBuf[j];
      if (other.state === 'dead' || other.state === 'dying') continue;
      if (ENEMY_REGISTRY[other.archetypeId].isFlying !== cfg.isFlying) continue;
      const ox = e.x - other.x;
      const oz = e.z - other.z;
      const d = Math.hypot(ox, oz);
      const minGap = e.radius + other.radius + 0.55;
      if (d > 0.001 && d < minGap) {
        const push = (minGap - d) / minGap;
        sepX += (ox / d) * push * 2.2;
        sepZ += (oz / d) * push * 2.2;
      }
    }
    steerX += sepX;
    steerZ += sepZ;

    const sLen = Math.hypot(steerX, steerZ);
    const targetVx = sLen > 0.05 ? (steerX / sLen) * speed : 0;
    const targetVz = sLen > 0.05 ? (steerZ / sLen) * speed : 0;
    const damp = 1 - Math.exp(-8.5 * dt);
    e.vx = THREE.MathUtils.lerp(e.vx, targetVx, damp);
    e.vz = THREE.MathUtils.lerp(e.vz, targetVz, damp);

    this.integrateEnemyPosition(e, dt, colliders, cfg.isFlying);

    // Facing rotation: Riot Mech & Acid Spitter always track Kael-04; runners face movement/player
    const faceYaw =
      e.archetypeId === 'RIOT_MECH' || e.archetypeId === 'ACID_SPITTER' || distToPlayer < 6
        ? desiredYawToPlayer
        : sLen > 0.1
          ? Math.atan2(e.vx, e.vz)
          : desiredYawToPlayer;
    const yawDiff = shortestAngleDelta(e.yaw, faceYaw);
    e.yaw += yawDiff * Math.min(1, dt * cfg.turnSpeed);

    // 4. Attack Initiation Checks (gated by Attack Token Pool!)
    if (e.attackCooldownTimer <= 0 && !cfg.isFlying) {
      if (e.archetypeId === 'SWARM_HUSK' && distToPlayer <= cfg.attackRange + 0.85) {
        if (this.tryAcquireAttackToken(e)) {
          e.state = 'telegraph';
          e.stateTimer = cfg.windupDuration; // 280ms crouch-coil
          e.chargeDirX = dirToPlayerX;
          e.chargeDirZ = dirToPlayerZ;
          this.audio.onTelegraph('SWARM_HUSK', e.x, e.z, 0.7);
        }
      } else if (e.archetypeId === 'STALKER' && distToPlayer <= 8.5 && distToPlayer > 3.5) {
        // Quick phase-dart poke between cloaks (parryable!)
        if (this.tryAcquireAttackToken(e)) {
          this.projectiles.spawnLinearProjectile(
            'phase_dart',
            e.id,
            e.x,
            1.1,
            e.z,
            dirToPlayerX,
            dirToPlayerZ,
            17.5,
            12,
          );
          this.audio.onEnemyAttack('STALKER', e.x, e.z, 0.8);
          this.releaseAttackToken(e);
          e.attackCooldownTimer = e.attackCooldown;
        }
      } else if (e.archetypeId === 'ACID_SPITTER' && distToPlayer <= cfg.attackRange) {
        if (this.tryAcquireAttackToken(e)) {
          e.state = 'telegraph';
          e.stateTimer = cfg.windupDuration; // 550ms toxic sac inflation
          this.audio.onTelegraph('ACID_SPITTER', e.x, e.z, 0.85);
        }
      } else if (e.archetypeId === 'RIOT_MECH' && distToPlayer <= cfg.attackRange) {
        if (this.tryAcquireAttackToken(e)) {
          e.state = 'telegraph';
          e.specialMode = 'volley';
          e.stateTimer = cfg.windupDuration; // 520ms red targeting laser
          this.audio.onTelegraph('RIOT_MECH', e.x, e.z, 1.0);
        }
      } else if (e.archetypeId === 'APEX_BRUTE') {
        if (distToPlayer <= 5.5) {
          // Seismic Ground Slam!
          if (this.tryAcquireAttackToken(e)) {
            e.state = 'telegraph';
            e.specialMode = 'slam';
            e.stateTimer = 0.75; // 750ms expanding circular warning ring
            this.audio.onTelegraph('APEX_BRUTE', e.x, e.z, 1.35);
          }
        } else if (distToPlayer <= 16.5) {
          // Bull Rush Charge!
          if (this.tryAcquireAttackToken(e)) {
            e.state = 'telegraph';
            e.specialMode = 'rush';
            e.stateTimer = 0.65; // 650ms red-amber charge lane
            e.chargeDirX = dirToPlayerX;
            e.chargeDirZ = dirToPlayerZ;
            e.yaw = desiredYawToPlayer;
            this.audio.onTelegraph('APEX_BRUTE', e.x, e.z, 1.35);
          }
        }
      }
    }
  }

  private updateAttackTelegraphVisual(
    e: ActiveEnemy,
    elapsedTime: number,
    playerX: number,
    playerZ: number,
  ): void {
    const cfg = ENEMY_REGISTRY[e.archetypeId];
    if (e.archetypeId === 'STALKER') {
      // Flickering triangular arrival warning ring on the wet deck (480ms)
      const tv = this.getOrAllocTelegraph(e.id, 'triangle');
      if (tv) {
        const prog = 1 - Math.max(0, e.stateTimer) / cfg.windupDuration;
        tv.mat.color.setHex(0xff7b00);
        tv.mat.opacity = (Math.floor(elapsedTime * 26) % 2 === 0 ? 0.85 : 0.38);
        tv.mesh.rotation.set(-Math.PI / 2, 0, e.yaw);
        tv.mesh.position.set(e.x, 0.08, e.z);
        tv.mesh.scale.setScalar(1.0 + prog * 0.75);
      }
    } else if (e.archetypeId === 'RIOT_MECH') {
      // Tightening glowing red targeting laser beam (520ms)
      const tv = this.getOrAllocTelegraph(e.id, 'laser');
      if (tv) {
        const prog = 1 - Math.max(0, e.stateTimer) / cfg.windupDuration;
        const len = Math.max(2, Math.min(18, Math.hypot(playerX - e.x, playerZ - e.z)));
        tv.mat.color.setHex(0xff2e4c);
        tv.mat.opacity = 0.35 + prog * 0.6;
        tv.mesh.rotation.set(-Math.PI / 2, 0, -e.yaw);
        tv.mesh.position.set(
          e.x + Math.sin(e.yaw) * (len * 0.5 + 0.8),
          1.6 * e.scale,
          e.z + Math.cos(e.yaw) * (len * 0.5 + 0.8),
        );
        tv.mesh.scale.set(0.18 - prog * 0.11, len, 1);
      }
    } else if (e.archetypeId === 'APEX_BRUTE' && e.specialMode === 'rush') {
      // Red-amber Bull Rush Charge Lane painted on deck (650ms)
      const tv = this.getOrAllocTelegraph(e.id, 'lane');
      if (tv) {
        const prog = 1 - Math.max(0, e.stateTimer) / 0.65;
        const laneLen = 13.5;
        tv.mat.color.setHex(0xff4411);
        tv.mat.opacity = 0.22 + prog * 0.55;
        tv.mesh.rotation.set(-Math.PI / 2, 0, -Math.atan2(e.chargeDirX, e.chargeDirZ));
        tv.mesh.position.set(
          e.x + e.chargeDirX * (laneLen * 0.5 + 0.6),
          0.082,
          e.z + e.chargeDirZ * (laneLen * 0.5 + 0.6),
        );
        tv.mesh.scale.set(2.4, laneLen, 1);
      }
    } else if (e.archetypeId === 'APEX_BRUTE' && e.specialMode === 'slam') {
      // Expanding circular amber-red Seismic Ground Slam ring (750ms)
      const tv = this.getOrAllocTelegraph(e.id, 'ring');
      if (tv) {
        const prog = 1 - Math.max(0, e.stateTimer) / 0.75;
        tv.mat.color.setHex(0xff5500);
        tv.mat.opacity = 0.25 + prog * 0.7;
        tv.mesh.rotation.set(-Math.PI / 2, 0, 0);
        tv.mesh.position.set(e.x, 0.084, e.z);
        tv.mesh.scale.setScalar(1.4 + prog * 4.8);
      }
    } else if (e.archetypeId === 'ACID_SPITTER' && e.rig.sacMesh) {
      // Inflate & pulse toxic sac before launching mortar
      const prog = 1 - Math.max(0, e.stateTimer) / cfg.windupDuration;
      const pulse = 1.0 + prog * 0.42 + Math.sin(elapsedTime * 34) * 0.08;
      e.rig.sacMesh.scale.set(1.06 * pulse, 0.88 * pulse, 1.24 * pulse);
    }
  }

  private executeTelegraphedAttack(
    e: ActiveEnemy,
    playerX: number,
    playerZ: number,
    playerVx: number,
    playerVz: number,
    playerRadius: number,
    playerInvulnerable: boolean,
  ): void {
    if (e.archetypeId === 'SWARM_HUSK') {
      e.state = 'charge';
      e.stateTimer = 0.24;
      this.audio.onEnemyAttack('SWARM_HUSK', e.x, e.z, 0.75);
      return;
    }

    if (e.archetypeId === 'STALKER') {
      e.state = 'charge';
      e.stateTimer = 0.3;
      this.audio.onEnemyAttack('STALKER', e.x, e.z, 0.95);
      return;
    }

    if (e.archetypeId === 'ACID_SPITTER') {
      if (e.rig.sacMesh) e.rig.sacMesh.scale.set(1.06, 0.88, 1.24);
      // Predict Kael-04's movement position for artillery mortar lob!
      const predX = Math.max(-21, Math.min(21, playerX + playerVx * 0.55));
      const predZ = Math.max(-21, Math.min(21, playerZ + playerVz * 0.55));
      this.projectiles.spawnAcidMortar(e.id, e.x, 1.35 * e.scale, e.z, predX, predZ, e.attackDamage);
      this.audio.onEnemyAttack('ACID_SPITTER', e.x, e.z, 0.95);
      this.releaseAttackToken(e);
      e.state = 'recover';
      e.stateTimer = 0.45;
      e.attackCooldownTimer = e.attackCooldown;
      return;
    }

    if (e.archetypeId === 'RIOT_MECH') {
      e.state = 'attack';
      e.volleyRemaining = 3;
      e.volleyShotTimer = 0;
      return;
    }

    if (e.archetypeId === 'APEX_BRUTE') {
      if (e.specialMode === 'rush') {
        e.state = 'charge';
        e.stateTimer = 0.82;
        this.audio.onEnemyAttack('APEX_BRUTE', e.x, e.z, 1.3);
        return;
      }

      // SEISMIC GROUND SLAM!
      const slamRadius = 6.2;
      this.vfx.spawnShockwave(e.x, e.z, slamRadius, 0xff5500);
      this.vfx.spawnShockwave(e.x, e.z, slamRadius * 0.65, 0xffaa33);
      this.vfx.spawnImpactSparks(e.x, 0.3, e.z, 0, 1, 0, 0xff7b00, 28);
      this.vfx.spawnPuddleRipple(e.x, e.z, 0xff7b00);
      this.vfx.spawnPuddleRipple(e.x + 2.8, e.z - 2.2, 0x38bdf8);
      this.vfx.spawnPuddleRipple(e.x - 2.6, e.z + 2.4, 0x38bdf8);
      this.callbacks.onCameraShake(0.75);
      this.audio.onBruteSlam(e.x, e.z);

      const dPlayer = Math.hypot(playerX - e.x, playerZ - e.z);
      if (dPlayer <= slamRadius + playerRadius) {
        if (playerInvulnerable) {
          this.callbacks.onPerfectEvade(playerX, 1.4, playerZ);
        } else {
          this.callbacks.onPlayerHit({
            amount: e.attackDamage,
            sourceX: e.x,
            sourceZ: e.z,
            knockback: 15,
          });
          this.applyVampiricHeal(e, e.attackDamage);
        }
      }

      this.releaseAttackToken(e);
      e.state = 'recover';
      e.stateTimer = 0.72;
      e.attackCooldownTimer = e.attackCooldown;
    }
  }

  private applyVampiricHeal(e: ActiveEnemy, dmgDealt: number): void {
    if (!e.affixes.includes('VAMPIRIC')) return;
    const heal = Math.round(dmgDealt * 2.5);
    e.hp = Math.min(e.maxHp, e.hp + heal);
    e.damageable.hp = e.hp;
    this.vfx.emitDamageNumber({
      worldX: e.x,
      worldY: e.height + 0.5,
      worldZ: e.z,
      text: `+${heal}`,
      subText: 'VAMPIRIC',
      style: 'crit',
      isBold: false,
    });
  }

  private smashDestructibleCoverInPath(brute: ActiveEnemy): void {
    const covers = this.destruction.getIntactCoverDamageables();
    for (let i = 0; i < covers.length; i++) {
      const c = covers[i];
      if (!c.isAlive()) continue;
      const dx = c.position.x - brute.position.x;
      const dz = c.position.z - brute.position.z;
      if (dx * dx + dz * dz <= (brute.radius + c.radius + 0.85) ** 2) {
        _tmpOrigin.set(brute.position.x, 1.0, brute.position.z);
        _tmpHit.set(c.position.x, 1.0, c.position.z);
        _tmpDir.set(brute.chargeDirX, 0, brute.chargeDirZ);
        c.applyDamage({
          amount: 500,
          damageType: 'explosive',
          sourceWeapon: 'carbine',
          origin: _tmpOrigin,
          hitPoint: _tmpHit,
          direction: _tmpDir,
        });
      }
    }
  }

  private findHighestThreatAlly(drone: ActiveEnemy): ActiveEnemy | null {
    let best: ActiveEnemy | null = null;
    let bestScore = -1;
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (a.id === drone.id || !a.damageable.isAlive() || a.archetypeId === 'SHIELD_DRONE') continue;
      const score = ENEMY_REGISTRY[a.archetypeId].threatCost * 10 + (a.isElite ? 25 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = a;
      }
    }
    return best;
  }

  private integrateEnemyPosition(
    e: ActiveEnemy,
    dt: number,
    colliders: readonly AABB2D[],
    isFlying: boolean,
  ): void {
    const nx = e.position.x + e.vx * dt;
    const nz = e.position.z + e.vz * dt;
    if (isFlying) {
      e.position.x = Math.max(-21.5, Math.min(21.5, nx));
      e.position.z = Math.max(-21.5, Math.min(21.5, nz));
      return;
    }

    const resolved = resolveCircleAABBs(
      { x: nx, z: nz },
      e.radius,
      colliders,
      this.sector.arenaHalfExtent - 0.5,
    );
    e.position.x = resolved.x;
    e.position.z = resolved.z;
  }

  private animateRig(e: ActiveEnemy, dt: number, elapsedTime: number, speed: number): void {
    const rig = e.rig;

    if (e.archetypeId === 'SHIELD_DRONE') {
      if (rig.headGroup) {
        rig.headGroup.position.y = 2.2 + Math.sin(elapsedTime * 3.2 + e.stridePhase) * 0.16;
        rig.headGroup.rotation.z = Math.max(-0.25, Math.min(0.25, -e.vx * 0.04));
        rig.headGroup.rotation.x = Math.max(-0.22, Math.min(0.22, e.vz * 0.03));
      }
      if (rig.gyroRing) {
        rig.gyroRing.rotation.z = elapsedTime * 3.6;
        rig.gyroRing.rotation.x = Math.PI / 2 + Math.sin(elapsedTime * 2.1) * 0.22;
      }
      return;
    }

    // Distance-synced stride cycle
    e.stridePhase += speed * dt * (e.archetypeId === 'SWARM_HUSK' ? 2.8 : 1.75);
    const amp = Math.min(0.75, speed * 0.12);

    if (rig.leftLeg && rig.rightLeg) {
      rig.leftLeg.rotation.x = Math.sin(e.stridePhase) * amp;
      rig.rightLeg.rotation.x = Math.sin(e.stridePhase + Math.PI) * amp;
    }
    if (rig.extraLegs) {
      for (let k = 0; k < rig.extraLegs.length; k++) {
        rig.extraLegs[k].rotation.y = Math.sin(e.stridePhase * 1.4 + k * Math.PI * 0.5) * amp * 0.55;
      }
    }

    // Heavy Riot Mech & Brute hydraulic footstep splash ripples
    if ((e.archetypeId === 'RIOT_MECH' || e.archetypeId === 'APEX_BRUTE') && speed > 1.2) {
      e.stepDustTimer -= dt;
      if (e.stepDustTimer <= 0) {
        e.stepDustTimer = 0.52;
        this.vfx.spawnPuddleRipple(e.x, e.z, e.archetypeId === 'APEX_BRUTE' ? 0xff7b00 : 0x64748b);
      }
    }

    // Archetype accent animations
    if (rig.beaconMesh) {
      rig.beaconMesh.rotation.y = elapsedTime * 5.0;
    }

    if (e.archetypeId === 'SWARM_HUSK') {
      const crouch = e.state === 'telegraph' ? -0.22 : 0;
      rig.bodyGroup.position.y = Math.abs(Math.cos(e.stridePhase)) * 0.06 + crouch;
      rig.bodyGroup.rotation.x = e.state === 'telegraph' ? 0.35 : 0.12 + Math.min(0.18, speed * 0.025);
      if (rig.leftArm && rig.rightArm) {
        const swing = e.state === 'charge' ? -1.2 : Math.sin(e.stridePhase) * 0.55;
        rig.leftArm.rotation.x = swing;
        rig.rightArm.rotation.x = e.state === 'charge' ? -1.2 : -swing;
      }
    } else if (e.archetypeId === 'APEX_BRUTE') {
      if (rig.leftArm && rig.rightArm) {
        if (e.state === 'telegraph' && e.specialMode === 'slam') {
          // Rear back raising both ram arms high!
          rig.leftArm.rotation.x = -2.1;
          rig.rightArm.rotation.x = -2.1;
        } else if (e.state === 'telegraph' && e.specialMode === 'rush') {
          rig.bodyGroup.rotation.x = 0.25;
          rig.leftArm.rotation.x = -0.65;
          rig.rightArm.rotation.x = -0.65;
        } else {
          rig.bodyGroup.rotation.x = e.state === 'staggered' ? 0.32 : 0.05;
          rig.leftArm.rotation.x = Math.sin(e.stridePhase) * 0.38;
          rig.rightArm.rotation.x = -Math.sin(e.stridePhase) * 0.38;
        }
      }
      // Vent amber thermal exhaust sparks from dorsal spines
      if (Math.random() < dt * 7) {
        this.vfx.spawnImpactSparks(e.x, 3.1 * e.scale, e.z, 0, 1.4, 0, 0xff7b00, 1);
      }
    } else if (e.archetypeId === 'STALKER' && rig.leftArm && rig.rightArm) {
      const slash = e.state === 'charge' ? -1.1 : Math.sin(elapsedTime * 5 + e.stridePhase) * 0.25;
      rig.leftArm.rotation.x = slash;
      rig.rightArm.rotation.x = slash;
    } else {
      rig.bodyGroup.position.y = Math.abs(Math.cos(e.stridePhase)) * 0.04;
    }
  }

  public dispose(): void {
    this.clearAll();
    this.factory.dispose();
    this.eliteSystem.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.group.parent?.remove(this.group);
  }
}
