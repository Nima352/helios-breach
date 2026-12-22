import * as THREE from 'three';
import type {
  CampaignAudioHooks,
  MissionDefinition,
  ObjectiveStageDef,
  ObjectiveWaypointProjection,
} from '../../types/campaign';
import type { Damageable, DamagePacket, DamageResult } from '../../types/combat';
import type { AABB2D } from '../../types/game';
import type { CombatVFX } from '../combat/CombatVFX';
import { ENCRYPTED_LOG_MAP } from './MissionRegistry';

interface ObjectiveNodeProp {
  id: string;
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  beamLine: THREE.Line;
  position: THREE.Vector3;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlashTimer: number;
  aabb: AABB2D;
  damageable: Damageable;
}

interface HackZoneProp {
  group: THREE.Group;
  position: THREE.Vector3;
  radius: number;
  ringMesh: THREE.Mesh;
  scanMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  scanMat: THREE.MeshBasicMaterial;
}

interface ReactorCoreProp {
  group: THREE.Group;
  position: THREE.Vector3;
  outerRing: THREE.Mesh;
  innerCore: THREE.Mesh;
  ventRing: THREE.Mesh;
  ventMat: THREE.MeshBasicMaterial;
  coreMat: THREE.MeshStandardMaterial;
  aabb: AABB2D;
  hp: number;
  maxHp: number;
  ventCooldown: number;
  ventMaxCooldown: number;
}

interface ExtractPadProp {
  group: THREE.Group;
  position: THREE.Vector3;
  radius: number;
  ringMesh: THREE.Mesh;
  beamMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  beamMat: THREE.MeshBasicMaterial;
}

interface BlackBoxKioskProp {
  logId: string;
  logCode: string;
  group: THREE.Group;
  beaconMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  position: THREE.Vector3;
  collected: boolean;
}

const _proj = new THREE.Vector3();

/**
 * Builds and manages all 3D interactive mission objective props, Reactor Core defense,
 * hidden Black-Box Log kiosks, and screen-projected 3D Waypoints + Off-Screen Edge Chevrons.
 * Strictly disposes every created geometry & material on stage/mission teardown (zero leaks).
 */
export class ObjectiveSystem {
  public readonly group = new THREE.Group();

  private readonly stageDisposables: Array<{ dispose: () => void }> = [];
  private readonly logDisposables: Array<{ dispose: () => void }> = [];

  private readonly nodes: ObjectiveNodeProp[] = [];
  private hackZone: HackZoneProp | null = null;
  private reactorCore: ReactorCoreProp | null = null;
  private extractPad: ExtractPadProp | null = null;
  private blackBox: BlackBoxKioskProp | null = null;

  private activeStage: ObjectiveStageDef | null = null;
  private stageProgress = 0;
  private stageTarget = 1;
  private hackTickAccum = 0;
  private extractTickAccum = 0;

  constructor(
    scene: THREE.Scene,
    private readonly vfx: CombatVFX,
    private readonly audioHooks: CampaignAudioHooks,
  ) {
    scene.add(this.group);
  }

  private trackStage<T extends { dispose: () => void }>(d: T): T {
    this.stageDisposables.push(d);
    return d;
  }

  private trackLog<T extends { dispose: () => void }>(d: T): T {
    this.logDisposables.push(d);
    return d;
  }

