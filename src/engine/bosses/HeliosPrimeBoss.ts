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

type HeliosAttack =
  | 'idle'
  | 'rift_cleave'
  | 'gravity_meteors'
  | 'conduit_barrage'
  | 'triple_blink_cleave'
  | 'event_horizon_pulses';

interface SingularityConduit {
  id: string;
  group: THREE.Group;
  tetherMesh: THREE.Mesh;
  position: THREE.Vector3;
  hp: number;
  maxHp: number;
  active: boolean;
  damageable: Damageable;
}

/**
 * ACT III FINALE BOSS (M9 — The Singularity Chamber):
 * HELIOS PRIME // THE ARCHITECT'S RIFT
 * 6.2m towering obsidian-and-brushed-gold colossus with 4 articulated multi-segment
 * IK Tendril Arms, 3-Ring Rotating Gold Astrolabe Halo around blazing Singularity Heart.
 * Phase 1 (100%-65%): Twin Rift-Scythe Cleaves + Singularity Gravity Well + 6 Astral Meteors.
 * Phase 2 (65%-30%): Invulnerable Golden Rift Aegis tethered to 3 Emergent Singularity Conduits
 *                    + Reality-Split Corridor Beams + Parryable Astral Spears -> 4.5s Astrolabe Shatter Stagger.
 * Phase 3 (30%-0%): Void-Violet vs Solar-Gold lighting shift + Triple Rift-Blink Cleave +
 *                   3 Concentric Event-Horizon Pulse Waves (Jet-Dash Perfect Evade) +
 *                   3.2s Slow-Motion Shatter flying Astrolabe Rings apart.
 */
export class HeliosPrimeBoss extends BaseBossController {
  private readonly torsoGroup = new THREE.Group();
  private readonly haloRings: THREE.Mesh[] = [];
  private readonly tendrilRoots: THREE.Group[] = [];
  private readonly tendrilTips: THREE.Group[] = [];
  private readonly aegisDome: THREE.Mesh;
  private readonly heartMesh: THREE.Mesh;

  private readonly obsidianMat: THREE.MeshStandardMaterial;
  private readonly goldMat: THREE.MeshStandardMaterial;
  private readonly heartMat: THREE.MeshStandardMaterial;
  private readonly aegisMat: THREE.MeshBasicMaterial;

  private readonly conduits: SingularityConduit[] = [];
  private readonly conduitContainer = new THREE.Group();

  private currentAttack: HeliosAttack = 'idle';
  private attackTimer = 0;
  private cooldownTimer = 1.0;
  private patternCycle = 0;

