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
import { getCoverDamageStage, resolveDamageCalculation } from './CombatMath';
import type { CombatVFX } from './CombatVFX';

export type HazardType = 'fuel_barrel' | 'cryo_tank' | 'capacitor_pylon';

interface CoverPiece {
  id: string;
  group: THREE.Group;
  intactGroup: THREE.Group;
  damagedGroup: THREE.Group;
  position: THREE.Vector3;
  rotY: number;
  width: number;
  height: number;
  depth: number;
  hp: number;
  maxHp: number;
  stage: 1 | 2 | 3;
  hitFlashTimer: number;
  aabb: AABB2D;
  damageable: Damageable;
}

interface HazardProp {
  id: string;
  hazardType: HazardType;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  glowMat: THREE.MeshStandardMaterial;
  baseEmissive: number;
  position: THREE.Vector3;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  fuseTimer: number; // >0 means about to detonate (enables cascading chain explosions!)
  arcCooldown: number;
  hitFlashTimer: number;
  aabb: AABB2D;
  damageable: Damageable;
}

const _tmpVec = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

export class DestructionSystem {
  public readonly group = new THREE.Group();
  private readonly covers: CoverPiece[] = [];
  private readonly hazards: HazardProp[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private pendingHitStop = 0;
  private pendingCameraShake = 0;

  constructor(
    scene: THREE.Scene,
    private readonly mats: MaterialLibrary,
    private readonly sector: SectorController,
    private readonly vfx: CombatVFX,
    private readonly events: CombatEventBus,
  ) {
    scene.add(this.group);
    this.buildSixMultiStageCovers();
    this.buildTwelveElementalHazards();
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private buildSixMultiStageCovers(): void {
    const coverSpecs: Array<{ id: string; x: number; z: number; rotY: number }> = [
      { id: 'cover_n_left', x: -4.8, z: -9.0, rotY: 0 },
      { id: 'cover_n_right', x: 4.6, z: -9.0, rotY: 0 },
      { id: 'cover_e_mid', x: 11.4, z: -0.6, rotY: Math.PI / 2 },
      { id: 'cover_w_mid', x: -11.4, z: 0.6, rotY: Math.PI / 2 },
      { id: 'cover_s_left', x: -5.6, z: 9.8, rotY: 0.16 },
      { id: 'cover_s_right', x: 6.0, z: 10.6, rotY: -0.16 },
    ];

    const rebarMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x3b3532,
        roughness: 0.65,
        metalness: 0.85,
      }),
    );
    const scorchBlockMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x1e242d,
        roughness: 0.92,
        metalness: 0.2,
      }),
    );
    const trimAmberMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xff8a24,
        emissive: new THREE.Color(0xff6a00),
        emissiveIntensity: 1.1,
        roughness: 0.4,
        metalness: 0.3,
      }),
    );

    const w = 3.2;
    const h = 1.55;
    const d = 0.88;
    const maxHp = 240;

    for (const spec of coverSpecs) {
      const root = new THREE.Group();
      root.position.set(spec.x, 0, spec.z);
      root.rotation.y = spec.rotY;

      // === STAGE 1: Intact Reinforced Brutalist Concrete Cover ===
      const intact = new THREE.Group();
      const baseFoot = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(w + 0.24, 0.28, d + 0.28)),
        this.mats.darkSteelTrim,
      );
      baseFoot.position.y = 0.14;
      baseFoot.castShadow = true;
      baseFoot.receiveShadow = true;
      intact.add(baseFoot);

      const slab = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(w, h - 0.28, d)),
        this.mats.brutalistConcrete,
      );
      slab.position.y = 0.28 + (h - 0.28) * 0.5;
      slab.castShadow = true;
      slab.receiveShadow = true;
      intact.add(slab);

      const topLip = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(w + 0.08, 0.14, d + 0.06)),
        this.mats.hazardArmor,
      );
      topLip.position.y = h + 0.04;
      topLip.castShadow = true;
      intact.add(topLip);

      const stripe = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(w * 0.72, 0.09, d + 0.05)),
        trimAmberMat,
      );
      stripe.position.y = 1.14;
      intact.add(stripe);

      // === STAGE 2: Fractured Concrete + Exposed Bent Steel Rebar + Base Rubble ===
      const damaged = new THREE.Group();
      damaged.visible = false;

      const dmgFoot = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(w + 0.22, 0.26, d + 0.26)),
        this.mats.darkSteelTrim,
      );
      dmgFoot.position.y = 0.13;
      dmgFoot.receiveShadow = true;
      damaged.add(dmgFoot);

      // Left jagged chunk
      const leftChunk = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(w * 0.38, h * 0.82, d * 0.94)),
        this.mats.brutalistConcrete,
      );
      leftChunk.position.set(-w * 0.3, h * 0.42, 0);
      leftChunk.rotation.z = 0.06;
      leftChunk.castShadow = true;
      leftChunk.receiveShadow = true;
      damaged.add(leftChunk);

      // Right jagged chunk (lower, cracked)
      const rightChunk = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(w * 0.36, h * 0.68, d * 0.92)),
        this.mats.brutalistConcrete,
      );
      rightChunk.position.set(w * 0.31, h * 0.36, 0.02);
      rightChunk.rotation.z = -0.09;
      rightChunk.castShadow = true;
      rightChunk.receiveShadow = true;
      damaged.add(rightChunk);

      // Blown-out low center saddle with dark scorch core
      const centerSaddle = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(w * 0.44, 0.56, d * 0.82)),
        scorchBlockMat,
      );
      centerSaddle.position.set(0, 0.36, 0);
      centerSaddle.castShadow = true;
      damaged.add(centerSaddle);

      // 5 Exposed Bent Steel Rebar Rods jutting across the blown-out breach
      const rebarGeo = this.track(new THREE.CylinderGeometry(0.024, 0.024, 1.05, 5));
      const rebarPositions: Array<[number, number, number, number, number]> = [
        [-0.36, 0.95, 0.12, 0.18, 1.38],
        [-0.08, 0.84, -0.1, -0.25, 1.52],
        [0.24, 1.02, 0.08, 0.22, 1.44],
        [0.42, 0.78, -0.14, -0.14, 1.65],
        [-0.18, 1.18, 0.0, 0.35, 1.25],
      ];
      for (const [rx, ry, rz, rotX, rotZ] of rebarPositions) {
        const rod = new THREE.Mesh(rebarGeo, rebarMat);
        rod.position.set(rx, ry, rz);
        rod.rotation.set(rotX, 0, rotZ);
        damaged.add(rod);
      }

      // Scattered concrete spall chunks around base
      const spallGeo = this.track(new THREE.DodecahedronGeometry(0.22, 0));
      for (let r = 0; r < 4; r++) {
        const sp = new THREE.Mesh(spallGeo, this.mats.brutalistConcrete);
        sp.position.set((r - 1.5) * 0.65, 0.14, r % 2 === 0 ? 0.62 : -0.62);
        sp.scale.set(1.2, 0.65, 0.9);
        sp.rotation.set(r, r * 0.7, 0);
        damaged.add(sp);
      }

      root.add(intact, damaged);
      this.group.add(root);

      // Compute world-aligned AABB for cover slab
      const cos = Math.abs(Math.cos(spec.rotY));
      const sin = Math.abs(Math.sin(spec.rotY));
      const halfX = (w * cos + d * sin) * 0.5 + 0.08;
      const halfZ = (w * sin + d * cos) * 0.5 + 0.08;

      const aabb: AABB2D = {
        id: spec.id,
        minX: spec.x - halfX,
        maxX: spec.x + halfX,
        minZ: spec.z - halfZ,
        maxZ: spec.z + halfZ,
        height: h + 0.1,
        isDestructible: true,
        isCover: true,
        damageStage: 1,
      };

      const piece: CoverPiece = {
        id: spec.id,
        group: root,
        intactGroup: intact,
        damagedGroup: damaged,
        position: new THREE.Vector3(spec.x, 0, spec.z),
        rotY: spec.rotY,
        width: w,
        height: h,
        depth: d,
        hp: maxHp,
        maxHp,
        stage: 1,
        hitFlashTimer: 0,
        aabb,
        damageable: null as unknown as Damageable,
      };

      piece.damageable = {
        id: spec.id,
        kind: 'cover',
        position: piece.position,
        radius: Math.max(halfX, halfZ),
        height: h,
        hp: maxHp,
        maxHp,
        shield: 0,
        maxShield: 0,
        isConductive: false,
        isWet: false,
        isAlive: () => piece.stage < 3,
        applyDamage: (packet) => this.applyCoverDamage(piece, packet),
      };

      this.covers.push(piece);
    }
  }

  private buildTwelveElementalHazards(): void {
    // 12 Elemental Hazard Props placed thoughtfully for explosive/cryo/arc chain reactions!
    const specs: Array<{ id: string; type: HazardType; x: number; z: number }> = [
      // 4 Volatile Fuel Barrels (amber/crimson) — clustered near cover, dummies & companion barrels
      { id: 'fuel_1', type: 'fuel_barrel', x: -2.2, z: -9.8 },
      { id: 'fuel_2', type: 'fuel_barrel', x: -0.6, z: -10.8 }, // Chains directly with fuel_1!
      { id: 'fuel_3', type: 'fuel_barrel', x: 9.6, z: -5.4 },
      { id: 'fuel_4', type: 'fuel_barrel', x: -8.6, z: 7.4 },

      // 4 Pressurized Cryo-Nitrogen Tanks (frosted cyan) — near cover & patrol lanes
      { id: 'cryo_1', type: 'cryo_tank', x: 2.3, z: -10.0 },
      { id: 'cryo_2', type: 'cryo_tank', x: 11.4, z: -4.2 },
      { id: 'cryo_3', type: 'cryo_tank', x: -10.4, z: -3.2 },
      { id: 'cryo_4', type: 'cryo_tank', x: 1.8, z: 10.6 },

      // 4 High-Voltage Capacitor Pylons (electric cyan coils) — inside/adjacent to glossy wet puddles!
      { id: 'cap_1', type: 'capacitor_pylon', x: 8.6, z: -1.6 }, // Inside East wet puddle!
      { id: 'cap_2', type: 'capacitor_pylon', x: -9.2, z: 4.8 }, // Inside West wet puddle!
      { id: 'cap_3', type: 'capacitor_pylon', x: 5.5, z: 7.4 }, // Center of SE wet puddle!
      { id: 'cap_4', type: 'capacitor_pylon', x: -1.8, z: -12.6 }, // Inside North wet puddle!
    ];

    const barrelGeo = this.track(new THREE.CylinderGeometry(0.42, 0.44, 1.28, 12));
    const barrelRimGeo = this.track(new THREE.TorusGeometry(0.43, 0.04, 6, 14));
    barrelRimGeo.rotateX(Math.PI / 2);

    const cryoGeo = this.track(new THREE.CylinderGeometry(0.36, 0.36, 1.48, 12));
    const cryoDomeGeo = this.track(new THREE.SphereGeometry(0.36, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5));

    const pylonBaseGeo = this.track(new THREE.CylinderGeometry(0.42, 0.54, 0.45, 8));
    const pylonCoreGeo = this.track(new THREE.CylinderGeometry(0.18, 0.22, 1.55, 8));
    const coilRingGeo = this.track(new THREE.TorusGeometry(0.33, 0.048, 6, 14));
    coilRingGeo.rotateX(Math.PI / 2);

    for (const s of specs) {
      const grp = new THREE.Group();
      grp.position.set(s.x, 0, s.z);

      let glowMat: THREE.MeshStandardMaterial;
      let bodyMesh: THREE.Mesh;
      let maxHp = 65;
      let radius = 0.52;
      let height = 1.45;
      let baseEmissive = 1.6;

      if (s.type === 'fuel_barrel') {
        maxHp = 60;
        baseEmissive = 1.6;
        const hullMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x992512,
            roughness: 0.48,
            metalness: 0.55,
          }),
        );
        glowMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xff8a24,
            emissive: new THREE.Color(0xff5500),
            emissiveIntensity: baseEmissive,
            roughness: 0.25,
            metalness: 0.3,
          }),
        );
        bodyMesh = new THREE.Mesh(barrelGeo, hullMat);
        bodyMesh.position.y = 0.64;
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        grp.add(bodyMesh);

        for (const ry of [0.22, 0.64, 1.06]) {
          const rim = new THREE.Mesh(barrelRimGeo, ry === 0.64 ? glowMat : this.mats.darkSteelTrim);
          rim.position.y = ry;
          grp.add(rim);
        }
      } else if (s.type === 'cryo_tank') {
        maxHp = 60;
        height = 1.85;
        baseEmissive = 1.6;
        const tankMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x3b5f78,
            roughness: 0.34,
            metalness: 0.72,
          }),
        );
        glowMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            emissive: new THREE.Color(0x00c8ff),
            emissiveIntensity: baseEmissive,
            roughness: 0.22,
            metalness: 0.25,
          }),
        );
        bodyMesh = new THREE.Mesh(cryoGeo, tankMat);
        bodyMesh.position.y = 0.74;
        bodyMesh.castShadow = true;
        bodyMesh.receiveShadow = true;
        grp.add(bodyMesh);

        const dome = new THREE.Mesh(cryoDomeGeo, this.mats.darkSteelTrim);
        dome.position.y = 1.48;
        grp.add(dome);

        const gaugeBand = new THREE.Mesh(
          this.track(new THREE.CylinderGeometry(0.38, 0.38, 0.24, 12)),
          glowMat,
        );
        gaugeBand.position.y = 0.92;
        grp.add(gaugeBand);
      } else {
        // High-Voltage Capacitor Pylon
        maxHp = 85;
        radius = 0.56;
        height = 2.05;
        baseEmissive = 1.5;
        glowMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0x00d9ff,
            emissive: new THREE.Color(0x00b4e6),
            emissiveIntensity: baseEmissive,
            roughness: 0.25,
            metalness: 0.45,
          }),
        );
        const base = new THREE.Mesh(pylonBaseGeo, this.mats.hazardArmor);
        base.position.y = 0.225;
        base.castShadow = true;
        base.receiveShadow = true;
        grp.add(base);

        bodyMesh = new THREE.Mesh(pylonCoreGeo, this.mats.darkSteelTrim);
        bodyMesh.position.y = 1.18;
        bodyMesh.castShadow = true;
        grp.add(bodyMesh);

        for (const cy of [0.76, 1.18, 1.6]) {
          const coil = new THREE.Mesh(coilRingGeo, glowMat);
          coil.position.y = cy;
          grp.add(coil);
        }
        const tipOrb = new THREE.Mesh(this.track(new THREE.OctahedronGeometry(0.18, 0)), glowMat);
        tipOrb.position.y = 2.02;
        grp.add(tipOrb);
      }

      this.group.add(grp);

      const aabb: AABB2D = {
        id: s.id,
        minX: s.x - radius,
        maxX: s.x + radius,
        minZ: s.z - radius,
        maxZ: s.z + radius,
        height,
        isDestructible: true,
        isHazard: true,
      };

      const prop: HazardProp = {
        id: s.id,
        hazardType: s.type,
        group: grp,
        bodyMesh,
        glowMat,
        baseEmissive,
        position: new THREE.Vector3(s.x, 0, s.z),
        radius,
        height,
        hp: maxHp,
        maxHp,
        destroyed: false,
        fuseTimer: 0,
        arcCooldown: 0,
        hitFlashTimer: 0,
        aabb,
        damageable: null as unknown as Damageable,
      };

      prop.damageable = {
        id: s.id,
        kind: 'hazard',
        position: prop.position,
        radius,
        height,
        hp: maxHp,
        maxHp,
        shield: 0,
        maxShield: 0,
        isConductive: s.type === 'capacitor_pylon' || s.type === 'cryo_tank',
        isWet: this.sector.isPositionWet(s.x, s.z),
        isAlive: () => !prop.destroyed && prop.fuseTimer <= 0,
        applyDamage: (packet) => this.applyHazardDamage(prop, packet),
      };

      this.hazards.push(prop);
    }
  }

  private applyCoverDamage(piece: CoverPiece, packet: DamagePacket): DamageResult {
    if (piece.stage === 3) {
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

    // Explosive & Plasma Finisher deal bonus cover destruction damage
    const coverMult =
      packet.damageType === 'explosive' ? 1.45 : packet.sourceWeapon === 'plasma_blade' ? 1.35 : 1.0;

    const calc = resolveDamageCalculation({
      baseDamage: packet.amount * coverMult,
      damageType: packet.damageType,
      isCrit: false,
      critMultiplier: 1,
      isOvercharged: Boolean(packet.isOvercharged),
      targetIsWet: false,
      targetIsCryoFrozen: false,
      currentShield: 0,
      currentHp: piece.hp,
    });

    const prevStage = piece.stage;
    piece.hp = calc.remainingHp;
    piece.damageable.hp = piece.hp;
    piece.hitFlashTimer = 0.08;

    const nextStage = getCoverDamageStage(piece.hp, piece.maxHp);
    piece.stage = nextStage;
    piece.aabb.damageStage = nextStage;

    // Concrete spalling feedback
    this.vfx.spawnDebris(packet.hitPoint, 0x5c6675, 4, 0.5, 1.0);
    this.vfx.spawnSparks(packet.hitPoint, _tmpDir.copy(packet.direction).negate(), 0xffaa44, 5, 2.5, 6.0);

    if (prevStage === 1 && nextStage === 2) {
      piece.intactGroup.visible = false;
      piece.damagedGroup.visible = true;
      this.vfx.spawnDebris(_tmpVec.set(piece.position.x, 1.0, piece.position.z), 0x4f5866, 14, 0.8, 1.6);
      this.vfx.spawnSmoke(_tmpVec, 0x64748b, 5, 0.5, 1.8, 0.85);
      this.vfx.spawnScorchDecal(piece.position.x, piece.position.z, 1.6, 28);
      this.pendingCameraShake = Math.max(this.pendingCameraShake, 0.28);
      this.events.emit({
        type: 'COVER_CRACKED',
        position: { x: piece.position.x, y: 1, z: piece.position.z },
      });
    } else if (nextStage === 3) {
      piece.intactGroup.visible = false;
      piece.damagedGroup.visible = false;
      piece.group.visible = false;
      this.vfx.spawnDebris(_tmpVec.set(piece.position.x, 0.9, piece.position.z), 0x4b5563, 24, 0.9, 1.9);
      this.vfx.spawnSmoke(_tmpVec, 0x718096, 8, 0.7, 2.5, 1.1);
      this.vfx.spawnScorchDecal(piece.position.x, piece.position.z, 2.2, 30);
      this.pendingCameraShake = Math.max(this.pendingCameraShake, 0.45);
      this.pendingHitStop = Math.max(this.pendingHitStop, 0.032);
      this.events.emit({
        type: 'COVER_DESTROYED',
        position: { x: piece.position.x, y: 1, z: piece.position.z },
      });
    }

    return {
      appliedDamage: calc.totalDamage,
      shieldDamage: 0,
      hpDamage: calc.hpDamage,
      killed: nextStage === 3,
      wasCrit: false,
      wasWetSynergy: false,
      wasCryoShatter: false,
      remainingHp: piece.hp,
      remainingShield: 0,
    };
  }

  private applyHazardDamage(prop: HazardProp, packet: DamagePacket): DamageResult {
    if (prop.destroyed) {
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

    const calc = resolveDamageCalculation({
      baseDamage: packet.amount,
      damageType: packet.damageType,
      isCrit: false,
      critMultiplier: 1,
      isOvercharged: Boolean(packet.isOvercharged),
      targetIsWet: prop.damageable.isWet,
      targetIsCryoFrozen: false,
      currentShield: 0,
      currentHp: prop.hp,
    });

    prop.hp = calc.remainingHp;
    prop.damageable.hp = prop.hp;
    prop.hitFlashTimer = 0.09;

    const sparkCol =
      prop.hazardType === 'fuel_barrel'
        ? 0xff7a18
        : prop.hazardType === 'cryo_tank'
          ? 0x7ceeff
          : 0x00e5ff;
    this.vfx.spawnSparks(packet.hitPoint, _tmpDir.copy(packet.direction).negate(), sparkCol, 6, 3.0, 7.5);

    // Capacitor Pylon zaps nearby targets immediately when struck even before overloading!
    if (prop.hazardType === 'capacitor_pylon' && prop.hp > 0 && prop.arcCooldown <= 0) {
      prop.arcCooldown = 0.55;
      this.triggerCapacitorDischarge(prop, false);
    }

    if (prop.hp <= 0 && prop.fuseTimer <= 0) {
      // Short 80ms fuse on fuel barrels allows crisp cascading chain-reaction ripples!
      prop.fuseTimer = prop.hazardType === 'fuel_barrel' ? 0.08 : 0.015;
    }

    return {
      appliedDamage: calc.totalDamage,
      shieldDamage: 0,
      hpDamage: calc.hpDamage,
      killed: prop.hp <= 0,
      wasCrit: false,
      wasWetSynergy: calc.wasWetSynergy,
      wasCryoShatter: false,
      remainingHp: prop.hp,
      remainingShield: 0,
    };
  }

  private detonateHazard(prop: HazardProp, allDamageables: Damageable[]): void {
    if (prop.destroyed) return;
    prop.destroyed = true;
    prop.fuseTimer = 0;
    prop.group.visible = false;

    const p = prop.position;
    const center = _tmpVec.set(p.x, 0.9, p.z);

    if (prop.hazardType === 'fuel_barrel') {
      // Massive industrial thermite explosion + 6s burning floor patch
      this.vfx.spawnScorchDecal(p.x, p.z, 2.7, 32);
      this.vfx.spawnFirePatch(p.x, p.z, 2.75, 6.0);
      this.vfx.spawnShockwaveRing(p.x, p.z, 0xff6a00, 5.2);
      this.vfx.spawnSparks(center, _up, 0xff8a24, 34, 5.0, 14.0);
      this.vfx.spawnDebris(center, 0x992512, 16, 0.7, 1.5);
      this.vfx.spawnSmoke(center, 0x3b2c26, 9, 0.65, 2.8, 1.15);
      this.vfx.spawnDynamicLight(center, 0xff6a00, 42, 18, 0.34, 4);

      this.pendingHitStop = Math.max(this.pendingHitStop, 0.045);
      this.pendingCameraShake = Math.max(this.pendingCameraShake, 0.75);
      this.events.emit({ type: 'EXPLOSION', position: { x: p.x, y: 0.9, z: p.z }, value: 1 });

      const blastRadius = 4.9;
      for (const target of allDamageables) {
        if (target.id === prop.id || !target.isAlive()) continue;
        const dist = Math.hypot(target.position.x - p.x, target.position.z - p.z);
        if (dist <= blastRadius + target.radius) {
          const falloff = 1 - (dist / (blastRadius + target.radius)) * 0.45;
          const dmg = Math.round(115 * falloff);
          _tmpDir.set(target.position.x - p.x, 0.25, target.position.z - p.z).normalize();
          const res = target.applyDamage({
            amount: dmg,
            damageType: 'explosive',
            sourceWeapon: 'micro_pod',
            origin: center.clone(),
            hitPoint: new THREE.Vector3(target.position.x, 1.0, target.position.z),
            direction: _tmpDir.clone(),
            knockback: 4.5 * falloff,
            applyBurnDuration: 4.0,
          });
          if (res.appliedDamage > 0) {
            this.vfx.emitDamageNumber({
              worldX: target.position.x,
              worldY: target.height + 0.5,
              worldZ: target.position.z,
              text: `${res.appliedDamage}`,
              subText: res.wasCryoShatter ? 'SHATTER!' : 'BLAST',
              style: res.wasCryoShatter ? 'shatter' : 'explosive',
              isBold: true,
            });
          }
        }
      }
    } else if (prop.hazardType === 'cryo_tank') {
      // Pressurized Cryo-Nitrogen rupture -> 5.2m freezing mist + 7s frosted cryo patch
      this.vfx.spawnCryoPatch(p.x, p.z, 3.1, 7.0);
      this.vfx.spawnShockwaveRing(p.x, p.z, 0x38e8ff, 5.4);
      this.vfx.spawnSparks(center, _up, 0xb8f4ff, 26, 4.0, 11.0);
      this.vfx.spawnDebris(center, 0x7dd3fc, 14, 0.6, 1.3);
      this.vfx.spawnSmoke(center, 0x7dd3fc, 12, 0.8, 3.2, 1.3);
      this.vfx.spawnDynamicLight(center, 0x38bdf8, 34, 16, 0.3, 3);

      this.pendingHitStop = Math.max(this.pendingHitStop, 0.032);
      this.pendingCameraShake = Math.max(this.pendingCameraShake, 0.45);
      this.events.emit({ type: 'CRYO_RUPTURE', position: { x: p.x, y: 0.9, z: p.z } });

      const freezeRadius = 5.2;
      for (const target of allDamageables) {
        if (target.id === prop.id || !target.isAlive()) continue;
        const dist = Math.hypot(target.position.x - p.x, target.position.z - p.z);
        if (dist <= freezeRadius + target.radius) {
          _tmpDir.set(target.position.x - p.x, 0.2, target.position.z - p.z).normalize();
          const res = target.applyDamage({
            amount: 46,
            damageType: 'cryo',
            sourceWeapon: 'shotgun',
            origin: center.clone(),
            hitPoint: new THREE.Vector3(target.position.x, 1.0, target.position.z),
            direction: _tmpDir.clone(),
            applyCryoDuration: 5.5,
          });
          if (res.appliedDamage > 0) {
            this.vfx.emitDamageNumber({
              worldX: target.position.x,
              worldY: target.height + 0.5,
              worldZ: target.position.z,
              text: `${res.appliedDamage}`,
              subText: 'FROZEN',
              style: 'cryo',
              isBold: true,
            });
          }
        }
      }
    } else {
      // High-Voltage Capacitor Pylon overload -> 3 high-voltage lightning arcs + shatter
      this.vfx.spawnScorchDecal(p.x, p.z, 1.8, 26);
      this.vfx.spawnShockwaveRing(p.x, p.z, 0x00e5ff, 4.6);
      this.vfx.spawnSparks(center, _up, 0x7defff, 30, 5.0, 12.0);
      this.vfx.spawnDebris(center, 0x2a3648, 14, 0.6, 1.4);
      this.vfx.spawnDynamicLight(center, 0x00e5ff, 38, 18, 0.28, 3);
      this.pendingCameraShake = Math.max(this.pendingCameraShake, 0.48);
      this.pendingHitStop = Math.max(this.pendingHitStop, 0.032);
      this.triggerCapacitorDischarge(prop, true, allDamageables);
    }
  }

  private lastKnownDamageables: Damageable[] = [];

  private triggerCapacitorDischarge(
    prop: HazardProp,
    isOverload: boolean,
    explicitList?: Damageable[],
  ): void {
    const list = explicitList ?? this.lastKnownDamageables;
    const p = prop.position;
    const origin = new THREE.Vector3(p.x, 1.55, p.z);
    const isWet = this.sector.isPositionWet(p.x, p.z);
    const range = isWet ? 10.5 : 7.5;

    if (isWet) {
      this.vfx.spawnPuddleElectricRipple(p.x, p.z, 3.6);
    }

    // Pick up to 3 closest live targets within arc radius
    const candidates: Array<{ target: Damageable; dist: number }> = [];
    for (const t of list) {
      if (t.id === prop.id || !t.isAlive() || t.kind === 'cover') continue;
      const dist = Math.hypot(t.position.x - p.x, t.position.z - p.z);
      if (dist <= range) {
        candidates.push({ target: t, dist });
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);

    const maxArcs = 3;
    const dmgBase = isOverload ? 68 : 28;
    for (let i = 0; i < Math.min(maxArcs, candidates.length); i++) {
      const t = candidates[i].target;
      const dst = new THREE.Vector3(t.position.x, t.height * 0.65, t.position.z);
      this.vfx.spawnArcLightning(origin, dst, 0x7defff, 0.36, 0.24);
      if (this.sector.isPositionWet(t.position.x, t.position.z)) {
        this.vfx.spawnPuddleElectricRipple(t.position.x, t.position.z, 2.4);
      }

      const res = t.applyDamage({
        amount: dmgBase,
        damageType: 'arc',
        sourceWeapon: 'arc_smg',
        origin,
        hitPoint: dst,
        direction: _tmpDir.subVectors(dst, origin).normalize().clone(),
        applyShockDuration: 2.2,
      });
      if (res.appliedDamage > 0) {
        this.vfx.emitDamageNumber({
          worldX: t.position.x,
          worldY: t.height + 0.45,
          worldZ: t.position.z,
          text: `${res.appliedDamage}`,
          subText: res.wasWetSynergy ? 'WET ARC!' : 'OVERLOAD',
          style: res.wasWetSynergy ? 'arc_wet' : 'arc',
          isBold: true,
        });
      }
    }

    this.events.emit({
      type: 'ARC_CHAIN',
      position: { x: p.x, y: 1.4, z: p.z },
      isWet,
    });
  }

  public update(dt: number, elapsedTime: number, allDamageables: Damageable[]): void {
    this.lastKnownDamageables = allDamageables;

    // Cover subtle hit wobble recovery
    for (let i = 0; i < this.covers.length; i++) {
      const c = this.covers[i];
      if (c.stage < 3 && c.hitFlashTimer > 0) {
        c.hitFlashTimer = Math.max(0, c.hitFlashTimer - dt);
        const k = c.hitFlashTimer / 0.08;
        c.group.position.x = c.position.x + Math.sin(elapsedTime * 90) * k * 0.03;
      } else {
        c.group.position.x = c.position.x;
      }
    }

    // Hazards fuse countdown, hit-flash, & capacitor pulse
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      if (h.destroyed) continue;

      if (h.arcCooldown > 0) h.arcCooldown = Math.max(0, h.arcCooldown - dt);

      if (h.fuseTimer > 0) {
        h.fuseTimer -= dt;
        h.glowMat.emissiveIntensity = 8.0;
        if (h.fuseTimer <= 0) {
          this.detonateHazard(h, allDamageables);
        }
        continue;
      }

      if (h.hitFlashTimer > 0) {
        h.hitFlashTimer = Math.max(0, h.hitFlashTimer - dt);
        const f = h.hitFlashTimer / 0.09;
        h.group.scale.setScalar(1 + f * 0.07);
        h.glowMat.emissiveIntensity = h.baseEmissive + f * 5.0;
      } else {
        h.group.scale.setScalar(1);
        const pulse = h.hazardType === 'capacitor_pylon' ? Math.sin(elapsedTime * 5 + i) * 0.55 : 0;
        h.glowMat.emissiveIntensity = h.baseEmissive + pulse;
      }
    }
  }

  public consumeHitStop(): number {
    const v = this.pendingHitStop;
    this.pendingHitStop = 0;
    return v;
  }

  public consumeCameraShake(): number {
    const v = this.pendingCameraShake;
    this.pendingCameraShake = 0;
    return v;
  }

  public getActiveColliders(out: AABB2D[]): void {
    for (let i = 0; i < this.covers.length; i++) {
      if (this.covers[i].stage < 3) out.push(this.covers[i].aabb);
    }
    for (let i = 0; i < this.hazards.length; i++) {
      if (!this.hazards[i].destroyed) out.push(this.hazards[i].aabb);
    }
  }

  public getDamageables(out: Damageable[]): void {
    for (let i = 0; i < this.covers.length; i++) {
      if (this.covers[i].stage < 3) out.push(this.covers[i].damageable);
    }
    for (let i = 0; i < this.hazards.length; i++) {
      if (!this.hazards[i].destroyed) out.push(this.hazards[i].damageable);
    }
  }

  public getIntactCoverDamageables(): Damageable[] {
    const list: Damageable[] = [];
    for (let i = 0; i < this.covers.length; i++) {
      if (this.covers[i].stage < 3) list.push(this.covers[i].damageable);
    }
    return list;
  }

  public restockHazards(): void {
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      if (!h.destroyed) continue;
      h.hp = h.maxHp;
      h.damageable.hp = h.maxHp;
      h.destroyed = false;
      h.fuseTimer = 0;
      h.arcCooldown = 0;
      h.hitFlashTimer = 0;
      h.group.visible = true;
      h.group.scale.setScalar(1);
      h.glowMat.emissiveIntensity = h.baseEmissive;
    }
  }

  public getCoverStage(id: string): 1 | 2 | 3 {
    for (let i = 0; i < this.covers.length; i++) {
      if (this.covers[i].id === id) return this.covers[i].stage;
    }
    return 3;
  }

  public getCounts(): {
    hazardsCleared: number;
    hazardsTotal: number;
    coverDestroyed: number;
    coverTotal: number;
  } {
    let hazardsCleared = 0;
    for (let i = 0; i < this.hazards.length; i++) {
      if (this.hazards[i].destroyed) hazardsCleared++;
    }
    let coverDestroyed = 0;
    for (let i = 0; i < this.covers.length; i++) {
      if (this.covers[i].stage === 3) coverDestroyed++;
    }
    return {
      hazardsCleared,
      hazardsTotal: this.hazards.length,
      coverDestroyed,
      coverTotal: this.covers.length,
    };
  }

  public reset(): void {
    for (let i = 0; i < this.covers.length; i++) {
      const c = this.covers[i];
      c.hp = c.maxHp;
      c.damageable.hp = c.maxHp;
      c.stage = 1;
      c.aabb.damageStage = 1;
      c.hitFlashTimer = 0;
      c.group.visible = true;
      c.group.position.copy(c.position);
      c.intactGroup.visible = true;
      c.damagedGroup.visible = false;
    }
    for (let i = 0; i < this.hazards.length; i++) {
      const h = this.hazards[i];
      h.hp = h.maxHp;
      h.damageable.hp = h.maxHp;
      h.destroyed = false;
      h.fuseTimer = 0;
      h.arcCooldown = 0;
      h.hitFlashTimer = 0;
      h.group.visible = true;
      h.group.scale.setScalar(1);
      h.glowMat.emissiveIntensity = h.baseEmissive;
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.parent?.remove(this.group);
  }
}
