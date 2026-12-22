import * as THREE from 'three';
import type { Damageable } from '../../types/combat';
import type { EnemyProjectileType, PlayerHitFeedback } from '../../types/enemies';
import type { AABB2D } from '../../types/game';
import type { CombatVFX } from '../combat/CombatVFX';
import type { EnemyAudioHooks } from './EnemyAudioHooks';

const PROJECTILE_POOL = 48;
const ACID_POOL_MAX = 12;
const GRAVITY = 18.0;

interface EnemyProjectileSlot {
  active: boolean;
  type: EnemyProjectileType;
  mesh: THREE.Mesh;
  ringMesh: THREE.Mesh; // Ground landing telegraph ring for acid mortars
  ringMat: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  targetX: number;
  targetZ: number;
  damage: number;
  radius: number;
  age: number;
  maxAge: number;
  parryable: boolean;
  isDeflected: boolean;
  sourceEnemyId: string;
  evadeTriggered: boolean;
}

interface AcidPoolSlot {
  active: boolean;
  group: THREE.Group;
  discMesh: THREE.Mesh;
  discMat: THREE.MeshBasicMaterial;
  bubbles: THREE.Mesh[];
  x: number;
  z: number;
  radius: number;
  age: number;
  duration: number;
  tickTimer: number;
}

export interface ProjectileCallbacks {
  onPlayerHit: (hit: PlayerHitFeedback) => void;
  onProjectileDeflected: (x: number, y: number, z: number) => void;
  onPerfectEvade: (x: number, y: number, z: number) => void;
  onHitStop: (sec: number) => void;
  onCameraShake: (trauma: number) => void;
}

export interface MortarTargetInfo {
  id: string;
  x: number;
  z: number;
}

const _originVec = new THREE.Vector3();
const _hitVec = new THREE.Vector3();
const _dirVec = new THREE.Vector3();

export class EnemyProjectileSystem {
  private readonly group = new THREE.Group();
  private readonly projectiles: EnemyProjectileSlot[] = [];
  private readonly acidPools: AcidPoolSlot[] = [];
  private readonly disposables: Array<{ dispose: () => void }> = [];

  private readonly crimsonBoltMat: THREE.MeshBasicMaterial;
  private readonly acidGlobMat: THREE.MeshBasicMaterial;
  private readonly phaseDartMat: THREE.MeshBasicMaterial;
  private readonly voltaicOrbMat: THREE.MeshBasicMaterial;
  private readonly deflectedMat: THREE.MeshBasicMaterial;

  private readonly boltGeo: THREE.BufferGeometry;
  private readonly globGeo: THREE.BufferGeometry;
  private readonly ringGeo: THREE.BufferGeometry;

  private activeCount = 0;

