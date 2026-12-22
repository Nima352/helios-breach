import * as THREE from 'three';
import type {
  BossAudioHooks,
  BossPhaseIndex,
  BossRuntimeContext,
} from '../../types/bosses';
import type { Damageable, DamagePacket, DamageResult } from '../../types/combat';
import type { CombatVFX } from '../combat/CombatVFX';
import { BaseBossController } from './BaseBossController';
import type { BossTelegraphVFX } from './BossTelegraphVFX';

type SeraphAttack =
  | 'idle'
  | 'twin_lasers'
  | 'orb_curtain'
  | 'phase_blink'
  | 'chessboard_grid'
  | 'laser_cross_spiral';

interface MirrorClone {
  id: string;
  group: THREE.Group;
  position: THREE.Vector3;
  hp: number;
  maxHp: number;
  active: boolean;
  fireCooldown: number;
  damageable: Damageable;
}

const DATA_RIBBON_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 pos = position;
    pos.x += sin(pos.y * 2.6 - uTime * 4.2) * 0.14 * (1.0 - uv.y);
    pos.z += cos(pos.y * 2.2 - uTime * 3.5) * 0.12 * (1.0 - uv.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const DATA_RIBBON_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float stream = step(0.45, fract(vUv.y * 10.0 + uTime * 2.6));
    float fade = smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.75, 1.0, vUv.y));
    float alpha = (0.35 + stream * 0.55) * fade;
    gl_FragColor = vec4(uColor * (1.1 + stream * 0.5), alpha);
  }
`;

const GLITCH_CLONE_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float jitter = step(0.86, fract(sin(uTime * 19.0 + position.y * 12.0) * 43758.5453));
    p.x += jitter * 0.16;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const GLITCH_CLONE_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float scan = 0.65 + 0.35 * sin(vUv.y * 90.0 + uTime * 18.0);
    vec3 col = mix(vec3(0.0, 0.85, 1.0), vec3(1.0, 0.18, 0.32), step(0.55, sin(uTime * 7.0 + vUv.y * 18.0)));
    gl_FragColor = vec4(col * scan * 1.35, 0.62);
  }
`;

/**
 * ACT II BOSS (M6 — Neural Archive Cathedral):
 * SERAPH-NULL // ARCHIVE SENTINEL
 * 4.8m hovering faceted obsidian diamond archon with rotating optic iris,
 * 4 articulated Wing-Pylons, orbiting shield rings & GLSL data ribbons.
 * Phase 1: Twin Sweeping Archive Lasers (clipped by cover) + Parryable Orb Curtain + Phase-Blink.
 * Phase 2: 2 Glitch-Shader Mirror Clones + Orbital Archive 6m x 6m Chessboard Grid Strike.
 * Phase 3: Central Pedestal 4-Way Spinning Laser Cross + Bullet-Hell Spiral Waves + 2 Shield Drones.
 */
export class SeraphNullBoss extends BaseBossController {
  private readonly coreGroup = new THREE.Group();
  private readonly wingPylons: THREE.Group[] = [];
  private readonly shieldRings: THREE.Mesh[] = [];
  private readonly opticIris: THREE.Mesh;
  private readonly obsidianMat: THREE.MeshStandardMaterial;
  private readonly irisMat: THREE.MeshStandardMaterial;
  private readonly ribbonMat: THREE.ShaderMaterial;
  private readonly cloneMat: THREE.ShaderMaterial;

  private readonly clones: MirrorClone[] = [];
  private readonly cloneContainer = new THREE.Group();

  private currentAttack: SeraphAttack = 'idle';
  private attackTimer = 0;
  private cooldownTimer = 1.0;
  private patternCycle = 0;

