import * as THREE from 'three';
import type {
  CombatEventBus,
  Damageable,
  DamagePacket,
  DamageResult,
} from '../../types/combat';
import type { AABB2D } from '../../types/game';
import type { MaterialLibrary } from '../materials/ProceduralPBR';
import type { SectorController } from '../campaign/SectorBuilder';
import { resolveDamageCalculation } from './CombatMath';
import type { CombatVFX } from './CombatVFX';

interface DummySpec {
  id: string;
  label: string;
  x: number;
  z: number;
  patrolEndX?: number;
  patrolEndZ?: number;
  patrolSpeed?: number;
  maxShield: number;
  maxHp: number;
}

interface BallisticDummy {
  spec: DummySpec;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  holoGroup: THREE.Group;
  shieldShell: THREE.Mesh;
  shieldMat: THREE.MeshStandardMaterial;
  armorMat: THREE.MeshStandardMaterial;
  critMat: THREE.MeshStandardMaterial;
  barGroup: THREE.Group;
  shieldFill: THREE.Mesh;
  hpFill: THREE.Mesh;
  position: THREE.Vector3;
  basePos: THREE.Vector3;
  patrolTarget: THREE.Vector3;
  patrolPhase: number;
  shield: number;
  maxShield: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  burnTimer: number;
  burnTickTimer: number;
  cryoTimer: number;
  shockTimer: number;
  hitFlashTimer: number;
  wobblePitch: number;
  wobbleRoll: number;
  knockVelX: number;
  knockVelZ: number;
  aabb: AABB2D;
  damageable: Damageable;
}