  constructor(
    scene: THREE.Scene,
    private readonly vfx: CombatVFX,
    private readonly audio: EnemyAudioHooks,
    private readonly callbacks: ProjectileCallbacks,
  ) {
    scene.add(this.group);

    this.boltGeo = this.track(new THREE.CylinderGeometry(0.08, 0.08, 0.85, 6));
    this.boltGeo.rotateX(Math.PI / 2);
    this.globGeo = this.track(new THREE.IcosahedronGeometry(0.24, 1));
    this.ringGeo = this.track(new THREE.RingGeometry(0.76, 1.0, 24));

    this.crimsonBoltMat = this.track(new THREE.MeshBasicMaterial({ color: 0xff2e4c }));
    this.acidGlobMat = this.track(new THREE.MeshBasicMaterial({ color: 0x84cc16 }));
    this.phaseDartMat = this.track(new THREE.MeshBasicMaterial({ color: 0xff7b00 }));
    this.voltaicOrbMat = this.track(new THREE.MeshBasicMaterial({ color: 0x00d4ff }));
    this.deflectedMat = this.track(new THREE.MeshBasicMaterial({ color: 0x7ceeff }));

    for (let i = 0; i < PROJECTILE_POOL; i++) {
      const mesh = new THREE.Mesh(this.boltGeo, this.crimsonBoltMat);
      mesh.visible = false;
      this.group.add(mesh);

      const ringMat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0x84cc16,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.y = 0.075;
      ringMesh.visible = false;
      this.group.add(ringMesh);

      this.projectiles.push({
        active: false,
        type: 'crimson_bolt',
        mesh,
        ringMesh,
        ringMat,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        targetX: 0,
        targetZ: 0,
        damage: 14,
        radius: 0.3,
        age: 0,
        maxAge: 3.0,
        parryable: true,
        isDeflected: false,
        sourceEnemyId: '',
        evadeTriggered: false,
      });
    }

    // Pre-allocate bubbling Acid Pools (5.5s duration)
    const poolTex = this.buildAcidPoolTexture();
    const poolGeo = this.track(new THREE.CircleGeometry(1.0, 22));
    const bubbleGeo = this.track(new THREE.SphereGeometry(0.11, 7, 7));
    const bubbleMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xa3e635,
        transparent: true,
        opacity: 0.85,
      }),
    );

    for (let i = 0; i < ACID_POOL_MAX; i++) {
      const grp = new THREE.Group();
      grp.visible = false;
      const discMat = this.track(
        new THREE.MeshBasicMaterial({
          map: poolTex,
          color: 0x84cc16,
          transparent: true,
          opacity: 0.86,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      );
      const discMesh = new THREE.Mesh(poolGeo, discMat);
      discMesh.rotation.x = -Math.PI / 2;
      discMesh.position.y = 0.068;
      grp.add(discMesh);

      const bubbles: THREE.Mesh[] = [];
      for (let b = 0; b < 5; b++) {
        const bm = new THREE.Mesh(bubbleGeo, bubbleMat);
        const ang = (b / 5) * Math.PI * 2;
        const r = 0.35 + (b % 2) * 0.25;
        bm.position.set(Math.cos(ang) * r, 0.09, Math.sin(ang) * r);
        grp.add(bm);
        bubbles.push(bm);
      }

      this.group.add(grp);
      this.acidPools.push({
        active: false,
        group: grp,
        discMesh,
        discMat,
        bubbles,
        x: 0,
        z: 0,
        radius: 2.35,
        age: 0,
        duration: 5.5,
        tickTimer: 0,
      });
    }
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private buildAcidPoolTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
    grad.addColorStop(0, 'rgba(190, 242, 100, 0.95)');
    grad.addColorStop(0.55, 'rgba(132, 204, 22, 0.65)');
    grad.addColorStop(0.85, 'rgba(77, 124, 15, 0.32)');
    grad.addColorStop(1, 'rgba(77, 124, 15, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    // Crisp corrosive ring rim
    ctx.strokeStyle = 'rgba(190, 242, 100, 0.72)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(tex);
    return tex;
  }

  private allocProjectile(): EnemyProjectileSlot {
    let oldest = this.projectiles[0];
    for (let i = 0; i < this.projectiles.length; i++) {
      if (!this.projectiles[i].active) return this.projectiles[i];
      if (this.projectiles[i].age > oldest.age) oldest = this.projectiles[i];
    }
    return oldest;
  }

  public spawnLinearProjectile(
    type: Exclude<EnemyProjectileType, 'acid_mortar'>,
    sourceEnemyId: string,
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    speed: number,
    damage: number,
    parryable = true,
  ): void {
    const slot = this.allocProjectile();
    const len = Math.max(0.001, Math.hypot(dirX, dirZ));
    const nx = dirX / len;
    const nz = dirZ / len;

    slot.active = true;
    slot.type = type;
    slot.sourceEnemyId = sourceEnemyId;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = nx * speed;
    slot.vy = 0;
    slot.vz = nz * speed;
    slot.targetX = x + nx * 24;
    slot.targetZ = z + nz * 24;
    slot.damage = damage;
    slot.radius = type === 'voltaic_orb' ? 0.36 : 0.28;
    slot.age = 0;
    slot.maxAge = 2.6;
    slot.parryable = parryable;
    slot.isDeflected = false;
    slot.evadeTriggered = false;

    slot.mesh.geometry = type === 'voltaic_orb' ? this.globGeo : this.boltGeo;
    slot.mesh.material =
      type === 'crimson_bolt'
        ? this.crimsonBoltMat
        : type === 'phase_dart'
          ? this.phaseDartMat
          : this.voltaicOrbMat;
    slot.mesh.scale.setScalar(type === 'phase_dart' ? 0.85 : 1.0);
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(0, Math.atan2(nx, nz), 0);
    slot.mesh.visible = true;
    slot.ringMesh.visible = false;
  }

  public spawnAcidMortar(
    sourceEnemyId: string,
    startX: number,
    startY: number,
    startZ: number,
    targetX: number,
    targetZ: number,
    damage: number,
  ): void {
    const slot = this.allocProjectile();
    const dist = Math.hypot(targetX - startX, targetZ - startZ);
    const flightTime = Math.max(0.75, Math.min(1.45, dist / 13.5));

    slot.active = true;
    slot.type = 'acid_mortar';
    slot.sourceEnemyId = sourceEnemyId;
    slot.x = startX;
    slot.y = startY;
    slot.z = startZ;
    slot.vx = (targetX - startX) / flightTime;
    slot.vz = (targetZ - startZ) / flightTime;
    slot.vy = (0.12 - startY + 0.5 * GRAVITY * flightTime * flightTime) / flightTime;
    slot.targetX = targetX;
    slot.targetZ = targetZ;
    slot.damage = damage;
    slot.radius = 0.4;
    slot.age = 0;
    slot.maxAge = flightTime + 0.15;
    slot.parryable = false;
    slot.isDeflected = false;
    slot.evadeTriggered = false;

    slot.mesh.geometry = this.globGeo;
    slot.mesh.material = this.acidGlobMat;
    slot.mesh.scale.setScalar(1.15);
    slot.mesh.position.set(startX, startY, startZ);
    slot.mesh.visible = true;

    slot.ringMesh.position.set(targetX, 0.075, targetZ);
    slot.ringMesh.scale.setScalar(0.5);
    slot.ringMesh.visible = true;
  }

  public spawnAcidPool(x: number, z: number, radius = 2.4, duration = 5.5): void {
    let slot = this.acidPools[0];
    for (let i = 0; i < this.acidPools.length; i++) {
      if (!this.acidPools[i].active) {
        slot = this.acidPools[i];
        break;
      }
      if (this.acidPools[i].age > slot.age) slot = this.acidPools[i];
    }

    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.radius = radius;
    slot.age = 0;
    slot.duration = duration;
    slot.tickTimer = 0.1;
    slot.group.position.set(x, 0, z);
    slot.group.scale.setScalar(radius);
    slot.group.visible = true;
    slot.discMat.opacity = 0.88;
  }

  public getActiveCount(): number {
    return this.activeCount;
  }

  public getActiveMortarTargets(out: MortarTargetInfo[]): void {
    out.length = 0;
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (p.active && p.type === 'acid_mortar') {
        out.push({ id: `mortar_${i}`, x: p.targetX, z: p.targetZ });
      }
    }
  }

  /** AEGIS-ZERO Overlord Implant: auto-deflects 1 incoming projectile near Kael-04. */
  public tryHarmonicAutoDeflect(playerX: number, playerZ: number): boolean {
    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active || p.isDeflected || p.type === 'acid_mortar') continue;
      const dist = Math.hypot(p.x - playerX, p.z - playerZ);
      if (dist <= 3.4) {
        p.isDeflected = true;
        p.age = 0;
        p.maxAge = 1.6;
        p.vx = -p.vx * 1.95;
        p.vz = -p.vz * 1.95;
        p.damage = Math.round(p.damage * 2.5);
        p.mesh.material = this.deflectedMat;
        p.mesh.scale.setScalar(1.35);
        this.vfx.spawnShockwaveRing(playerX, playerZ, 0xffd700, 3.6);
        this.vfx.emitDamageNumber({
          worldX: playerX,
          worldY: 2.35,
          worldZ: playerZ,
          text: 'HARMONIC PULSE',
          subText: 'AEGIS-ZERO DEFLECT',
          style: 'overlord',
          isBold: true,
        });
        this.callbacks.onProjectileDeflected(p.x, p.y, p.z);
        return true;
      }
    }
    return false;
  }

  public clearAll(): void {
    for (let i = 0; i < this.projectiles.length; i++) {
      this.projectiles[i].active = false;
      this.projectiles[i].mesh.visible = false;
      this.projectiles[i].ringMesh.visible = false;
    }
    for (let i = 0; i < this.acidPools.length; i++) {
      this.acidPools[i].active = false;
      this.acidPools[i].group.visible = false;
    }
    this.activeCount = 0;
  }

  public update(
    dt: number,
    elapsedTime: number,
    playerX: number,
    playerZ: number,
    playerRadius: number,
    playerAimYaw: number,
    playerInvulnerable: boolean,
    parryWindowActive: boolean,
    colliders: readonly AABB2D[],
    damageables: readonly Damageable[],
  ): void {
    let count = 0;

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      if (!p.active) continue;
      count++;
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.deactivateProjectile(p);
        continue;
      }

      if (p.type === 'acid_mortar') {
        p.vy -= GRAVITY * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.mesh.position.set(p.x, Math.max(0.1, p.y), p.z);
        p.mesh.rotation.x += dt * 5;
        p.mesh.rotation.y += dt * 4;

        // Expanding lime ground impact ring
        const frac = Math.min(1, p.age / Math.max(0.1, p.maxAge - 0.15));
        const rScale = 0.65 + frac * 1.8;
        p.ringMesh.scale.setScalar(rScale);
        p.ringMat.opacity = 0.35 + frac * 0.55;

        if (p.y <= 0.14) {
          // Detonate mortar -> spawn bubbling 5.5s Acid Pool + droplet burst!
          this.spawnAcidPool(p.x, p.z, 2.45, 5.5);
          this.vfx.spawnImpactSparks(p.x, 0.25, p.z, 0, 1, 0, 0x84cc16, 16);
          this.vfx.spawnShockwave(p.x, p.z, 2.6, 0x84cc16);

          const distP = Math.hypot(playerX - p.x, playerZ - p.z);
          if (distP <= 2.45 + playerRadius) {
            if (playerInvulnerable) {
              this.callbacks.onPerfectEvade(playerX, 1.4, playerZ);
            } else {
              this.callbacks.onPlayerHit({
                amount: p.damage,
                sourceX: p.x,
                sourceZ: p.z,
                isAcid: true,
              });
            }
          }
          this.deactivateProjectile(p);
        }
        continue;
      }

      // Linear projectile step (crimson_bolt / phase_dart / voltaic_orb / deflected!)
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      p.mesh.position.set(p.x, p.y, p.z);
      if (p.type === 'voltaic_orb') {
        p.mesh.rotation.y += dt * 8;
        p.mesh.rotation.z += dt * 6;
      }

      // Arena perimeter bounds check
      if (Math.abs(p.x) > 23.2 || Math.abs(p.z) > 23.2) {
        this.deactivateProjectile(p);
        continue;
      }

      // Check solid wall / intact cover collision
      let hitWall = false;
      for (let c = 0; c < colliders.length; c++) {
        const box = colliders[c];
        if (box.isDummy || box.isHazard) continue;
        if (box.isCover && box.damageStage === 3) continue;
        if (
          p.x >= box.minX - p.radius &&
          p.x <= box.maxX + p.radius &&
          p.z >= box.minZ - p.radius &&
          p.z <= box.maxZ + p.radius
        ) {
          this.vfx.spawnImpactSparks(
            p.x,
            p.y,
            p.z,
            -Math.sign(p.vx),
            0.3,
            -Math.sign(p.vz),
            p.isDeflected ? 0x00e5ff : 0xff2e4c,
            8,
          );
          hitWall = true;
          break;
        }
      }
      if (hitWall) {
        this.deactivateProjectile(p);
        continue;
      }

      if (p.isDeflected) {
        // Supercharged deflected bolt hits enemies & barrels at 2.5x critical damage!
        let hitTarget = false;
        for (let t = 0; t < damageables.length; t++) {
          const target = damageables[t];
          if (!target.isAlive() || target.kind === 'cover') continue;
          const dx = target.position.x - p.x;
          const dz = target.position.z - p.z;
          const rSum = target.radius + p.radius + 0.25;
          if (dx * dx + dz * dz <= rSum * rSum) {
            _originVec.set(playerX, 1.2, playerZ);
            _hitVec.set(p.x, p.y, p.z);
            _dirVec.set(p.vx, 0, p.vz).normalize();
            const superDmg = Math.round(p.damage * 2.5);
            const res = target.applyDamage({
              amount: superDmg,
              damageType: 'plasma',
              sourceWeapon: 'plasma_blade',
              origin: _originVec,
              hitPoint: _hitVec,
              direction: _dirVec,
              isCrit: true,
              knockback: 7.5,
              bypassFrontShield: true,
              fromDeflect: true,
            });
            this.vfx.spawnImpactSparks(p.x, p.y, p.z, -_dirVec.x, 0.4, -_dirVec.z, 0x00e5ff, 18);
            this.vfx.spawnShockwave(p.x, p.z, 2.2, 0x00e5ff);
            this.vfx.emitDamageNumber({
              worldX: p.x,
              worldY: p.y + 0.8,
              worldZ: p.z,
              text: `${res.appliedDamage}`,
              subText: 'PARRY CRIT!',
              style: 'deflect',
              isBold: true,
            });
            this.callbacks.onCameraShake(0.24);
            hitTarget = true;
            break;
          }
        }
        if (hitTarget) {
          this.deactivateProjectile(p);
        }
        continue;
      }

      // Check Blade Parry / Deflect envelope FIRST!
      const dxP = p.x - playerX;
      const dzP = p.z - playerZ;
      const distP = Math.hypot(dxP, dzP);

      if (parryWindowActive && p.parryable && distP <= playerRadius + p.radius + 1.55) {
        // PARRY DEFLECT! Reverse toward aim/sender at 2.2x speed as supercharged player plasma!
        const prevSpeed = Math.hypot(p.vx, p.vz);
        const newSpeed = prevSpeed * 2.2;
        const aimX = Math.sin(playerAimYaw);
        const aimZ = Math.cos(playerAimYaw);
        // Blend 65% player aim + 35% direct sender return for ultra-crisp manual targeting
        let rx = aimX * 0.7 + (-p.vx / Math.max(1, prevSpeed)) * 0.3;
        let rz = aimZ * 0.7 + (-p.vz / Math.max(1, prevSpeed)) * 0.3;
        const rLen = Math.max(0.001, Math.hypot(rx, rz));
        rx /= rLen;
        rz /= rLen;

        p.vx = rx * newSpeed;
        p.vz = rz * newSpeed;
        p.isDeflected = true;
        p.age = 0;
        p.maxAge = 1.8;
        p.mesh.material = this.deflectedMat;
        p.mesh.scale.set(1.35, 1.35, 1.65);
        p.mesh.rotation.set(0, Math.atan2(rx, rz), 0);

        this.vfx.spawnImpactSparks(p.x, p.y, p.z, rx, 0.5, rz, 0x7ceeff, 22);
        this.vfx.spawnShockwave(p.x, p.z, 2.0, 0x00e5ff);
        this.vfx.emitDamageNumber({
          worldX: playerX,
          worldY: 2.2,
          worldZ: playerZ,
          text: 'DEFLECTED!',
          style: 'deflect',
          isBold: true,
        });
        this.audio.onParry(playerX, playerZ);
        this.callbacks.onHitStop(0.05); // Crisp 50ms parry hit-stop!
        this.callbacks.onCameraShake(0.32);
        this.callbacks.onProjectileDeflected(p.x, p.y, p.z);
        continue;
      }

      // Check Player hit / Perfect Evade (Jet-Dash i-Frames)
      if (distP <= playerRadius + p.radius + 0.14) {
        if (playerInvulnerable) {
          if (!p.evadeTriggered) {
            p.evadeTriggered = true;
            this.callbacks.onPerfectEvade(playerX, 1.4, playerZ);
          }
        } else {
          this.vfx.spawnImpactSparks(p.x, p.y, p.z, -Math.sign(p.vx), 0.3, -Math.sign(p.vz), 0xff2e4c, 12);
          this.callbacks.onPlayerHit({
            amount: p.damage,
            sourceX: p.x,
            sourceZ: p.z,
            knockback: 4.5,
            isShock: p.type === 'voltaic_orb',
          });
          this.deactivateProjectile(p);
        }
      }
    }

    // Update bubbling Acid Pools (5.5s corrosive area denial)
    for (let i = 0; i < this.acidPools.length; i++) {
      const pool = this.acidPools[i];
      if (!pool.active) continue;
      pool.age += dt;
      if (pool.age >= pool.duration) {
        pool.active = false;
        pool.group.visible = false;
        continue;
      }

      const fade = pool.age > pool.duration - 1.0 ? (pool.duration - pool.age) : 1;
      pool.discMat.opacity = 0.82 * Math.max(0, fade);

      for (let b = 0; b < pool.bubbles.length; b++) {
        const phase = (elapsedTime * 2.6 + b * 1.37) % 1;
        pool.bubbles[b].scale.setScalar(0.35 + Math.sin(phase * Math.PI) * 0.9);
        pool.bubbles[b].position.y = 0.07 + phase * 0.14;
      }

      // Check player corrosion tick
      const dPlayer = Math.hypot(playerX - pool.x, playerZ - pool.z);
      if (dPlayer <= pool.radius + playerRadius * 0.5) {
        if (playerInvulnerable) {
          // Clean dash over acid pool!
        } else {
          pool.tickTimer -= dt;
          if (pool.tickTimer <= 0) {
            pool.tickTimer = 0.55;
            this.callbacks.onPlayerHit({
              amount: 6,
              sourceX: pool.x,
              sourceZ: pool.z,
              isAcid: true,
              bypassIframes: true,
            });
          }
        }
      }
    }

    this.activeCount = count;
  }

  private deactivateProjectile(p: EnemyProjectileSlot): void {
    p.active = false;
    p.mesh.visible = false;
    p.ringMesh.visible = false;
  }

  public dispose(): void {
    this.clearAll();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.group.parent?.remove(this.group);
  }
}
