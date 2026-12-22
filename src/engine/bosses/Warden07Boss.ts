import * as THREE from 'three';
import type {
  BossAudioHooks,
  BossPhaseIndex,
  BossRuntimeContext,
  BossWeakpoint,
} from '../../types/bosses';
import type { Damageable, DamagePacket, DamageResult } from '../../types/combat';
import type { CombatVFX } from '../combat/CombatVFX';
import { BaseBossController } from './BaseBossController';
import type { BossTelegraphVFX } from './BossTelegraphVFX';

type WardenAttack =
  | 'idle'
  | 'thermite_cone'
  | 'cryo_mines'
  | 'leap_slam'
  | 'bull_rush'
  | 'cross_nova';

interface CryoMineEntity {
  id: string;
  mesh: THREE.Group;
  position: THREE.Vector3;
  hp: number;
  maxHp: number;
  timer: number;
  active: boolean;
  damageable: Damageable;
}

class WeakpointProxy implements Damageable {
  public readonly id: string;
  public readonly kind = 'enemy' as const;
  public readonly position = new THREE.Vector3();
  public readonly radius: number;
  public readonly height = 1.1;
  public hp: number;
  public maxHp: number;
  public shield = 0;
  public maxShield = 0;
  public isConductive = true;
  public isWet = false;

  private readonly wp: BossWeakpoint;
  private readonly onDamaged: (dmg: number, killed: boolean, hitPoint: THREE.Vector3) => void;

  constructor(
    wp: BossWeakpoint,
    onDamaged: (dmg: number, killed: boolean, hitPoint: THREE.Vector3) => void,
  ) {
    this.id = wp.id;
    this.wp = wp;
    this.radius = wp.radius;
    this.hp = wp.hp;
    this.maxHp = wp.maxHp;
    this.onDamaged = onDamaged;
  }

  public isAlive(): boolean {
    return !this.wp.destroyed && this.hp > 0;
  }

  public getCritCenter(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.position);
  }

  public applyDamage(packet: DamagePacket): DamageResult {
    if (!this.isAlive()) {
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
    const dmg = Math.max(1, Math.round(packet.amount * 1.35));
    this.hp = Math.max(0, this.hp - dmg);
    this.wp.hp = this.hp;
    const killed = this.hp <= 0;
    if (killed) {
      this.wp.destroyed = true;
    }
    this.onDamaged(dmg, killed, packet.hitPoint);
    return {
      appliedDamage: dmg,
      shieldDamage: 0,
      hpDamage: dmg,
      killed,
      wasCrit: true,
      wasWetSynergy: false,
      wasCryoShatter: killed,
      remainingHp: this.hp,
      remainingShield: 0,
    };
  }
}

/**
 * ACT I BOSS (M3 — Cryo-Logistics Vault):
 * WARDEN-07 // CRYO-FOUNDATION EXCAVATOR
 * 4.4m hydraulic walker with 2 destructible glowing cyan Dorsal Cryo Canisters,
 * Thermite Incinerator cone, shootable Cryo Mines, Piston Leap Slam,
 * Phase 2 Critical Overheat, Triple Molten Bull-Rush & Thermal-Cryo Cross Nova.
 */
export class Warden07Boss extends BaseBossController {
  private readonly torsoGroup = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly canisterMeshes: THREE.Mesh[] = [];
  private readonly furnaceMat: THREE.MeshStandardMaterial;
  private readonly armorMat: THREE.MeshStandardMaterial;
  private readonly canisterMat: THREE.MeshStandardMaterial;

  private readonly mines: CryoMineEntity[] = [];
  private readonly mineContainer = new THREE.Group();

  private currentAttack: WardenAttack = 'idle';
  private attackTimer = 0;
  private cooldownTimer = 1.1;
  private patternCycle = 0;

  // Leap slam state
  private leapStart = new THREE.Vector3();
  private leapTarget = new THREE.Vector3();
  private leapPhase: 'windup' | 'airborne' | 'landed' = 'windup';

  // Bull rush state
  private rushCount = 0;
  private rushDir = new THREE.Vector3();
  private rushStage: 'telegraph' | 'charge' = 'telegraph';

  // Thermite cone state
  private thermiteTick = 0;
  private walkCycle = 0;