  /** Spawns optional mission Black-Box Encrypted Log Kiosk if mission carries one. */
  public setupMissionBlackBox(mission: MissionDefinition, alreadyCollected: boolean): void {
    this.clearBlackBox();
    if (!mission.blackBoxLogId || !mission.blackBoxPosition) return;
    const def = ENCRYPTED_LOG_MAP[mission.blackBoxLogId];
    if (!def) return;

    const grp = new THREE.Group();
    const pos = new THREE.Vector3(mission.blackBoxPosition.x, 0, mission.blackBoxPosition.z);
    grp.position.copy(pos);

    const pedMat = this.trackLog(
      new THREE.MeshStandardMaterial({
        color: 0x1c2432,
        roughness: 0.4,
        metalness: 0.82,
      }),
    );
    const amberMat = this.trackLog(
      new THREE.MeshStandardMaterial({
        color: alreadyCollected ? 0x10b981 : 0xffb84d,
        emissive: new THREE.Color(alreadyCollected ? 0x10b981 : 0xff9d00),
        emissiveIntensity: alreadyCollected ? 1.2 : 3.0,
        roughness: 0.2,
        metalness: 0.3,
      }),
    );
    const ringMat = this.trackLog(
      new THREE.MeshBasicMaterial({
        color: alreadyCollected ? 0x10b981 : 0xff9d00,
        transparent: true,
        opacity: alreadyCollected ? 0.28 : 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    const ped = new THREE.Mesh(this.trackLog(new THREE.BoxGeometry(1.1, 1.35, 1.1)), pedMat);
    ped.position.y = 0.68;
    ped.castShadow = true;
    grp.add(ped);

    const beaconMesh = new THREE.Mesh(this.trackLog(new THREE.OctahedronGeometry(0.36, 0)), amberMat);
    beaconMesh.position.y = 1.95;
    grp.add(beaconMesh);

    const ringMesh = new THREE.Mesh(this.trackLog(new THREE.RingGeometry(1.05, 1.22, 24)), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.08;
    grp.add(ringMesh);

    this.group.add(grp);
    this.blackBox = {
      logId: def.id,
      logCode: def.code,
      group: grp,
      beaconMesh,
      ringMesh,
      position: pos,
      collected: alreadyCollected,
    };
  }

  /** Builds 3D props for the active objective stage after disposing any previous stage's props. */
  public setupStage(stage: ObjectiveStageDef, missionLevel: number): void {
    this.clearStageProps();
    this.activeStage = stage;
    this.stageProgress = 0;
    this.stageTarget = Math.max(1, stage.targetValue);
    this.hackTickAccum = 0;
    this.extractTickAccum = 0;

    if (stage.type === 'hack_terminal') {
      const p = stage.positions[0] ?? { x: 0, z: -8 };
      this.buildHackTerminal(p.x, p.z);
    } else if (stage.type === 'destroy_nodes') {
      const nodeHp = Math.round(240 + missionLevel * 28);
      for (let i = 0; i < stage.positions.length; i++) {
        const p = stage.positions[i];
        this.buildDestroyNode(`obj_node_${i}`, p.x, p.z, nodeHp);
      }
      this.stageTarget = Math.max(1, stage.positions.length);
    } else if (stage.type === 'defend_core') {
      const p = stage.positions[0] ?? { x: 0, z: 0 };
      this.buildReactorCore(p.x, p.z, Math.round(900 + missionLevel * 35));
    } else if (stage.type === 'extract') {
      const p = stage.positions[0] ?? { x: 0, z: 0 };
      this.buildExtractPad(p.x, p.z);
    }
  }

  private buildHackTerminal(x: number, z: number): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const baseMat = this.trackStage(
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.38, metalness: 0.8 }),
    );
    const screenMat = this.trackStage(
      new THREE.MeshStandardMaterial({
        color: 0x7ceeff,
        emissive: new THREE.Color(0x00d4ff),
        emissiveIntensity: 2.8,
        roughness: 0.15,
      }),
    );

    const pylon = new THREE.Mesh(this.trackStage(new THREE.BoxGeometry(1.1, 2.2, 0.85)), baseMat);
    pylon.position.y = 1.1;
    pylon.castShadow = true;
    grp.add(pylon);

    const holoScreen = new THREE.Mesh(this.trackStage(new THREE.BoxGeometry(0.95, 0.72, 0.08)), screenMat);
    holoScreen.position.set(0, 2.55, 0);
    grp.add(holoScreen);

    const ringMat = this.trackStage(
      new THREE.MeshBasicMaterial({
        color: 0x00d4ff,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const ringMesh = new THREE.Mesh(this.trackStage(new THREE.RingGeometry(3.62, 3.85, 40)), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.075;
    grp.add(ringMesh);

    const scanMat = this.trackStage(
      new THREE.MeshBasicMaterial({
        color: 0x00d4ff,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const scanMesh = new THREE.Mesh(
      this.trackStage(new THREE.CylinderGeometry(3.8, 3.8, 1.5, 32, 1, true)),
      scanMat,
    );
    scanMesh.position.y = 0.75;
    grp.add(scanMesh);

    this.group.add(grp);
    this.hackZone = {
      group: grp,
      position: new THREE.Vector3(x, 0, z),
      radius: 3.85,
      ringMesh,
      scanMesh,
      ringMat,
      scanMat,
    };
  }

  private buildDestroyNode(id: string, x: number, z: number, maxHp: number): void {
    const grp = new THREE.Group();
    const pos = new THREE.Vector3(x, 0, z);
    grp.position.copy(pos);

    const frameMat = this.trackStage(
      new THREE.MeshStandardMaterial({ color: 0x242c3b, roughness: 0.42, metalness: 0.82 }),
    );
    const coreMat = this.trackStage(
      new THREE.MeshStandardMaterial({
        color: 0xff9b3d,
        emissive: new THREE.Color(0xff5a12),
        emissiveIntensity: 3.0,
        roughness: 0.2,
      }),
    );
    const ringMat = this.trackStage(
      new THREE.MeshBasicMaterial({
        color: 0xff6a00,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    const base = new THREE.Mesh(this.trackStage(new THREE.CylinderGeometry(0.95, 1.2, 0.75, 8)), frameMat);
    base.position.y = 0.38;
    base.castShadow = true;
    grp.add(base);

    const coreMesh = new THREE.Mesh(this.trackStage(new THREE.OctahedronGeometry(0.75, 0)), coreMat);
    coreMesh.position.y = 1.95;
    grp.add(coreMesh);

    const ringMesh = new THREE.Mesh(this.trackStage(new THREE.TorusGeometry(1.15, 0.08, 6, 20)), ringMat);
    ringMesh.position.y = 1.95;
    grp.add(ringMesh);

    // Tether beam pointing toward arena core
    const lineGeo = this.trackStage(new THREE.BufferGeometry());
    const pts = new Float32Array([x, 2.0, z, 0, 3.6, -12]);
    lineGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const lineMat = this.trackStage(
      new THREE.LineBasicMaterial({
        color: 0xff6a00,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
      }),
    );
    const beamLine = new THREE.Line(lineGeo, lineMat);
    this.group.add(grp, beamLine);

    const aabb: AABB2D = {
      id,
      minX: x - 1.15,
      maxX: x + 1.15,
      minZ: z - 1.15,
      maxZ: z + 1.15,
      height: 2.8,
      isDestructible: true,
    };

    const node: ObjectiveNodeProp = {
      id,
      group: grp,
      coreMesh,
      ringMesh,
      beamLine,
      position: pos,
      hp: maxHp,
      maxHp,
      destroyed: false,
      hitFlashTimer: 0,
      aabb,
      damageable: null as unknown as Damageable,
    };

    node.damageable = {
      id,
      kind: 'hazard',
      position: node.position,
      radius: 1.25,
      height: 2.8,
      hp: node.hp,
      maxHp: node.maxHp,
      shield: 0,
      maxShield: 0,
      isConductive: true,
      isWet: false,
      isAlive: () => !node.destroyed,
      getCritCenter: (out) => out.set(node.position.x, 1.95, node.position.z),
      applyDamage: (packet: DamagePacket): DamageResult => {
        if (node.destroyed) {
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
        const dmg = Math.max(1, Math.round(packet.amount));
        node.hp = Math.max(0, node.hp - dmg);
        node.damageable.hp = node.hp;
        node.hitFlashTimer = 0.1;

        this.vfx.emitDamageNumber({
          worldX: packet.hitPoint.x,
          worldY: Math.max(1.5, packet.hitPoint.y),
          worldZ: packet.hitPoint.z,
          text: String(dmg),
          style: packet.isCrit ? 'crit' : 'thermal',
          isBold: Boolean(packet.isCrit),
        });

        let killed = false;
        if (node.hp <= 0) {
          killed = true;
          this.destroyNode(node);
        }

        return {
          appliedDamage: dmg,
          shieldDamage: 0,
          hpDamage: dmg,
          killed,
          wasCrit: Boolean(packet.isCrit),
          wasWetSynergy: false,
          wasCryoShatter: false,
          remainingHp: node.hp,
          remainingShield: 0,
        };
      },
    };

    this.nodes.push(node);
  }

  private destroyNode(node: ObjectiveNodeProp): void {
    if (node.destroyed) return;
    node.destroyed = true;
    node.hp = 0;
    node.damageable.hp = 0;
    node.group.visible = false;
    node.beamLine.visible = false;

    this.vfx.spawnShockwave(node.position.x, node.position.z, 5.2, 0xff6a00);
    this.vfx.spawnImpactSparks(node.position.x, 1.9, node.position.z, 0, 1, 0, 0xff9d00, 24);
    this.vfx.spawnDebrisBurst(node.position.x, 1.5, node.position.z, 12, 0x2d3748, 8);
    this.vfx.emitDamageNumber({
      worldX: node.position.x,
      worldY: 2.8,
      worldZ: node.position.z,
      text: 'CONDUIT SHATTERED',
      style: 'overcharge',
      isBold: true,
    });
    this.audioHooks.onNodeDestroyed();

    // Update stage progress count
    let destroyedCount = 0;
    for (let i = 0; i < this.nodes.length; i++) {
      if (this.nodes[i].destroyed) destroyedCount++;
    }
    this.stageProgress = destroyedCount;
  }

  private buildReactorCore(x: number, z: number, maxHp: number): void {
    const grp = new THREE.Group();
    const pos = new THREE.Vector3(x, 0, z);
    grp.position.copy(pos);

    const armorMat = this.trackStage(
      new THREE.MeshStandardMaterial({ color: 0x26201f, roughness: 0.4, metalness: 0.85 }),
    );
    const coreMat = this.trackStage(
      new THREE.MeshStandardMaterial({
        color: 0xffaa44,
        emissive: new THREE.Color(0xff5a00),
        emissiveIntensity: 3.1,
        roughness: 0.18,
      }),
    );
    const ventMat = this.trackStage(
      new THREE.MeshBasicMaterial({
        color: 0xff6a00,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    const base = new THREE.Mesh(this.trackStage(new THREE.CylinderGeometry(2.1, 2.5, 1.1, 8)), armorMat);
    base.position.y = 0.55;
    base.castShadow = true;
    grp.add(base);

    const innerCore = new THREE.Mesh(this.trackStage(new THREE.CylinderGeometry(1.15, 1.15, 3.6, 12)), coreMat);
    innerCore.position.y = 2.6;
    grp.add(innerCore);

    const cap = new THREE.Mesh(this.trackStage(new THREE.CylinderGeometry(1.9, 1.6, 0.8, 8)), armorMat);
    cap.position.y = 4.6;
    grp.add(cap);

    const outerRing = new THREE.Mesh(this.trackStage(new THREE.TorusGeometry(2.15, 0.16, 8, 24)), armorMat);
    outerRing.position.y = 2.6;
    outerRing.rotation.x = Math.PI / 2;
    grp.add(outerRing);

    const ventRing = new THREE.Mesh(this.trackStage(new THREE.RingGeometry(4.3, 4.65, 36)), ventMat);
    ventRing.rotation.x = -Math.PI / 2;
    ventRing.position.y = 0.08;
    grp.add(ventRing);

    this.group.add(grp);
    this.reactorCore = {
      group: grp,
      position: pos,
      outerRing,
      innerCore,
      ventRing,
      ventMat,
      coreMat,
      aabb: {
        id: 'reactor_core_obj',
        minX: x - 2.3,
        maxX: x + 2.3,
        minZ: z - 2.3,
        maxZ: z + 2.3,
        height: 5.0,
      },
      hp: maxHp,
      maxHp,
      ventCooldown: 0,
      ventMaxCooldown: 16,
    };
  }

  private buildExtractPad(x: number, z: number): void {
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);

    const ringMat = this.trackStage(
      new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const beamMat = this.trackStage(
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    const ringMesh = new THREE.Mesh(this.trackStage(new THREE.RingGeometry(2.9, 3.25, 36)), ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = 0.08;
    grp.add(ringMesh);

    const beamMesh = new THREE.Mesh(
      this.trackStage(new THREE.CylinderGeometry(2.9, 3.1, 14, 24, 1, true)),
      beamMat,
    );
    beamMesh.position.y = 7.0;
    grp.add(beamMesh);

    this.group.add(grp);
    this.extractPad = {
      group: grp,
      position: new THREE.Vector3(x, 0, z),
      radius: 3.3,
      ringMesh,
      beamMesh,
      ringMat,
      beamMat,
    };
  }

  // ── RUNTIME QUERIES & INTERACTIONS ────────────────────────────────

  public getActiveColliders(out: AABB2D[]): void {
    for (let i = 0; i < this.nodes.length; i++) {
      if (!this.nodes[i].destroyed) out.push(this.nodes[i].aabb);
    }
    if (this.reactorCore) {
      out.push(this.reactorCore.aabb);
    }
  }

  public getDamageables(out: Damageable[]): void {
    for (let i = 0; i < this.nodes.length; i++) {
      if (!this.nodes[i].destroyed) out.push(this.nodes[i].damageable);
    }
  }

  public getDefendTargetPosition(): { x: number; z: number } | null {
    if (!this.reactorCore) return null;
    return { x: this.reactorCore.position.x, z: this.reactorCore.position.z };
  }

  public damageReactorCore(amount: number): boolean {
    if (!this.reactorCore || this.reactorCore.hp <= 0) return false;
    this.reactorCore.hp = Math.max(0, this.reactorCore.hp - amount);
    this.reactorCore.coreMat.emissive.setHex(0xff1e3c);
    return this.reactorCore.hp <= 0;
  }

  public getCoreIntegrity(): { hp: number; maxHp: number; ratio: number } | null {
    if (!this.reactorCore) return null;
    return {
      hp: Math.round(this.reactorCore.hp),
      maxHp: this.reactorCore.maxHp,
      ratio: this.reactorCore.hp / Math.max(1, this.reactorCore.maxHp),
    };
  }

  public isVentReady(): boolean {
    return this.reactorCore !== null && this.reactorCore.ventCooldown <= 0;
  }

  public getVentCooldown(): number {
    return this.reactorCore ? Math.max(0, this.reactorCore.ventCooldown) : 0;
  }

  /** Context-sensitive [E] interact: tries Black-Box Log first, then Thermal Vent Flush if near Reactor Core. */
  public tryContextInteract(
    playerPos: THREE.Vector3,
    damageables: readonly Damageable[],
  ): { kind: 'blackbox'; logId: string; logCode: string } | { kind: 'vent'; hits: number } | null {
    // 1. Check Black-Box Encrypted Log pickup (within 3.4m)
    if (this.blackBox && !this.blackBox.collected) {
      const d = Math.hypot(
        playerPos.x - this.blackBox.position.x,
        playerPos.z - this.blackBox.position.z,
      );
      if (d <= 3.4) {
        this.blackBox.collected = true;
        const mat = this.blackBox.beaconMesh.material as THREE.MeshStandardMaterial;
        mat.color.setHex(0x10b981);
        mat.emissive.setHex(0x10b981);
        mat.emissiveIntensity = 1.2;
        (this.blackBox.ringMesh.material as THREE.MeshBasicMaterial).color.setHex(0x10b981);
        this.vfx.spawnShockwave(this.blackBox.position.x, this.blackBox.position.z, 4.2, 0xff9d00);
        this.vfx.emitDamageNumber({
          worldX: this.blackBox.position.x,
          worldY: 2.5,
          worldZ: this.blackBox.position.z,
          text: `${this.blackBox.logCode} DECRYPTED`,
          subText: 'ADDED TO BLACK-BOX CODEX',
          style: 'levelup',
          isBold: true,
        });
        this.audioHooks.onLogDecrypted();
        return { kind: 'blackbox', logId: this.blackBox.logId, logCode: this.blackBox.logCode };
      }
    }

    // 2. Check Geothermal Reactor Thermal Vent Flush (within 5.5m)
    if (this.reactorCore && this.reactorCore.ventCooldown <= 0) {
      const d = Math.hypot(
        playerPos.x - this.reactorCore.position.x,
        playerPos.z - this.reactorCore.position.z,
      );
      if (d <= 5.5) {
        this.reactorCore.ventCooldown = this.reactorCore.ventMaxCooldown;
        const cx = this.reactorCore.position.x;
        const cz = this.reactorCore.position.z;
        this.vfx.spawnShockwave(cx, cz, 11.0, 0xff6a00);
        this.vfx.spawnShockwave(cx, cz, 7.5, 0xffd077);
        this.vfx.spawnImpactSparks(cx, 1.5, cz, 0, 1, 0, 0xff6a00, 32);
        this.audioHooks.onVentFlush();

        let hits = 0;
        const origin = new THREE.Vector3(cx, 1.2, cz);
        const dir = new THREE.Vector3();
        for (let i = 0; i < damageables.length; i++) {
          const t = damageables[i];
          if (t.kind !== 'enemy' || !t.isAlive()) continue;
          const dist = Math.hypot(t.position.x - cx, t.position.z - cz);
          if (dist <= 11.2) {
            dir.set(t.position.x - cx, 0, t.position.z - cz).normalize();
            t.applyDamage({
              amount: 240,
              damageType: 'thermal',
              sourceWeapon: 'micro_pod',
              origin,
              hitPoint: t.position.clone().setY(1.2),
              direction: dir,
              knockback: 14,
              applyBurnDuration: 4.0,
            });
            hits++;
          }
        }
        this.vfx.emitDamageNumber({
          worldX: cx,
          worldY: 3.4,
          worldZ: cz,
          text: 'THERMAL VENT PURGE!',
          subText: hits > 0 ? `${hits} HOSTILES INCINERATED` : 'COOLANT FLUSHED',
          style: 'thermal',
          isBold: true,
        });
        return { kind: 'vent', hits };
      }
    }

    return null;
  }

  public recordEnemyKill(): void {
    if (this.activeStage?.type === 'clear_sector') {
      this.stageProgress = Math.min(this.stageTarget, this.stageProgress + 1);
    }
  }

  public markBossDefeated(): void {
    if (this.activeStage?.type === 'boss_climax') {
      this.stageProgress = this.stageTarget;
    }
  }

  public forceCompleteStage(): void {
    if (!this.activeStage) return;
    if (this.activeStage.type === 'destroy_nodes') {
      for (let i = 0; i < this.nodes.length; i++) {
        if (!this.nodes[i].destroyed) this.destroyNode(this.nodes[i]);
      }
    }
    this.stageProgress = this.stageTarget;
  }

  public getProgress(): { current: number; target: number; fraction: number; complete: boolean } {
    const frac = Math.min(1, this.stageProgress / Math.max(1, this.stageTarget));
    return {
      current: this.stageProgress,
      target: this.stageTarget,
      fraction: frac,
      complete: this.stageProgress >= this.stageTarget,
    };
  }

  public getBlackBoxProximity(playerPos: THREE.Vector3): {
    present: boolean;
    collected: boolean;
    distance: number | null;
    canInteract: boolean;
  } {
    if (!this.blackBox) {
      return { present: false, collected: false, distance: null, canInteract: false };
    }
    if (this.blackBox.collected) {
      return { present: true, collected: true, distance: null, canInteract: false };
    }
    const dist = Math.hypot(
      playerPos.x - this.blackBox.position.x,
      playerPos.z - this.blackBox.position.z,
    );
    return {
      present: true,
      collected: false,
      distance: dist <= 16 ? Number(dist.toFixed(1)) : null,
      canInteract: dist <= 3.4,
    };
  }

  public update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    activeEnemyCount: number,
    pendingEnemyCount: number,
  ): { stageCompleted: boolean; isExtracting: boolean } {
    let isExtracting = false;

    // Animate Black-Box Kiosk
    if (this.blackBox) {
      this.blackBox.beaconMesh.rotation.y = elapsedTime * 2.2;
      this.blackBox.beaconMesh.position.y = 1.95 + Math.sin(elapsedTime * 3.0) * 0.14;
      const pulse = 1.0 + Math.sin(elapsedTime * 4.0) * 0.08;
      this.blackBox.ringMesh.scale.set(pulse, pulse, 1);
    }

    // Animate Destroy Nodes
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (n.destroyed) continue;
      n.coreMesh.rotation.y = elapsedTime * 1.8 + i;
      n.coreMesh.rotation.x = Math.sin(elapsedTime * 1.4 + i) * 0.3;
      n.ringMesh.rotation.x = elapsedTime * 2.1 + i;
      n.ringMesh.rotation.y = elapsedTime * 1.5;
      if (n.hitFlashTimer > 0) {
        n.hitFlashTimer = Math.max(0, n.hitFlashTimer - dt);
        const mat = n.coreMesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = 3.0 + (n.hitFlashTimer / 0.1) * 5.0;
      }
    }

    if (!this.activeStage) {
      return { stageCompleted: false, isExtracting: false };
    }

    // Stage 1: Clear Sector (also auto-completes once all spawned wave enemies are dead if target was slightly higher)
    if (this.activeStage.type === 'clear_sector') {
      if (this.stageProgress >= this.stageTarget) {
        return { stageCompleted: true, isExtracting: false };
      }
      return { stageCompleted: false, isExtracting: false };
    }

    // Stage 2: Hack Terminal (player inside 3.85m ring advances progress)
    if (this.activeStage.type === 'hack_terminal' && this.hackZone) {
      const d = Math.hypot(
        playerPos.x - this.hackZone.position.x,
        playerPos.z - this.hackZone.position.z,
      );
      const inside = d <= this.hackZone.radius;
      if (inside) {
        this.stageProgress = Math.min(this.stageTarget, this.stageProgress + dt);
        this.hackTickAccum += dt;
        if (this.hackTickAccum >= 1.15) {
          this.hackTickAccum = 0;
          this.audioHooks.onHackTick(this.stageProgress / this.stageTarget);
        }
      }
      this.hackZone.ringMat.color.setHex(inside ? 0x34f5ff : 0x00a2cc);
      this.hackZone.scanMat.opacity = inside ? 0.34 + Math.sin(elapsedTime * 8) * 0.08 : 0.12;
      this.hackZone.scanMesh.rotation.y = elapsedTime * (inside ? 2.4 : 0.7);
      return { stageCompleted: this.stageProgress >= this.stageTarget, isExtracting: false };
    }

    // Stage 3: Destroy Nodes
    if (this.activeStage.type === 'destroy_nodes') {
      return { stageCompleted: this.stageProgress >= this.stageTarget, isExtracting: false };
    }

    // Stage 4: Defend Geothermal Reactor Core
    if (this.activeStage.type === 'defend_core' && this.reactorCore) {
      this.reactorCore.outerRing.rotation.z = elapsedTime * 1.6;
      this.reactorCore.coreMat.emissive.lerp(new THREE.Color(0xff5a00), Math.min(1, dt * 4));
      if (this.reactorCore.ventCooldown > 0) {
        this.reactorCore.ventCooldown = Math.max(0, this.reactorCore.ventCooldown - dt);
      }
      this.reactorCore.ventMat.color.setHex(this.reactorCore.ventCooldown <= 0 ? 0xff9d00 : 0x475569);
      this.reactorCore.ventMat.opacity =
        this.reactorCore.ventCooldown <= 0 ? 0.55 + Math.sin(elapsedTime * 5) * 0.2 : 0.22;

      this.stageProgress = Math.min(this.stageTarget, this.stageProgress + dt);
      return { stageCompleted: this.stageProgress >= this.stageTarget, isExtracting: false };
    }

    // Stage 5: Boss Climax
    if (this.activeStage.type === 'boss_climax') {
      return {
        stageCompleted: this.stageProgress >= this.stageTarget && activeEnemyCount === 0 && pendingEnemyCount === 0
          ? true
          : this.stageProgress >= this.stageTarget,
        isExtracting: false,
      };
    }

    // Stage 6: Extract (hold inside pad for 3.0s)
    if (this.activeStage.type === 'extract' && this.extractPad) {
      const d = Math.hypot(
        playerPos.x - this.extractPad.position.x,
        playerPos.z - this.extractPad.position.z,
      );
      const inside = d <= this.extractPad.radius;
      isExtracting = inside;
      if (inside) {
        this.stageProgress = Math.min(this.stageTarget, this.stageProgress + dt);
        this.extractTickAccum += dt;
        if (this.extractTickAccum >= 0.7) {
          this.extractTickAccum = 0;
          this.audioHooks.onExtractionTick(this.stageProgress / this.stageTarget);
        }
      } else {
        this.stageProgress = Math.max(0, this.stageProgress - dt * 0.6);
      }
      const pulse = 1.0 + Math.sin(elapsedTime * (inside ? 10 : 4)) * 0.06;
      this.extractPad.ringMesh.scale.set(pulse, pulse, 1);
      this.extractPad.beamMat.opacity = inside ? 0.45 : 0.2;
      return { stageCompleted: this.stageProgress >= this.stageTarget, isExtracting };
    }

    return { stageCompleted: false, isExtracting: false };
  }

  /** Projects active 3D objective waypoints, destructible nodes, Reactor Vent & Black-Box onto 2D overlay. */
  public collectWaypointProjections(
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number,
    playerPos: THREE.Vector3,
    out: ObjectiveWaypointProjection[],
  ): void {
    out.length = 0;

    const pushTarget = (
      id: string,
      wx: number,
      wy: number,
      wz: number,
      label: string,
      colorHex: string,
      kind: ObjectiveWaypointProjection['kind'],
      subLabel?: string,
      interactPrompt?: string,
    ) => {
      const dist = Math.hypot(wx - playerPos.x, wz - playerPos.z);
      _proj.set(wx, wy, wz).project(camera);
      const inFront = _proj.z < 1;
      const sx = (_proj.x * 0.5 + 0.5) * width;
      const sy = (-_proj.y * 0.5 + 0.5) * height;
      const margin = 56;
      const onScreen =
        inFront && sx >= margin && sx <= width - margin && sy >= margin && sy <= height - margin;

      const cx = width * 0.5;
      const cy = height * 0.5;
      let dx = sx - cx;
      let dy = sy - cy;
      if (!inFront) {
        dx = -dx;
        dy = -dy;
      }
      const angleRad = Math.atan2(dy, dx);
      const rx = width * 0.44;
      const ry = height * 0.41;
      const edgeX = (cx + Math.cos(angleRad) * rx) / width;
      const edgeY = (cy + Math.sin(angleRad) * ry) / height;

      out.push({
        id,
        label,
        subLabel,
        distanceMeters: Math.round(dist),
        colorHex,
        kind,
        onScreen,
        screenX: sx,
        screenY: sy,
        edgeX: Math.max(0.05, Math.min(0.95, edgeX)),
        edgeY: Math.max(0.08, Math.min(0.92, edgeY)),
        angleRad,
        interactPrompt,
      });
    };

    if (this.hackZone) {
      pushTarget(
        'wp_hack',
        this.hackZone.position.x,
        2.9,
        this.hackZone.position.z,
        'UPLINK TERMINAL',
        '#00d4ff',
        'objective',
        'HOLD ZONE',
      );
    }

    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      if (n.destroyed) continue;
      pushTarget(
        `wp_${n.id}`,
        n.position.x,
        3.0,
        n.position.z,
        'RIFT NODE',
        '#ff6a00',
        'node',
        `${Math.round((n.hp / n.maxHp) * 100)}%`,
      );
    }

    if (this.reactorCore) {
      const dist = Math.hypot(
        this.reactorCore.position.x - playerPos.x,
        this.reactorCore.position.z - playerPos.z,
      );
      const canVent = this.reactorCore.ventCooldown <= 0 && dist <= 5.5;
      pushTarget(
        'wp_core',
        this.reactorCore.position.x,
        4.9,
        this.reactorCore.position.z,
        'REACTOR CORE',
        '#ff9d00',
        'vent',
        `${Math.round((this.reactorCore.hp / this.reactorCore.maxHp) * 100)}% HP`,
        canVent ? '[E] FLUSH THERMAL VENT' : undefined,
      );
    }

    if (this.extractPad) {
      pushTarget(
        'wp_extract',
        this.extractPad.position.x,
        2.6,
        this.extractPad.position.z,
        'EXTRACTION PAD',
        '#10b981',
        'extract',
        'HOLD 3s',
      );
    }

    if (this.blackBox && !this.blackBox.collected) {
      const dist = Math.hypot(
        this.blackBox.position.x - playerPos.x,
        this.blackBox.position.z - playerPos.z,
      );
      if (dist <= 16) {
        pushTarget(
          'wp_blackbox',
          this.blackBox.position.x,
          2.5,
          this.blackBox.position.z,
          this.blackBox.logCode,
          '#ff9d00',
          'blackbox',
          'BLACK-BOX LOG',
          dist <= 3.4 ? `[E] DECRYPT ${this.blackBox.logCode}` : undefined,
        );
      }
    }
  }

  public clearStageProps(): void {
    for (let i = 0; i < this.nodes.length; i++) {
      this.group.remove(this.nodes[i].group);
      this.group.remove(this.nodes[i].beamLine);
    }
    this.nodes.length = 0;

    if (this.hackZone) {
      this.group.remove(this.hackZone.group);
      this.hackZone = null;
    }
    if (this.reactorCore) {
      this.group.remove(this.reactorCore.group);
      this.reactorCore = null;
    }
    if (this.extractPad) {
      this.group.remove(this.extractPad.group);
      this.extractPad = null;
    }
    for (let i = 0; i < this.stageDisposables.length; i++) {
      this.stageDisposables[i].dispose();
    }
    this.stageDisposables.length = 0;
    this.activeStage = null;
    this.stageProgress = 0;
  }

  public clearBlackBox(): void {
    if (this.blackBox) {
      this.group.remove(this.blackBox.group);
      this.blackBox = null;
    }
    for (let i = 0; i < this.logDisposables.length; i++) {
      this.logDisposables[i].dispose();
    }
    this.logDisposables.length = 0;
  }

  public clearAll(): void {
    this.clearStageProps();
    this.clearBlackBox();
  }

  public dispose(): void {
    this.clearAll();
    this.group.parent?.remove(this.group);
  }
}