  private laserAngle = 0;
  private laserSweepDir = 1;
  private orbWaveTick = 0;
  private laserDamageCooldown = 0;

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
        bossId: 'seraph_null',
        name: 'SERAPH-NULL',
        subtitle: 'ARCHIVE SENTINEL',
        act: 2,
        actLabel: 'ACT II // NEURAL ARCHIVE CATHEDRAL',
        accentHex: '#ff2e4c',
        level,
        baseHp: 2650,
        baseShield: 850,
        radius: 1.65,
        height: 4.8,
        totalPhases: 3,
        phaseThresholds: [0.6, 0.25],
        staggerDurationSec: 4.0,
      },
      spawnPos,
    );

    this.obsidianMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x141822,
        metalness: 0.9,
        roughness: 0.16,
      }),
    );
    const chromeMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x8ea2c4,
        metalness: 0.95,
        roughness: 0.15,
      }),
    );
    this.irisMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xff2e4c,
        emissive: 0xff1e3c,
        emissiveIntensity: 2.6,
        roughness: 0.12,
      }),
    );
    const cyanHoloMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.52,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    this.ribbonMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color(0x00e5ff) },
        },
        vertexShader: DATA_RIBBON_VERT,
        fragmentShader: DATA_RIBBON_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );

    this.cloneMat = this.track(
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: GLITCH_CLONE_VERT,
        fragmentShader: GLITCH_CLONE_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );

    // --- 4.8m Hovering Faceted Obsidian Diamond Archon ---
    this.coreGroup.position.y = 2.65;
    this.root.add(this.coreGroup);

    const diamondCore = new THREE.Mesh(
      this.track(new THREE.OctahedronGeometry(1.35, 0)),
      this.obsidianMat,
    );
    diamondCore.scale.set(0.88, 1.48, 0.88);
    diamondCore.castShadow = true;
    this.coreGroup.add(diamondCore);

    // Rotating Crimson-Cyan Optic Iris
    const irisHousing = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.52, 0.08, 8, 18)),
      chromeMat,
    );
    irisHousing.position.set(0, 0.15, 0.86);
    this.opticIris = new THREE.Mesh(
      this.track(new THREE.OctahedronGeometry(0.36, 1)),
      this.irisMat,
    );
    this.opticIris.position.set(0, 0.15, 0.88);
    this.coreGroup.add(irisHousing, this.opticIris);

    // 4 Articulated Wing-Pylons
    const wingGeo = this.track(new THREE.ConeGeometry(0.38, 2.35, 4));
    const wingTipGeo = this.track(new THREE.OctahedronGeometry(0.18, 0));
    for (let i = 0; i < 4; i++) {
      const pylon = new THREE.Group();
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      pylon.position.set(Math.cos(ang) * 1.95, 0.25 + (i % 2 === 0 ? 0.3 : -0.25), Math.sin(ang) * 1.95);

      const blade = new THREE.Mesh(wingGeo, this.obsidianMat);
      blade.rotation.z = i < 2 ? -0.35 : 0.35;
      blade.castShadow = true;

      const emitter = new THREE.Mesh(wingTipGeo, this.irisMat);
      emitter.position.set(0, -1.15, 0);
      pylon.add(blade, emitter);

      this.coreGroup.add(pylon);
      this.wingPylons.push(pylon);
    }

    // 2 Orbiting Holographic Shield Rings
    for (let r = 0; r < 2; r++) {
      const ring = new THREE.Mesh(
        this.track(new THREE.TorusGeometry(1.75 + r * 0.42, 0.045, 6, 36)),
        cyanHoloMat,
      );
      ring.rotation.x = r === 0 ? Math.PI / 2.3 : -Math.PI / 3;
      this.coreGroup.add(ring);
      this.shieldRings.push(ring);
    }

    // 4 Flowing GLSL Data Ribbons hanging below core
    const ribbonGeo = this.track(new THREE.PlaneGeometry(0.28, 2.4, 2, 12));
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2;
      const rib = new THREE.Mesh(ribbonGeo, this.ribbonMat);
      rib.position.set(Math.cos(ang) * 0.68, -1.55, Math.sin(ang) * 0.68);
      rib.rotation.y = ang;
      this.coreGroup.add(rib);
    }

    // 2 Glitch-Shader Mirror Clones (Phase 2)
    this.scene.add(this.cloneContainer);
    const cloneGeo = this.track(new THREE.OctahedronGeometry(1.05, 0));
    const cloneRingGeo = this.track(new THREE.TorusGeometry(1.3, 0.05, 6, 20));
    const cloneHp = Math.round(this.maxHp * 0.08);

    for (let i = 0; i < 2; i++) {
      const grp = new THREE.Group();
      grp.visible = false;
      const body = new THREE.Mesh(cloneGeo, this.cloneMat);
      body.scale.set(0.85, 1.45, 0.85);
      body.position.y = 2.2;
      const halo = new THREE.Mesh(cloneRingGeo, this.cloneMat);
      halo.position.y = 2.2;
      halo.rotation.x = Math.PI / 2.2;
      grp.add(body, halo);
      this.cloneContainer.add(grp);

      const cPos = new THREE.Vector3();
      const clone: MirrorClone = {
        id: `${this.id}_mirror_clone_${i}`,
        group: grp,
        position: cPos,
        hp: cloneHp,
        maxHp: cloneHp,
        active: false,
        fireCooldown: 1.0,
        damageable: {
          id: `${this.id}_mirror_clone_${i}`,
          kind: 'enemy',
          position: cPos,
          radius: 1.2,
          height: 3.6,
          hp: cloneHp,
          maxHp: cloneHp,
          shield: 0,
          maxShield: 0,
          isConductive: true,
          isWet: false,
          isAlive: () => clone.active && clone.hp > 0,
          getCritCenter: (out) => out.set(clone.position.x, 2.2, clone.position.z),
          applyDamage: (pkt) => {
            if (!clone.active) {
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
            clone.hp = Math.max(0, clone.hp - d);
            const killed = clone.hp <= 0;
            if (killed) {
              clone.active = false;
              clone.group.visible = false;
              this.audio.onBossWeakpointBreak();
              this.vfx.spawnExplosion(clone.position.clone().setY(2.0), 3.2, 0x00e5ff);
              this.addPosture(28);
              this.pendingPhaseShiftCtx?.emitCallout(
                clone.position.x,
                2.8,
                clone.position.z,
                'MIRROR SHATTERED',
                'weakpoint',
                '+28% POSTURE',
              );
            }
            return {
              appliedDamage: d,
              shieldDamage: 0,
              hpDamage: d,
              killed,
              wasCrit: Boolean(pkt.isCrit),
              wasWetSynergy: false,
              wasCryoShatter: false,
              remainingHp: clone.hp,
              remainingShield: 0,
            };
          },
        },
      };
      this.clones.push(clone);
      this.extraDamageables.push(clone.damageable);
    }
  }

  protected override onPhaseEntered(phase: BossPhaseIndex, ctx: BossRuntimeContext): void {
    this.telegraph.hideAllLasers();
    this.audio.onBossLaserSweep(false);

    if (phase === 2) {
      ctx.triggerComms('boss_half_generic');
      this.spawnMirrorClones();
      this.ribbonMat.uniforms.uColor.value.setHex(0xff2e4c);
      this.currentAttack = 'idle';
      this.cooldownTimer = 0.45;
    } else if (phase === 3) {
      // Snap to central pedestal & summon 2 Shield Drones
      this.position.set(0, 0, 0);
      this.root.position.set(0, 0, 0);
      this.deactivateClones();
      this.irisMat.emissiveIntensity = 3.8;
      this.bossLight.color.setHex(0xff1a45);
      this.bossLight.intensity = 7.0;
      ctx.spawnAddEnemy({ archetypeId: 'SHIELD_DRONE', level: this.config.level, isElite: false, immediate: false });
      ctx.spawnAddEnemy({ archetypeId: 'SHIELD_DRONE', level: this.config.level, isElite: false, immediate: false });
      this.currentAttack = 'laser_cross_spiral';
      this.attackTimer = 0;
      this.orbWaveTick = 0;
      this.activeCastName = 'ARCHIVE SINGULARITY CROSS';
      this.audio.onBossTelegraph('laser');
    }
  }

  private spawnMirrorClones(): void {
    const offsets = [
      { x: -7.5, z: -4.5 },
      { x: 7.5, z: -4.5 },
    ];
    for (let i = 0; i < this.clones.length; i++) {
      const c = this.clones[i];
      c.position.set(offsets[i].x, 0, offsets[i].z);
      c.group.position.set(offsets[i].x, 0, offsets[i].z);
      c.hp = c.maxHp;
      c.active = true;
      c.fireCooldown = 1.2 + i * 0.5;
      c.group.visible = true;
      this.vfx.spawnHitSparks(new THREE.Vector3(offsets[i].x, 2.0, offsets[i].z), new THREE.Vector3(0, 1, 0), 0x00e5ff, 12);
    }
  }

  private deactivateClones(): void {
    for (const c of this.clones) {
      c.active = false;
      c.group.visible = false;
    }
  }

  protected override onEnterStagger(): void {
    this.currentAttack = 'idle';
    this.cooldownTimer = 0.8;
    this.telegraph.hideAllLasers();
    this.audio.onBossLaserSweep(false);
  }

  protected override onDeathStart(): void {
    this.deactivateClones();
    this.telegraph.hideAllLasers();
    this.audio.onBossLaserSweep(false);
  }

  protected override updateBossAI(
    dt: number,
    elapsedTime: number,
    ctx: BossRuntimeContext,
  ): void {
    this.laserDamageCooldown = Math.max(0, this.laserDamageCooldown - dt);
    this.updateMirrorClones(dt, elapsedTime, ctx);

    if (this.currentAttack === 'idle') {
      this.facePoint(ctx.playerPos.x, ctx.playerPos.z, dt * 5.0);
      // Graceful floating orbit drift
      if (this.phase < 3) {
        const orbitAngle = elapsedTime * 0.55;
        const tx = Math.cos(orbitAngle) * 6.5;
        const tz = Math.sin(orbitAngle) * 5.2 - 1.5;
        this.position.x += (tx - this.position.x) * dt * 1.4;
        this.position.z += (tz - this.position.z) * dt * 1.4;
        this.clampToArena(2.4, ctx.arenaRadius);
      }

      this.cooldownTimer -= dt;
      if (this.cooldownTimer <= 0) {
        this.startNextAttack(ctx);
      }
      return;
    }

    this.attackTimer += dt;

    if (this.currentAttack === 'twin_lasers') {
      const preview = this.attackTimer < 0.72;
      if (!preview) {
        this.laserAngle += this.laserSweepDir * dt * 0.88;
      }
      for (let i = 0; i < 2; i++) {
        const ang = this.laserAngle + (i === 0 ? -0.45 : 0.45);
        this.fireClippedLaser(i, ang, preview, 24, ctx);
      }
      if (this.attackTimer >= 3.1) {
        this.telegraph.hideAllLasers();
        this.audio.onBossLaserSweep(false);
        this.finishAttack(1.2);
      }
    } else if (this.currentAttack === 'orb_curtain') {
      this.facePoint(ctx.playerPos.x, ctx.playerPos.z, dt * 6);
      this.orbWaveTick += dt;
      if (this.orbWaveTick >= 0.42) {
        this.orbWaveTick = 0;
        const base = Math.atan2(ctx.playerPos.x - this.position.x, ctx.playerPos.z - this.position.z);
        for (let i = -2; i <= 2; i++) {
          const ang = base + i * 0.24;
          const parryable = i === 0;
          ctx.spawnLinearProjectile(
            parryable ? 'voltaic_orb' : 'phase_dart',
            this.id,
            this.position.x + Math.sin(ang) * 1.4,
            1.45,
            this.position.z + Math.cos(ang) * 1.4,
            Math.sin(ang),
            Math.cos(ang),
            parryable ? 12.0 : 15.5,
            18,
            parryable,
          );
        }
      }
      if (this.attackTimer >= 1.85) {
        this.finishAttack(1.1);
      }
    } else if (this.currentAttack === 'phase_blink') {
      if (this.attackTimer >= 0.42) {
        this.vfx.spawnHitSparks(new THREE.Vector3(this.position.x, 2.2, this.position.z), new THREE.Vector3(0, 1, 0), 0x00e5ff, 14);
        const angle = Math.atan2(ctx.playerPos.z, ctx.playerPos.x) + Math.PI + (Math.random() - 0.5) * 1.2;
        this.position.set(Math.cos(angle) * 9.5, 0, Math.sin(angle) * 8.5);
        this.clampToArena(2.6, ctx.arenaRadius);
        this.vfx.spawnHitSparks(new THREE.Vector3(this.position.x, 2.2, this.position.z), new THREE.Vector3(0, 1, 0), 0xff2e4c, 16);
        this.finishAttack(0.65);
      }
    } else if (this.currentAttack === 'chessboard_grid') {
      if (this.attackTimer >= 1.45) {
        this.finishAttack(1.3);
      }
    } else if (this.currentAttack === 'laser_cross_spiral') {
      const preview = this.attackTimer < 0.85;
      if (!preview) {
        this.laserAngle += dt * 0.62;
      }
      for (let i = 0; i < 4; i++) {
        const ang = this.laserAngle + (i * Math.PI) / 2;
        this.fireClippedLaser(i, ang, preview, 24, ctx);
      }

      // Bullet-hell spiral wave with every 4th orb parryable cyan!
      this.orbWaveTick += dt;
      if (!preview && this.orbWaveTick >= 0.34) {
        this.orbWaveTick = 0;
        const idx = Math.floor(this.attackTimer * 3);
        for (let k = 0; k < 4; k++) {
          const ang = this.laserAngle * 1.6 + (k * Math.PI) / 2 + 0.35;
          const parryable = (idx + k) % 4 === 0;
          ctx.spawnLinearProjectile(
            parryable ? 'voltaic_orb' : 'crimson_bolt',
            this.id,
            this.position.x + Math.sin(ang) * 1.5,
            1.35,
            this.position.z + Math.cos(ang) * 1.5,
            Math.sin(ang),
            Math.cos(ang),
            parryable ? 11.5 : 13.5,
            19,
            parryable,
          );
        }
      }

      if (this.attackTimer >= 5.2) {
        this.telegraph.hideAllLasers();
        this.audio.onBossLaserSweep(false);
        this.finishAttack(1.35);
      }
    }
  }

  private fireClippedLaser(
    beamIndex: number,
    angle: number,
    isPreview: boolean,
    maxDist: number,
    ctx: BossRuntimeContext,
  ): void {
    const dx = Math.sin(angle);
    const dz = Math.cos(angle);
    const clippedDist = ctx.checkSolidObstacleRay(
      this.position.x,
      this.position.z,
      dx,
      dz,
      maxDist,
    );

    this.telegraph.setLaserBeam(
      beamIndex,
      true,
      this.position.x,
      1.35,
      this.position.z,
      dx,
      dz,
      clippedDist,
      0xff2e4c,
      this.phase === 3 ? 1.15 : 1.0,
      isPreview,
    );

    if (!isPreview && this.laserDamageCooldown <= 0) {
      // Distance from player to laser segment
      const px = ctx.playerPos.x - this.position.x;
      const pz = ctx.playerPos.z - this.position.z;
      const proj = px * dx + pz * dz;
      if (proj > 0.6 && proj < clippedDist) {
        const perp = Math.abs(px * dz - pz * dx);
        if (perp < 0.92) {
          this.laserDamageCooldown = 0.28;
          ctx.damagePlayer(18, this.position.x, this.position.z, 5.5);
        }
      }
    }
  }

  private startNextAttack(ctx: BossRuntimeContext): void {
    this.attackTimer = 0;
    this.orbWaveTick = 0;
    const seq: SeraphAttack[] =
      this.phase === 1
        ? ['twin_lasers', 'orb_curtain', 'phase_blink']
        : this.phase === 2
          ? ['chessboard_grid', 'twin_lasers', 'orb_curtain', 'phase_blink']
          : ['laser_cross_spiral', 'chessboard_grid', 'orb_curtain'];
    const chosen = seq[this.patternCycle % seq.length];
    this.patternCycle++;
    this.currentAttack = chosen;

    if (chosen === 'twin_lasers') {
      this.activeCastName = 'TWIN ARCHIVE LASERS';
      this.laserAngle = Math.atan2(ctx.playerPos.x - this.position.x, ctx.playerPos.z - this.position.z);
      this.laserSweepDir = this.patternCycle % 2 === 0 ? 1 : -1;
      this.audio.onBossTelegraph('laser');
      this.audio.onBossLaserSweep(true);
    } else if (chosen === 'orb_curtain') {
      this.activeCastName = 'SERAPHIC ORB CURTAIN';
    } else if (chosen === 'phase_blink') {
      this.activeCastName = 'PHASE-BLINK';
    } else if (chosen === 'chessboard_grid') {
      this.activeCastName = 'ORBITAL ARCHIVE GRID STRIKE';
      this.spawnChessboardStrike(ctx);
    } else if (chosen === 'laser_cross_spiral') {
      this.activeCastName = 'ARCHIVE SINGULARITY CROSS';
      this.laserAngle = Math.atan2(ctx.playerPos.x - this.position.x, ctx.playerPos.z - this.position.z) + 0.4;
      this.audio.onBossTelegraph('laser');
      this.audio.onBossLaserSweep(true);
    }
  }

  private spawnChessboardStrike(ctx: BossRuntimeContext): void {
    const parity = this.patternCycle % 2;
    this.audio.onBossTelegraph('circle');
    // 6m x 6m spaced chessboard tiles across central arena
    for (let gx = -1; gx <= 1; gx++) {
      for (let gz = -1; gz <= 1; gz++) {
        if (Math.abs(gx + gz) % 2 !== parity) continue;
        const cx = gx * 6.0;
        const cz = gz * 6.0;
        this.telegraph.spawnCircleTelegraph(cx, cz, 3.1, 1.15, 0x00e5ff, (ix, iz, rad) => {
          this.vfx.spawnExplosion(new THREE.Vector3(ix, 0.5, iz), rad * 0.9, 0x00e5ff);
          ctx.onCameraShake(0.32);
          const pd = Math.hypot(ctx.playerPos.x - ix, ctx.playerPos.z - iz);
          if (pd <= rad) {
            ctx.damagePlayer(26, ix, iz, 7.0);
          }
        });
      }
    }
  }

  private updateMirrorClones(dt: number, elapsedTime: number, ctx: BossRuntimeContext): void {
    this.cloneMat.uniforms.uTime.value = elapsedTime;
    for (const c of this.clones) {
      if (!c.active) continue;
      c.group.position.y = Math.sin(elapsedTime * 3.8 + c.position.x) * 0.25;
      c.group.rotation.y += dt * 1.4;
      c.fireCooldown -= dt;
      if (c.fireCooldown <= 0) {
        c.fireCooldown = 2.1;
        const dx = ctx.playerPos.x - c.position.x;
        const dz = ctx.playerPos.z - c.position.z;
        const len = Math.hypot(dx, dz) || 1;
        ctx.spawnLinearProjectile(
          'phase_dart',
          c.id,
          c.position.x,
          1.5,
          c.position.z,
          dx / len,
          dz / len,
          14.0,
          12,
          false,
        );
      }
    }
  }

  private finishAttack(cooldown: number): void {
    this.currentAttack = 'idle';
    this.activeCastName = null;
    this.attackTimer = 0;
    this.cooldownTimer = this.phase === 3 ? cooldown * 0.75 : cooldown;
  }

  protected override updateRigVisuals(dt: number, elapsedTime: number, isIntro: boolean): void {
    this.ribbonMat.uniforms.uTime.value = elapsedTime;

    const hoverY = this.isStaggered ? 1.55 : 2.65 + Math.sin(elapsedTime * 2.8) * 0.24;
    this.coreGroup.position.y += (hoverY - this.coreGroup.position.y) * Math.min(1, dt * 7);
    this.coreGroup.rotation.z = this.isStaggered ? 0.22 : Math.sin(elapsedTime * 1.8) * 0.06;

    this.opticIris.rotation.z += dt * (this.phase === 3 ? 6.0 : 2.6);
    this.opticIris.scale.setScalar(isIntro ? 1.35 : 1.0 + Math.sin(elapsedTime * 8) * 0.1);

    for (let i = 0; i < this.wingPylons.length; i++) {
      const pylon = this.wingPylons[i];
      const ang = (i / 4) * Math.PI * 2 + elapsedTime * (this.phase === 3 ? 1.6 : 0.65);
      const radius = this.isStaggered ? 1.35 : 2.05 + Math.sin(elapsedTime * 3 + i) * 0.18;
      pylon.position.set(Math.cos(ang) * radius, Math.sin(elapsedTime * 2.5 + i) * 0.28, Math.sin(ang) * radius);
      pylon.rotation.y = -ang;
    }

    this.shieldRings[0].rotation.z += dt * 1.25;
    this.shieldRings[1].rotation.y -= dt * 1.55;

    if (this.hitFlashTimer > 0) {
      this.obsidianMat.emissive.setHex(0xffffff);
      this.obsidianMat.emissiveIntensity = 1.2;
    } else {
      this.obsidianMat.emissive.setHex(0x280612);
      this.obsidianMat.emissiveIntensity = this.phase === 3 ? 0.45 : 0.12;
    }
  }

  public override dispose(): void {
    this.cloneContainer.parent?.remove(this.cloneContainer);
    super.dispose();
  }
}
