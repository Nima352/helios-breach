import * as THREE from 'three';
import type { Damageable, DamagePacket } from '../../types/combat';
import type {
  EffectivePlayerStats,
  RPGAudioHooks,
  TurretHudState,
} from '../../types/rpg';
import { shortestAngleDelta } from '../physics/CollisionMath';
import type { CombatVFX } from '../combat/CombatVFX';
import type { SectorController } from '../campaign/SectorBuilder';

const MAX_TURRETS = 2;
const MAX_DECOYS = 3;
const MAX_AETHER_WAVES = 2;
const TURRET_RANGE = 16.5;

const TURRET_RING_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TURRET_RING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uProgress;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 c = vUv * 2.0 - 1.0;
    float r = length(c);
    float ring = smoothstep(0.95, 0.89, r) * smoothstep(0.76, 0.82, r);
    float inner = smoothstep(0.68, 0.64, r) * smoothstep(0.58, 0.61, r) * 0.35;

    // Angle normalized 0..1 clockwise from +Z
    float ang = (atan(c.x, c.y) + 3.14159265) / 6.2831853;
    float activeArc = step(ang, uProgress);

    float pulse = 0.85 + 0.15 * sin(uTime * 5.0);
    float alpha = (ring * (0.16 + 0.84 * activeArc) + inner) * pulse;
    if (alpha < 0.02) discard;
    vec3 col = mix(vec3(0.22, 0.28, 0.36), uColor, activeArc);
    gl_FragColor = vec4(col * (1.0 + 0.45 * activeArc), clamp(alpha, 0.0, 0.9));
  }
`;

const WAVE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const WAVE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uLife;
  varying vec2 vUv;
  void main() {
    float edge = sin(vUv.x * 3.14159265);
    float ridge = smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.35, vUv.y);
    float alpha = edge * ridge * uLife;
    if (alpha < 0.02) discard;
    vec3 col = mix(uColor, vec3(0.9, 0.99, 1.0), ridge * 0.55);
    gl_FragColor = vec4(col * 1.65, clamp(alpha, 0.0, 0.95));
  }
`;

interface TurretSlot {
  active: boolean;
  group: THREE.Group;
  headPivot: THREE.Group;
  barrelA: THREE.Mesh;
  barrelB: THREE.Mesh;
  sensorMat: THREE.MeshStandardMaterial;
  ringMat: THREE.ShaderMaterial;
  laserLine: THREE.Line;
  laserPos: Float32Array;
  laserMat: THREE.LineBasicMaterial;
  x: number;
  z: number;
  yaw: number;
  lifetime: number;
  maxLifetime: number;
  fireCooldown: number;
  barrelToggle: boolean;
  arcUpgraded: boolean;
  damagePerShot: number;
  deployAnim: number;
}

interface DecoySlot {
  active: boolean;
  group: THREE.Group;
  mat: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  timer: number;
  duration: number;
  damage: number;
  radius: number;
}

interface AetherWaveSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  traveled: number;
  maxDist: number;
  damage: number;
  hitIds: Set<string>;
}

const _origin = new THREE.Vector3();
const _target = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();