  constructor(
    scene: THREE.Scene,
    telegraph: BossTelegraphVFX,
    vfx: CombatVFX,
    audio: BossAudioHooks,
    level: number,
    spawnPos: { x: number; z: number },
  ) {
    super(
      scene,
      telegraph,
      vfx,
      audio,
      {
        bossId: 'warden_07',
        name: 'WARDEN-07',
        subtitle: 'CRYO-FOUNDATION EXCAVATOR',
        act: 1,
        actLabel: 'ACT I // CRYO-LOGISTICS VAULT',
        accentHex: '#ff6b1a',
        level,
        baseHp: 2150,
        baseShield: 420,
        radius: 1.85,
        height: 4.4,
        totalPhases: 2,
        phaseThresholds: [0.5],
        staggerDurationSec: 4.0,
      },
      spawnPos,
    );

    this.armorMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x20252f,
        metalness: 0.78,
        roughness: 0.36,
      }),
    );
    const steelMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x424a59,
        metalness: 0.85,
        roughness: 0.28,
      }),
    );
    const hazardMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xd97706,
        metalness: 0.4,
        roughness: 0.45,
      }),
    );
    this.furnaceMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xff5a00,
        emissive: 0xff4500,
        emissiveIntensity: 1.8,
        roughness: 0.25,
      }),
    );
    this.canisterMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x38e8ff,
        emissive: 0x00d9ff,
        emissiveIntensity: 2.3,
        metalness: 0.2,
        roughness: 0.15,
      }),
    );

    // --- 4.4m Procedural Industrial Hydraulic Walker Rig ---
    const pelvis = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.1, 0.75, 1.7)), steelMat);
    pelvis.position.y = 1.65;
    pelvis.castShadow = true;
    this.root.add(pelvis);

    // Articulated Heavy Hydraulic Legs
    const buildLeg = (side: -1 | 1, target: THREE.Group) => {
      target.position.set(side * 1.05, 1.55, 0);
      const thigh = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.68, 1.05, 0.78)), this.armorMat);
      thigh.position.set(0, -0.45, 0.15);
      thigh.rotation.x = -0.18;
      thigh.castShadow = true;

      const piston = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.14, 0.14, 1.1, 8)), steelMat);
      piston.position.set(side * 0.24, -0.85, -0.18);

      const shin = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.74, 1.0, 0.92)), this.armorMat);
      shin.position.set(0, -1.1, -0.05);
      shin.castShadow = true;

      const foot = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.95, 0.28, 1.35)), hazardMat);
      foot.position.set(0, -1.42, 0.12);
      foot.castShadow = true;

      target.add(thigh, piston, shin, foot);
      this.root.add(target);
    };
    buildLeg(-1, this.leftLeg);
    buildLeg(1, this.rightLeg);

    // Torso Housing
    this.torsoGroup.position.set(0, 2.15, 0);
    this.root.add(this.torsoGroup);

    const chassis = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.55, 1.65, 2.05)), this.armorMat);
    chassis.position.y = 0.82;
    chassis.castShadow = true;
    this.torsoGroup.add(chassis);

    // Sloped Industrial Excavator Hood & Visor Cage
    const hood = new THREE.Mesh(this.track(new THREE.BoxGeometry(2.2, 0.65, 1.65)), hazardMat);
    hood.position.set(0, 1.82, -0.1);
    hood.castShadow = true;
    this.torsoGroup.add(hood);

    // Glowing Furnace Core Grille (Front)
    const furnaceCore = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.35, 0.92, 0.24)), this.furnaceMat);
    furnaceCore.position.set(0, 0.85, 0.98);
    this.torsoGroup.add(furnaceCore);

    // Protective horizontal grate bars across furnace
    for (let i = -1; i <= 1; i++) {
      const bar = new THREE.Mesh(this.track(new THREE.BoxGeometry(1.45, 0.09, 0.3)), steelMat);
      bar.position.set(0, 0.85 + i * 0.26, 1.02);
      this.torsoGroup.add(bar);
    }

    // Industrial Optic Sensor Eye
    const eye = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.22, 0.22, 0.28, 10)), this.furnaceMat);
    eye.rotation.x = Math.PI / 2;
    eye.position.set(0, 1.72, 0.78);
    this.torsoGroup.add(eye);

    // Left Arm: Thermite Incinerator Nozzle
    this.leftArm.position.set(-1.62, 1.15, 0.1);
    const lShoulder = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.82, 0.85, 0.95)), this.armorMat);
    const lBarrel = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.24, 0.32, 1.65, 10)), steelMat);
    lBarrel.rotation.x = Math.PI / 2;
    lBarrel.position.set(0, -0.35, 0.9);
    const lTip = new THREE.Mesh(this.track(new THREE.CylinderGeometry(0.28, 0.24, 0.35, 10)), this.furnaceMat);
    lTip.rotation.x = Math.PI / 2;
    lTip.position.set(0, -0.35, 1.75);
    this.leftArm.add(lShoulder, lBarrel, lTip);
    this.torsoGroup.add(this.leftArm);

    // Right Arm: Hydraulic Excavator Siege Claw / Cryo Mortar
    this.rightArm.position.set(1.62, 1.15, 0.1);
    const rShoulder = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.82, 0.85, 0.95)), this.armorMat);
    const rForearm = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.65, 0.65, 1.55)), hazardMat);
    rForearm.position.set(0, -0.32, 0.82);
    const rClaw = new THREE.Mesh(this.track(new THREE.BoxGeometry(0.85, 0.35, 0.65)), steelMat);
    rClaw.position.set(0, -0.38, 1.75);
    this.rightArm.add(rShoulder, rForearm, rClaw);
    this.torsoGroup.add(this.rightArm);

    // 2 DESTRUCTIBLE DORSAL CRYO CANISTERS (Glowing Cyan Weakpoints!)
    const canisterGeo = this.track(new THREE.CylinderGeometry(0.36, 0.36, 1.35, 12));
    const capGeo = this.track(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 12));
    const canisterHp = Math.round(this.maxHp * 0.11);

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const canMesh = new THREE.Mesh(canisterGeo, this.canisterMat);
      canMesh.position.set(side * 0.95, 2.08, -0.58);
      canMesh.rotation.z = side * -0.18;
      const capTop = new THREE.Mesh(capGeo, steelMat);
      capTop.position.y = 0.68;
      const capBot = new THREE.Mesh(capGeo, steelMat);
      capBot.position.y = -0.68;
      canMesh.add(capTop, capBot);
      this.torsoGroup.add(canMesh);
      this.canisterMeshes.push(canMesh);

      const wp: BossWeakpoint = {
        id: `${this.id}_cryo_canister_${i}`,
        label: i === 0 ? 'PORT CRYO CANISTER' : 'STARBOARD CRYO CANISTER',
        hp: canisterHp,
        maxHp: canisterHp,
        destroyed: false,
        worldPos: new THREE.Vector3(),
        radius: 0.78,
        postureBonusOnBreak: 100,
        hpChunkRatioOnBreak: 0.1,
      };
      this.weakpoints.push(wp);

      const proxy = new WeakpointProxy(wp, (dmg, killed, hitPoint) => {
        // Also transfer partial damage into boss HP & boost posture
        if (this.isAlive()) {
          this.hp = Math.max(1, this.hp - Math.round(dmg * 0.55));
          this.hitFlashTimer = 0.09;
        }
        if (killed) {
          canMesh.visible = false;
          this.audio.onBossWeakpointBreak();
          const chunk = Math.round(this.maxHp * wp.hpChunkRatioOnBreak);
          this.hp = Math.max(1, this.hp - chunk);
          this.vfx.spawnExplosion(hitPoint.clone(), 4.2, 0x00e5ff);
          this.pendingPhaseShiftCtx?.emitCallout(
            hitPoint.x,
            hitPoint.y + 0.9,
            hitPoint.z,
            'CANISTER RUPTURED!',
            'weakpoint',
            `-${chunk} HP · THERMAL SHOCK`,
          );
          this.triggerStagger(4.0, 'THERMAL SHOCK STAGGER');
        }
      });
      this.extraDamageables.push(proxy);
    }

    // Shootable Cryo Mine Pool (3 reusable mines)
    this.scene.add(this.mineContainer);
    const mineBodyGeo = this.track(new THREE.CylinderGeometry(0.46, 0.54, 0.34, 10));
    const mineCoreGeo = this.track(new THREE.SphereGeometry(0.24, 10, 8));
    const mineShellMat = this.track(
      new THREE.MeshStandardMaterial({ color: 0x2a3342, metalness: 0.8, roughness: 0.3 }),
    );

    for (let i = 0; i < 3; i++) {
      const mGroup = new THREE.Group();
      mGroup.visible = false;
      const body = new THREE.Mesh(mineBodyGeo, mineShellMat);
      body.position.y = 0.17;
      const core = new THREE.Mesh(mineCoreGeo, this.canisterMat);
      core.position.y = 0.36;
      mGroup.add(body, core);
      this.mineContainer.add(mGroup);

      const minePos = new THREE.Vector3();
      const mine: CryoMineEntity = {
        id: `${this.id}_cryo_mine_${i}`,
        mesh: mGroup,
        position: minePos,
        hp: 75,
        maxHp: 75,
        timer: 0,
        active: false,
        damageable: {
          id: `${this.id}_cryo_mine_${i}`,
          kind: 'hazard',
          position: minePos,
          radius: 0.72,
          height: 0.7,
          hp: 75,
          maxHp: 75,
          shield: 0,
          maxShield: 0,
          isConductive: true,
          isWet: false,
          isAlive: () => mine.active && mine.hp > 0,
          getCritCenter: (out) => out.set(mine.position.x, 0.4, mine.position.z),
          applyDamage: (pkt) => {
            if (!mine.active) {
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
            const d = Math.max(1, Math.round(pkt.amount));
            mine.hp = Math.max(0, mine.hp - d);
            const killed = mine.hp <= 0;
            if (killed) {
              mine.active = false;
              mine.mesh.visible = false;
              this.vfx.spawnExplosion(mine.position.clone().setY(0.4), 2.4, 0x38e8ff);
              this.addPosture(12);
              this.pendingPhaseShiftCtx?.emitCallout(
                mine.position.x,
                1.1,
                mine.position.z,
                'MINE DISARMED',
                'weakpoint',
                '+12% POSTURE',
              );
            }
            return {
              appliedDamage: d,
              shieldDamage: 0,
              hpDamage: d,
              killed,
              wasCrit: false,
              wasWetSynergy: false,
              wasCryoShatter: killed,
              remainingHp: mine.hp,
              remainingShield: 0,
            };
          },
        },
      };
      this.mines.push(mine);
      this.extraDamageables.push(mine.damageable);
    }
  }

  protected override onPhaseEntered(phase: BossPhaseIndex, ctx: BossRuntimeContext): void {
    if (phase === 2) {
      this.furnaceMat.emissive.setHex(0xff2a00);
      this.furnaceMat.emissiveIntensity = 3.2;
      this.armorMat.emissive.setHex(0x661a00);
      this.armorMat.emissiveIntensity = 0.55;
      this.bossLight.color.setHex(0xff3b00);
      this.bossLight.intensity = 6.5;

      ctx.triggerComms('boss_half_generic');
      // Escort reinforcement pack
      ctx.spawnAddEnemy({ archetypeId: 'SWARM_HUSK', level: this.config.level, isElite: false, immediate: false });
      ctx.spawnAddEnemy({ archetypeId: 'SWARM_HUSK', level: this.config.level, isElite: false, immediate: false });
      ctx.spawnAddEnemy({ archetypeId: 'SHIELD_DRONE', level: this.config.level, isElite: false, immediate: false });

      this.currentAttack = 'idle';
      this.cooldownTimer = 0.5;
    }
  }

  protected override onEnterStagger(): void {
    this.currentAttack = 'idle';
    this.cooldownTimer = 0.8;
    this.root.position.y = 0;
  }

  protected override updateBossAI(
    dt: number,
    _elapsedTime: number,
    ctx: BossRuntimeContext,
  ): void {
    this.updateMines(dt, ctx);

    if (this.currentAttack === 'idle') {
      // Stalk toward player steadily between attacks
      const dx = ctx.playerPos.x - this.position.x;
      const dz = ctx.playerPos.z - this.position.z;
      const dist = Math.hypot(dx, dz) || 1;
      this.facePoint(ctx.playerPos.x, ctx.playerPos.z, dt * 4.5);

      const moveSpeed = this.phase === 2 ? 4.4 : 3.2;
      if (dist > 6.2) {
        this.position.x += (dx / dist) * moveSpeed * dt;
        this.position.z += (dz / dist) * moveSpeed * dt;
        this.walkCycle += dt * moveSpeed * 1.4;
        this.clampToArena(2.4, ctx.arenaRadius);
      }

      this.cooldownTimer -= dt;
      if (this.cooldownTimer <= 0) {
        this.startNextAttack(ctx);
      }
      return;
    }

    this.attackTimer += dt;

    if (this.currentAttack === 'thermite_cone') {
      this.facePoint(ctx.playerPos.x, ctx.playerPos.z, dt * 1.6);
      this.thermiteTick += dt;
      if (this.attackTimer > 0.65 && this.thermiteTick >= 0.24) {
        this.thermiteTick = 0;
        const fx = Math.sin(this.yaw);
        const fz = Math.cos(this.yaw);
        const reach = 3.2 + Math.min(8.5, (this.attackTimer - 0.65) * 4.8);
        const gx = this.position.x + fx * reach;
        const gz = this.position.z + fz * reach;
        ctx.spawnGroundHazard('burn', gx, gz, 2.3, 4.2);
        this.vfx.spawnExplosion(new THREE.Vector3(gx, 0.5, gz), 2.1, 0xff5a00);

        // Check cone damage
        const pdx = ctx.playerPos.x - this.position.x;
        const pdz = ctx.playerPos.z - this.position.z;
        const pDist = Math.hypot(pdx, pdz);
        if (pDist < reach + 1.4 && pDist > 0.1) {
          const dot = (pdx * fx + pdz * fz) / pDist;
          if (dot > 0.72) {
            ctx.damagePlayer(14, this.position.x, this.position.z, 3.0, 'burn');
          }
        }
      }
      if (this.attackTimer >= 2.3) {
        this.finishAttack(1.2);
      }
    } else if (this.currentAttack === 'cryo_mines') {
      if (this.attackTimer >= 0.55) {
        this.deployCryoMines(ctx);
        this.finishAttack(1.3);
      }
    } else if (this.currentAttack === 'leap_slam') {
      if (this.leapPhase === 'windup' && this.attackTimer >= 0.55) {
        this.leapPhase = 'airborne';
        this.leapStart.copy(this.position);
        this.leapTarget.set(
          Math.max(-14, Math.min(14, ctx.playerPos.x)),
          0,
          Math.max(-14, Math.min(14, ctx.playerPos.z)),
        );
        this.telegraph.spawnCircleTelegraph(
          this.leapTarget.x,
          this.leapTarget.z,
          4.6,
          0.9,
          0xff5500,
        );
        this.audio.onBossTelegraph('circle');
      } else if (this.leapPhase === 'airborne') {
        const t = Math.min(1, (this.attackTimer - 0.55) / 0.9);
        this.position.x = THREE.MathUtils.lerp(this.leapStart.x, this.leapTarget.x, t);
        this.position.z = THREE.MathUtils.lerp(this.leapStart.z, this.leapTarget.z, t);
        const arcY = Math.sin(t * Math.PI) * 5.6;
        this.root.position.set(this.position.x, arcY, this.position.z);

        if (t >= 1) {
          this.leapPhase = 'landed';
          this.root.position.y = 0;
          this.audio.onBossSlam(1.0);
          ctx.onCameraShake(0.68);
          ctx.smashDestructiblesInRadius(this.position.x, this.position.z, 4.8);
          this.vfx.spawnExplosion(new THREE.Vector3(this.position.x, 0.5, this.position.z), 4.6, 0xff6b1a);
          this.telegraph.spawnEnergyRing(this.position.x, this.position.z, 13.5, 11.5, 22, 0xff6b1a, 1.3);

          const d = Math.hypot(ctx.playerPos.x - this.position.x, ctx.playerPos.z - this.position.z);
          if (d <= 4.6) {
            ctx.damagePlayer(32, this.position.x, this.position.z, 11, 'burn');
          }
          this.finishAttack(1.55);
        }
      }
    } else if (this.currentAttack === 'bull_rush') {
      if (this.rushStage === 'telegraph') {
        this.facePoint(
          this.position.x + this.rushDir.x * 5,
          this.position.z + this.rushDir.z * 5,
          dt * 10,
        );
        if (this.attackTimer >= 0.65) {
          this.rushStage = 'charge';
          this.attackTimer = 0;
          this.audio.onBossSlam(0.7);
        }
      } else {
        const speed = 21;
        this.position.x += this.rushDir.x * speed * dt;
        this.position.z += this.rushDir.z * speed * dt;
        this.clampToArena(2.2, ctx.arenaRadius);
        ctx.smashDestructiblesInRadius(this.position.x, this.position.z, 2.5);

        if (Math.random() < dt * 16) {
          ctx.spawnGroundHazard('burn', this.position.x, this.position.z, 1.7, 3.6);
        }
        const pd = Math.hypot(ctx.playerPos.x - this.position.x, ctx.playerPos.z - this.position.z);
        if (pd < 2.35) {
          ctx.damagePlayer(28, this.position.x, this.position.z, 12, 'burn');
        }

        if (this.attackTimer >= 0.72) {
          this.rushCount++;
          if (this.rushCount < 3) {
            this.prepareNextRushLeg(ctx);
          } else {
            this.finishAttack(1.65);
          }
        }
      }
    } else if (this.currentAttack === 'cross_nova') {
      if (this.attackTimer >= 0.85) {
        this.audio.onBossSlam(0.95);
        ctx.onCameraShake(0.55);
        this.telegraph.spawnEnergyRing(this.position.x, this.position.z, 15.5, 10.5, 24, 0xff4500, 1.35);

        // Emit 8 radial projectiles — 4 alternating PARRYABLE Cyan Vent Orbs!
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2 + this.yaw;
          const parryable = i % 2 === 0;
          ctx.spawnLinearProjectile(
            parryable ? 'voltaic_orb' : 'crimson_bolt',
            this.id,
            this.position.x + Math.sin(ang) * 1.8,
            1.35,
            this.position.z + Math.cos(ang) * 1.8,
            Math.sin(ang),
            Math.cos(ang),
            parryable ? 12.5 : 15.5,
            20,
            parryable,
          );
        }
        this.finishAttack(1.6);
      }
    }
  }

  private startNextAttack(ctx: BossRuntimeContext): void {
    this.attackTimer = 0;
    this.thermiteTick = 0;
    const seq: WardenAttack[] =
      this.phase === 1
        ? ['thermite_cone', 'cryo_mines', 'leap_slam']
        : ['bull_rush', 'cross_nova', 'leap_slam', 'thermite_cone'];
    const chosen = seq[this.patternCycle % seq.length];
    this.patternCycle++;
    this.currentAttack = chosen;

    if (chosen === 'thermite_cone') {
      this.activeCastName = 'THERMITE INCINERATOR';
      const dx = ctx.playerPos.x - this.position.x;
      const dz = ctx.playerPos.z - this.position.z;
      this.telegraph.spawnCorridorTelegraph(this.position.x, this.position.z, dx, dz, 3.6, 11.5, 0.65, 0xff5a00);
      this.audio.onBossTelegraph('corridor');
    } else if (chosen === 'cryo_mines') {
      this.activeCastName = 'CRYO-MINE BARRAGE';
      this.audio.onBossTelegraph('circle');
    } else if (chosen === 'leap_slam') {
      this.activeCastName = 'PISTON LEAP SLAM';
      this.leapPhase = 'windup';
    } else if (chosen === 'bull_rush') {
      this.activeCastName = 'TRIPLE MOLTEN BULL-RUSH';
      this.rushCount = 0;
      this.prepareNextRushLeg(ctx);
    } else if (chosen === 'cross_nova') {
      this.activeCastName = 'THERMAL-CRYO CROSS NOVA';
      this.telegraph.spawnCircleTelegraph(this.position.x, this.position.z, 5.2, 0.85, 0x00d9ff);
      this.audio.onBossTelegraph('ring');
    }
  }

  private prepareNextRushLeg(ctx: BossRuntimeContext): void {
    this.rushStage = 'telegraph';
    this.attackTimer = 0;
    const dx = ctx.playerPos.x - this.position.x;
    const dz = ctx.playerPos.z - this.position.z;
    const len = Math.hypot(dx, dz) || 1;
    this.rushDir.set(dx / len, 0, dz / len);
    this.telegraph.spawnCorridorTelegraph(
      this.position.x,
      this.position.z,
      this.rushDir.x,
      this.rushDir.z,
      3.4,
      15.5,
      0.65,
      0xff2e00,
    );
    this.audio.onBossTelegraph('corridor');
  }

  private deployCryoMines(ctx: BossRuntimeContext): void {
    for (let i = 0; i < this.mines.length; i++) {
      const m = this.mines[i];
      const ang = this.yaw + (i - 1) * 0.72;
      const dist = 4.8 + i * 1.4;
      const mx = Math.max(-15, Math.min(15, this.position.x + Math.sin(ang) * dist));
      const mz = Math.max(-15, Math.min(15, this.position.z + Math.cos(ang) * dist));
      m.position.set(mx, 0, mz);
      m.mesh.position.set(mx, 0, mz);
      m.hp = m.maxHp;
      m.timer = 4.2 + i * 0.6;
      m.active = true;
      m.mesh.visible = true;
      this.telegraph.spawnCircleTelegraph(mx, mz, 2.8, m.timer, 0x00d9ff);
    }
    ctx.onCameraShake(0.25);
  }

  private updateMines(dt: number, ctx: BossRuntimeContext): void {
    for (const m of this.mines) {
      if (!m.active) continue;
      m.timer -= dt;
      m.mesh.rotation.y += dt * 2.4;
      const pd = Math.hypot(ctx.playerPos.x - m.position.x, ctx.playerPos.z - m.position.z);
      if (m.timer <= 0 || pd < 1.85) {
        m.active = false;
        m.mesh.visible = false;
        this.vfx.spawnExplosion(m.position.clone().setY(0.4), 3.0, 0x00d9ff);
        ctx.spawnGroundHazard('cryo', m.position.x, m.position.z, 2.8, 4.5);
        if (pd <= 3.0) {
          ctx.damagePlayer(20, m.position.x, m.position.z, 6, 'cryo');
        }
      }
    }
  }

  private finishAttack(cooldown: number): void {
    this.currentAttack = 'idle';
    this.activeCastName = null;
    this.attackTimer = 0;
    this.cooldownTimer = this.phase === 2 ? cooldown * 0.78 : cooldown;
  }

  protected override updateRigVisuals(dt: number, elapsedTime: number, isIntro: boolean): void {
    // Sync Dorsal Cryo Canister world positions for accurate shooting
    for (let i = 0; i < this.weakpoints.length; i++) {
      const wp = this.weakpoints[i];
      if (!wp.destroyed && this.canisterMeshes[i]) {
        this.canisterMeshes[i].getWorldPosition(wp.worldPos);
        const proxy = this.extraDamageables[i];
        if (proxy) {
          proxy.position.copy(wp.worldPos);
        }
      }
    }

    // Stagger kneeling pose
    const targetTorsoY = this.isStaggered ? 1.55 : 2.15 + Math.sin(elapsedTime * 3.2) * 0.06;
    this.torsoGroup.position.y += (targetTorsoY - this.torsoGroup.position.y) * Math.min(1, dt * 8);
    this.torsoGroup.rotation.x = this.isStaggered
      ? 0.34
      : isIntro
        ? -0.14 * Math.sin(elapsedTime * 5)
        : 0;

    // Leg piston stride
    this.leftLeg.rotation.x = Math.sin(this.walkCycle) * 0.28;
    this.rightLeg.rotation.x = -Math.sin(this.walkCycle) * 0.28;

    // Weapon arm aim sway
    this.leftArm.rotation.x =
      this.currentAttack === 'thermite_cone' ? -0.25 : Math.sin(elapsedTime * 2.2) * 0.08;
    this.rightArm.rotation.x =
      this.currentAttack === 'leap_slam' ? -0.9 : -Math.sin(elapsedTime * 2.2) * 0.08;

    // Hit flash emissive pulse
    const baseEmissive = this.phase === 2 ? 0.55 : 0.0;
    this.armorMat.emissiveIntensity = this.hitFlashTimer > 0 ? 1.4 : baseEmissive;
    if (this.hitFlashTimer > 0) {
      this.armorMat.emissive.setHex(0xffffff);
    } else if (this.phase === 2) {
      this.armorMat.emissive.setHex(0x661a00);
    }
  }

  public override dispose(): void {
    this.mineContainer.parent?.remove(this.mineContainer);
    super.dispose();
  }
}