const RESPAWN_DURATION = 8.0;
const _tmpVec = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class BallisticDummies {
  public readonly group = new THREE.Group();
  private readonly dummies: BallisticDummy[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private totalKills = 0;

  constructor(
    scene: THREE.Scene,
    private readonly mats: MaterialLibrary,
    private readonly sector: SectorController,
    private readonly vfx: CombatVFX,
    private readonly events: CombatEventBus,
  ) {
    scene.add(this.group);
    this.buildSixTestRangeDummies();
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private buildSixTestRangeDummies(): void {
    const specs: DummySpec[] = [
      // 1: Solo Heavy Shielded Unit behind North-East cover
      { id: 'dummy_heavy_ne', label: 'AEGIS-01', x: 4.8, z: -11.2, maxShield: 160, maxHp: 220 },

      // 2-4: Tight Cluster of 3 Armored Units (North-West lane — ideal for Shotgun, Railgun Pierce, Arc Chain & Singularity Pull!)
      { id: 'dummy_cluster_a', label: 'CLUSTER-02', x: -5.2, z: -10.8, maxShield: 95, maxHp: 155 },
      { id: 'dummy_cluster_b', label: 'CLUSTER-03', x: -3.2, z: -11.6, maxShield: 95, maxHp: 155 },
      { id: 'dummy_cluster_c', label: 'CLUSTER-04', x: -7.1, z: -9.8, maxShield: 95, maxHp: 155 },

      // 5: Standing directly inside East glossy wet puddle near Cryo tank for Arc-SMG WET x1.5 & Cryo Shatter!
      { id: 'dummy_puddle_e', label: 'VOLT-05', x: 6.8, z: -2.4, maxShield: 130, maxHp: 175 },

      // 6-8: 3 Rail-Gliding Combat Drones patrolling along glowing deck tracks
      {
        id: 'dummy_patrol_s',
        label: 'STRIDER-06',
        x: -3.4,
        z: 12.6,
        patrolEndX: 4.0,
        patrolEndZ: 12.6,
        patrolSpeed: 0.45,
        maxShield: 100,
        maxHp: 165,
      },
      {
        id: 'dummy_patrol_ne',
        label: 'STRIDER-07',
        x: 11.4,
        z: -7.6,
        patrolEndX: 14.4,
        patrolEndZ: -1.6,
        patrolSpeed: 0.38,
        maxShield: 100,
        maxHp: 165,
      },
      {
        id: 'dummy_patrol_w',
        label: 'STRIDER-08',
        x: -8.2,
        z: 1.8,
        patrolEndX: -7.2,
        patrolEndZ: 6.8,
        patrolSpeed: 0.4,
        maxShield: 105,
        maxHp: 165,
      },
    ];

    const baseRingGeo = this.track(new THREE.CylinderGeometry(0.55, 0.68, 0.24, 10));
    const stalkGeo = this.track(new THREE.CylinderGeometry(0.22, 0.32, 0.72, 8));
    const torsoGeo = this.track(new THREE.BoxGeometry(0.84, 0.74, 0.56));
    const pauldronGeo = this.track(new THREE.BoxGeometry(0.28, 0.42, 0.52));
    const critCoreGeo = this.track(new THREE.OctahedronGeometry(0.24, 1));
    const shieldGeo = this.track(new THREE.CylinderGeometry(0.76, 0.76, 2.05, 16, 1, true));
    const barBgGeo = this.track(new THREE.PlaneGeometry(1.16, 0.16));
    const barFillGeo = this.track(new THREE.PlaneGeometry(1.1, 0.055));

    const railMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      }),
    );

    const holoMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        wireframe: true,
        transparent: true,
        opacity: 0.36,
      }),
    );

    const barBgMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x070b12,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        depthTest: false,
      }),
    );
    const shieldBarMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        depthTest: false,
      }),
    );
    const hpBarMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xff8a24,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        depthTest: false,
      }),
    );

    for (const spec of specs) {
      // Optional glowing floor hover-rail for patrolling drones
      if (spec.patrolEndX !== undefined && spec.patrolEndZ !== undefined) {
        const dx = spec.patrolEndX - spec.x;
        const dz = spec.patrolEndZ - spec.z;
        const len = Math.hypot(dx, dz);
        const railGeo = this.track(new THREE.PlaneGeometry(0.14, len));
        railGeo.rotateX(-Math.PI / 2);
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set((spec.x + spec.patrolEndX) * 0.5, 0.06, (spec.z + spec.patrolEndZ) * 0.5);
        rail.rotation.y = Math.atan2(dx, dz);
        this.group.add(rail);
      }

      const root = new THREE.Group();
      root.position.set(spec.x, 0, spec.z);

      const armorMat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0x263142,
          roughness: 0.42,
          metalness: 0.72,
          emissive: new THREE.Color(0x000000),
          emissiveIntensity: 0,
        }),
      );
      const critMat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0xff5a24,
          emissive: new THREE.Color(0xff3b30),
          emissiveIntensity: 2.8,
          roughness: 0.2,
          metalness: 0.25,
        }),
      );
      const shieldMat = this.track(
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          emissive: new THREE.Color(0x00e5ff),
          emissiveIntensity: 1.4,
          transparent: true,
          opacity: 0.24,
          roughness: 0.12,
          metalness: 0.1,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );

      // Solid armored autonomous drone silhouette
      const bodyGroup = new THREE.Group();

      const base = new THREE.Mesh(baseRingGeo, this.mats.darkSteelTrim);
      base.position.y = 0.16;
      base.castShadow = true;
      base.receiveShadow = true;
      bodyGroup.add(base);

      const stalk = new THREE.Mesh(stalkGeo, armorMat);
      stalk.position.y = 0.62;
      stalk.castShadow = true;
      bodyGroup.add(stalk);

      const torso = new THREE.Mesh(torsoGeo, armorMat);
      torso.position.y = 1.32;
      torso.castShadow = true;
      torso.receiveShadow = true;
      bodyGroup.add(torso);

      const leftPauldron = new THREE.Mesh(pauldronGeo, this.mats.hazardArmor);
      leftPauldron.position.set(-0.56, 1.42, 0);
      leftPauldron.castShadow = true;
      bodyGroup.add(leftPauldron);

      const rightPauldron = new THREE.Mesh(pauldronGeo, this.mats.hazardArmor);
      rightPauldron.position.set(0.56, 1.42, 0);
      rightPauldron.castShadow = true;
      bodyGroup.add(rightPauldron);

      // Glowing Crit Head/Core Weakpoint (1.75x damage!)
      const critCore = new THREE.Mesh(critCoreGeo, critMat);
      critCore.position.set(0, 1.94, 0);
      bodyGroup.add(critCore);

      // Translucent Aegis Blue Energy Shield shell
      const shieldShell = new THREE.Mesh(shieldGeo, shieldMat);
      shieldShell.position.y = 1.15;
      bodyGroup.add(shieldShell);

      // Holographic Reconstruction Shell (visible during 8s respawn countdown)
      const holoGroup = new THREE.Group();
      holoGroup.visible = false;
      const holoBody = new THREE.Mesh(torsoGeo, holoMat);
      holoBody.position.y = 1.32;
      const holoHead = new THREE.Mesh(critCoreGeo, holoMat);
      holoHead.position.y = 1.94;
      holoGroup.add(holoBody, holoHead);

      // Diegetic Overhead Shield & Armor HP Bar (billboarded in update)
      const barGroup = new THREE.Group();
      barGroup.position.set(0, 2.52, 0);
      const barBg = new THREE.Mesh(barBgGeo, barBgMat);
      barBg.renderOrder = 20;
      const shieldFill = new THREE.Mesh(barFillGeo, shieldBarMat);
      shieldFill.position.set(0, 0.036, 0.01);
      shieldFill.renderOrder = 21;
      const hpFill = new THREE.Mesh(barFillGeo, hpBarMat);
      hpFill.position.set(0, -0.036, 0.01);
      hpFill.renderOrder = 21;
      barGroup.add(barBg, shieldFill, hpFill);

      root.add(bodyGroup, holoGroup, barGroup);
      this.group.add(root);

      const radius = 0.68;
      const aabb: AABB2D = {
        id: spec.id,
        minX: spec.x - radius,
        maxX: spec.x + radius,
        minZ: spec.z - radius,
        maxZ: spec.z + radius,
        height: 2.25,
        isDummy: true,
      };

      const dummy: BallisticDummy = {
        spec,
        group: root,
        bodyGroup,
        holoGroup,
        shieldShell,
        shieldMat,
        armorMat,
        critMat,
        barGroup,
        shieldFill,
        hpFill,
        position: new THREE.Vector3(spec.x, 0, spec.z),
        basePos: new THREE.Vector3(spec.x, 0, spec.z),
        patrolTarget: new THREE.Vector3(
          spec.patrolEndX ?? spec.x,
          0,
          spec.patrolEndZ ?? spec.z,
        ),
        patrolPhase: Math.random() * Math.PI * 2,
        shield: spec.maxShield,
        maxShield: spec.maxShield,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        alive: true,
        respawnTimer: 0,
        burnTimer: 0,
        burnTickTimer: 0,
        cryoTimer: 0,
        shockTimer: 0,
        hitFlashTimer: 0,
        wobblePitch: 0,
        wobbleRoll: 0,
        knockVelX: 0,
        knockVelZ: 0,
        aabb,
        damageable: null as unknown as Damageable,
      };

      dummy.damageable = {
        id: spec.id,
        kind: 'dummy',
        position: dummy.position,
        radius,
        height: 2.2,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        shield: spec.maxShield,
        maxShield: spec.maxShield,
        isConductive: true,
        isWet: this.sector.isPositionWet(spec.x, spec.z),
        isAlive: () => dummy.alive,
        getCritCenter: (out) => out.set(dummy.position.x, 1.94, dummy.position.z),
        applyDamage: (packet) => this.applyDummyDamage(dummy, packet),
      };

      this.dummies.push(dummy);
    }
  }

  private applyDummyDamage(d: BallisticDummy, packet: DamagePacket): DamageResult {
    if (!d.alive) {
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

    const isWet = this.sector.isPositionWet(d.position.x, d.position.z);
    d.damageable.isWet = isWet;

    const critMult = packet.isCrit ? 1.75 : 1.0;
    const calc = resolveDamageCalculation({
      baseDamage: packet.amount,
      damageType: packet.damageType,
      isCrit: Boolean(packet.isCrit),
      critMultiplier: critMult,
      isOvercharged: Boolean(packet.isOvercharged),
      targetIsWet: isWet,
      targetIsCryoFrozen: d.cryoTimer > 0,
      currentShield: d.shield,
      currentHp: d.hp,
    });

    const shieldBroke = d.shield > 0 && calc.remainingShield <= 0;
    d.shield = calc.remainingShield;
    d.hp = calc.remainingHp;
    d.damageable.shield = d.shield;
    d.damageable.hp = d.hp;
    d.hitFlashTimer = 0.11;

    // Directional recoil wobble + light knockback impulse
    d.wobblePitch = -packet.direction.z * 0.28;
    d.wobbleRoll = packet.direction.x * 0.28;
    if (packet.knockback && packet.knockback > 0) {
      d.knockVelX += packet.direction.x * packet.knockback * 0.25;
      d.knockVelZ += packet.direction.z * packet.knockback * 0.25;
    }

    // Apply elemental statuses
    if (packet.applyBurnDuration && packet.applyBurnDuration > 0) {
      d.burnTimer = Math.max(d.burnTimer, packet.applyBurnDuration);
    }
    if (packet.applyCryoDuration && packet.applyCryoDuration > 0) {
      d.cryoTimer = Math.max(d.cryoTimer, packet.applyCryoDuration);
    }
    if (packet.applyShockDuration && packet.applyShockDuration > 0) {
      d.shockTimer = Math.max(d.shockTimer, packet.applyShockDuration);
    }

    // Shield break VFX burst
    if (shieldBroke) {
      d.shieldShell.visible = false;
      this.vfx.spawnSparks(
        _tmpVec.set(d.position.x, 1.3, d.position.z),
        _up,
        0x00e5ff,
        16,
        3.5,
        8.5,
      );
      this.vfx.spawnShockwaveRing(d.position.x, d.position.z, 0x00e5ff, 1.85);
    }

    // Shatter bonus VFX when hitting Cryo-frozen target
    if (calc.wasCryoShatter) {
      this.vfx.spawnDebris(_tmpVec.set(d.position.x, 1.25, d.position.z), 0x99ecff, 10, 0.5, 1.1);
    }

    // Update diegetic overhead bars immediately
    this.syncHealthBars(d);

    if (calc.killed) {
      this.killDummy(d);
    }

    return {
      appliedDamage: calc.totalDamage,
      shieldDamage: calc.shieldDamage,
      hpDamage: calc.hpDamage,
      killed: calc.killed,
      wasCrit: Boolean(packet.isCrit),
      wasWetSynergy: calc.wasWetSynergy,
      wasCryoShatter: calc.wasCryoShatter,
      remainingHp: d.hp,
      remainingShield: d.shield,
    };
  }

  private killDummy(d: BallisticDummy): void {
    d.alive = false;
    d.respawnTimer = RESPAWN_DURATION;
    d.burnTimer = 0;
    d.cryoTimer = 0;
    d.shockTimer = 0;
    d.bodyGroup.visible = false;
    d.barGroup.visible = false;
    d.holoGroup.visible = true;
    this.totalKills++;

    const center = _tmpVec.set(d.position.x, 1.2, d.position.z);
    // Dark cyber-ichor oil splatter + metallic wreckage + cyan core pop
    this.vfx.spawnIchorDecal(d.position.x, d.position.z, 1.65, 24);
    this.vfx.spawnDebris(center, 0x263142, 16, 0.65, 1.35);
    this.vfx.spawnSparks(center, _up, 0xff8a24, 20, 4.0, 10.5);
    this.vfx.spawnShockwaveRing(d.position.x, d.position.z, 0xff6a00, 2.4);
    this.vfx.spawnDynamicLight(center, 0xff7a18, 22, 12, 0.22, 2);

    this.events.emit({
      type: 'EXPLOSION',
      position: { x: d.position.x, y: 1.2, z: d.position.z },
      value: 0.65,
    });
  }

  private respawnDummy(d: BallisticDummy): void {
    d.alive = true;
    d.shield = d.maxShield;
    d.hp = d.maxHp;
    d.damageable.shield = d.shield;
    d.damageable.hp = d.hp;
    d.respawnTimer = 0;
    d.burnTimer = 0;
    d.cryoTimer = 0;
    d.shockTimer = 0;
    d.hitFlashTimer = 0;
    d.wobblePitch = 0;
    d.wobbleRoll = 0;
    d.knockVelX = 0;
    d.knockVelZ = 0;
    d.bodyGroup.visible = true;
    d.shieldShell.visible = true;
    d.barGroup.visible = true;
    d.holoGroup.visible = false;
    this.syncHealthBars(d);
    this.vfx.spawnShockwaveRing(d.position.x, d.position.z, 0x00e5ff, 1.6);
  }

  private syncHealthBars(d: BallisticDummy): void {
    const shPct = Math.max(0.001, d.shield / Math.max(1, d.maxShield));
    d.shieldFill.visible = d.shield > 0;
    d.shieldFill.scale.x = shPct;
    d.shieldFill.position.x = -(1 - shPct) * 0.55;

    const hpPct = Math.max(0.001, d.hp / Math.max(1, d.maxHp));
    d.hpFill.scale.x = hpPct;
    d.hpFill.position.x = -(1 - hpPct) * 0.55;
  }

  public update(dt: number, elapsedTime: number, cameraQuaternion: THREE.Quaternion): void {
    for (let i = 0; i < this.dummies.length; i++) {
      const d = this.dummies[i];

      if (!d.alive) {
        d.respawnTimer -= dt;
        d.holoGroup.rotation.y = elapsedTime * 2.4;
        const pct = 1 - Math.max(0, d.respawnTimer) / RESPAWN_DURATION;
        d.holoGroup.scale.set(1, 0.25 + pct * 0.75, 1);
        if (d.respawnTimer <= 0) {
          this.respawnDummy(d);
        }
        continue;
      }

      // Patrol motion on hover-rails (slowed to 30% when Cryo-frozen!)
      if (d.spec.patrolSpeed && d.spec.patrolEndX !== undefined) {
        const speedMult = d.cryoTimer > 0 ? 0.3 : 1.0;
        d.patrolPhase += dt * d.spec.patrolSpeed * speedMult;
        const t = Math.sin(d.patrolPhase) * 0.5 + 0.5;
        d.position.x = d.basePos.x + (d.patrolTarget.x - d.basePos.x) * t;
        d.position.z = d.basePos.z + (d.patrolTarget.z - d.basePos.z) * t;
      }

      // Apply decaying knockback micro-displacement
      if (Math.abs(d.knockVelX) > 0.01 || Math.abs(d.knockVelZ) > 0.01) {
        d.knockVelX *= Math.exp(-10 * dt);
        d.knockVelZ *= Math.exp(-10 * dt);
      }

      d.group.position.set(d.position.x + d.knockVelX * 0.18, 0, d.position.z + d.knockVelZ * 0.18);

      // Keep AABB & wetness flag synced with current position
      const r = d.damageable.radius;
      d.aabb.minX = d.position.x - r;
      d.aabb.maxX = d.position.x + r;
      d.aabb.minZ = d.position.z - r;
      d.aabb.maxZ = d.position.z + r;
      d.damageable.isWet = this.sector.isPositionWet(d.position.x, d.position.z);

      // Hover bobbing + recoil wobble decay
      d.wobblePitch *= Math.exp(-14 * dt);
      d.wobbleRoll *= Math.exp(-14 * dt);
      d.bodyGroup.position.y = Math.sin(elapsedTime * 3.4 + i) * 0.06;
      d.bodyGroup.rotation.set(d.wobblePitch, Math.sin(elapsedTime * 0.9 + i) * 0.2, d.wobbleRoll);

      // Billboard overhead health bars smoothly to camera
      d.barGroup.quaternion.copy(cameraQuaternion);

      // Shield shell subtle pulse
      if (d.shield > 0) {
        d.shieldMat.opacity = 0.18 + Math.sin(elapsedTime * 5 + i) * 0.05;
      }

      // Elemental status visual tints & Burn DoT ticking
      if (d.burnTimer > 0) {
        d.burnTimer = Math.max(0, d.burnTimer - dt);
        d.burnTickTimer -= dt;
        if (d.burnTickTimer <= 0) {
          d.burnTickTimer = 0.5;
          const res = this.applyDummyDamage(d, {
            amount: 10,
            damageType: 'thermal',
            sourceWeapon: 'shotgun',
            origin: d.position,
            hitPoint: _tmpVec.set(d.position.x, 1.3, d.position.z),
            direction: _up,
          });
          this.vfx.spawnSparks(_tmpVec, _up, 0xff6a00, 3, 1.5, 4.0);
          if (res.appliedDamage > 0) {
            this.vfx.emitDamageNumber({
              worldX: d.position.x + (Math.random() - 0.5) * 0.4,
              worldY: 2.35,
              worldZ: d.position.z,
              text: `${res.appliedDamage}`,
              subText: 'BURN',
              style: 'thermal',
              isBold: false,
            });
          }
        }
      }
      if (d.cryoTimer > 0) d.cryoTimer = Math.max(0, d.cryoTimer - dt);
      if (d.shockTimer > 0) {
        d.shockTimer = Math.max(0, d.shockTimer - dt);
        d.bodyGroup.rotation.z += (Math.random() - 0.5) * 0.09;
      }

      // Armor emissive status & hit-flash blending
      if (d.hitFlashTimer > 0) {
        d.hitFlashTimer = Math.max(0, d.hitFlashTimer - dt);
        d.armorMat.emissive.setHex(0xffffff);
        d.armorMat.emissiveIntensity = (d.hitFlashTimer / 0.11) * 1.8;
      } else if (d.cryoTimer > 0) {
        d.armorMat.emissive.setHex(0x38bdf8);
        d.armorMat.emissiveIntensity = 0.75;
      } else if (d.burnTimer > 0) {
        d.armorMat.emissive.setHex(0xff5500);
        d.armorMat.emissiveIntensity = 0.65;
      } else if (d.shockTimer > 0) {
        d.armorMat.emissive.setHex(0x00e5ff);
        d.armorMat.emissiveIntensity = 0.9;
      } else {
        d.armorMat.emissiveIntensity = 0;
      }
    }
  }

  /**
   * Physically pulls mobile & armored calibration targets violently toward an active Singularity core.
   */
  public applySingularityPull(
    cx: number,
    cz: number,
    radius: number,
    strength: number,
    dt: number,
  ): void {
    const r2 = radius * radius;
    for (let i = 0; i < this.dummies.length; i++) {
      const d = this.dummies[i];
      if (!d.alive) continue;
      const dx = cx - d.position.x;
      const dz = cz - d.position.z;
      const dist2 = dx * dx + dz * dz;
      if (dist2 > r2 || dist2 < 0.25) continue;

      const dist = Math.sqrt(dist2);
      const nx = dx / dist;
      const nz = dz / dist;
      const pullRatio = 1 - dist / radius;
      const moveAmt = Math.min(dist - 0.55, pullRatio * strength * 0.42 * dt);
      if (moveAmt > 0) {
        d.position.x += nx * moveAmt;
        d.position.z += nz * moveAmt;
        d.basePos.x = THREE.MathUtils.lerp(d.basePos.x, d.position.x, dt * 1.4);
        d.basePos.z = THREE.MathUtils.lerp(d.basePos.z, d.position.z, dt * 1.4);
      }
      d.wobblePitch = -nz * 0.34 * pullRatio;
      d.wobbleRoll = nx * 0.34 * pullRatio;
      d.knockVelX += nx * pullRatio * 2.4 * dt;
      d.knockVelZ += nz * pullRatio * 2.4 * dt;
    }
  }

  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.group.visible = enabled;
  }

  public getActiveColliders(out: AABB2D[]): void {
    if (!this.enabled) return;
    for (let i = 0; i < this.dummies.length; i++) {
      if (this.dummies[i].alive) out.push(this.dummies[i].aabb);
    }
  }

  public getDamageables(out: Damageable[]): void {
    if (!this.enabled) return;
    for (let i = 0; i < this.dummies.length; i++) {
      if (this.dummies[i].alive) out.push(this.dummies[i].damageable);
    }
  }

  public getCounts(): { targetsCleared: number; targetsTotal: number } {
    let down = 0;
    for (let i = 0; i < this.dummies.length; i++) {
      if (!this.dummies[i].alive) down++;
    }
    return { targetsCleared: down, targetsTotal: this.dummies.length };
  }

  public getTotalKills(): number {
    return this.totalKills;
  }

  public reset(): void {
    this.totalKills = 0;
    for (let i = 0; i < this.dummies.length; i++) {
      const d = this.dummies[i];
      d.position.copy(d.basePos);
      d.patrolPhase = i * 1.1;
      this.respawnDummy(d);
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.parent?.remove(this.group);
  }
}