export class ActiveSkillSystem {
  private readonly root = new THREE.Group();
  private readonly turrets: TurretSlot[] = [];
  private readonly decoys: DecoySlot[] = [];
  private readonly aetherWaves: AetherWaveSlot[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly vfx: CombatVFX;
  private readonly sector: SectorController;
  private audioHooks: RPGAudioHooks;

  // Cooldown & buff states
  private turretCooldown = 0;
  private turretCooldownMax = 24;
  private bulletTimeRemaining = 0;
  private ghostShroudRemaining = 0;
  private critCounterForSolar = 0;

  constructor(
    scene: THREE.Scene,
    vfx: CombatVFX,
    sector: SectorController,
    audioHooks: RPGAudioHooks,
  ) {
    this.vfx = vfx;
    this.sector = sector;
    this.audioHooks = audioHooks;
    this.root.name = 'RPG_ActiveSkillSystem';
    scene.add(this.root);

    this.initTurretPool();
    this.initDecoyPool();
    this.initAetherWavePool();
  }

  public setAudioHooks(hooks: RPGAudioHooks): void {
    this.audioHooks = hooks;
  }

  private initTurretPool(): void {
    const legGeo = new THREE.BoxGeometry(0.11, 0.54, 0.11);
    const footGeo = new THREE.BoxGeometry(0.18, 0.06, 0.24);
    const pedestalGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.34, 8);
    const collarGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.16, 8);
    const housingGeo = new THREE.BoxGeometry(0.46, 0.28, 0.62);
    const ammoDrumGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.22, 10);
    ammoDrumGeo.rotateZ(Math.PI / 2);
    const barrelGeo = new THREE.CylinderGeometry(0.036, 0.044, 0.66, 8);
    barrelGeo.rotateX(Math.PI / 2);
    const sensorGeo = new THREE.BoxGeometry(0.14, 0.09, 0.08);
    const ringGeo = new THREE.PlaneGeometry(2.1, 2.1);
    ringGeo.rotateX(-Math.PI / 2);

    this.geometries.push(
      legGeo,
      footGeo,
      pedestalGeo,
      collarGeo,
      housingGeo,
      ammoDrumGeo,
      barrelGeo,
      sensorGeo,
      ringGeo,
    );

    const chassisMat = new THREE.MeshStandardMaterial({
      color: 0x1c2534,
      roughness: 0.42,
      metalness: 0.84,
    });
    const gunmetalMat = new THREE.MeshStandardMaterial({
      color: 0x2d3a4f,
      roughness: 0.34,
      metalness: 0.88,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xff7a1a,
      emissive: 0xff6a00,
      emissiveIntensity: 0.75,
      roughness: 0.35,
      metalness: 0.7,
    });
    this.materials.push(chassisMat, gunmetalMat, accentMat);

    for (let i = 0; i < MAX_TURRETS; i++) {
      const group = new THREE.Group();
      group.visible = false;

      // 3 angled tripod legs + grounded feet
      for (let l = 0; l < 3; l++) {
        const ang = (l / 3) * Math.PI * 2 + Math.PI / 6;
        const legPivot = new THREE.Group();
        legPivot.rotation.y = ang;
        const leg = new THREE.Mesh(legGeo, chassisMat);
        leg.position.set(0, 0.28, 0.26);
        leg.rotation.x = -0.42;
        leg.castShadow = true;
        const foot = new THREE.Mesh(footGeo, gunmetalMat);
        foot.position.set(0, 0.04, 0.42);
        legPivot.add(leg, foot);
        group.add(legPivot);
      }

      const pedestal = new THREE.Mesh(pedestalGeo, chassisMat);
      pedestal.position.y = 0.46;
      pedestal.castShadow = true;
      const collar = new THREE.Mesh(collarGeo, gunmetalMat);
      collar.position.y = 0.68;
      group.add(pedestal, collar);

      // Rotating head pivot
      const headPivot = new THREE.Group();
      headPivot.position.y = 0.88;

      const housing = new THREE.Mesh(housingGeo, gunmetalMat);
      housing.castShadow = true;
      const drum = new THREE.Mesh(ammoDrumGeo, accentMat);
      drum.position.set(0, -0.02, -0.22);

      const barrelA = new THREE.Mesh(barrelGeo, chassisMat);
      barrelA.position.set(-0.11, 0.02, 0.48);
      const barrelB = new THREE.Mesh(barrelGeo, chassisMat);
      barrelB.position.set(0.11, 0.02, 0.48);

      const sensorMat = new THREE.MeshStandardMaterial({
        color: 0x00e5ff,
        emissive: 0x00e5ff,
        emissiveIntensity: 2.6,
        roughness: 0.15,
        metalness: 0.4,
      });
      this.materials.push(sensorMat);
      const sensor = new THREE.Mesh(sensorGeo, sensorMat);
      sensor.position.set(0, 0.14, 0.28);

      headPivot.add(housing, drum, barrelA, barrelB, sensor);
      group.add(headPivot);

      // GLSL Ground lifetime progress ring
      const ringMat = new THREE.ShaderMaterial({
        vertexShader: TURRET_RING_VERT,
        fragmentShader: TURRET_RING_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color(0x10b981) },
          uProgress: { value: 1.0 },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      this.materials.push(ringMat);
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.position.y = 0.045;
      group.add(ringMesh);

      // Cyan targeting laser
      const laserPos = new Float32Array(6);
      const laserGeo = new THREE.BufferGeometry();
      laserGeo.setAttribute('position', new THREE.BufferAttribute(laserPos, 3));
      this.geometries.push(laserGeo);
      const laserMat = new THREE.LineBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
      });
      this.materials.push(laserMat);
      const laserLine = new THREE.Line(laserGeo, laserMat);
      laserLine.frustumCulled = false;
      laserLine.visible = false;
      this.root.add(laserLine);

      this.root.add(group);
      this.turrets.push({
        active: false,
        group,
        headPivot,
        barrelA,
        barrelB,
        sensorMat,
        ringMat,
        laserLine,
        laserPos,
        laserMat,
        x: 0,
        z: 0,
        yaw: 0,
        lifetime: 0,
        maxLifetime: 18,
        fireCooldown: 0,
        barrelToggle: false,
        arcUpgraded: false,
        damagePerShot: 24,
        deployAnim: 0,
      });
    }
  }

  private initDecoyPool(): void {
    const torsoGeo = new THREE.CylinderGeometry(0.24, 0.3, 1.05, 8);
    const headGeo = new THREE.OctahedronGeometry(0.18, 0);
    const ringGeo = new THREE.RingGeometry(0.55, 0.72, 20);
    ringGeo.rotateX(-Math.PI / 2);
    this.geometries.push(torsoGeo, headGeo, ringGeo);

    for (let i = 0; i < MAX_DECOYS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.75,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.materials.push(mat);

      const group = new THREE.Group();
      const torso = new THREE.Mesh(torsoGeo, mat);
      torso.position.y = 0.85;
      const head = new THREE.Mesh(headGeo, mat);
      head.position.y = 1.56;
      const ring = new THREE.Mesh(ringGeo, mat);
      ring.position.y = 0.06;
      group.add(torso, head, ring);
      group.visible = false;
      this.root.add(group);

      this.decoys.push({
        active: false,
        group,
        mat,
        x: 0,
        z: 0,
        timer: 0,
        duration: 0.6,
        damage: 45,
        radius: 3.6,
      });
    }
  }

  private initAetherWavePool(): void {
    // Curved horizontal crescent arc ribbon
    const geo = new THREE.RingGeometry(0.95, 1.85, 22, 1, -Math.PI * 0.42, Math.PI * 0.84);
    geo.rotateX(-Math.PI / 2);
    geo.rotateY(Math.PI / 2);
    this.geometries.push(geo);

    for (let i = 0; i < MAX_AETHER_WAVES; i++) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: WAVE_VERT,
        fragmentShader: WAVE_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color(0x00e5ff) },
          uLife: { value: 1.0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      this.materials.push(mat);

      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.root.add(mesh);

      this.aetherWaves.push({
        active: false,
        mesh,
        mat,
        x: 0,
        z: 0,
        dirX: 0,
        dirZ: 1,
        traveled: 0,
        maxDist: 12,
        damage: 95,
        hitIds: new Set<string>(),
      });
    }
  }

  public getActiveTurretCount(): number {
    let n = 0;
    for (let i = 0; i < this.turrets.length; i++) {
      if (this.turrets[i].active) n += 1;
    }
    return n;
  }

  public getTimeScale(): number {
    return this.bulletTimeRemaining > 0 ? 0.42 : 1.0;
  }

  public isBulletTimeActive(): boolean {
    return this.bulletTimeRemaining > 0;
  }

  public isGhostShroudActive(): boolean {
    return this.ghostShroudRemaining > 0;
  }

  /** Consumes Ghost Shroud on attack and returns true if Ambush 2.0x Crit triggers. */
  public consumeGhostShroudAmbush(): boolean {
    if (this.ghostShroudRemaining <= 0) return false;
    this.ghostShroudRemaining = 0;
    return true;
  }

  public getTurretHudState(stats: EffectivePlayerStats): TurretHudState {
    let activeCount = 0;
    let bestLifetime = 0;
    let bestMax = stats.turretDurationSec;
    for (let i = 0; i < this.turrets.length; i++) {
      const t = this.turrets[i];
      if (t.active) {
        activeCount += 1;
        if (t.lifetime > bestLifetime) {
          bestLifetime = t.lifetime;
          bestMax = t.maxLifetime;
        }
      }
    }
    return {
      unlocked: stats.turretRank > 0,
      activeCount,
      maxCount: stats.maxTurrets,
      cooldownRemaining: this.turretCooldown,
      cooldownMax: this.turretCooldownMax,
      activeLifetimeRemaining: bestLifetime,
      activeLifetimeMax: bestMax,
      arcUpgraded: stats.singularityMeshEnabled,
    };
  }

  /** Active Skill `[C]` — Deploys an articulated 3D Sentinel Auto-Turret. */
  public tryDeployTurret(
    playerPos: THREE.Vector3,
    aimYaw: number,
    stats: EffectivePlayerStats,
  ): boolean {
    if (stats.turretRank <= 0) return false;
    if (this.turretCooldown > 0) return false;

    const maxAllowed = Math.min(MAX_TURRETS, stats.maxTurrets);
    let slot: TurretSlot | null = null;
    for (let i = 0; i < maxAllowed; i++) {
      if (!this.turrets[i].active) {
        slot = this.turrets[i];
        break;
      }
    }
    if (!slot) {
      // Replace the turret with least remaining lifetime
      slot = this.turrets[0];
      for (let i = 1; i < maxAllowed; i++) {
        if (this.turrets[i].lifetime < slot.lifetime) slot = this.turrets[i];
      }
    }

    const deployX = playerPos.x + Math.sin(aimYaw) * 1.85;
    const deployZ = playerPos.z + Math.cos(aimYaw) * 1.85;

    slot.active = true;
    slot.x = deployX;
    slot.z = deployZ;
    slot.yaw = aimYaw;
    slot.maxLifetime = stats.turretDurationSec;
    slot.lifetime = stats.turretDurationSec;
    slot.fireCooldown = 0.25;
    slot.arcUpgraded = stats.singularityMeshEnabled;
    slot.damagePerShot = Math.round(
      (22 + stats.level * 2.4) * (stats.turretRank >= 2 ? 1.32 : 1.0),
    );
    slot.deployAnim = 0;
    slot.group.position.set(deployX, 0.04, deployZ);
    slot.group.scale.set(1, 0.25, 1);
    slot.group.visible = true;
    slot.headPivot.rotation.y = aimYaw;
    slot.ringMat.uniforms.uColor.value.setHex(
      slot.arcUpgraded ? 0x00e5ff : 0x10b981,
    );
    slot.sensorMat.color.setHex(slot.arcUpgraded ? 0x00e5ff : 0x10b981);
    slot.sensorMat.emissive.setHex(slot.arcUpgraded ? 0x00e5ff : 0x10b981);

    this.turretCooldownMax = stats.turretCooldownSec;
    this.turretCooldown = stats.turretCooldownSec;

    this.vfx.spawnShockwaveRing(
      deployX,
      deployZ,
      slot.arcUpgraded ? 0x00e5ff : 0x10b981,
      2.6,
    );
    _origin.set(deployX, 0.7, deployZ);
    this.vfx.spawnDynamicLight(
      _origin,
      slot.arcUpgraded ? 0x00e5ff : 0x10b981,
      5.5,
      8.0,
      0.35,
      2,
    );
    this.audioHooks.onTurretDeploy();
    return true;
  }

  /** S3 Afterimage Wake: drops holographic decoy charge on Jet-Dash. */
  public triggerAfterimageDecoy(
    x: number,
    z: number,
    yaw: number,
    stats: EffectivePlayerStats,
  ): void {
    if (stats.afterimageRank <= 0) return;
    const slot = this.decoys.find((d) => !d.active) ?? this.decoys[0];
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.timer = 0.6;
    slot.duration = 0.6;
    slot.damage =
      (stats.afterimageRank === 1 ? 42 : stats.afterimageRank === 2 ? 68 : 96) *
      (1 + (stats.level - 1) * 0.06);
    slot.radius = 3.2 + stats.afterimageRank * 0.35;
    slot.group.position.set(x, 0.04, z);
    slot.group.rotation.y = yaw;
    slot.group.visible = true;
  }

  /** S4 Reflex Dilation: triggers 0.42x Bullet-Time on EVADED or DEFLECTED. */
  public triggerReflexDilation(stats: EffectivePlayerStats): void {
    if (stats.reflexDilationRank <= 0) return;
    this.bulletTimeRemaining = Math.max(
      this.bulletTimeRemaining,
      stats.reflexDilationSec,
    );
  }

  /** S5 Ghost Shroud: activates translucent Phase Cloak. */
  public triggerGhostShroud(stats: EffectivePlayerStats): void {
    if (stats.ghostShroudRank <= 0) return;
    this.ghostShroudRemaining = Math.max(
      this.ghostShroudRemaining,
      stats.ghostShroudSec,
    );
  }

  /** S6 Aether Reaper: fires piercing 12m glowing Crescent Energy Wave on Blade 3rd-hit. */
  public triggerAetherCrescentWave(
    x: number,
    z: number,
    yaw: number,
    stats: EffectivePlayerStats,
  ): void {
    if (!stats.aetherReaperEnabled) return;
    const slot = this.aetherWaves.find((w) => !w.active) ?? this.aetherWaves[0];
    slot.active = true;
    slot.x = x;
    slot.z = z;
    slot.dirX = Math.sin(yaw);
    slot.dirZ = Math.cos(yaw);
    slot.traveled = 0;
    slot.maxDist = 12.0;
    slot.damage = Math.round((95 + stats.level * 7.5) * stats.bladeDamageMult);
    slot.hitIds.clear();
    slot.mesh.position.set(x, 0.72, z);
    slot.mesh.rotation.y = yaw;
    slot.mesh.scale.set(1.15, 1, 1.15);
    slot.mat.uniforms.uLife.value = 1.0;
    slot.mesh.visible = true;
    this.audioHooks.onAetherWave();
  }

  /** S6 Aether Reaper: 6m cyan knockback shockwave on Deflect. */
  public triggerAetherDeflectShockwave(
    x: number,
    z: number,
    stats: EffectivePlayerStats,
    damageables: readonly Damageable[],
  ): void {
    if (!stats.aetherReaperEnabled) return;
    this.vfx.spawnShockwaveRing(x, z, 0x00e5ff, 6.2);
    _origin.set(x, 0.9, z);
    this.vfx.spawnDynamicLight(_origin, 0x00e5ff, 7.5, 11, 0.25, 3);
    this.audioHooks.onAetherWave();

    for (let i = 0; i < damageables.length; i++) {
      const d = damageables[i];
      if (!d.isAlive() || d.kind !== 'enemy') continue;
      const dx = d.position.x - x;
      const dz = d.position.z - z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 6.2) {
        const inv = dist > 0.01 ? 1 / dist : 1;
        const pkt: DamagePacket = {
          amount: Math.round(52 + stats.level * 4),
          damageType: 'arc',
          sourceWeapon: 'plasma_blade',
          origin: new THREE.Vector3(x, 0.9, z),
          hitPoint: d.position.clone(),
          direction: new THREE.Vector3(dx * inv, 0, dz * inv),
          isCrit: false,
          knockback: 12,
          applyShockDuration: 1.4,
        };
        d.applyDamage(pkt);
      }
    }
  }

  /** V3 Kinetic Ricochet: bounces visible golden tracer bolt to nearest enemy within 7m. */
  public triggerKineticRicochet(
    fromPos: THREE.Vector3,
    excludeId: string,
    critDamageDealt: number,
    stats: EffectivePlayerStats,
    damageables: readonly Damageable[],
  ): void {
    if (stats.ricochetRank <= 0) return;

    let best: Damageable | null = null;
    let bestDistSq = 7.0 * 7.0;
    for (let i = 0; i < damageables.length; i++) {
      const d = damageables[i];
      if (!d.isAlive() || d.kind !== 'enemy' || d.id === excludeId) continue;
      const dx = d.position.x - fromPos.x;
      const dz = d.position.z - fromPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = d;
      }
    }
    if (!best) return;

    _target.set(best.position.x, best.position.y + 0.9, best.position.z);
    this.vfx.spawnTracer(fromPos, _target, 0xffc133, 1.5, 0.14);
    this.vfx.spawnSparks(_target, _up, 0xffaa33, 7, 2.5, 6.5);

    const dmg = Math.max(8, Math.round(critDamageDealt * stats.ricochetDamageRatio));
    best.applyDamage({
      amount: dmg,
      damageType: 'kinetic',
      sourceWeapon: 'carbine',
      origin: fromPos.clone(),
      hitPoint: _target.clone(),
      direction: _dir.subVectors(_target, fromPos).normalize().clone(),
      isCrit: false,
      knockback: 2.2,
    });
    this.vfx.emitDamageNumber({
      worldX: _target.x,
      worldY: _target.y + 0.45,
      worldZ: _target.z,
      text: `${dmg}`,
      subText: 'RICOCHET',
      style: 'ricochet',
      isBold: true,
    });
  }

  /** V6 Solar Breach: every 6th crit or multi-pierce Railgun kill triggers 4.2m Thermal Solar Burst. */
  public recordCritAndCheckSolarBreach(
    pos: THREE.Vector3,
    stats: EffectivePlayerStats,
    damageables: readonly Damageable[],
    forceTrigger = false,
  ): boolean {
    if (!stats.solarBreachEnabled) return false;
    if (!forceTrigger) {
      this.critCounterForSolar += 1;
      if (this.critCounterForSolar < 6) return false;
      this.critCounterForSolar = 0;
    }

    const radius = 4.2;
    this.vfx.spawnExplosion(pos.x, pos.y + 0.4, pos.z, radius, 0xff9d00);
    this.vfx.spawnShockwaveRing(pos.x, pos.z, 0xffaa33, radius * 1.15);
    this.vfx.spawnFirePatch(pos.x, pos.z, 2.6, 4.5);
    this.vfx.spawnDynamicLight(pos, 0xff9d00, 12.0, 14.0, 0.32, 3);
    this.audioHooks.onSolarBreach();

    const burstDmg = Math.round(135 + stats.level * 9.5);
    for (let i = 0; i < damageables.length; i++) {
      const d = damageables[i];
      if (!d.isAlive() || d.kind !== 'enemy') continue;
      const dist = Math.hypot(d.position.x - pos.x, d.position.z - pos.z);
      if (dist <= radius) {
        d.applyDamage({
          amount: burstDmg,
          damageType: 'thermal',
          sourceWeapon: 'railgun',
          origin: pos.clone(),
          hitPoint: d.position.clone(),
          direction: _dir.subVectors(d.position, pos).normalize().clone(),
          isCrit: true,
          knockback: 9.0,
          applyBurnDuration: 4.0,
        });
      }
    }

    this.vfx.emitDamageNumber({
      worldX: pos.x,
      worldY: pos.y + 1.4,
      worldZ: pos.z,
      text: `${burstDmg}`,
      subText: 'SOLAR BREACH',
      style: 'solar',
      isBold: true,
    });
    return true;
  }

  /** E3 Reactive Aegis: shield break emits 5m Cryo Nova Pulse chilling attackers. */
  public triggerReactiveAegisCryoNova(
    playerPos: THREE.Vector3,
    stats: EffectivePlayerStats,
    damageables: readonly Damageable[],
  ): void {
    if (stats.reactiveAegisRank <= 0) return;
    const radius = 5.0;
    this.vfx.spawnShockwaveRing(playerPos.x, playerPos.z, 0x38bdf8, radius);
    this.vfx.spawnCryoPatch(playerPos.x, playerPos.z, 3.2, 5.5);
    this.vfx.spawnDynamicLight(playerPos, 0x00e5ff, 8.5, 11.0, 0.35, 3);
    this.audioHooks.onCryoNova();

    const dmg = Math.round(35 + stats.reactiveAegisRank * 18 + stats.level * 3);
    for (let i = 0; i < damageables.length; i++) {
      const d = damageables[i];
      if (!d.isAlive() || d.kind !== 'enemy') continue;
      const dist = Math.hypot(d.position.x - playerPos.x, d.position.z - playerPos.z);
      if (dist <= radius) {
        d.applyDamage({
          amount: dmg,
          damageType: 'cryo',
          sourceWeapon: 'carbine',
          origin: playerPos.clone(),
          hitPoint: d.position.clone(),
          direction: _dir.subVectors(d.position, playerPos).normalize().clone(),
          isCrit: false,
          knockback: 7.5,
          applyCryoDuration: 4.2,
        });
      }
    }

    this.vfx.emitDamageNumber({
      worldX: playerPos.x,
      worldY: playerPos.y + 1.8,
      worldZ: playerPos.z,
      text: 'CRYO NOVA',
      style: 'cryo',
      isBold: true,
    });
  }

  public update(
    dt: number,
    realDt: number,
    elapsedTime: number,
    damageables: readonly Damageable[],
  ): void {
    // Timers using realDt so bullet-time & cooldowns stay crisp
    if (this.turretCooldown > 0) {
      this.turretCooldown = Math.max(0, this.turretCooldown - realDt);
    }
    if (this.bulletTimeRemaining > 0) {
      this.bulletTimeRemaining = Math.max(0, this.bulletTimeRemaining - realDt);
    }
    if (this.ghostShroudRemaining > 0) {
      this.ghostShroudRemaining = Math.max(0, this.ghostShroudRemaining - realDt);
    }

    this.updateTurrets(dt, elapsedTime, damageables);
    this.updateDecoys(dt, damageables);
    this.updateAetherWaves(dt, damageables);
  }

  private updateTurrets(
    dt: number,
    elapsedTime: number,
    damageables: readonly Damageable[],
  ): void {
    for (let i = 0; i < this.turrets.length; i++) {
      const t = this.turrets[i];
      if (!t.active) continue;

      t.lifetime -= dt;
      if (t.lifetime <= 0) {
        t.active = false;
        t.group.visible = false;
        t.laserLine.visible = false;
        this.vfx.spawnSparks(
          _origin.set(t.x, 0.7, t.z),
          _up,
          t.arcUpgraded ? 0x00e5ff : 0x10b981,
          12,
          2,
          5.5,
        );
        continue;
      }

      if (t.deployAnim < 1) {
        t.deployAnim = Math.min(1, t.deployAnim + dt * 4.5);
        t.group.scale.set(1, 0.25 + 0.75 * t.deployAnim, 1);
      }

      t.ringMat.uniforms.uProgress.value = Math.max(0, t.lifetime / t.maxLifetime);
      t.ringMat.uniforms.uTime.value = elapsedTime;

      // Acquire nearest living enemy within TURRET_RANGE
      let bestTarget: Damageable | null = null;
      let bestDistSq = TURRET_RANGE * TURRET_RANGE;
      for (let e = 0; e < damageables.length; e++) {
        const d = damageables[e];
        if (!d.isAlive() || d.kind !== 'enemy') continue;
        const dx = d.position.x - t.x;
        const dz = d.position.z - t.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestTarget = d;
        }
      }

      // Recoil recovery on barrels
      t.barrelA.position.z += (0.48 - t.barrelA.position.z) * Math.min(1, dt * 16);
      t.barrelB.position.z += (0.48 - t.barrelB.position.z) * Math.min(1, dt * 16);

      if (bestTarget) {
        const desiredYaw = Math.atan2(
          bestTarget.position.x - t.x,
          bestTarget.position.z - t.z,
        );
        const delta = shortestAngleDelta(t.yaw, desiredYaw);
        t.yaw += delta * Math.min(1, dt * 11);
        t.headPivot.rotation.y = t.yaw;

        // Cyan targeting laser from turret optical lens to locked enemy
        const sx = t.x + Math.sin(t.yaw) * 0.34;
        const sz = t.z + Math.cos(t.yaw) * 0.34;
        t.laserPos[0] = sx;
        t.laserPos[1] = 1.02;
        t.laserPos[2] = sz;
        t.laserPos[3] = bestTarget.position.x;
        t.laserPos[4] = bestTarget.position.y + 0.85;
        t.laserPos[5] = bestTarget.position.z;
        t.laserLine.geometry.attributes.position.needsUpdate = true;
        t.laserLine.visible = true;

        t.fireCooldown -= dt;
        if (t.fireCooldown <= 0 && Math.abs(delta) < 0.38) {
          t.fireCooldown = 0.21;
          t.barrelToggle = !t.barrelToggle;
          const activeBarrel = t.barrelToggle ? t.barrelA : t.barrelB;
          activeBarrel.position.z = 0.35;

          const sideOffset = t.barrelToggle ? -0.11 : 0.11;
          const cosY = Math.cos(t.yaw);
          const sinY = Math.sin(t.yaw);
          _origin.set(
            t.x + sinY * 0.82 + cosY * sideOffset,
            0.9,
            t.z + cosY * 0.82 - sinY * sideOffset,
          );
          _target.set(
            bestTarget.position.x,
            bestTarget.position.y + 0.85,
            bestTarget.position.z,
          );
          _right.set(cosY, 0, -sinY);

          const shotColor = t.arcUpgraded ? 0x00e5ff : 0xffaa33;
          this.vfx.spawnMuzzleFlash(_origin, shotColor, 0.72);
          this.vfx.spawnTracer(_origin, _target, shotColor, 1.05, 0.08);
          this.vfx.spawnShell(_origin, _right, t.arcUpgraded ? 'thermal_cell' : 'brass');
          this.vfx.spawnDynamicLight(_origin, shotColor, 3.2, 6.0, 0.06, 1);
          this.audioHooks.onTurretFire(t.arcUpgraded);

          bestTarget.applyDamage({
            amount: t.damagePerShot,
            damageType: t.arcUpgraded ? 'arc' : 'kinetic',
            sourceWeapon: t.arcUpgraded ? 'arc_smg' : 'carbine',
            origin: _origin.clone(),
            hitPoint: _target.clone(),
            direction: _dir.subVectors(_target, _origin).normalize().clone(),
            isCrit: false,
            knockback: 1.8,
            applyShockDuration: t.arcUpgraded ? 1.4 : undefined,
          });

          // E6 Singularity Mesh: Arc-Conductive rounds chain across wet puddles to nearby hostiles!
          if (t.arcUpgraded) {
            const onWet = this.sector.isPointInPuddle(
              bestTarget.position.x,
              bestTarget.position.z,
            );
            const chainRange = onWet ? 6.8 : 4.6;
            if (onWet) {
              this.vfx.spawnPuddleElectricRipple(
                bestTarget.position.x,
                bestTarget.position.z,
                2.2,
              );
            }
            let chains = 0;
            for (let c = 0; c < damageables.length && chains < (onWet ? 2 : 1); c++) {
              const cand = damageables[c];
              if (!cand.isAlive() || cand.kind !== 'enemy' || cand.id === bestTarget.id) {
                continue;
              }
              const dist = Math.hypot(
                cand.position.x - bestTarget.position.x,
                cand.position.z - bestTarget.position.z,
              );
              if (dist <= chainRange) {
                chains += 1;
                const chainEnd = new THREE.Vector3(
                  cand.position.x,
                  cand.position.y + 0.85,
                  cand.position.z,
                );
                this.vfx.spawnArcLightning(_target, chainEnd, 0x00e5ff);
                cand.applyDamage({
                  amount: Math.round(t.damagePerShot * 0.7),
                  damageType: 'arc',
                  sourceWeapon: 'arc_smg',
                  origin: _target.clone(),
                  hitPoint: chainEnd,
                  direction: _dir.subVectors(chainEnd, _target).normalize().clone(),
                  isCrit: false,
                  knockback: 1.2,
                  applyShockDuration: 1.2,
                });
              }
            }
          }
        }
      } else {
        // Idle radar sweep
        t.yaw += dt * 0.85;
        t.headPivot.rotation.y = t.yaw;
        t.laserLine.visible = false;
      }
    }
  }

  private updateDecoys(dt: number, damageables: readonly Damageable[]): void {
    for (let i = 0; i < this.decoys.length; i++) {
      const d = this.decoys[i];
      if (!d.active) continue;
      d.timer -= dt;
      d.mat.opacity = 0.45 + 0.45 * Math.sin((1 - d.timer / d.duration) * Math.PI * 6);

      if (d.timer <= 0) {
        d.active = false;
        d.group.visible = false;

        this.vfx.spawnShockwaveRing(d.x, d.z, 0x00e5ff, d.radius);
        _origin.set(d.x, 0.85, d.z);
        this.vfx.spawnSparks(_origin, _up, 0x00e5ff, 18, 3.0, 9.0);
        this.vfx.spawnDynamicLight(_origin, 0x00e5ff, 7.2, 9.5, 0.22, 2);

        for (let e = 0; e < damageables.length; e++) {
          const target = damageables[e];
          if (!target.isAlive() || target.kind !== 'enemy') continue;
          const dist = Math.hypot(target.position.x - d.x, target.position.z - d.z);
          if (dist <= d.radius) {
            target.applyDamage({
              amount: Math.round(d.damage),
              damageType: 'arc',
              sourceWeapon: 'arc_smg',
              origin: _origin.clone(),
              hitPoint: target.position.clone(),
              direction: _dir.subVectors(target.position, _origin).normalize().clone(),
              isCrit: false,
              knockback: 6.5,
              applyShockDuration: 1.6,
            });
          }
        }
      }
    }
  }

  private updateAetherWaves(dt: number, damageables: readonly Damageable[]): void {
    const speed = 22.0;
    for (let i = 0; i < this.aetherWaves.length; i++) {
      const w = this.aetherWaves[i];
      if (!w.active) continue;

      const step = speed * dt;
      w.x += w.dirX * step;
      w.z += w.dirZ * step;
      w.traveled += step;

      const progress = w.traveled / w.maxDist;
      if (progress >= 1.0) {
        w.active = false;
        w.mesh.visible = false;
        continue;
      }

      w.mesh.position.set(w.x, 0.72, w.z);
      const scale = 1.15 + progress * 0.95;
      w.mesh.scale.set(scale, 1, scale);
      w.mat.uniforms.uLife.value = Math.max(0, 1 - progress * progress);

      _origin.set(w.x, 0.7, w.z);
      this.vfx.spawnDynamicLight(_origin, 0x00e5ff, 4.2 * (1 - progress), 6.5, 0.05, 1);

      const hitRadius = 1.85 * scale;
      for (let e = 0; e < damageables.length; e++) {
        const d = damageables[e];
        if (!d.isAlive() || d.kind !== 'enemy' || w.hitIds.has(d.id)) continue;
        const dist = Math.hypot(d.position.x - w.x, d.position.z - w.z);
        if (dist <= hitRadius + d.radius) {
          w.hitIds.add(d.id);
          d.applyDamage({
            amount: w.damage,
            damageType: 'plasma',
            sourceWeapon: 'plasma_blade',
            origin: _origin.clone(),
            hitPoint: d.position.clone(),
            direction: new THREE.Vector3(w.dirX, 0, w.dirZ),
            isCrit: true,
            knockback: 8.5,
            applyShockDuration: 1.2,
          });
          this.vfx.spawnSparks(d.position, _up, 0x00e5ff, 10, 3.0, 8.5);
        }
      }
    }
  }

  public clearAll(): void {
    this.turretCooldown = 0;
    this.bulletTimeRemaining = 0;
    this.ghostShroudRemaining = 0;
    this.critCounterForSolar = 0;
    for (const t of this.turrets) {
      t.active = false;
      t.group.visible = false;
      t.laserLine.visible = false;
    }
    for (const d of this.decoys) {
      d.active = false;
      d.group.visible = false;
    }
    for (const w of this.aetherWaves) {
      w.active = false;
      w.mesh.visible = false;
      w.hitIds.clear();
    }
  }

  public dispose(): void {
    this.clearAll();
    this.root.parent?.remove(this.root);
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
