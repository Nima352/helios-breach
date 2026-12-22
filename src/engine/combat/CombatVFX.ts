import * as THREE from 'three';
import type { CombatEventBus, DamageNumberEvent, OrdnanceType } from '../../types/combat';
import type { GraphicsSettings } from '../../types/game';

const SHELL_POOL = 220;
const MAG_POOL = 24;
const SPARK_POOL = 320;
const DEBRIS_POOL = 180;
const SMOKE_POOL = 90;
const TRACER_POOL = 64;
const SCORCH_POOL = 40;
const ICHOR_POOL = 60;
const FIRE_POOL = 16;
const CRYO_POOL = 16;
const RAIL_POOL = 6;
const ARC_POOL = 24;
const PUDDLE_RING_POOL = 18;
const SLASH_POOL = 4;
const MISSILE_POOL = 16;
const SHOCK_POOL = 16;
const GRENADE_POOL = 6;
const SINGULARITY_POOL = 3;
const MAX_DYNAMIC_LIGHTS = 8;
const FLOOR_Y = 0.065;

interface ShellParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  sx: number;
  sy: number;
  sz: number;
  age: number;
  lifetime: number;
  bounced: boolean;
  color: THREE.Color;
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  lifetime: number;
  scale: number;
  color: THREE.Color;
}

interface DebrisParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  scale: number;
  age: number;
  lifetime: number;
  color: THREE.Color;
}

interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  lifetime: number;
  startScale: number;
  endScale: number;
  color: THREE.Color;
}

interface TracerParticle {
  active: boolean;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  age: number;
  lifetime: number;
  thickness: number;
  color: THREE.Color;
}

interface FloorDecal {
  active: boolean;
  x: number;
  z: number;
  rotY: number;
  radius: number;
  age: number;
  lifetime: number;
  sparkTimer: number;
}

interface DynamicLightSlot {
  light: THREE.PointLight;
  active: boolean;
  age: number;
  lifetime: number;
  baseIntensity: number;
  priority: number;
}

interface RailBeamSlot {
  active: boolean;
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  outerMat: THREE.MeshBasicMaterial;
  helixMesh: THREE.Line;
  helixMat: THREE.LineBasicMaterial;
  ringMats: THREE.MeshBasicMaterial[];
  rings: THREE.Mesh[];
  age: number;
  lifetime: number;
}

interface ThrownGrenadeSlot {
  active: boolean;
  type: OrdnanceType;
  group: THREE.Group;
  beaconMat: THREE.MeshBasicMaterial;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  fuseTime: number;
  bounced: boolean;
}

interface SingularitySlot {
  active: boolean;
  group: THREE.Group;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  coreMesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  radius: number;
  age: number;
  duration: number;
  sparkTimer: number;
}

export interface GrenadeDetonation {
  type: OrdnanceType;
  position: THREE.Vector3;
}

export interface ActiveSingularity {
  x: number;
  z: number;
  radius: number;
  strength: number;
}

interface ArcBoltSlot {
  active: boolean;
  line: THREE.Line;
  positions: Float32Array;
  mat: THREE.LineBasicMaterial;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  age: number;
  lifetime: number;
  jitterAmp: number;
}

interface ExpandingRingSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  lifetime: number;
  startScale: number;
  endScale: number;
}

interface SlashArcSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  age: number;
  lifetime: number;
}

export interface HomingMissileDetonation {
  position: THREE.Vector3;
  targetId: string | null;
  isOvercharged: boolean;
}

interface HomingMissileSlot {
  active: boolean;
  group: THREE.Group;
  p0: THREE.Vector3;
  cp1: THREE.Vector3;
  cp2: THREE.Vector3;
  p3: THREE.Vector3;
  prevPos: THREE.Vector3;
  curPos: THREE.Vector3;
  targetId: string | null;
  targetRef: { position: THREE.Vector3; isAlive: () => boolean } | null;
  isOvercharged: boolean;
  age: number;
  duration: number;
  smokeTimer: number;
}

export interface ActiveHazardPatch {
  x: number;
  z: number;
  radius: number;
}

const _dummy = new THREE.Object3D();
const _tmpColor = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _tangent = new THREE.Vector3();