  private meteorIdx = 0;
  private pulseWaveIdx = 0;
  private blinkStrikeCount = 0;
  private phase2ConduitsActive = false;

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
        bossId: 'helios_prime',
        name: 'HELIOS PRIME',
        subtitle: "THE ARCHITECT'S RIFT",
        act: 3,
        actLabel: 'ACT III // THE SINGULARITY CHAMBER',
        accentHex: '#ffd700',
        level,
        baseHp: 3650,
        baseShield: 1150,
        radius: 2.05,
        height: 6.2,
        totalPhases: 3,
        phaseThresholds: [0.65, 0.3],
        staggerDurationSec: 4.5,
      },
      spawnPos,
    );

    this.obsidianMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x11131b,
        metalness: 0.92,
        roughness: 0.18,
      }),
    );
    this.goldMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe6b83a,
        emissive: 0x7a5400,
        emissiveIntensity: 0.45,
        metalness: 0.96,
        roughness: 0.18,
      }),
    );
    this.heartMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfff0b8,
        emissive: 0xffb703,
        emissiveIntensity: 3.4,
        roughness: 0.1,
      }),
    );
    const violetBladeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xc084fc,
        emissive: 0x9333ea,
        emissiveIntensity: 2.2,
        roughness: 0.15,
      }),
    );
    this.aegisMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffd700,
        transparent: true,
        opacity: 0.24,
        wireframe: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    // --- 6.2m Towering Obsidian & Brushed-Gold Colossus ---
    this.torsoGroup.position.y = 2.8;
    this.root.add(this.torsoGroup);

    // Sculpted Monolithic Sovereign Lower Skirt / Spine
    const lowerSpire = new THREE.Mesh(
      this.track(new THREE.ConeGeometry(1.45, 2.9, 6)),
      this.obsidianMat,
    );
    lowerSpire.rotation.x = Math.PI;
    lowerSpire.position.y = -1.15;
    lowerSpire.castShadow = true;
    this.torsoGroup.add(lowerSpire);

    // Royal Ribcage / Carapace
    const chest = new THREE.Mesh(
      this.track(new THREE.OctahedronGeometry(1.58, 1)),
      this.obsidianMat,
    );
    chest.scale.set(1.1, 1.28, 0.85);
    chest.position.y = 0.85;
    chest.castShadow = true;
    this.torsoGroup.add(chest);

    // Brushed Gold Pauldrons & Crown Crest
    for (const side of [-1, 1]) {
      const pauldron = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(1.15, 0.72, 1.25)),
        this.goldMat,
      );
      pauldron.position.set(side * 1.65, 1.55, 0);
      pauldron.rotation.z = side * -0.28;
      pauldron.castShadow = true;
      this.torsoGroup.add(pauldron);
    }

    const crownHead = new THREE.Mesh(
      this.track(new THREE.ConeGeometry(0.68, 1.45, 5)),
      this.goldMat,
    );
    crownHead.position.y = 2.55;
    this.torsoGroup.add(crownHead);

    // Blazing Singularity Heart Core
    this.heartMesh = new THREE.Mesh(
      this.track(new THREE.SphereGeometry(0.62, 16, 12)),
      this.heartMat,
    );
    this.heartMesh.position.set(0, 0.92, 0.65);
    this.torsoGroup.add(this.heartMesh);

    // 3-RING ROTATING GOLD ASTROLABE HALO (Iconic Silhouette!)
    const ringRadii = [2.35, 2.85, 3.35];
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(ringRadii[i], 0.085 - i * 0.012, 8, 42)),
        this.goldMat,
      );
      ring.position.set(0, 1.25, -0.35);
      ring.rotation.x = i * 0.52;
      ring.rotation.y = i * 0.68;
      this.torsoGroup.add(ring);
      this.haloRings.push(ring);
    }

    // 4 ARTICULATED MULTI-SEGMENT IK TENDRIL ARMS with Rift-Scythe Blades
    const segGeo = this.track(new THREE.CylinderGeometry(0.18, 0.24, 1.55, 8));
    const scytheGeo = this.track(new THREE.BoxGeometry(0.16, 1.75, 0.42));

    for (let i = 0; i < 4; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const tier = i < 2 ? 1.45 : 0.45;
      const rootArm = new THREE.Group();
      rootArm.position.set(side * 1.55, tier, 0.15);

      const upper = new THREE.Mesh(segGeo, this.obsidianMat);
      upper.position.set(side * 0.65, 0.1, 0.45);
      upper.rotation.z = side * -1.15;

      const tipGroup = new THREE.Group();
      tipGroup.position.set(side * 1.35, -0.1, 0.95);
      const lower = new THREE.Mesh(segGeo, this.goldMat);
      lower.rotation.x = Math.PI / 2.2;
      const blade = new THREE.Mesh(scytheGeo, violetBladeMat);
      blade.position.set(0, -0.45, 0.95);
      blade.rotation.x = 0.5;
      tipGroup.add(lower, blade);

      rootArm.add(upper, tipGroup);
      this.torsoGroup.add(rootArm);
      this.tendrilRoots.push(rootArm);
      this.tendrilTips.push(tipGroup);
    }

    // Phase 2 Golden Rift Aegis Shield Sphere
    this.aegisDome = new THREE.Mesh(
      this.track(new THREE.IcosahedronGeometry(3.45, 2)),
      this.aegisMat,
    );
    this.aegisDome.position.y = 0.9;
    this.aegisDome.visible = false;
    this.torsoGroup.add(this.aegisDome);

    // 3 Emergent Singularity Conduits (Phase 2 destructibles)
    this.scene.add(this.conduitContainer);
    const conduitBaseGeo = this.track(new THREE.CylinderGeometry(0.55, 0.78, 3.2, 6));
    const conduitOrbGeo = this.track(new THREE.OctahedronGeometry(0.55, 0));
    const tetherGeo = this.track(new THREE.CylinderGeometry(0.08, 0.08, 1, 6, 1, true));
    tetherGeo.rotateX(Math.PI / 2);
    tetherGeo.translate(0, 0, 0.5);

    const tetherMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffd700,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    const conduitHp = Math.round(this.maxHp * 0.085);
    for (let i = 0; i < 3; i++) {
      const grp = new THREE.Group();
      grp.visible = false;
      const pillar = new THREE.Mesh(conduitBaseGeo, this.obsidianMat);
      pillar.position.y = 1.6;
      const crystal = new THREE.Mesh(conduitOrbGeo, this.heartMat);
      crystal.position.y = 3.55;
      grp.add(pillar, crystal);

      const tether = new THREE.Mesh(tetherGeo, tetherMat);
      tether.visible = false;
      this.conduitContainer.add(grp, tether);

      const cPos = new THREE.Vector3();
      const wp: BossWeakpoint = {
        id: `${this.id}_conduit_${i}`,
        label: `SINGULARITY CONDUIT ${i + 1}`,
        hp: conduitHp,
        maxHp: conduitHp,
        destroyed: true,
        worldPos: cPos,
        radius: 1.05,
        postureBonusOnBreak: 35,
        hpChunkRatioOnBreak: 0.05,
      };
      this.weakpoints.push(wp);

      const conduit: SingularityConduit = {
        id: wp.id,
        group: grp,
        tetherMesh: tether,
        position: cPos,
        hp: conduitHp,
        maxHp: conduitHp,
        active: false,
        damageable: {
          id: wp.id,
          kind: 'hazard',
          position: cPos,
          radius: 1.05,
          height: 4.0,
          hp: conduitHp,
          maxHp: conduitHp,
          shield: 0,
          maxShield: 0,
          isConductive: true,
          isWet: false,
          isAlive: () => conduit.active && conduit.hp > 0,
          getCritCenter: (out) => out.set(conduit.position.x, 2.4, conduit.position.z),
          applyDamage: (pkt) => {
            if (!conduit.active) {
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
            const dmg = pkt.fromDeflect ? conduit.maxHp : Math.max(1, Math.round(pkt.amount));
            conduit.hp = Math.max(0, conduit.hp - dmg);
            wp.hp = conduit.hp;
            const killed = conduit.hp <= 0;
            if (killed) {
              this.destroyConduit(conduit, wp);
            }
            return {
              appliedDamage: dmg,
              shieldDamage: 0,
              hpDamage: dmg,
              killed,
              wasCrit: Boolean(pkt.isCrit) || Boolean(pkt.fromDeflect),
              wasWetSynergy: false,
              wasCryoShatter: false,
              remainingHp: conduit.hp,
              remainingShield: 0,
            };
          },
        },
      };
      this.conduits.push(conduit);
      this.extraDamageables.push(conduit.damageable);
    }
  }

  public override applyDamage(packet: DamagePacket): DamageResult {
    // Deflecting an Astral Spear during Phase 2 auto-obliterates an active Conduit!
    if (packet.fromDeflect && this.phase2ConduitsActive) {
      const idx = this.conduits.findIndex((c) => c.active);
      if (idx >= 0) {
        const c = this.conduits[idx];
        c.hp = 0;
        this.destroyConduit(c, this.weakpoints[idx]);
        return {
          appliedDamage: c.maxHp,
          shieldDamage: 0,
          hpDamage: c.maxHp,
          killed: false,
          wasCrit: true,
          wasWetSynergy: false,
          wasCryoShatter: false,
          remainingHp: this.hp,
          remainingShield: this.shield,
        };
      }
    }
    return super.applyDamage(packet);
  }

  private destroyConduit(conduit: SingularityConduit, wp: BossWeakpoint): void {
    conduit.active = false;
    conduit.group.visible = false;
    conduit.tetherMesh.visible = false;
    wp.destroyed = true;
    this.audio.onBossWeakpointBreak();
    this.vfx.spawnExplosion(conduit.position.clone().setY(2.2), 4.6, 0xffd700);
    this.pendingPhaseShiftCtx?.onCameraShake(0.48);

    const remaining = this.conduits.filter((c) => c.active).length;
    if (remaining === 0 && this.phase2ConduitsActive) {
      this.phase2ConduitsActive = false;
      this.invulnerableReason = null;
      this.aegisDome.visible = false;
      const chunk = Math.round(this.maxHp * 0.1);
      this.hp = Math.max(1, this.hp - chunk);
      this.pendingPhaseShiftCtx?.emitCallout(
        this.position.x,
        this.height + 0.8,
        this.position.z,
        'AEGIS SHATTERED!',
        'overlord',
        '4.5s ASTROLABE STAGGER',
      );
      this.triggerStagger(4.5, 'ASTROLABE SHATTER STAGGER');
    } else {
      this.pendingPhaseShiftCtx?.emitCallout(
        conduit.position.x,
        3.2,
        conduit.position.z,
        'CONDUIT DESTROYED',
        'weakpoint',
        `${remaining} REMAINING`,
      );
    }
  }

  protected override onPhaseEntered(phase: BossPhaseIndex, ctx: BossRuntimeContext): void {
    if (phase === 2) {
      ctx.triggerComms('m9_boss_half');
      this.position.set(0, 0, -2.5);
      this.root.position.set(0, 0, -2.5);
      this.activateConduitPhase();
      this.currentAttack = 'conduit_barrage';
      this.attackTimer = 0;
      this.activeCastName = 'GOLDEN RIFT AEGIS';
    } else if (phase === 3) {
      this.deactivateConduits();
      this.invulnerableReason = null;
      this.aegisDome.visible = false;
      // Dramatic Void-Violet vs Solar-Gold Lighting Shift
      ctx.setArenaLightMood(0x9b5de5, 1.38);
      this.bossLight.color.setHex(0xc084fc);
      this.bossLight.intensity = 8.5;
      this.heartMat.emissive.setHex(0xc084fc);
      this.currentAttack = 'idle';
      this.cooldownTimer = 0.4;
    }
  }

  private activateConduitPhase(): void {
    this.phase2ConduitsActive = true;
    this.invulnerableReason = 'DESTROY 3 CONDUITS';
    this.aegisDome.visible = true;
    const angles = [Math.PI * 0.18, Math.PI * 0.85, -Math.PI * 0.5];
    for (let i = 0; i < this.conduits.length; i++) {
      const c = this.conduits[i];
      const ang = angles[i];
      const cx = Math.cos(ang) * 10.5;
      const cz = Math.sin(ang) * 9.5;
      c.position.set(cx, 0, cz);
      c.group.position.set(cx, 0, cz);
      c.hp = c.maxHp;
      c.active = true;
      c.group.visible = true;
      c.tetherMesh.visible = true;
      const wp = this.weakpoints[i];
      if (wp) {
        wp.hp = c.maxHp;
        wp.destroyed = false;
      }
      this.vfx.spawnExplosion(new THREE.Vector3(cx, 1.6, cz), 3.0, 0xffd700);
    }
  }

  private deactivateConduits(): void {
    this.phase2ConduitsActive = false;
    for (let i = 0; i < this.conduits.length; i++) {
      this.conduits[i].active = false;
      this.conduits[i].group.visible = false;
      this.conduits[i].tetherMesh.visible = false;
      if (this.weakpoints[i]) this.weakpoints[i].destroyed = true;
    }
  }

  protected override onEnterStagger(): void {
    this.currentAttack = 'idle';
    this.cooldownTimer = 0.85;
  }

  protected override onDeathStart(): void {
    this.deactivateConduits();
    this.aegisDome.visible = false;
  }

  protected override updateDeathAnimation(dt: number, elapsedTime: number): void {
    // Iconic 3.2s Slow-Motion Astrolabe Ring Shatter!
    const t = Math.min(1, this.deathTimer / 3.2);
    this.torsoGroup.position.y = 2.8 + Math.sin(elapsedTime * 22) * 0.18 * (1 - t);
    this.torsoGroup.rotation.y += dt * (4.0 + t * 10.0);
    for (let i = 0; i < this.haloRings.length; i++) {
      const ring = this.haloRings[i];
      const ang = (i / 3) * Math.PI * 2 + elapsedTime * 2;
      ring.position.x += Math.cos(ang) * dt * (3.2 + i * 1.4);
      ring.position.y += dt * (2.6 + i * 0.9);
      ring.position.z += Math.sin(ang) * dt * (3.2 + i * 1.4);
      ring.rotation.x += dt * 7.5;
      ring.rotation.y += dt * 6.0;
    }
  }

  protected override updateBossAI(
    dt: number,
    elapsedTime: number,
    ctx: BossRuntimeContext,
  ): void {
    this.updateConduitTethers(elapsedTime);

    // During Phase 2 with active conduits, cycle Reality-Split Beams & Parryable Astral Spears
    if (this.phase2ConduitsActive) {
      this.facePoint(ctx.playerPos.x, ctx.playerPos.z, dt * 4);
      this.attackTimer += dt;
      if (this.attackTimer >= 1.65) {
        this.attackTimer = 0;
        const dx = ctx.playerPos.x - this.position.x;
        const dz = ctx.playerPos.z - this.position.z;
        const len = Math.hypot(dx, dz) || 1;
        this.activeCastName = 'REALITY-SPLIT SPEAR';
        // Corridor beam telegraph
        this.telegraph.spawnCorridorTelegraph(
          this.position.x,
          this.position.z,
          dx / len,
          dz / len,
          2.6,
          18,
          0.95,
          0xffd700,
          (ox, oz, ndx, ndz, width, length) => {
            const px = ctx.playerPos.x - ox;
            const pz = ctx.playerPos.z - oz;
            const proj = px * ndx + pz * ndz;
            const perp = Math.abs(px * ndz - pz * ndx);
            if (proj > 0 && proj < length && perp < width * 0.58) {
              ctx.damagePlayer(24, ox, oz, 8, 'void');
            }
            ctx.onCameraShake(0.35);
          },
        );
        // Launch Parryable Astral Spear!
        ctx.spawnLinearProjectile(
          'voltaic_orb',
          this.id,
          this.position.x + (dx / len) * 2.2,
          1.45,
          this.position.z + (dz / len) * 2.2,
          dx / len,
          dz / len,
          13.0,
          22,
          true,
        );
      }
      return;
    }

    if (this.currentAttack === 'idle') {
      this.facePoint(ctx.playerPos.x, ctx.playerPos.z, dt * 4.5);
      const dx = ctx.playerPos.x - this.position.x;
      const dz = ctx.playerPos.z - this.position.z;
      const dist = Math.hypot(dx, dz) || 1;
      if (dist > 7.5) {
        this.position.x += (dx / dist) * 3.6 * dt;
        this.position.z += (dz / dist) * 3.6 * dt;
        this.clampToArena(2.6, ctx.arenaRadius);
      }

      this.cooldownTimer -= dt;
      if (this.cooldownTimer <= 0) {
        this.startNextAttack(ctx);
      }
      return;
    }

    this.attackTimer += dt;

    if (this.currentAttack === 'rift_cleave') {
      if (this.attackTimer >= 1.15) {
        this.finishAttack(1.1);
      }
    } else if (this.currentAttack === 'gravity_meteors') {
      // Gentle Singularity Gravity Well pull toward boss center
      const pdx = this.position.x - ctx.playerPos.x;
      const pdz = this.position.z - ctx.playerPos.z;
      const dist = Math.hypot(pdx, pdz) || 1;
      if (dist > 2.8) {
        ctx.applyPlayerPull((pdx / dist) * 4.4, (pdz / dist) * 4.4);
      }

      const targetCount = Math.min(6, Math.floor(this.attackTimer / 0.34) + 1);
      while (this.meteorIdx < targetCount) {
        this.meteorIdx++;
        const mx = Math.max(-14, Math.min(14, ctx.playerPos.x + (Math.random() - 0.5) * 6.5));
        const mz = Math.max(-14, Math.min(14, ctx.playerPos.z + (Math.random() - 0.5) * 6.5));
        this.telegraph.spawnCircleTelegraph(mx, mz, 3.1, 0.95, 0xc084fc, (ix, iz, rad) => {
          this.vfx.spawnExplosion(new THREE.Vector3(ix, 0.6, iz), rad, 0xc084fc);
          this.audio.onBossSlam(0.65);
          ctx.onCameraShake(0.32);
          if (Math.hypot(ctx.playerPos.x - ix, ctx.playerPos.z - iz) <= rad) {
            ctx.damagePlayer(24, ix, iz, 7, 'void');
          }
        });
      }

      if (this.attackTimer >= 2.65) {
        this.finishAttack(1.25);
      }
    } else if (this.currentAttack === 'triple_blink_cleave') {
      const targetStep = Math.floor(this.attackTimer / 0.85) + 1;
      if (targetStep > this.blinkStrikeCount && this.blinkStrikeCount < 3) {
        this.blinkStrikeCount = targetStep;
        this.vfx.spawnHitSparks(new THREE.Vector3(this.position.x, 2.5, this.position.z), new THREE.Vector3(0, 1, 0), 0xc084fc, 16);
        // Teleport behind/flank player and cleave!
        const ang = Math.atan2(ctx.playerPos.z, ctx.playerPos.x) + (this.blinkStrikeCount * 2.1);
        this.position.set(
          ctx.playerPos.x + Math.cos(ang) * 4.2,
          0,
          ctx.playerPos.z + Math.sin(ang) * 4.2,
        );
        this.clampToArena(2.5, ctx.arenaRadius);
        this.facePoint(ctx.playerPos.x, ctx.playerPos.z, 1.0);
        const dx = ctx.playerPos.x - this.position.x;
        const dz = ctx.playerPos.z - this.position.z;
        this.telegraph.spawnCorridorTelegraph(
          this.position.x,
          this.position.z,
          dx,
          dz,
          3.4,
          9.5,
          0.55,
          0xffd700,
          (ox, oz, ndx, ndz, width, length) => {
            this.audio.onBossSlam(0.75);
            const px = ctx.playerPos.x - ox;
            const pz = ctx.playerPos.z - oz;
            const proj = px * ndx + pz * ndz;
            const perp = Math.abs(px * ndz - pz * ndx);
            if (proj > 0 && proj < length && perp < width * 0.58) {
              ctx.damagePlayer(26, ox, oz, 9, 'void');
            }
          },
        );
      }
      if (this.attackTimer >= 2.75) {
        this.finishAttack(1.2);
      }
    } else if (this.currentAttack === 'event_horizon_pulses') {
      const desiredWave = Math.min(3, Math.floor(this.attackTimer / 0.65) + 1);
      while (this.pulseWaveIdx < desiredWave) {
        this.pulseWaveIdx++;
        const color = this.pulseWaveIdx % 2 === 1 ? 0xffd700 : 0xa855f7;
        this.telegraph.spawnEnergyRing(
          this.position.x,
          this.position.z,
          17.5,
          10.8,
          26,
          color,
          1.35,
        );
        this.audio.onBossTelegraph('ring');
        ctx.onCameraShake(0.38);
      }
      if (this.attackTimer >= 2.4) {
        this.finishAttack(1.45);
      }
    }
  }

  private startNextAttack(ctx: BossRuntimeContext): void {
    this.attackTimer = 0;
    this.meteorIdx = 0;
    this.pulseWaveIdx = 0;
    this.blinkStrikeCount = 0;

    const seq: HeliosAttack[] =
      this.phase === 1
        ? ['rift_cleave', 'gravity_meteors']
        : this.phase === 2
          ? ['rift_cleave', 'gravity_meteors']
          : ['event_horizon_pulses', 'triple_blink_cleave', 'gravity_meteors'];
    const chosen = seq[this.patternCycle % seq.length];
    this.patternCycle++;
    this.currentAttack = chosen;

    if (chosen === 'rift_cleave') {
      this.activeCastName = 'TWIN RIFT-SCYTHE CLEAVES';
      const base = Math.atan2(ctx.playerPos.x - this.position.x, ctx.playerPos.z - this.position.z);
      for (const offset of [-0.34, 0.34]) {
        const ang = base + offset;
        this.telegraph.spawnCorridorTelegraph(
          this.position.x,
          this.position.z,
          Math.sin(ang),
          Math.cos(ang),
          3.2,
          12.5,
          0.78,
          0xffd700,
          (ox, oz, ndx, ndz, width, length) => {
            this.audio.onBossSlam(0.8);
            ctx.onCameraShake(0.4);
            const px = ctx.playerPos.x - ox;
            const pz = ctx.playerPos.z - oz;
            const proj = px * ndx + pz * ndz;
            const perp = Math.abs(px * ndz - pz * ndx);
            if (proj > 0 && proj < length && perp < width * 0.56) {
              ctx.damagePlayer(25, ox, oz, 8.5, 'void');
            }
          },
        );
      }
      // Also fire 1 parryable Astral Spear down the center!
      ctx.spawnLinearProjectile(
        'voltaic_orb',
        this.id,
        this.position.x + Math.sin(base) * 2.0,
        1.45,
        this.position.z + Math.cos(base) * 2.0,
        Math.sin(base),
        Math.cos(base),
        12.5,
        20,
        true,
      );
      this.audio.onBossTelegraph('corridor');
    } else if (chosen === 'gravity_meteors') {
      this.activeCastName = 'SINGULARITY WELL & ASTRAL METEORS';
      this.audio.onBossTelegraph('circle');
    } else if (chosen === 'triple_blink_cleave') {
      this.activeCastName = 'TRIPLE RIFT-BLINK CLEAVE';
    } else if (chosen === 'event_horizon_pulses') {
      this.activeCastName = 'EVENT HORIZON PULSE WAVES';
    }
  }

  private updateConduitTethers(elapsedTime: number): void {
    for (const c of this.conduits) {
      if (!c.active) continue;
      c.group.children[1].rotation.y = elapsedTime * 2.4;
      const sx = c.position.x;
      const sy = 3.5;
      const sz = c.position.z;
      const tx = this.position.x;
      const ty = 3.7;
      const tz = this.position.z;
      const dx = tx - sx;
      const dy = ty - sy;
      const dz = tz - sz;
      const dist = Math.hypot(dx, dy, dz) || 1;
      c.tetherMesh.position.set(sx, sy, sz);
      c.tetherMesh.lookAt(tx, ty, tz);
      c.tetherMesh.scale.set(1 + Math.sin(elapsedTime * 14) * 0.25, 1, dist);
    }
  }

  private finishAttack(cooldown: number): void {
    this.currentAttack = 'idle';
    this.activeCastName = null;
    this.attackTimer = 0;
    this.cooldownTimer = this.phase === 3 ? cooldown * 0.72 : cooldown;
  }

  protected override updateRigVisuals(dt: number, elapsedTime: number, isIntro: boolean): void {
    const hoverY = this.isStaggered ? 1.85 : 2.8 + Math.sin(elapsedTime * 2.2) * 0.28;
    this.torsoGroup.position.y += (hoverY - this.torsoGroup.position.y) * Math.min(1, dt * 6);
    this.torsoGroup.rotation.x = this.isStaggered ? 0.28 : 0;

    // 3-Ring Rotating Gold Astrolabe Halo
    const spinMult = this.isStaggered ? 0.2 : this.phase === 3 ? 2.4 : isIntro ? 1.8 : 1.0;
    this.haloRings[0].rotation.z += dt * 1.15 * spinMult;
    this.haloRings[1].rotation.x += dt * 0.85 * spinMult;
    this.haloRings[1].rotation.y -= dt * 1.25 * spinMult;
    this.haloRings[2].rotation.y += dt * 0.95 * spinMult;
    this.haloRings[2].rotation.z -= dt * 0.75 * spinMult;

    // Blazing Singularity Heart pulse
    const hScale = 1.0 + Math.sin(elapsedTime * 7.5) * 0.14;
    this.heartMesh.scale.setScalar(hScale);

    // 4 Multi-segment IK Tendril Arm undulation
    for (let i = 0; i < this.tendrilRoots.length; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      this.tendrilRoots[i].rotation.y = Math.sin(elapsedTime * 2.1 + i * 1.3) * 0.35 * side;
      this.tendrilRoots[i].rotation.x = Math.cos(elapsedTime * 1.8 + i) * 0.22;
      this.tendrilTips[i].rotation.x = Math.sin(elapsedTime * 3.4 + i) * 0.42;
    }

    if (this.aegisDome.visible) {
      this.aegisDome.rotation.y += dt * 0.9;
      this.aegisDome.rotation.x -= dt * 0.45;
    }

    if (this.hitFlashTimer > 0) {
      this.obsidianMat.emissive.setHex(0xffffff);
      this.obsidianMat.emissiveIntensity = 1.15;
    } else {
      this.obsidianMat.emissive.setHex(this.phase === 3 ? 0x2e1065 : 0x1a1204);
      this.obsidianMat.emissiveIntensity = this.phase === 3 ? 0.6 : 0.15;
    }
  }

  public override dispose(): void {
    this.conduitContainer.parent?.remove(this.conduitContainer);
    super.dispose();
  }
}