function createRadialDecalTexture(
  kind: 'scorch' | 'ichor' | 'fire' | 'cryo',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 128);

  if (kind === 'scorch') {
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, 'rgba(6, 7, 10, 0.96)');
    g.addColorStop(0.55, 'rgba(12, 14, 18, 0.78)');
    g.addColorStop(0.85, 'rgba(20, 24, 30, 0.25)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    // Subtle radial blast streaks
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + (i % 3) * 0.12;
      ctx.strokeStyle = 'rgba(4, 5, 8, 0.65)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14);
      ctx.lineTo(64 + Math.cos(a) * (46 + (i % 4) * 4), 64 + Math.sin(a) * (46 + (i % 4) * 4));
      ctx.stroke();
    }
  } else if (kind === 'ichor') {
    // Cyber-ichor / dark synthetic oil splatter
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 52);
    g.addColorStop(0, 'rgba(6, 14, 22, 0.94)');
    g.addColorStop(0.55, 'rgba(10, 26, 38, 0.78)');
    g.addColorStop(0.85, 'rgba(8, 38, 52, 0.3)');
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + 0.3;
      const dist = 20 + (i % 3) * 14;
      const r = 5 + (i % 4) * 3;
      ctx.fillStyle = 'rgba(8, 22, 34, 0.85)';
      ctx.beginPath();
      ctx.arc(64 + Math.cos(a) * dist, 64 + Math.sin(a) * dist, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (kind === 'fire') {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
    g.addColorStop(0, 'rgba(255, 220, 120, 0.92)');
    g.addColorStop(0.35, 'rgba(255, 110, 16, 0.84)');
    g.addColorStop(0.7, 'rgba(180, 42, 6, 0.48)');
    g.addColorStop(1, 'rgba(40, 8, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ctx.strokeStyle = 'rgba(255, 175, 50, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(64 + Math.cos(a) * 10, 64 + Math.sin(a) * 10);
      ctx.lineTo(64 + Math.cos(a + 0.15) * 44, 64 + Math.sin(a + 0.15) * 44);
      ctx.stroke();
    }
  } else {
    // Cryo frosted crystalline patch
    const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
    g.addColorStop(0, 'rgba(220, 248, 255, 0.78)');
    g.addColorStop(0.45, 'rgba(92, 214, 255, 0.56)');
    g.addColorStop(0.8, 'rgba(24, 120, 170, 0.25)');
    g.addColorStop(1, 'rgba(0, 40, 80, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.strokeStyle = 'rgba(224, 248, 255, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(64, 64);
      ctx.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CombatVFX {
  public readonly group = new THREE.Group();

  // Instanced pools
  private readonly shellMesh: THREE.InstancedMesh;
  private readonly shells: ShellParticle[] = [];
  private shellCursor = 0;

  private readonly magMesh: THREE.InstancedMesh;
  private readonly mags: ShellParticle[] = [];
  private magCursor = 0;

  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparks: SparkParticle[] = [];
  private sparkCursor = 0;

  private readonly debrisMesh: THREE.InstancedMesh;
  private readonly debris: DebrisParticle[] = [];
  private debrisCursor = 0;

  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly smokes: SmokeParticle[] = [];
  private smokeCursor = 0;

  private readonly tracerMesh: THREE.InstancedMesh;
  private readonly tracers: TracerParticle[] = [];
  private tracerCursor = 0;

  // Persistent battlefield decal pools (tiered Y offsets, zero Z-fighting)
  private readonly scorchMesh: THREE.InstancedMesh;
  private readonly scorches: FloorDecal[] = [];
  private scorchCursor = 0;

  private readonly ichorMesh: THREE.InstancedMesh;
  private readonly ichors: FloorDecal[] = [];
  private ichorCursor = 0;

  private readonly fireMesh: THREE.InstancedMesh;
  private readonly fires: FloorDecal[] = [];
  private fireCursor = 0;

  private readonly cryoMesh: THREE.InstancedMesh;
  private readonly cryos: FloorDecal[] = [];
  private cryoCursor = 0;

  // Priority dynamic combat lights
  private readonly lightSlots: DynamicLightSlot[] = [];
  private maxAllowedLights = 4;

  // Custom procedural weapon VFX pools
  private readonly railBeams: RailBeamSlot[] = [];
  private railCursor = 0;

  private readonly arcBolts: ArcBoltSlot[] = [];
  private arcCursor = 0;

  private readonly puddleRings: ExpandingRingSlot[] = [];
  private puddleRingCursor = 0;

  // Grenade parabolic trajectory preview + thrown grenades + Singularity gravity vortices
  private readonly grenadeArcLine: THREE.Line;
  private readonly grenadeArcPositions = new Float32Array(26 * 3);
  private readonly grenadeArcMat: THREE.LineDashedMaterial;
  private readonly grenadeLandingRing: THREE.Mesh;
  private readonly grenadeLandingMat: THREE.MeshBasicMaterial;

  private readonly grenades: ThrownGrenadeSlot[] = [];
  private readonly grenadeDetonations: GrenadeDetonation[] = [];
  private readonly singularities: SingularitySlot[] = [];
  private readonly singularityImplosions: THREE.Vector3[] = [];

  private readonly shockRings: ExpandingRingSlot[] = [];
  private shockRingCursor = 0;

  private readonly slashArcs: SlashArcSlot[] = [];
  private slashCursor = 0;

  private readonly missiles: HomingMissileSlot[] = [];
  private readonly missileDetonations: HomingMissileDetonation[] = [];

  // Reusable muzzle flash star
  private readonly muzzleGroup = new THREE.Group();
  private readonly muzzleMat: THREE.MeshBasicMaterial;
  private muzzleTimer = 0;

  // Telemetry counters updated each tick
  private activeLightCount = 0;
  private activeParticleCount = 0;
  private activeProjectileCount = 0;
  private activeDecalCount = 0;
  private activeShellsDebrisCount = 0;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(
    scene: THREE.Scene,
    private readonly events: CombatEventBus,
    private readonly onDamageNumber?: (evt: DamageNumberEvent) => void,
  ) {
    scene.add(this.group);

    // 1. Shell Casings Pool (220)
    const shellGeo = this.track(new THREE.CylinderGeometry(0.018, 0.018, 0.085, 6));
    const shellMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.28,
        metalness: 0.85,
      }),
    );
    this.shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, SHELL_POOL);
    this.shellMesh.frustumCulled = false;
    this.group.add(this.shellMesh);
    for (let i = 0; i < SHELL_POOL; i++) {
      this.shells.push(this.makeEmptyShell());
      this.hideInstance(this.shellMesh, i);
    }

    // 2. Ejected Magazines Pool (24)
    const magGeo = this.track(new THREE.BoxGeometry(0.065, 0.22, 0.12));
    const magMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x3b4454,
        roughness: 0.45,
        metalness: 0.78,
      }),
    );
    this.magMesh = new THREE.InstancedMesh(magGeo, magMat, MAG_POOL);
    this.magMesh.frustumCulled = false;
    this.group.add(this.magMesh);
    for (let i = 0; i < MAG_POOL; i++) {
      this.mags.push(this.makeEmptyShell());
      this.hideInstance(this.magMesh, i);
    }

    // 3. Sparks Pool (320)
    const sparkGeo = this.track(new THREE.BoxGeometry(0.032, 0.032, 0.28));
    const sparkMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_POOL);
    this.sparkMesh.frustumCulled = false;
    this.group.add(this.sparkMesh);
    for (let i = 0; i < SPARK_POOL; i++) {
      this.sparks.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        lifetime: 0.3,
        scale: 1,
        color: new THREE.Color(0xffaa33),
      });
      this.hideInstance(this.sparkMesh, i);
    }

    // 4. Debris Chunks Pool (180)
    const debrisGeo = this.track(new THREE.DodecahedronGeometry(0.11, 0));
    const debrisMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.85,
        metalness: 0.28,
      }),
    );
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_POOL);
    this.debrisMesh.frustumCulled = false;
    this.group.add(this.debrisMesh);
    for (let i = 0; i < DEBRIS_POOL; i++) {
      this.debris.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        scale: 1,
        age: 0,
        lifetime: 1.4,
        color: new THREE.Color(0x4c5666),
      });
      this.hideInstance(this.debrisMesh, i);
    }

    // 5. Smoke / Cryo Mist Puffs Pool (90)
    const smokeGeo = this.track(new THREE.IcosahedronGeometry(0.32, 1));
    const smokeMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
    );
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, SMOKE_POOL);
    this.smokeMesh.frustumCulled = false;
    this.group.add(this.smokeMesh);
    for (let i = 0; i < SMOKE_POOL; i++) {
      this.smokes.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        lifetime: 0.8,
        startScale: 0.4,
        endScale: 1.8,
        color: new THREE.Color(0x64748b),
      });
      this.hideInstance(this.smokeMesh, i);
    }

    // 6. Ballistic Tracers Pool (64)
    const tracerGeo = this.track(new THREE.BoxGeometry(0.036, 0.036, 1));
    const tracerMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, TRACER_POOL);
    this.tracerMesh.frustumCulled = false;
    this.group.add(this.tracerMesh);
    for (let i = 0; i < TRACER_POOL; i++) {
      this.tracers.push({
        active: false,
        ax: 0,
        ay: 0,
        az: 0,
        bx: 0,
        by: 0,
        bz: 0,
        age: 0,
        lifetime: 0.08,
        thickness: 1,
        color: new THREE.Color(0xffb454),
      });
      this.hideInstance(this.tracerMesh, i);
    }

    // 7. Persistent Decals (tiered Y offsets 0.064..0.075, polygonOffset enabled)
    const decalGeo = this.track(new THREE.PlaneGeometry(2, 2));
    decalGeo.rotateX(-Math.PI / 2);

    const scorchTex = this.track(createRadialDecalTexture('scorch'));
    const scorchMat = this.track(
      new THREE.MeshBasicMaterial({
        map: scorchTex,
        transparent: true,
        opacity: 0.88,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.scorchMesh = new THREE.InstancedMesh(decalGeo, scorchMat, SCORCH_POOL);
    this.scorchMesh.frustumCulled = false;
    this.group.add(this.scorchMesh);
    for (let i = 0; i < SCORCH_POOL; i++) {
      this.scorches.push(this.makeEmptyDecal());
      this.hideInstance(this.scorchMesh, i);
    }

    const ichorTex = this.track(createRadialDecalTexture('ichor'));
    const ichorMat = this.track(
      new THREE.MeshBasicMaterial({
        map: ichorTex,
        transparent: true,
        opacity: 0.84,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    );
    this.ichorMesh = new THREE.InstancedMesh(decalGeo, ichorMat, ICHOR_POOL);
    this.ichorMesh.frustumCulled = false;
    this.group.add(this.ichorMesh);
    for (let i = 0; i < ICHOR_POOL; i++) {
      this.ichors.push(this.makeEmptyDecal());
      this.hideInstance(this.ichorMesh, i);
    }

    const fireTex = this.track(createRadialDecalTexture('fire'));
    const fireMat = this.track(
      new THREE.MeshBasicMaterial({
        map: fireTex,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    this.fireMesh = new THREE.InstancedMesh(decalGeo, fireMat, FIRE_POOL);
    this.fireMesh.frustumCulled = false;
    this.group.add(this.fireMesh);
    for (let i = 0; i < FIRE_POOL; i++) {
      this.fires.push(this.makeEmptyDecal());
      this.hideInstance(this.fireMesh, i);
    }

    const cryoTex = this.track(createRadialDecalTexture('cryo'));
    const cryoMat = this.track(
      new THREE.MeshBasicMaterial({
        map: cryoTex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    );
    this.cryoMesh = new THREE.InstancedMesh(decalGeo, cryoMat, CRYO_POOL);
    this.cryoMesh.frustumCulled = false;
    this.group.add(this.cryoMesh);
    for (let i = 0; i < CRYO_POOL; i++) {
      this.cryos.push(this.makeEmptyDecal());
      this.hideInstance(this.cryoMesh, i);
    }

    // 8. Priority Pooled Dynamic Lights
    for (let i = 0; i < MAX_DYNAMIC_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffaa33, 0, 12, 2);
      light.visible = false;
      this.group.add(light);
      this.lightSlots.push({
        light,
        active: false,
        age: 0,
        lifetime: 0.1,
        baseIntensity: 0,
        priority: 0,
      });
    }

    // 9. Valkyrie Railgun Beam + 4 Mach Shockwave Rings Pool
    const railCoreGeo = this.track(new THREE.CylinderGeometry(0.055, 0.055, 1, 8, 1, true));
    railCoreGeo.rotateX(Math.PI / 2);
    const railOuterGeo = this.track(new THREE.CylinderGeometry(0.17, 0.17, 1, 8, 1, true));
    railOuterGeo.rotateX(Math.PI / 2);
    const machRingGeo = this.track(new THREE.RingGeometry(0.24, 0.36, 18));

    for (let i = 0; i < RAIL_POOL; i++) {
      const grp = new THREE.Group();
      grp.visible = false;
      const coreMat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xe6fbff,
          transparent: true,
          opacity: 1,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const outerMat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0x00e5ff,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      const coreMesh = new THREE.Mesh(railCoreGeo, coreMat);
      const outerMesh = new THREE.Mesh(railOuterGeo, outerMat);
      grp.add(coreMesh, outerMesh);

      const rings: THREE.Mesh[] = [];
      const ringMats: THREE.MeshBasicMaterial[] = [];
      for (let r = 0; r < 4; r++) {
        const rm = this.track(
          new THREE.MeshBasicMaterial({
            color: r % 2 === 0 ? 0xe0f2fe : 0xff6a30,
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          }),
        );
        const rMesh = new THREE.Mesh(machRingGeo, rm);
        grp.add(rMesh);
        rings.push(rMesh);
        ringMats.push(rm);
      }

      // 3D Twisted Helical Plasma Shockwave Coil wrapping the piercing beam
      const helixPts: number[] = [];
      const helixSteps = 44;
      for (let s = 0; s <= helixSteps; s++) {
        const frac = s / helixSteps;
        const z = frac - 0.5;
        const theta = frac * Math.PI * 10;
        const rad = 0.24;
        helixPts.push(Math.cos(theta) * rad, Math.sin(theta) * rad, z);
      }
      const helixGeo = this.track(new THREE.BufferGeometry());
      helixGeo.setAttribute('position', new THREE.Float32BufferAttribute(helixPts, 3));
      const helixMat = this.track(
        new THREE.LineBasicMaterial({
          color: 0x38f2ff,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const helixMesh = new THREE.Line(helixGeo, helixMat);
      grp.add(helixMesh);

      this.group.add(grp);
      this.railBeams.push({
        active: false,
        group: grp,
        coreMat,
        outerMat,
        helixMesh,
        helixMat,
        ringMats,
        rings,
        age: 0,
        lifetime: 0.55,
      });
    }

    // 10. Chain Lightning Arc Bolts Pool (24)
    for (let i = 0; i < ARC_POOL; i++) {
      const positions = new Float32Array(10 * 3);
      const geo = this.track(new THREE.BufferGeometry());
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = this.track(
        new THREE.LineBasicMaterial({
          color: 0x8beeff,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.arcBolts.push({
        active: false,
        line,
        positions,
        mat,
        ax: 0,
        ay: 0,
        az: 0,
        bx: 0,
        by: 0,
        bz: 0,
        age: 0,
        lifetime: 0.16,
        jitterAmp: 0.25,
      });
    }

    // 11. Wet Puddle Electric Ripple Rings (18) & Explosion Shock Rings (16)
    const ringGeo = this.track(new THREE.RingGeometry(0.75, 1.0, 24));
    ringGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < PUDDLE_RING_POOL; i++) {
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0x38e8ff,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
        }),
      );
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.puddleRings.push({
        active: false,
        mesh,
        mat,
        age: 0,
        lifetime: 0.36,
        startScale: 0.3,
        endScale: 2.2,
      });
    }

    for (let i = 0; i < SHOCK_POOL; i++) {
      const mat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xff8a24,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -4,
        }),
      );
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.shockRings.push({
        active: false,
        mesh,
        mat,
        age: 0,
        lifetime: 0.34,
        startScale: 0.35,
        endScale: 4.5,
      });
    }

    // 12. Helios Plasma Blade 3-Hit Combo Crescent Shader Pool (4)
    const slashGeo = this.track(new THREE.RingGeometry(0.95, 3.35, 36, 1, 0, Math.PI * 2));
    slashGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < SLASH_POOL; i++) {
      const mat = this.track(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uProgress: { value: 0 },
            uArcSpan: { value: 2.1 },
            uSweepDir: { value: 1.0 },
            uColorCore: { value: new THREE.Color(0xe6fbff) },
            uColorEdge: { value: new THREE.Color(0x00e5ff) },
          },
          vertexShader: /* glsl */ `
            varying vec2 vLocalXZ;
            void main() {
              vLocalXZ = position.xz;
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform float uProgress;
            uniform float uArcSpan;
            uniform float uSweepDir;
            uniform vec3 uColorCore;
            uniform vec3 uColorEdge;
            varying vec2 vLocalXZ;

            void main() {
              float r = length(vLocalXZ);
              float radialNorm = clamp((r - 0.95) / 2.4, 0.0, 1.0);
              // Forward is +Z, compute angle around Y in [-PI..PI]
              float ang = atan(vLocalXZ.x, vLocalXZ.y) * uSweepDir;
              float halfSpan = uArcSpan * 0.5;
              if (abs(ang) > halfSpan) discard;

              // Normalized sweep coordinate 0..1 along swing direction
              float tAng = (ang + halfSpan) / max(0.01, uArcSpan);
              float head = clamp(uProgress * 1.45, 0.0, 1.25);
              float trail = smoothstep(head - 0.72, head, tAng) * (1.0 - smoothstep(head, head + 0.08, tAng));

              // Sharp bright outer plasma edge
              float bladeProfile = pow(radialNorm, 1.65) * (1.0 - smoothstep(0.92, 1.0, radialNorm));
              float fade = 1.0 - smoothstep(0.52, 1.0, uProgress);
              float alpha = trail * bladeProfile * fade * 1.45;
              if (alpha < 0.01) discard;

              vec3 col = mix(uColorEdge, uColorCore, smoothstep(0.45, 0.95, radialNorm) * 0.85);
              gl_FragColor = vec4(col * 1.35, clamp(alpha, 0.0, 0.95));
            }
          `,
        }),
      );
      const mesh = new THREE.Mesh(slashGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.slashArcs.push({
        active: false,
        mesh,
        mat,
        age: 0,
        lifetime: 0.24,
      });
    }

    // 13. Oblivion Micro-Pod Homing Missiles Pool (16)
    const mBodyGeo = this.track(new THREE.CylinderGeometry(0.045, 0.06, 0.42, 6));
    mBodyGeo.rotateX(Math.PI / 2);
    const mBodyMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xd4dbe5,
        roughness: 0.35,
        metalness: 0.8,
      }),
    );
    const mFlareGeo = this.track(new THREE.SphereGeometry(0.11, 6, 6));
    const mFlareMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xff8a24,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.95,
        depthWrite: false,
      }),
    );
    for (let i = 0; i < MISSILE_POOL; i++) {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(mBodyGeo, mBodyMat);
      const flare = new THREE.Mesh(mFlareGeo, mFlareMat);
      flare.position.z = -0.24;
      grp.add(body, flare);
      grp.visible = false;
      this.group.add(grp);
      this.missiles.push({
        active: false,
        group: grp,
        p0: new THREE.Vector3(),
        cp1: new THREE.Vector3(),
        cp2: new THREE.Vector3(),
        p3: new THREE.Vector3(),
        prevPos: new THREE.Vector3(),
        curPos: new THREE.Vector3(),
        targetId: null,
        targetRef: null,
        isOvercharged: false,
        age: 0,
        duration: 0.65,
        smokeTimer: 0,
      });
    }

    // 14. Reusable Muzzle Flash Star
    this.muzzleMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffaa44,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const flashPlane = this.track(new THREE.PlaneGeometry(0.45, 0.45));
    const f1 = new THREE.Mesh(flashPlane, this.muzzleMat);
    const f2 = new THREE.Mesh(flashPlane, this.muzzleMat);
    f2.rotation.y = Math.PI / 2;
    const f3 = new THREE.Mesh(flashPlane, this.muzzleMat);
    f3.rotation.x = Math.PI / 2;
    this.muzzleGroup.add(f1, f2, f3);
    this.muzzleGroup.visible = false;
    this.group.add(this.muzzleGroup);

    // 15. Tactical Grenade 3D Parabolic Trajectory Preview + Blast Ring
    const arcGeo = this.track(new THREE.BufferGeometry());
    arcGeo.setAttribute('position', new THREE.BufferAttribute(this.grenadeArcPositions, 3));
    this.grenadeArcMat = this.track(
      new THREE.LineDashedMaterial({
        color: 0xff6a00,
        dashSize: 0.42,
        gapSize: 0.24,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    this.grenadeArcLine = new THREE.Line(arcGeo, this.grenadeArcMat);
    this.grenadeArcLine.visible = false;
    this.grenadeArcLine.frustumCulled = false;
    this.group.add(this.grenadeArcLine);

    const blastRingGeo = this.track(new THREE.RingGeometry(0.92, 1.0, 36));
    blastRingGeo.rotateX(-Math.PI / 2);
    this.grenadeLandingMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xff6a00,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    this.grenadeLandingRing = new THREE.Mesh(blastRingGeo, this.grenadeLandingMat);
    this.grenadeLandingRing.visible = false;
    this.group.add(this.grenadeLandingRing);

    // 16. Physical Thrown Grenades Pool (6)
    const gBodyGeo = this.track(new THREE.IcosahedronGeometry(0.14, 1));
    const gBodyMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x2a3444,
        roughness: 0.35,
        metalness: 0.82,
      }),
    );
    const gBeaconGeo = this.track(new THREE.SphereGeometry(0.075, 8, 8));
    for (let i = 0; i < GRENADE_POOL; i++) {
      const grp = new THREE.Group();
      const body = new THREE.Mesh(gBodyGeo, gBodyMat);
      const beaconMat = this.track(
        new THREE.MeshBasicMaterial({
          color: 0xff3b30,
          transparent: true,
          opacity: 1,
        }),
      );
      const beacon = new THREE.Mesh(gBeaconGeo, beaconMat);
      beacon.position.y = 0.14;
      grp.add(body, beacon);
      grp.visible = false;
      this.group.add(grp);
      this.grenades.push({
        active: false,
        type: 'frag',
        group: grp,
        beaconMat,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        fuseTime: 1.2,
        bounced: false,
      });
    }

    // 17. Singularity Pulse Gravity Vortex Pool (3) — Disciplined Void Violet (#a855f7) + Cyan (#00e5ff)
    const singCoreGeo = this.track(new THREE.SphereGeometry(0.42, 16, 14));
    const singCoreMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x1a0730,
        transparent: true,
        opacity: 0.94,
      }),
    );
    const singHaloGeo = this.track(new THREE.TorusGeometry(0.72, 0.045, 8, 28));
    const singHaloMatA = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const singHaloMatB = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    for (let i = 0; i < SINGULARITY_POOL; i++) {
      const grp = new THREE.Group();
      const coreMesh = new THREE.Mesh(singCoreGeo, singCoreMat);
      const ringA = new THREE.Mesh(singHaloGeo, singHaloMatA);
      const ringB = new THREE.Mesh(singHaloGeo, singHaloMatB);
      ringB.scale.setScalar(1.25);
      ringB.rotation.x = Math.PI * 0.45;
      grp.add(coreMesh, ringA, ringB);
      grp.visible = false;
      this.group.add(grp);
      this.singularities.push({
        active: false,
        group: grp,
        ringA,
        ringB,
        coreMesh,
        x: 0,
        y: 1.05,
        z: 0,
        radius: 7.5,
        age: 0,
        duration: 1.8,
        sparkTimer: 0,
      });
    }
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private makeEmptyShell(): ShellParticle {
    return {
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      sx: 1,
      sy: 1,
      sz: 1,
      age: 0,
      lifetime: 5.5,
      bounced: false,
      color: new THREE.Color(0xd9a54a),
    };
  }

  private makeEmptyDecal(): FloorDecal {
    return {
      active: false,
      x: 0,
      z: 0,
      rotY: 0,
      radius: 1,
      age: 0,
      lifetime: 12,
      sparkTimer: 0,
    };
  }

  private hideInstance(mesh: THREE.InstancedMesh, idx: number): void {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.set(0, 0, 0);
    _dummy.updateMatrix();
    mesh.setMatrixAt(idx, _dummy.matrix);
    mesh.instanceMatrix.needsUpdate = true;
  }

  public applyGraphicsSettings(settings: GraphicsSettings): void {
    this.maxAllowedLights = Math.max(1, Math.min(MAX_DYNAMIC_LIGHTS, settings.maxDynamicLights));
    for (let i = this.maxAllowedLights; i < this.lightSlots.length; i++) {
      this.lightSlots[i].active = false;
      this.lightSlots[i].light.visible = false;
    }
  }

  public emitDamageNumber(evt: DamageNumberEvent): void {
    this.onDamageNumber?.(evt);
  }

  public spawnMuzzleFlash(pos: THREE.Vector3, colorHex: number, scale = 1.0): void {
    this.muzzleGroup.position.copy(pos);
    this.muzzleGroup.rotation.set(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI,
    );
    this.muzzleGroup.scale.setScalar(scale);
    this.muzzleMat.color.setHex(colorHex);
    this.muzzleGroup.visible = true;
    this.muzzleTimer = 0.048;
    this.spawnDynamicLight(pos, colorHex, 14 * scale, 10, 0.065, 1);
  }

  public spawnDynamicLight(
    pos: THREE.Vector3,
    colorHex: number,
    intensity: number,
    distance: number,
    duration: number,
    priority: number,
  ): void {
    let bestIdx = -1;
    let lowestScore = Infinity;

    for (let i = 0; i < this.maxAllowedLights; i++) {
      const slot = this.lightSlots[i];
      if (!slot.active) {
        bestIdx = i;
        break;
      }
      const score = slot.priority * 10 + (1 - slot.age / slot.lifetime);
      if (score < lowestScore && priority >= slot.priority) {
        lowestScore = score;
        bestIdx = i;
      }
    }

    if (bestIdx < 0) return;
    const slot = this.lightSlots[bestIdx];
    slot.active = true;
    slot.age = 0;
    slot.lifetime = duration;
    slot.baseIntensity = intensity;
    slot.priority = priority;
    slot.light.color.setHex(colorHex);
    slot.light.distance = distance;
    slot.light.intensity = intensity;
    slot.light.position.set(pos.x, Math.max(0.4, pos.y), pos.z);
    slot.light.visible = true;
  }

  public spawnShell(
    pos: THREE.Vector3,
    rightDir: THREE.Vector3,
    shellType: 'brass' | 'shotgun_red' | 'thermal_cell',
  ): void {
    const s = this.shells[this.shellCursor];
    this.shellCursor = (this.shellCursor + 1) % SHELL_POOL;

    s.active = true;
    s.x = pos.x;
    s.y = pos.y;
    s.z = pos.z;

    const speed = 2.6 + Math.random() * 1.9;
    s.vx = rightDir.x * speed + (Math.random() - 0.5) * 1.2;
    s.vy = 2.4 + Math.random() * 1.5;
    s.vz = rightDir.z * speed + (Math.random() - 0.5) * 1.2;
    s.rx = Math.random() * Math.PI;
    s.ry = Math.random() * Math.PI;
    s.rz = Math.random() * Math.PI;
    s.vrx = (Math.random() - 0.5) * 22;
    s.vry = (Math.random() - 0.5) * 18;
    s.vrz = (Math.random() - 0.5) * 22;
    s.age = 0;
    s.lifetime = 5.2 + Math.random() * 1.4;
    s.bounced = false;

    if (shellType === 'shotgun_red') {
      s.sx = 1.45;
      s.sy = 1.3;
      s.sz = 1.45;
      s.color.setHex(0xdc2626);
    } else if (shellType === 'thermal_cell') {
      s.sx = 1.8;
      s.sy = 1.75;
      s.sz = 1.8;
      s.color.setHex(0x38e8ff);
    } else {
      s.sx = 1.0;
      s.sy = 1.0;
      s.sz = 1.0;
      s.color.setHex(0xdca849);
    }
  }

  public spawnEjectedMag(pos: THREE.Vector3, rightDir: THREE.Vector3): void {
    const m = this.mags[this.magCursor];
    this.magCursor = (this.magCursor + 1) % MAG_POOL;

    m.active = true;
    m.x = pos.x;
    m.y = pos.y;
    m.z = pos.z;
    m.vx = rightDir.x * (0.9 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.5;
    m.vy = 1.2 + Math.random() * 0.6;
    m.vz = rightDir.z * (0.9 + Math.random() * 0.7) + (Math.random() - 0.5) * 0.5;
    m.rx = 0.2;
    m.ry = Math.random() * Math.PI;
    m.rz = 0.1;
    m.vrx = (Math.random() - 0.5) * 10;
    m.vry = (Math.random() - 0.5) * 8;
    m.vrz = (Math.random() - 0.5) * 10;
    m.sx = 1;
    m.sy = 1;
    m.sz = 1;
    m.age = 0;
    m.lifetime = 8.0;
    m.bounced = false;
    m.color.setHex(0x364152);
  }

  public spawnTracer(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex: number,
    thickness = 1.0,
    lifetime = 0.075,
  ): void {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % TRACER_POOL;
    t.active = true;
    t.ax = from.x;
    t.ay = from.y;
    t.az = from.z;
    t.bx = to.x;
    t.by = to.y;
    t.bz = to.z;
    t.age = 0;
    t.lifetime = lifetime;
    t.thickness = thickness;
    t.color.setHex(colorHex);
  }

  public spawnSparks(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    colorHex: number,
    count: number,
    speedMin = 3.5,
    speedMax = 9.5,
  ): void {
    for (let i = 0; i < count; i++) {
      const s = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % SPARK_POOL;
      const spd = speedMin + Math.random() * (speedMax - speedMin);
      s.active = true;
      s.x = pos.x;
      s.y = Math.max(0.1, pos.y);
      s.z = pos.z;
      s.vx = (normal.x + (Math.random() - 0.5) * 1.45) * spd;
      s.vy = Math.abs(normal.y) * spd * 0.6 + 1.8 + Math.random() * 4.5;
      s.vz = (normal.z + (Math.random() - 0.5) * 1.45) * spd;
      s.age = 0;
      s.lifetime = 0.22 + Math.random() * 0.28;
      s.scale = 0.7 + Math.random() * 0.9;
      s.color.setHex(colorHex);
    }
  }

  public spawnDebris(
    pos: THREE.Vector3,
    colorHex: number,
    count: number,
    scaleMin = 0.7,
    scaleMax = 1.7,
  ): void {
    for (let i = 0; i < count; i++) {
      const d = this.debris[this.debrisCursor];
      this.debrisCursor = (this.debrisCursor + 1) % DEBRIS_POOL;
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 6.4;
      d.active = true;
      d.x = pos.x + (Math.random() - 0.5) * 0.6;
      d.y = Math.max(0.25, pos.y + Math.random() * 0.7);
      d.z = pos.z + (Math.random() - 0.5) * 0.6;
      d.vx = Math.cos(ang) * spd;
      d.vy = 3.2 + Math.random() * 5.2;
      d.vz = Math.sin(ang) * spd;
      d.rx = Math.random() * Math.PI;
      d.ry = Math.random() * Math.PI;
      d.rz = Math.random() * Math.PI;
      d.vrx = (Math.random() - 0.5) * 12;
      d.vry = (Math.random() - 0.5) * 12;
      d.vrz = (Math.random() - 0.5) * 12;
      d.scale = scaleMin + Math.random() * (scaleMax - scaleMin);
      d.age = 0;
      d.lifetime = 1.8 + Math.random() * 1.6;
      d.color.setHex(colorHex);
    }
  }

  public spawnSmoke(
    pos: THREE.Vector3,
    colorHex: number,
    count: number,
    startScale = 0.45,
    endScale = 2.0,
    lifetime = 0.75,
  ): void {
    for (let i = 0; i < count; i++) {
      const sm = this.smokes[this.smokeCursor];
      this.smokeCursor = (this.smokeCursor + 1) % SMOKE_POOL;
      sm.active = true;
      sm.x = pos.x + (Math.random() - 0.5) * 0.55;
      sm.y = Math.max(0.18, pos.y + (Math.random() - 0.5) * 0.35);
      sm.z = pos.z + (Math.random() - 0.5) * 0.55;
      sm.vx = (Math.random() - 0.5) * 1.4;
      sm.vy = 0.8 + Math.random() * 1.3;
      sm.vz = (Math.random() - 0.5) * 1.4;
      sm.age = 0;
      sm.lifetime = lifetime * (0.8 + Math.random() * 0.4);
      sm.startScale = startScale;
      sm.endScale = endScale;
      sm.color.setHex(colorHex);
    }
  }

  public spawnScorchDecal(x: number, z: number, radius: number, lifetime = 26): void {
    const d = this.scorches[this.scorchCursor];
    this.scorchCursor = (this.scorchCursor + 1) % SCORCH_POOL;
    d.active = true;
    d.x = x;
    d.z = z;
    d.rotY = Math.random() * Math.PI * 2;
    d.radius = radius;
    d.age = 0;
    d.lifetime = lifetime;
  }

  public spawnIchorDecal(x: number, z: number, radius: number, lifetime = 24): void {
    const d = this.ichors[this.ichorCursor];
    this.ichorCursor = (this.ichorCursor + 1) % ICHOR_POOL;
    d.active = true;
    d.x = x;
    d.z = z;
    d.rotY = Math.random() * Math.PI * 2;
    d.radius = radius;
    d.age = 0;
    d.lifetime = lifetime;
  }

  public spawnFirePatch(x: number, z: number, radius: number, duration = 6.0): void {
    const d = this.fires[this.fireCursor];
    this.fireCursor = (this.fireCursor + 1) % FIRE_POOL;
    d.active = true;
    d.x = x;
    d.z = z;
    d.rotY = Math.random() * Math.PI * 2;
    d.radius = radius;
    d.age = 0;
    d.lifetime = duration;
    d.sparkTimer = 0;
    this.spawnDynamicLight(_mid.set(x, 0.7, z), 0xff6a00, 14, radius * 4.2, Math.min(duration, 2.2), 2);
  }

  public spawnCryoPatch(x: number, z: number, radius: number, duration = 7.0): void {
    const d = this.cryos[this.cryoCursor];
    this.cryoCursor = (this.cryoCursor + 1) % CRYO_POOL;
    d.active = true;
    d.x = x;
    d.z = z;
    d.rotY = Math.random() * Math.PI * 2;
    d.radius = radius;
    d.age = 0;
    d.lifetime = duration;
    this.spawnDynamicLight(_mid.set(x, 0.7, z), 0x38bdf8, 12, radius * 3.8, 1.5, 2);
  }

  public spawnRailgunBeam(from: THREE.Vector3, to: THREE.Vector3, overcharged = false): void {
    const slot = this.railBeams[this.railCursor];
    this.railCursor = (this.railCursor + 1) % RAIL_POOL;

    _dir.subVectors(to, from);
    const length = Math.max(0.8, _dir.length());
    _dir.normalize();
    _mid.addVectors(from, to).multiplyScalar(0.5);

    slot.active = true;
    slot.age = 0;
    slot.lifetime = 0.55;
    slot.group.visible = true;
    slot.group.position.copy(_mid);
    _quat.setFromUnitVectors(_up.set(0, 0, 1), _dir);
    slot.group.quaternion.copy(_quat);
    _up.set(0, 1, 0);

    // Core, outer cylinders, and twisted helical shockwave coil
    slot.group.children[0].scale.set(1, 1, length);
    slot.group.children[1].scale.set(1, 1, length);
    slot.helixMesh.scale.set(1, 1, length);
    slot.helixMesh.rotation.z = 0;
    slot.helixMat.color.setHex(overcharged ? 0xff8a24 : 0x38f2ff);
    slot.helixMat.opacity = 0.92;
    slot.outerMat.color.setHex(overcharged ? 0xff6a24 : 0x00e5ff);
    slot.coreMat.opacity = 1;
    slot.outerMat.opacity = 0.78;

    // 4 Mach shockwave rings distributed along the beam
    for (let i = 0; i < 4; i++) {
      const frac = -0.42 + i * 0.26;
      slot.rings[i].position.set(0, 0, frac * length);
      slot.rings[i].scale.setScalar(0.65);
      slot.ringMats[i].opacity = 0.95;
    }

    this.spawnDynamicLight(from, 0x7dd3fc, 28, 16, 0.22, 3);
    this.spawnDynamicLight(_mid, overcharged ? 0xff7a24 : 0x00e5ff, 22, 16, 0.2, 2);
  }

  public spawnArcLightning(
    from: THREE.Vector3,
    to: THREE.Vector3,
    colorHex = 0x7defff,
    jitterAmp = 0.28,
    lifetime = 0.17,
  ): void {
    const slot = this.arcBolts[this.arcCursor];
    this.arcCursor = (this.arcCursor + 1) % ARC_POOL;
    slot.active = true;
    slot.ax = from.x;
    slot.ay = from.y;
    slot.az = from.z;
    slot.bx = to.x;
    slot.by = to.y;
    slot.bz = to.z;
    slot.age = 0;
    slot.lifetime = lifetime;
    slot.jitterAmp = jitterAmp;
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.98;
    slot.line.visible = true;
    this.updateArcVertices(slot);
  }

  public spawnPuddleElectricRipple(x: number, z: number, maxScale = 2.4): void {
    const slot = this.puddleRings[this.puddleRingCursor];
    this.puddleRingCursor = (this.puddleRingCursor + 1) % PUDDLE_RING_POOL;
    slot.active = true;
    slot.age = 0;
    slot.lifetime = 0.36;
    slot.startScale = 0.25;
    slot.endScale = maxScale;
    slot.mesh.position.set(x, 0.078, z);
    slot.mesh.scale.setScalar(slot.startScale);
    slot.mat.color.setHex(0x38f2ff);
    slot.mat.opacity = 0.92;
    slot.mesh.visible = true;
  }

  public spawnShockwaveRing(x: number, z: number, colorHex: number, maxScale: number): void {
    const slot = this.shockRings[this.shockRingCursor];
    this.shockRingCursor = (this.shockRingCursor + 1) % SHOCK_POOL;
    slot.active = true;
    slot.age = 0;
    slot.lifetime = 0.34;
    slot.startScale = 0.4;
    slot.endScale = maxScale;
    slot.mesh.position.set(x, 0.079, z);
    slot.mesh.scale.setScalar(slot.startScale);
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = 0.92;
    slot.mesh.visible = true;
  }

  public spawnImpactSparks(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    colorHex: number,
    count: number,
  ): void {
    _mid.set(x, y, z);
    _dir.set(nx, ny, nz);
    this.spawnSparks(_mid, _dir, colorHex, count);
  }

  public spawnShockwave(x: number, z: number, maxScale: number, colorHex: number): void {
    this.spawnShockwaveRing(x, z, colorHex, maxScale);
  }

  public spawnDebrisBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    _speed = 5.5,
  ): void {
    _mid.set(x, y, z);
    this.spawnDebris(_mid, colorHex, count);
  }

  public spawnIchorSplat(x: number, z: number, radius: number): void {
    this.spawnIchorDecal(x, z, radius);
  }

  public spawnPuddleRipple(x: number, z: number, colorHex = 0x38f2ff, maxScale = 2.4): void {
    this.spawnShockwaveRing(x, z, colorHex, maxScale);
  }

  public spawnExplosion(pos: THREE.Vector3, radius: number, colorHex: number): void;
  public spawnExplosion(x: number, y: number, z: number, radius: number, colorHex: number): void;
  public spawnExplosion(
    xOrPos: number | THREE.Vector3,
    yOrRadius: number,
    zOrColor: number,
    radius?: number,
    colorHex?: number,
  ): void {
    let x: number;
    let y: number;
    let z: number;
    let r: number;
    let col: number;
    if (typeof xOrPos === 'number') {
      x = xOrPos;
      y = yOrRadius;
      z = zOrColor;
      r = radius ?? 3.5;
      col = colorHex ?? 0xff6a00;
    } else {
      x = xOrPos.x;
      y = xOrPos.y;
      z = xOrPos.z;
      r = yOrRadius;
      col = zOrColor;
    }
    _mid.set(x, y, z);
    _dir.set(0, 1, 0);
    this.spawnShockwaveRing(x, z, col, r * 1.15);
    this.spawnSparks(_mid, _dir, col, 28, 4.5, 11.5);
    this.spawnSmoke(_mid, 0x20252f, 8, 0.7, r * 0.65, 0.95);
    this.spawnDynamicLight(_mid, col, 30, r * 3.2, 0.3, 3);
  }

  public spawnHitSparks(
    pos: THREE.Vector3,
    normal: THREE.Vector3,
    colorHex: number,
    count = 10,
  ): void {
    this.spawnSparks(pos, normal, colorHex, count, 3.2, 9.5);
  }

  public spawnPlasmaSlash(
    origin: THREE.Vector3,
    yaw: number,
    comboStep: 1 | 2 | 3,
    overcharged = false,
  ): void {
    const slot = this.slashArcs[this.slashCursor];
    this.slashCursor = (this.slashCursor + 1) % SLASH_POOL;
    slot.active = true;
    slot.age = 0;
    slot.lifetime = comboStep === 3 ? 0.32 : 0.22;
    slot.mesh.visible = true;
    slot.mesh.position.set(origin.x, 1.08, origin.z);
    slot.mesh.rotation.set(0, yaw, comboStep === 1 ? 0.14 : comboStep === 2 ? -0.14 : 0);
    const scale = comboStep === 3 ? 1.24 : 1.0;
    slot.mesh.scale.setScalar(scale);

    slot.mat.uniforms.uProgress.value = 0;
    slot.mat.uniforms.uArcSpan.value =
      comboStep === 1 ? (125 * Math.PI) / 180 : comboStep === 2 ? (135 * Math.PI) / 180 : (275 * Math.PI) / 180;
    slot.mat.uniforms.uSweepDir.value = comboStep === 2 ? -1.0 : 1.0;
    slot.mat.uniforms.uColorCore.value.setHex(comboStep === 3 ? 0xffffff : 0xe0f8ff);
    slot.mat.uniforms.uColorEdge.value.setHex(overcharged ? 0xff9a3c : comboStep === 3 ? 0x38bdf8 : 0x00e5ff);

    this.spawnDynamicLight(origin, overcharged ? 0xff9a3c : 0x00e5ff, comboStep === 3 ? 24 : 16, 11, 0.18, 2);
  }

  public spawnHomingMissile(
    origin: THREE.Vector3,
    launchSpreadIndex: number,
    targetPos: THREE.Vector3,
    targetId: string | null,
    targetRef: { position: THREE.Vector3; isAlive: () => boolean } | null,
    isOvercharged: boolean,
  ): void {
    let slot: HomingMissileSlot | null = null;
    for (let i = 0; i < MISSILE_POOL; i++) {
      if (!this.missiles[i].active) {
        slot = this.missiles[i];
        break;
      }
    }
    if (!slot) return;

    slot.active = true;
    slot.age = 0;
    const dist = origin.distanceTo(targetPos);
    slot.duration = Math.max(0.36, Math.min(0.88, 0.26 + dist * 0.025));
    slot.p0.copy(origin);
    slot.p3.copy(targetPos);

    // Compute dramatic arcing Bezier control points fanning outward and upward
    _dir.subVectors(targetPos, origin);
    _dir.y = 0;
    if (_dir.lengthSq() < 0.001) _dir.set(0, 0, 1);
    _dir.normalize();
    const sideSign = launchSpreadIndex % 2 === 0 ? 1 : -1;
    const sideMag = 2.0 + (launchSpreadIndex % 3) * 1.1;
    const perpX = -_dir.z * sideSign * sideMag;
    const perpZ = _dir.x * sideSign * sideMag;

    slot.cp1.set(
      origin.x + _dir.x * 2.2 + perpX,
      origin.y + 3.2 + (launchSpreadIndex % 2) * 1.1,
      origin.z + _dir.z * 2.2 + perpZ,
    );
    slot.cp2.set(
      targetPos.x - _dir.x * 2.5 + perpX * 0.55,
      Math.max(2.6, targetPos.y + 3.0),
      targetPos.z - _dir.z * 2.5 + perpZ * 0.55,
    );

    slot.prevPos.copy(origin);
    slot.curPos.copy(origin);
    slot.targetId = targetId;
    slot.targetRef = targetRef;
    slot.isOvercharged = isOvercharged;
    slot.smokeTimer = 0;
    slot.group.position.copy(origin);
    slot.group.visible = true;

    this.spawnDynamicLight(origin, 0xff8a24, 15, 10, 0.14, 2);
  }

  public getActiveFirePatches(out: ActiveHazardPatch[]): ActiveHazardPatch[] {
    out.length = 0;
    for (let i = 0; i < FIRE_POOL; i++) {
      const f = this.fires[i];
      if (f.active) out.push({ x: f.x, z: f.z, radius: f.radius });
    }
    return out;
  }

  public getActiveCryoPatches(out: ActiveHazardPatch[]): ActiveHazardPatch[] {
    out.length = 0;
    for (let i = 0; i < CRYO_POOL; i++) {
      const c = this.cryos[i];
      if (c.active) out.push({ x: c.x, z: c.z, radius: c.radius });
    }
    return out;
  }

  public drainMissileDetonations(): HomingMissileDetonation[] {
    if (this.missileDetonations.length === 0) return [];
    const copy = this.missileDetonations.slice();
    this.missileDetonations.length = 0;
    return copy;
  }

  public updateGrenadePreview(
    origin: THREE.Vector3,
    target: THREE.Vector3,
    type: OrdnanceType,
    visible: boolean,
  ): void {
    this.grenadeArcLine.visible = visible;
    this.grenadeLandingRing.visible = visible;
    if (!visible) return;

    const colorHex = type === 'singularity' ? 0xa855f7 : 0xff6a00;
    const blastRadius = type === 'singularity' ? 6.5 : 4.8;
    this.grenadeArcMat.color.setHex(colorHex);
    this.grenadeLandingMat.color.setHex(colorHex);

    const dx = target.x - origin.x;
    const dz = target.z - origin.z;
    const dist = Math.hypot(dx, dz);
    const maxThrow = 18.5;
    const scale = dist > maxThrow ? maxThrow / dist : 1;
    const tx = origin.x + dx * scale;
    const tz = origin.z + dz * scale;

    const apex = Math.max(2.6, Math.min(5.2, dist * scale * 0.32 + 1.4));
    const steps = 25;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = origin.x + (tx - origin.x) * t;
      const pz = origin.z + (tz - origin.z) * t;
      const py = origin.y * (1 - t) + 0.08 * t + 4 * apex * t * (1 - t);
      this.grenadeArcPositions[i * 3] = px;
      this.grenadeArcPositions[i * 3 + 1] = py;
      this.grenadeArcPositions[i * 3 + 2] = pz;
    }
    (this.grenadeArcLine.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.grenadeArcLine.computeLineDistances();

    this.grenadeLandingRing.position.set(tx, 0.082, tz);
    this.grenadeLandingRing.scale.setScalar(blastRadius);
  }

  public spawnThrownGrenade(origin: THREE.Vector3, target: THREE.Vector3, type: OrdnanceType): void {
    let slot: ThrownGrenadeSlot | null = null;
    for (let i = 0; i < GRENADE_POOL; i++) {
      if (!this.grenades[i].active) {
        slot = this.grenades[i];
        break;
      }
    }
    if (!slot) return;

    const dx = target.x - origin.x;
    const dz = target.z - origin.z;
    const dist = Math.hypot(dx, dz);
    const maxThrow = 18.5;
    const clampScale = dist > maxThrow ? maxThrow / dist : 1;
    const tx = origin.x + dx * clampScale;
    const tz = origin.z + dz * clampScale;

    const flightTime = Math.max(0.45, Math.min(0.85, (dist * clampScale) / 17.5 + 0.32));
    const gravity = 20.0;
    slot.active = true;
    slot.type = type;
    slot.x = origin.x;
    slot.y = origin.y;
    slot.z = origin.z;
    slot.vx = (tx - origin.x) / flightTime;
    slot.vz = (tz - origin.z) / flightTime;
    slot.vy = (0.12 - origin.y + 0.5 * gravity * flightTime * flightTime) / flightTime;
    slot.age = 0;
    slot.fuseTime = type === 'frag' ? Math.max(1.15, flightTime + 0.42) : flightTime + 0.08;
    slot.bounced = false;
    slot.beaconMat.color.setHex(type === 'singularity' ? 0xa855f7 : 0xff3b30);
    slot.group.position.set(slot.x, slot.y, slot.z);
    slot.group.visible = true;
  }

  public spawnSingularityVortex(pos: THREE.Vector3, radius = 7.2, duration = 1.8): void {
    let slot: SingularitySlot | null = null;
    for (let i = 0; i < SINGULARITY_POOL; i++) {
      if (!this.singularities[i].active) {
        slot = this.singularities[i];
        break;
      }
    }
    if (!slot) slot = this.singularities[0];

    slot.active = true;
    slot.x = pos.x;
    slot.y = 1.15;
    slot.z = pos.z;
    slot.radius = radius;
    slot.age = 0;
    slot.duration = duration;
    slot.sparkTimer = 0;
    slot.group.position.set(slot.x, slot.y, slot.z);
    slot.group.scale.setScalar(0.2);
    slot.group.visible = true;

    this.spawnDynamicLight(_mid.set(pos.x, 1.3, pos.z), 0xa855f7, 24, 15, duration, 3);
    this.spawnShockwaveRing(pos.x, pos.z, 0xa855f7, radius * 0.85);
  }

  public drainGrenadeDetonations(): GrenadeDetonation[] {
    if (this.grenadeDetonations.length === 0) return [];
    const copy = this.grenadeDetonations.slice();
    this.grenadeDetonations.length = 0;
    return copy;
  }

  public drainSingularityImplosions(): THREE.Vector3[] {
    if (this.singularityImplosions.length === 0) return [];
    const copy = this.singularityImplosions.slice();
    this.singularityImplosions.length = 0;
    return copy;
  }

  public getActiveSingularities(out: ActiveSingularity[]): ActiveSingularity[] {
    out.length = 0;
    for (let i = 0; i < SINGULARITY_POOL; i++) {
      const s = this.singularities[i];
      if (s.active) {
        out.push({ x: s.x, z: s.z, radius: s.radius, strength: 13.5 });
      }
    }
    return out;
  }

  private updateArcVertices(slot: ArcBoltSlot): void {
    const pos = slot.positions;
    const segs = 9;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const env = Math.sin(t * Math.PI);
      const j = env * slot.jitterAmp;
      pos[i * 3] = slot.ax + (slot.bx - slot.ax) * t + (Math.random() - 0.5) * 2 * j;
      pos[i * 3 + 1] = slot.ay + (slot.by - slot.ay) * t + (Math.random() - 0.5) * 2 * j;
      pos[i * 3 + 2] = slot.az + (slot.bz - slot.az) * t + (Math.random() - 0.5) * 2 * j;
    }
    (slot.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  public clearAll(): void {
    for (let i = 0; i < SHELL_POOL; i++) {
      this.shells[i].active = false;
      this.hideInstance(this.shellMesh, i);
    }
    for (let i = 0; i < MAG_POOL; i++) {
      this.mags[i].active = false;
      this.hideInstance(this.magMesh, i);
    }
    for (let i = 0; i < SCORCH_POOL; i++) {
      this.scorches[i].active = false;
      this.hideInstance(this.scorchMesh, i);
    }
    for (let i = 0; i < ICHOR_POOL; i++) {
      this.ichors[i].active = false;
      this.hideInstance(this.ichorMesh, i);
    }
    for (let i = 0; i < FIRE_POOL; i++) {
      this.fires[i].active = false;
      this.hideInstance(this.fireMesh, i);
    }
    for (let i = 0; i < CRYO_POOL; i++) {
      this.cryos[i].active = false;
      this.hideInstance(this.cryoMesh, i);
    }
    for (let i = 0; i < MISSILE_POOL; i++) {
      this.missiles[i].active = false;
      this.missiles[i].group.visible = false;
    }
    for (let i = 0; i < GRENADE_POOL; i++) {
      this.grenades[i].active = false;
      this.grenades[i].group.visible = false;
    }
    for (let i = 0; i < SINGULARITY_POOL; i++) {
      this.singularities[i].active = false;
      this.singularities[i].group.visible = false;
    }
    this.grenadeArcLine.visible = false;
    this.grenadeLandingRing.visible = false;
    this.missileDetonations.length = 0;
    this.grenadeDetonations.length = 0;
    this.singularityImplosions.length = 0;
  }

  public update(dt: number, elapsedTime: number): void {
    let particles = 0;
    let projectiles = 0;
    let decals = 0;
    let shellsDebris = 0;
    let lights = 0;

    // Muzzle flash star
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.muzzleGroup.visible = false;
      }
    }

    // Dynamic lights
    for (let i = 0; i < this.maxAllowedLights; i++) {
      const slot = this.lightSlots[i];
      if (!slot.active) continue;
      slot.age += dt;
      if (slot.age >= slot.lifetime) {
        slot.active = false;
        slot.light.visible = false;
      } else {
        const k = 1 - slot.age / slot.lifetime;
        slot.light.intensity = slot.baseIntensity * k * k;
        lights++;
      }
    }

    // Shells
    let shellDirty = false;
    for (let i = 0; i < SHELL_POOL; i++) {
      const s = this.shells[i];
      if (!s.active) continue;
      shellDirty = true;
      s.age += dt;
      if (s.age >= s.lifetime) {
        s.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.shellMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      shellsDebris++;
      if (s.y > FLOOR_Y || Math.abs(s.vy) > 0.12) {
        s.vy -= 18 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.rx += s.vrx * dt;
        s.ry += s.vry * dt;
        s.rz += s.vrz * dt;
        if (s.y <= FLOOR_Y) {
          s.y = FLOOR_Y;
          if (!s.bounced) {
            s.bounced = true;
            this.events.emit({ type: 'SHELL_BOUNCED', position: { x: s.x, y: s.y, z: s.z } });
          }
          s.vy = -s.vy * 0.38;
          s.vx *= 0.62;
          s.vz *= 0.62;
          s.vrx *= 0.5;
          s.vry *= 0.5;
          s.vrz *= 0.5;
          if (Math.abs(s.vy) < 0.25) {
            s.vy = 0;
            s.vx = 0;
            s.vz = 0;
            s.rx = Math.PI * 0.5;
          }
        }
      }
      const fade = s.age > s.lifetime - 0.5 ? (s.lifetime - s.age) / 0.5 : 1;
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(s.rx, s.ry, s.rz);
      _dummy.scale.set(s.sx * fade, s.sy * fade, s.sz * fade);
      _dummy.updateMatrix();
      this.shellMesh.setMatrixAt(i, _dummy.matrix);
      this.shellMesh.setColorAt(i, s.color);
    }
    if (shellDirty) {
      this.shellMesh.instanceMatrix.needsUpdate = true;
      if (this.shellMesh.instanceColor) this.shellMesh.instanceColor.needsUpdate = true;
    }

    // Ejected Magazines
    let magDirty = false;
    for (let i = 0; i < MAG_POOL; i++) {
      const m = this.mags[i];
      if (!m.active) continue;
      magDirty = true;
      m.age += dt;
      if (m.age >= m.lifetime) {
        m.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.magMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      shellsDebris++;
      if (m.y > 0.09 || Math.abs(m.vy) > 0.1) {
        m.vy -= 17 * dt;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.z += m.vz * dt;
        m.rx += m.vrx * dt;
        m.ry += m.vry * dt;
        m.rz += m.vrz * dt;
        if (m.y <= 0.09) {
          m.y = 0.09;
          if (!m.bounced) {
            m.bounced = true;
            this.spawnSparks(_mid.set(m.x, 0.1, m.z), _up, 0xffaa33, 3, 1.5, 3.2);
          }
          m.vy = -m.vy * 0.28;
          m.vx *= 0.5;
          m.vz *= 0.5;
          if (Math.abs(m.vy) < 0.2) {
            m.vy = 0;
            m.vx = 0;
            m.vz = 0;
            m.rx = Math.PI * 0.5;
          }
        }
      }
      const fade = m.age > m.lifetime - 0.8 ? (m.lifetime - m.age) / 0.8 : 1;
      _dummy.position.set(m.x, m.y, m.z);
      _dummy.rotation.set(m.rx, m.ry, m.rz);
      _dummy.scale.setScalar(fade);
      _dummy.updateMatrix();
      this.magMesh.setMatrixAt(i, _dummy.matrix);
    }
    if (magDirty) this.magMesh.instanceMatrix.needsUpdate = true;

    // Sparks
    let sparkDirty = false;
    for (let i = 0; i < SPARK_POOL; i++) {
      const s = this.sparks[i];
      if (!s.active) continue;
      sparkDirty = true;
      s.age += dt;
      if (s.age >= s.lifetime) {
        s.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      particles++;
      s.vy -= 18 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      if (s.y < FLOOR_Y) {
        s.y = FLOOR_Y;
        s.vy = -s.vy * 0.4;
        s.vx *= 0.65;
        s.vz *= 0.65;
      }
      const k = 1 - s.age / s.lifetime;
      _dummy.position.set(s.x, s.y, s.z);
      _dir.set(s.vx, s.vy, s.vz);
      if (_dir.lengthSq() > 0.001) {
        _dir.normalize();
        _quat.setFromUnitVectors(_up.set(0, 0, 1), _dir);
        _dummy.quaternion.copy(_quat);
        _up.set(0, 1, 0);
      }
      _dummy.scale.set(s.scale * k, s.scale * k, s.scale * (0.4 + k * 1.4));
      _dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, _dummy.matrix);
      this.sparkMesh.setColorAt(i, s.color);
    }
    if (sparkDirty) {
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }

    // Debris chunks
    let debrisDirty = false;
    for (let i = 0; i < DEBRIS_POOL; i++) {
      const d = this.debris[i];
      if (!d.active) continue;
      debrisDirty = true;
      d.age += dt;
      if (d.age >= d.lifetime) {
        d.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      shellsDebris++;
      d.vy -= 17 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.rx += d.vrx * dt;
      d.ry += d.vry * dt;
      d.rz += d.vrz * dt;
      if (d.y < 0.1) {
        d.y = 0.1;
        d.vy = -d.vy * 0.34;
        d.vx *= 0.58;
        d.vz *= 0.58;
        d.vrx *= 0.5;
        d.vry *= 0.5;
        d.vrz *= 0.5;
      }
      const fade = d.age > d.lifetime - 0.5 ? (d.lifetime - d.age) / 0.5 : 1;
      _dummy.position.set(d.x, d.y, d.z);
      _dummy.rotation.set(d.rx, d.ry, d.rz);
      _dummy.scale.setScalar(d.scale * fade);
      _dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _dummy.matrix);
      this.debrisMesh.setColorAt(i, d.color);
    }
    if (debrisDirty) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
      if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    }

    // Smoke puffs
    let smokeDirty = false;
    for (let i = 0; i < SMOKE_POOL; i++) {
      const sm = this.smokes[i];
      if (!sm.active) continue;
      smokeDirty = true;
      sm.age += dt;
      if (sm.age >= sm.lifetime) {
        sm.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      particles++;
      sm.x += sm.vx * dt;
      sm.y += sm.vy * dt;
      sm.z += sm.vz * dt;
      const t = sm.age / sm.lifetime;
      const sc = (sm.startScale + (sm.endScale - sm.startScale) * t) * Math.sin(t * Math.PI);
      _dummy.position.set(sm.x, sm.y, sm.z);
      _dummy.rotation.set(t * 1.4, t * 2.1, 0);
      _dummy.scale.setScalar(Math.max(0.01, sc));
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
      this.smokeMesh.setColorAt(i, sm.color);
    }
    if (smokeDirty) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
      if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    }

    // Tracers
    let tracerDirty = false;
    for (let i = 0; i < TRACER_POOL; i++) {
      const tr = this.tracers[i];
      if (!tr.active) continue;
      tracerDirty = true;
      tr.age += dt;
      if (tr.age >= tr.lifetime) {
        tr.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.tracerMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      projectiles++;
      const t = tr.age / tr.lifetime;
      _mid.set((tr.ax + tr.bx) * 0.5, (tr.ay + tr.by) * 0.5, (tr.az + tr.bz) * 0.5);
      _dir.set(tr.bx - tr.ax, tr.by - tr.ay, tr.bz - tr.az);
      const len = Math.max(0.1, _dir.length());
      _dir.divideScalar(len);
      _dummy.position.copy(_mid);
      _quat.setFromUnitVectors(_up.set(0, 0, 1), _dir);
      _dummy.quaternion.copy(_quat);
      _up.set(0, 1, 0);
      const width = tr.thickness * (1 - t * 0.65);
      _dummy.scale.set(width, width, len);
      _dummy.updateMatrix();
      this.tracerMesh.setMatrixAt(i, _dummy.matrix);
      this.tracerMesh.setColorAt(i, tr.color);
    }
    if (tracerDirty) {
      this.tracerMesh.instanceMatrix.needsUpdate = true;
      if (this.tracerMesh.instanceColor) this.tracerMesh.instanceColor.needsUpdate = true;
    }

    // Persistent Decals (Scorch, Ichor, Fire, Cryo)
    decals += this.updateDecalPool(this.scorches, this.scorchMesh, 0.064, dt, false, elapsedTime);
    decals += this.updateDecalPool(this.ichors, this.ichorMesh, 0.068, dt, false, elapsedTime);
    decals += this.updateDecalPool(this.fires, this.fireMesh, 0.072, dt, true, elapsedTime);
    decals += this.updateDecalPool(this.cryos, this.cryoMesh, 0.075, dt, false, elapsedTime);

    // Railgun beams + 4 Mach shockwave rings
    for (let i = 0; i < RAIL_POOL; i++) {
      const rb = this.railBeams[i];
      if (!rb.active) continue;
      rb.age += dt;
      if (rb.age >= rb.lifetime) {
        rb.active = false;
        rb.group.visible = false;
        continue;
      }
      projectiles++;
      const t = rb.age / rb.lifetime;
      const fade = 1 - t;
      rb.coreMat.opacity = fade * fade;
      rb.outerMat.opacity = fade * 0.72;
      const thin = Math.max(0.08, 1 - t * 0.7);
      rb.group.children[0].scale.x = thin;
      rb.group.children[0].scale.y = thin;
      rb.group.children[1].scale.x = 1 + t * 0.9;
      rb.group.children[1].scale.y = 1 + t * 0.9;
      rb.helixMesh.rotation.z += dt * 11;
      rb.helixMesh.scale.x = 1 + t * 1.45;
      rb.helixMesh.scale.y = 1 + t * 1.45;
      rb.helixMat.opacity = fade * 0.9;
      for (let r = 0; r < 4; r++) {
        const ringScale = 0.6 + t * (2.6 + r * 0.35);
        rb.rings[r].scale.setScalar(ringScale);
        rb.ringMats[r].opacity = fade * 0.9;
      }
    }

    // Chain lightning bolts
    for (let i = 0; i < ARC_POOL; i++) {
      const ab = this.arcBolts[i];
      if (!ab.active) continue;
      ab.age += dt;
      if (ab.age >= ab.lifetime) {
        ab.active = false;
        ab.line.visible = false;
        continue;
      }
      projectiles++;
      this.updateArcVertices(ab);
      ab.mat.opacity = 1 - ab.age / ab.lifetime;
    }

    // Expanding puddle & shockwave rings
    this.updateRingPool(this.puddleRings, dt);
    this.updateRingPool(this.shockRings, dt);

    // Plasma Blade 3-hit crescent shaders
    for (let i = 0; i < SLASH_POOL; i++) {
      const sl = this.slashArcs[i];
      if (!sl.active) continue;
      sl.age += dt;
      if (sl.age >= sl.lifetime) {
        sl.active = false;
        sl.mesh.visible = false;
        continue;
      }
      projectiles++;
      sl.mat.uniforms.uProgress.value = sl.age / sl.lifetime;
    }

    // Homing Micro-Pod Missiles along cubic Bezier curves
    for (let i = 0; i < MISSILE_POOL; i++) {
      const ms = this.missiles[i];
      if (!ms.active) continue;
      ms.age += dt;
      projectiles++;

      // Track live moving target while alive
      if (ms.targetRef && ms.targetRef.isAlive()) {
        ms.p3.set(ms.targetRef.position.x, ms.targetRef.position.y + 0.95, ms.targetRef.position.z);
      }

      const t = Math.min(1, ms.age / ms.duration);
      const u = 1 - t;
      const b0 = u * u * u;
      const b1 = 3 * u * u * t;
      const b2 = 3 * u * t * t;
      const b3 = t * t * t;

      ms.prevPos.copy(ms.curPos);
      ms.curPos.set(
        b0 * ms.p0.x + b1 * ms.cp1.x + b2 * ms.cp2.x + b3 * ms.p3.x,
        b0 * ms.p0.y + b1 * ms.cp1.y + b2 * ms.cp2.y + b3 * ms.p3.y,
        b0 * ms.p0.z + b1 * ms.cp1.z + b2 * ms.cp2.z + b3 * ms.p3.z,
      );
      ms.group.position.copy(ms.curPos);

      _tangent.subVectors(ms.curPos, ms.prevPos);
      if (_tangent.lengthSq() > 0.00001) {
        _tangent.normalize();
        _quat.setFromUnitVectors(_up.set(0, 0, 1), _tangent);
        ms.group.quaternion.copy(_quat);
        _up.set(0, 1, 0);
      }

      ms.smokeTimer -= dt;
      if (ms.smokeTimer <= 0) {
        ms.smokeTimer = 0.032;
        this.spawnSmoke(ms.curPos, 0x94a3b8, 1, 0.22, 0.72, 0.42);
      }

      if (t >= 1) {
        ms.active = false;
        ms.group.visible = false;
        this.missileDetonations.push({
          position: ms.p3.clone(),
          targetId: ms.targetId,
          isOvercharged: ms.isOvercharged,
        });
      }
    }

    // Physical Thrown Grenades (parabolic bounce + blinking beacon)
    for (let i = 0; i < GRENADE_POOL; i++) {
      const gr = this.grenades[i];
      if (!gr.active) continue;
      projectiles++;
      gr.age += dt;
      gr.vy -= 20.0 * dt;
      gr.x += gr.vx * dt;
      gr.y += gr.vy * dt;
      gr.z += gr.vz * dt;
      if (gr.y <= 0.14) {
        gr.y = 0.14;
        if (!gr.bounced) {
          gr.bounced = true;
          this.events.emit({ type: 'GRENADE_BOUNCE', position: { x: gr.x, y: gr.y, z: gr.z } });
        }
        gr.vy = -gr.vy * 0.36;
        gr.vx *= 0.52;
        gr.vz *= 0.52;
        if (Math.abs(gr.vy) < 0.35) {
          gr.vy = 0;
          gr.vx *= 0.75;
          gr.vz *= 0.75;
        }
      }
      gr.group.position.set(gr.x, gr.y, gr.z);
      gr.group.rotation.x += dt * 7.5;
      gr.group.rotation.z += dt * 5.2;
      const blink = Math.sin(elapsedTime * 28 + i) > 0 ? 1.0 : 0.25;
      gr.beaconMat.opacity = blink;

      if (gr.age >= gr.fuseTime) {
        gr.active = false;
        gr.group.visible = false;
        this.grenadeDetonations.push({
          type: gr.type,
          position: new THREE.Vector3(gr.x, gr.y, gr.z),
        });
      }
    }

    // Singularity Pulse Gravity Vortices (pull debris, shells & sparks inward!)
    for (let i = 0; i < SINGULARITY_POOL; i++) {
      const sg = this.singularities[i];
      if (!sg.active) continue;
      projectiles++;
      sg.age += dt;
      const t = sg.age / sg.duration;

      // Smooth swell-in then sudden implosion crunch near t=1
      const scale = t < 0.15 ? 0.25 + (t / 0.15) * 0.9 : t > 0.88 ? Math.max(0.08, (1 - t) / 0.12) : 1.15 + Math.sin(elapsedTime * 16) * 0.08;
      sg.group.scale.setScalar(scale);
      sg.ringA.rotation.x += dt * 5.5;
      sg.ringA.rotation.y += dt * 4.2;
      sg.ringB.rotation.y -= dt * 6.8;
      sg.ringB.rotation.z += dt * 4.6;

      // Swirling inward violet/cyan vortex streaks
      sg.sparkTimer -= dt;
      if (sg.sparkTimer <= 0) {
        sg.sparkTimer = 0.055;
        const ang = Math.random() * Math.PI * 2;
        const dist = 2.4 + Math.random() * (sg.radius * 0.65);
        const sx = sg.x + Math.cos(ang) * dist;
        const sz = sg.z + Math.sin(ang) * dist;
        _dir.set(sg.x - sx, 0.35, sg.z - sz).normalize();
        this.spawnSparks(
          _mid.set(sx, 0.35 + Math.random() * 1.4, sz),
          _dir,
          Math.random() > 0.4 ? 0xa855f7 : 0x00e5ff,
          2,
          6.5,
          11.0,
        );
      }

      // Physically pull loose debris chunks & ejected shell casings violently toward vortex core!
      const pullR2 = sg.radius * sg.radius;
      for (let dIdx = 0; dIdx < DEBRIS_POOL; dIdx++) {
        const d = this.debris[dIdx];
        if (!d.active) continue;
        const dx = sg.x - d.x;
        const dz = sg.z - d.z;
        const dist2 = dx * dx + dz * dz;
        if (dist2 < pullR2 && dist2 > 0.15) {
          const dist = Math.sqrt(dist2);
          const pull = (1 - dist / sg.radius) * 32 * dt;
          d.vx += (dx / dist) * pull - (dz / dist) * pull * 0.35;
          d.vz += (dz / dist) * pull + (dx / dist) * pull * 0.35;
          d.vy += (sg.y - d.y) * 6 * dt;
        }
      }
      for (let sIdx = 0; sIdx < SHELL_POOL; sIdx++) {
        const sh = this.shells[sIdx];
        if (!sh.active) continue;
        const dx = sg.x - sh.x;
        const dz = sg.z - sh.z;
        const dist2 = dx * dx + dz * dz;
        if (dist2 < pullR2 && dist2 > 0.12) {
          const dist = Math.sqrt(dist2);
          const pull = (1 - dist / sg.radius) * 26 * dt;
          sh.vx += (dx / dist) * pull;
          sh.vz += (dz / dist) * pull;
          sh.vy += Math.max(0.5, sg.y - sh.y) * 5 * dt;
        }
      }

      if (sg.age >= sg.duration) {
        sg.active = false;
        sg.group.visible = false;
        this.singularityImplosions.push(new THREE.Vector3(sg.x, sg.y, sg.z));
      }
    }

    this.activeLightCount = lights;
    this.activeParticleCount = particles;
    this.activeProjectileCount = projectiles;
    this.activeDecalCount = decals;
    this.activeShellsDebrisCount = shellsDebris;
  }

  private updateDecalPool(
    pool: FloorDecal[],
    mesh: THREE.InstancedMesh,
    yTier: number,
    dt: number,
    isFire: boolean,
    elapsedTime: number,
  ): number {
    let count = 0;
    let dirty = false;
    for (let i = 0; i < pool.length; i++) {
      const d = pool[i];
      if (!d.active) continue;
      dirty = true;
      d.age += dt;
      if (d.age >= d.lifetime) {
        d.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      count++;
      const fade = d.age > d.lifetime - 1.2 ? (d.lifetime - d.age) / 1.2 : 1;
      const flicker = isFire ? 0.92 + Math.sin(elapsedTime * 14 + i * 2.1) * 0.09 : 1;
      const r = d.radius * fade * flicker;
      _dummy.position.set(d.x, yTier, d.z);
      _dummy.rotation.set(0, d.rotY, 0);
      _dummy.scale.set(r, 1, r);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);

      if (isFire) {
        d.sparkTimer -= dt;
        if (d.sparkTimer <= 0) {
          d.sparkTimer = 0.14;
          const ang = Math.random() * Math.PI * 2;
          const rad = Math.random() * d.radius * 0.75;
          this.spawnSparks(
            _mid.set(d.x + Math.cos(ang) * rad, 0.16, d.z + Math.sin(ang) * rad),
            _up,
            0xff7a18,
            1,
            1.4,
            3.2,
          );
        }
      }
    }
    if (dirty) mesh.instanceMatrix.needsUpdate = true;
    return count;
  }

  private updateRingPool(pool: ExpandingRingSlot[], dt: number): void {
    for (let i = 0; i < pool.length; i++) {
      const r = pool[i];
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.lifetime) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = r.age / r.lifetime;
      const sc = r.startScale + (r.endScale - r.startScale) * (1 - (1 - t) * (1 - t));
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = (1 - t) * 0.9;
    }
  }

  public getActiveLightCount(): number {
    return this.activeLightCount;
  }

  public getActiveParticleCount(): number {
    return this.activeParticleCount;
  }

  public getActiveProjectileCount(): number {
    return this.activeProjectileCount;
  }

  public getActiveDecalCount(): number {
    return this.activeDecalCount;
  }

  public getActiveShellsDebrisCount(): number {
    return this.activeShellsDebrisCount;
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.parent?.remove(this.group);
  }
}
