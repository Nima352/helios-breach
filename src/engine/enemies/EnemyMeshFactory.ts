import * as THREE from 'three';
import type { EnemyArchetypeId } from '../../types/enemies';
import type { MaterialLibrary } from '../materials/ProceduralPBR';

export interface ProceduralEnemyRig {
  archetypeId: EnemyArchetypeId;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup?: THREE.Group;
  leftLeg?: THREE.Group;
  rightLeg?: THREE.Group;
  leftArm?: THREE.Group;
  rightArm?: THREE.Group;
  extraLegs?: THREE.Group[];
  sacMesh?: THREE.Mesh; // Acid Spitter inflatable toxic sac
  shieldMesh?: THREE.Mesh; // Riot Mech front ballistic shield
  reactorVentMesh?: THREE.Mesh; // Riot Mech / Brute rear weakpoint
  beaconMesh?: THREE.Mesh; // Riot Mech rotating amber shoulder beacon
  gyroRing?: THREE.Mesh; // Shield Drone rotating gyro ring
  spinesGroup?: THREE.Group; // Apex Brute dorsal exhaust spines
  contactShadow: THREE.Mesh;
  aegisHaloMesh: THREE.Mesh; // Visible when tethered by Shield Drone or has active Shield
  wetFeetRing: THREE.Mesh; // Damp blue highlight ring on wet puddles
  bodyMeshes: Array<{ mesh: THREE.Mesh; baseMat: THREE.Material }>;
}

/**
 * Shared procedural geometry & PBR material pool for all 6 Rift Strain enemy archetypes.
 * Zero per-enemy CanvasTexture or full PBR graph cloning -> 45+ active enemies stay smooth on ULTRA!
 */
export class EnemyMeshFactory {
  private readonly disposables: Array<{ dispose: () => void }> = [];

  // Shared disciplined biomechanical PBR materials
  public readonly obsidianChitinMat: THREE.MeshStandardMaterial;
  public readonly carapacePlateMat: THREE.MeshStandardMaterial;
  public readonly weatheredSteelMat: THREE.MeshStandardMaterial;
  public readonly hydraulicDarkMat: THREE.MeshStandardMaterial;
  public readonly riotShieldMat: THREE.MeshStandardMaterial;
  public readonly bladeSteelMat: THREE.MeshStandardMaterial;

  // Emissive accents strictly matching the Phase 3 color bible
  public readonly crimsonOpticMat: THREE.MeshStandardMaterial;
  public readonly crimsonCoreMat: THREE.MeshStandardMaterial;
  public readonly acidSacMat: THREE.MeshStandardMaterial;
  public readonly reactorAmberMat: THREE.MeshStandardMaterial;
  public readonly droneCyanMat: THREE.MeshStandardMaterial;

  // Pooled state-override materials (swapped onto meshes without cloning!)
  public readonly hitFlashMat: THREE.MeshBasicMaterial;
  public readonly cryoOverrideMat: THREE.MeshStandardMaterial;
  public readonly cloakShimmerMat: THREE.MeshBasicMaterial;
  public readonly aegisHaloMat: THREE.MeshBasicMaterial;
  public readonly wetRingMat: THREE.MeshBasicMaterial;
  public readonly contactShadowMat: THREE.MeshBasicMaterial;

  // Shared BufferGeometries keyed by name so 45+ instances share identical GPU VBOs
  private readonly geoCache = new Map<string, THREE.BufferGeometry>();

  constructor(mats: MaterialLibrary) {
    // Generate subtle shared organic-chitin micro-bump canvas once
    const chitinBump = this.buildChitinBumpTexture();

    this.obsidianChitinMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x171a21,
        roughness: 0.48,
        metalness: 0.34,
        bumpMap: chitinBump,
        bumpScale: 0.035,
        envMapIntensity: 1.25,
      }),
    );

    this.carapacePlateMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x262c38,
        roughness: 0.38,
        metalness: 0.56,
        bumpMap: chitinBump,
        bumpScale: 0.025,
        envMapIntensity: 1.35,
      }),
    );

    this.weatheredSteelMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x333c4b,
        roughness: 0.44,
        metalness: 0.78,
        bumpMap: chitinBump,
        bumpScale: 0.02,
        envMapIntensity: 1.45,
      }),
    );

    this.hydraulicDarkMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x141820,
        roughness: 0.68,
        metalness: 0.45,
      }),
    );

    this.riotShieldMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x2b3444,
        roughness: 0.28,
        metalness: 0.86,
        envMapIntensity: 1.6,
      }),
    );

    this.bladeSteelMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x7b879a,
        roughness: 0.22,
        metalness: 0.92,
        envMapIntensity: 1.5,
      }),
    );

    this.crimsonOpticMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xff5a72,
        emissive: new THREE.Color(0xff2e4c),
        emissiveIntensity: 3.4,
        roughness: 0.15,
        metalness: 0.1,
      }),
    );

    this.crimsonCoreMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x7a1222,
        emissive: new THREE.Color(0xff2e4c),
        emissiveIntensity: 2.3,
        roughness: 0.25,
        metalness: 0.2,
      }),
    );

    this.acidSacMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x84cc16,
        emissive: new THREE.Color(0x65a30d),
        emissiveIntensity: 2.2,
        roughness: 0.18,
        metalness: 0.08,
        transparent: true,
        opacity: 0.88,
      }),
    );

    this.reactorAmberMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffa64d,
        emissive: new THREE.Color(0xff7b00),
        emissiveIntensity: 3.2,
        roughness: 0.2,
        metalness: 0.15,
      }),
    );

    this.droneCyanMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x7ceeff,
        emissive: new THREE.Color(0x00d4ff),
        emissiveIntensity: 3.1,
        roughness: 0.18,
        metalness: 0.15,
      }),
    );

    this.hitFlashMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
      }),
    );

    this.cryoOverrideMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: new THREE.Color(0x0ea5e9),
        emissiveIntensity: 0.95,
        roughness: 0.18,
        metalness: 0.35,
      }),
    );

    this.cloakShimmerMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.18,
        wireframe: true,
        depthWrite: false,
      }),
    );

    this.aegisHaloMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x00d4ff,
        transparent: true,
        opacity: 0.36,
        wireframe: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    this.wetRingMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    this.contactShadowMat = this.track(
      new THREE.MeshBasicMaterial({
        map: mats.contactShadowTex,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      }),
    );
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private geo(key: string, create: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.geoCache.get(key);
    if (!g) {
      g = create();
      this.geoCache.set(key, g);
      this.disposables.push(g);
    }
    return g;
  }

  private buildChitinBumpTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#7a7a7a';
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 8) {
      ctx.fillStyle = y % 16 === 0 ? '#9c9c9c' : '#585858';
      ctx.fillRect(0, y, 128, 2);
    }
    for (let i = 0; i < 160; i++) {
      const x = (i * 37) % 128;
      const y = (i * 53) % 128;
      ctx.fillStyle = i % 2 === 0 ? '#a8a8a8' : '#424242';
      ctx.fillRect(x, y, 6, 3);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    this.disposables.push(tex);
    return tex;
  }

  private createBaseRig(
    archetypeId: EnemyArchetypeId,
    shadowRadius: number,
    haloRadius: number,
    haloY: number,
  ): ProceduralEnemyRig {
    const root = new THREE.Group();
    const bodyGroup = new THREE.Group();
    root.add(bodyGroup);

    const contactShadow = new THREE.Mesh(
      this.geo(`shadow_${shadowRadius}`, () => new THREE.CircleGeometry(shadowRadius, 14)),
      this.contactShadowMat,
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.056;
    root.add(contactShadow);

    const wetFeetRing = new THREE.Mesh(
      this.geo(`wet_${shadowRadius}`, () => new THREE.RingGeometry(shadowRadius * 0.65, shadowRadius * 0.85, 16)),
      this.wetRingMat,
    );
    wetFeetRing.rotation.x = -Math.PI / 2;
    wetFeetRing.position.y = 0.062;
    wetFeetRing.visible = false;
    root.add(wetFeetRing);

    const aegisHaloMesh = new THREE.Mesh(
      this.geo(`halo_${haloRadius}`, () => new THREE.IcosahedronGeometry(haloRadius, 1)),
      this.aegisHaloMat,
    );
    aegisHaloMesh.position.y = haloY;
    aegisHaloMesh.visible = false;
    root.add(aegisHaloMesh);

    return {
      archetypeId,
      root,
      bodyGroup,
      contactShadow,
      aegisHaloMesh,
      wetFeetRing,
      bodyMeshes: [],
    };
  }

  private addMesh(
    rig: ProceduralEnemyRig,
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    x: number,
    y: number,
    z: number,
    castShadow = true,
  ): THREE.Mesh {
    const m = new THREE.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = castShadow;
    m.receiveShadow = true;
    parent.add(m);
    rig.bodyMeshes.push({ mesh: m, baseMat: material });
    return m;
  }

  public createRig(archetypeId: EnemyArchetypeId): ProceduralEnemyRig {
    switch (archetypeId) {
      case 'SWARM_HUSK':
        return this.buildSwarmHusk();
      case 'STALKER':
        return this.buildStalker();
      case 'ACID_SPITTER':
        return this.buildAcidSpitter();
      case 'RIOT_MECH':
        return this.buildRiotMech();
      case 'SHIELD_DRONE':
        return this.buildShieldDrone();
      case 'APEX_BRUTE':
        return this.buildApexBrute();
    }
  }

  // 1. SWARM_HUSK — Hunched obsidian-chitin runner with dual forearm scythe-blades & crimson thoracic rift core
  private buildSwarmHusk(): ProceduralEnemyRig {
    const rig = this.createBaseRig('SWARM_HUSK', 0.62, 0.78, 0.92);

    const pelvis = this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('husk_pelvis', () => new THREE.BoxGeometry(0.38, 0.18, 0.28)),
      this.obsidianChitinMat,
      0,
      0.74,
      0,
    );
    pelvis.rotation.x = 0.12;

    const torso = this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('husk_torso', () => new THREE.BoxGeometry(0.46, 0.44, 0.34)),
      this.carapacePlateMat,
      0,
      1.04,
      0.08,
    );
    torso.rotation.x = 0.28;

    // Dorsal hunched carapace ridge
    const hunch = this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('husk_hunch', () => new THREE.ConeGeometry(0.24, 0.48, 5)),
      this.obsidianChitinMat,
      0,
      1.24,
      -0.08,
    );
    hunch.rotation.x = -0.65;

    // Pulsing crimson thoracic rift core
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('husk_core', () => new THREE.OctahedronGeometry(0.11, 0)),
      this.crimsonCoreMat,
      0,
      1.03,
      0.24,
      false,
    );

    // Head + glowing crimson optic slit
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.32, 0.22);
    rig.bodyGroup.add(headGroup);
    rig.headGroup = headGroup;

    this.addMesh(
      rig,
      headGroup,
      this.geo('husk_head', () => new THREE.BoxGeometry(0.24, 0.22, 0.28)),
      this.obsidianChitinMat,
      0,
      0.04,
      0.03,
    );
    this.addMesh(
      rig,
      headGroup,
      this.geo('husk_optic', () => new THREE.BoxGeometry(0.22, 0.055, 0.06)),
      this.crimsonOpticMat,
      0,
      0.06,
      0.16,
      false,
    );

    // Articulated legs
    const buildLeg = (x: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, 0.72, 0);
      rig.bodyGroup.add(g);
      const thigh = this.addMesh(
        rig,
        g,
        this.geo('husk_thigh', () => new THREE.BoxGeometry(0.13, 0.38, 0.15)),
        this.obsidianChitinMat,
        0,
        -0.18,
        0.04,
      );
      thigh.rotation.x = -0.25;
      const shin = this.addMesh(
        rig,
        g,
        this.geo('husk_shin', () => new THREE.BoxGeometry(0.1, 0.42, 0.11)),
        this.hydraulicDarkMat,
        0,
        -0.5,
        -0.02,
      );
      shin.rotation.x = 0.2;
      return g;
    };
    rig.leftLeg = buildLeg(-0.15);
    rig.rightLeg = buildLeg(0.15);

    // Dual forearm blade limbs
    const buildArm = (side: -1 | 1): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.29, 1.12, 0.1);
      rig.bodyGroup.add(g);
      const upper = this.addMesh(
        rig,
        g,
        this.geo('husk_uarm', () => new THREE.BoxGeometry(0.12, 0.32, 0.13)),
        this.carapacePlateMat,
        0,
        -0.14,
        0.06,
      );
      upper.rotation.x = -0.45;
      const blade = this.addMesh(
        rig,
        g,
        this.geo('husk_blade', () => new THREE.BoxGeometry(0.045, 0.12, 0.68)),
        this.bladeSteelMat,
        side * 0.03,
        -0.28,
        0.38,
      );
      blade.rotation.x = 0.22;
      this.addMesh(
        rig,
        g,
        this.geo('husk_blade_edge', () => new THREE.BoxGeometry(0.025, 0.035, 0.56)),
        this.crimsonOpticMat,
        side * 0.03,
        -0.33,
        0.42,
        false,
      );
      return g;
    };
    rig.leftArm = buildArm(-1);
    rig.rightArm = buildArm(1);

    return rig;
  }

  // 2. STALKER — Low-slung quad-ribbed arachnid/mantis chassis, tri-cluster amber optic head, twin serrated scythes
  private buildStalker(): ProceduralEnemyRig {
    const rig = this.createBaseRig('STALKER', 0.72, 0.86, 0.85);

    // Sleek matte-charcoal segmented mantis thorax
    const thorax = this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('stalker_thorax', () => new THREE.BoxGeometry(0.42, 0.28, 0.78)),
      this.obsidianChitinMat,
      0,
      0.86,
      -0.04,
    );
    thorax.rotation.x = 0.14;

    // 3 ribbed dorsal armor plates
    for (let i = 0; i < 3; i++) {
      const rib = this.addMesh(
        rig,
        rig.bodyGroup,
        this.geo('stalker_rib', () => new THREE.BoxGeometry(0.5, 0.09, 0.16)),
        this.carapacePlateMat,
        0,
        1.03 - i * 0.03,
        0.16 - i * 0.24,
      );
      rib.rotation.x = -0.22;
    }

    // Angular head + tri-cluster amber optics
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.98, 0.42);
    rig.bodyGroup.add(headGroup);
    rig.headGroup = headGroup;

    this.addMesh(
      rig,
      headGroup,
      this.geo('stalker_head', () => new THREE.ConeGeometry(0.18, 0.36, 4)),
      this.carapacePlateMat,
      0,
      0,
      0.08,
    ).rotation.x = Math.PI / 2;

    const opticGeo = this.geo('stalker_optic', () => new THREE.BoxGeometry(0.055, 0.045, 0.05));
    this.addMesh(rig, headGroup, opticGeo, this.reactorAmberMat, 0, 0.04, 0.24, false);
    this.addMesh(rig, headGroup, opticGeo, this.reactorAmberMat, -0.08, -0.02, 0.21, false);
    this.addMesh(rig, headGroup, opticGeo, this.reactorAmberMat, 0.08, -0.02, 0.21, false);

    // Quad arachnid legs (4 articulated groups)
    rig.extraLegs = [];
    const legSpecs: Array<[number, number]> = [
      [-0.26, 0.14],
      [0.26, 0.14],
      [-0.28, -0.26],
      [0.28, -0.26],
    ];
    for (const [lx, lz] of legSpecs) {
      const side = lx < 0 ? -1 : 1;
      const g = new THREE.Group();
      g.position.set(lx, 0.78, lz);
      rig.bodyGroup.add(g);

      const femur = this.addMesh(
        rig,
        g,
        this.geo('stalker_femur', () => new THREE.BoxGeometry(0.42, 0.09, 0.1)),
        this.carapacePlateMat,
        side * 0.2,
        0.04,
        0,
      );
      femur.rotation.z = side * 0.35;

      const tibia = this.addMesh(
        rig,
        g,
        this.geo('stalker_tibia', () => new THREE.BoxGeometry(0.08, 0.82, 0.09)),
        this.obsidianChitinMat,
        side * 0.42,
        -0.36,
        0,
      );
      tibia.rotation.z = -side * 0.18;
      rig.extraLegs.push(g);
    }

    // Twin serrated scythe mantis arms
    const buildScythe = (side: -1 | 1): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 0.26, 0.92, 0.28);
      rig.bodyGroup.add(g);
      this.addMesh(
        rig,
        g,
        this.geo('stalker_arm', () => new THREE.BoxGeometry(0.09, 0.1, 0.44)),
        this.hydraulicDarkMat,
        side * 0.08,
        -0.06,
        0.22,
      );
      const scythe = this.addMesh(
        rig,
        g,
        this.geo('stalker_scythe', () => new THREE.BoxGeometry(0.04, 0.15, 0.86)),
        this.bladeSteelMat,
        side * 0.12,
        -0.12,
        0.64,
      );
      scythe.rotation.y = -side * 0.18;
      this.addMesh(
        rig,
        g,
        this.geo('stalker_scythe_glow', () => new THREE.BoxGeometry(0.02, 0.035, 0.78)),
        this.reactorAmberMat,
        side * 0.12,
        -0.19,
        0.66,
        false,
      );
      return g;
    };
    rig.leftArm = buildScythe(-1);
    rig.rightArm = buildScythe(1);

    return rig;
  }

  // 3. ACID_SPITTER — Squat hunched carapace, heavy rear stabilizing legs, bulbous translucent lime toxic sac weakpoint
  private buildAcidSpitter(): ProceduralEnemyRig {
    const rig = this.createBaseRig('ACID_SPITTER', 0.84, 1.05, 1.0);

    // Low armored mortar chassis
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('spitter_chassis', () => new THREE.BoxGeometry(0.76, 0.44, 0.96)),
      this.obsidianChitinMat,
      0,
      0.66,
      0,
    );

    // Front mortar snout & mandible plates
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.82, 0.52);
    rig.bodyGroup.add(headGroup);
    rig.headGroup = headGroup;

    const nozzle = this.addMesh(
      rig,
      headGroup,
      this.geo('spitter_nozzle', () => new THREE.CylinderGeometry(0.16, 0.24, 0.44, 7)),
      this.carapacePlateMat,
      0,
      0.08,
      0.14,
    );
    nozzle.rotation.x = Math.PI * 0.36;

    this.addMesh(
      rig,
      headGroup,
      this.geo('spitter_maw_glow', () => new THREE.SphereGeometry(0.13, 8, 8)),
      this.acidSacMat,
      0,
      0.14,
      0.3,
      false,
    );

    // Large bulbous lime-green toxic sac mounted across its back (inflates before firing! 1.8x Weakpoint!)
    const sac = this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('spitter_sac', () => new THREE.IcosahedronGeometry(0.52, 1)),
      this.acidSacMat,
      0,
      1.26,
      -0.18,
    );
    sac.scale.set(1.06, 0.88, 1.24);
    rig.sacMesh = sac;

    // Armored rib cages framing the toxic sac
    for (const sx of [-0.46, 0.46]) {
      const rib = this.addMesh(
        rig,
        rig.bodyGroup,
        this.geo('spitter_cage', () => new THREE.BoxGeometry(0.12, 0.44, 0.62)),
        this.carapacePlateMat,
        sx,
        1.04,
        -0.14,
      );
      rib.rotation.z = sx > 0 ? 0.32 : -0.32;
    }

    // 4 heavy stabilizing rear & fore legs
    rig.extraLegs = [];
    const legCoords: Array<[number, number, number]> = [
      [-0.44, 0.34, 0.85],
      [0.44, 0.34, 0.85],
      [-0.5, -0.4, 1.1],
      [0.5, -0.4, 1.1],
    ];
    for (const [lx, lz, scale] of legCoords) {
      const side = lx < 0 ? -1 : 1;
      const g = new THREE.Group();
      g.position.set(lx, 0.56, lz);
      rig.bodyGroup.add(g);
      const strut = this.addMesh(
        rig,
        g,
        this.geo('spitter_leg', () => new THREE.BoxGeometry(0.18, 0.62, 0.2)),
        this.carapacePlateMat,
        side * 0.16,
        -0.25,
        0,
      );
      strut.scale.setScalar(scale);
      strut.rotation.z = -side * 0.28;
      rig.extraLegs.push(g);
    }

    return rig;
  }

  // 4. RIOT_MECH — Towering 2.6m bipedal security walker with Front Ballistic Shield, Plasma Repeater & Exposed Rear Reactor Vent!
  private buildRiotMech(): ProceduralEnemyRig {
    const rig = this.createBaseRig('RIOT_MECH', 1.05, 1.38, 1.38);

    // Hydraulic pelvis & reverse-joint legs
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('mech_pelvis', () => new THREE.BoxGeometry(0.84, 0.34, 0.64)),
      this.hydraulicDarkMat,
      0,
      1.18,
      0,
    );

    const buildPistonLeg = (x: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, 1.12, 0);
      rig.bodyGroup.add(g);

      this.addMesh(
        rig,
        g,
        this.geo('mech_thigh', () => new THREE.BoxGeometry(0.28, 0.58, 0.34)),
        this.weatheredSteelMat,
        0,
        -0.28,
        0.04,
      );
      this.addMesh(
        rig,
        g,
        this.geo('mech_shin', () => new THREE.CylinderGeometry(0.11, 0.15, 0.58, 8)),
        this.hydraulicDarkMat,
        0,
        -0.78,
        -0.02,
      );
      this.addMesh(
        rig,
        g,
        this.geo('mech_foot', () => new THREE.BoxGeometry(0.36, 0.18, 0.56)),
        this.weatheredSteelMat,
        0,
        -1.03,
        0.08,
      );
      return g;
    };
    rig.leftLeg = buildPistonLeg(-0.34);
    rig.rightLeg = buildPistonLeg(0.34);

    // Heavy angular armored hull
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('mech_torso', () => new THREE.BoxGeometry(1.12, 0.96, 0.88)),
      this.weatheredSteelMat,
      0,
      1.84,
      0,
    );

    // Sloped top cowling & hostile crimson visor slit
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('mech_cowl', () => new THREE.BoxGeometry(0.76, 0.32, 0.72)),
      this.carapacePlateMat,
      0,
      2.44,
      0.04,
    );
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('mech_visor', () => new THREE.BoxGeometry(0.56, 0.11, 0.08)),
      this.crimsonOpticMat,
      0,
      2.42,
      0.42,
      false,
    );

    // Rotating amber shoulder security beacon
    const beacon = this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('mech_beacon', () => new THREE.CylinderGeometry(0.09, 0.11, 0.22, 8)),
      this.reactorAmberMat,
      0.44,
      2.48,
      -0.12,
      false,
    );
    rig.beaconMesh = beacon;

    // Brightly glowing EXPOSED REAR REACTOR VENT (2.2x CRITICAL weakpoint!)
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('mech_vent_frame', () => new THREE.BoxGeometry(0.68, 0.68, 0.26)),
      this.hydraulicDarkMat,
      0,
      1.82,
      -0.52,
    );
    rig.reactorVentMesh = this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('mech_vent_core', () => new THREE.CylinderGeometry(0.24, 0.24, 0.18, 10)),
      this.reactorAmberMat,
      0,
      1.82,
      -0.63,
      false,
    );
    rig.reactorVentMesh.rotation.x = Math.PI / 2;

    // Left Arm: Bulky Angular BALLISTIC RIOT SHIELD (covers front 105° arc!)
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.74, 1.78, 0.24);
    rig.bodyGroup.add(leftArm);
    rig.leftArm = leftArm;

    const shield = this.addMesh(
      rig,
      leftArm,
      this.geo('mech_shield', () => new THREE.BoxGeometry(1.16, 1.88, 0.18)),
      this.riotShieldMat,
      0.22,
      -0.24,
      0.56,
    );
    shield.rotation.y = 0.22;
    rig.shieldMesh = shield;

    // Shield amber hazard trim & crimson viewport slit
    const trim = this.addMesh(
      rig,
      leftArm,
      this.geo('mech_shield_trim', () => new THREE.BoxGeometry(1.06, 0.14, 0.21)),
      this.reactorAmberMat,
      0.22,
      0.26,
      0.58,
      false,
    );
    trim.rotation.y = 0.22;

    // Right Arm: Underslung Crimson Plasma Repeater
    const rightArm = new THREE.Group();
    rightArm.position.set(0.76, 1.78, 0.12);
    rig.bodyGroup.add(rightArm);
    rig.rightArm = rightArm;

    this.addMesh(
      rig,
      rightArm,
      this.geo('mech_gun_body', () => new THREE.BoxGeometry(0.28, 0.3, 0.96)),
      this.carapacePlateMat,
      0,
      -0.08,
      0.34,
    );
    this.addMesh(
      rig,
      rightArm,
      this.geo('mech_gun_barrel', () => new THREE.CylinderGeometry(0.065, 0.08, 0.65, 8)),
      this.bladeSteelMat,
      0,
      -0.06,
      0.94,
    ).rotation.x = Math.PI / 2;
    this.addMesh(
      rig,
      rightArm,
      this.geo('mech_gun_coil', () => new THREE.BoxGeometry(0.14, 0.12, 0.56)),
      this.crimsonOpticMat,
      0,
      0.06,
      0.58,
      false,
    );

    return rig;
  }

  // 5. SHIELD_DRONE — Hovering (2.2m altitude) tri-wing armored sentinel with rotating gyro-ring & cyan emitter core
  private buildShieldDrone(): ProceduralEnemyRig {
    const rig = this.createBaseRig('SHIELD_DRONE', 0.68, 0.92, 2.2);

    const droneCoreGroup = new THREE.Group();
    droneCoreGroup.position.y = 2.2;
    rig.bodyGroup.add(droneCoreGroup);
    rig.headGroup = droneCoreGroup;

    // Central armored spherical shell
    this.addMesh(
      rig,
      droneCoreGroup,
      this.geo('drone_hull', () => new THREE.OctahedronGeometry(0.42, 1)),
      this.weatheredSteelMat,
      0,
      0,
      0,
    );

    // Bright cyan emitter core
    this.addMesh(
      rig,
      droneCoreGroup,
      this.geo('drone_eye', () => new THREE.SphereGeometry(0.22, 12, 10)),
      this.droneCyanMat,
      0,
      -0.12,
      0.26,
      false,
    );

    // Rotating stabilizer gyro-ring
    const gyro = this.addMesh(
      rig,
      droneCoreGroup,
      this.geo('drone_gyro', () => new THREE.TorusGeometry(0.68, 0.055, 8, 22)),
      this.droneCyanMat,
      0,
      0,
      0,
      false,
    );
    gyro.rotation.x = Math.PI / 2;
    rig.gyroRing = gyro;

    // Tri-wing industrial armor vanes at 120° intervals
    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3;
      const wing = this.addMesh(
        rig,
        droneCoreGroup,
        this.geo('drone_wing', () => new THREE.BoxGeometry(0.24, 0.44, 0.58)),
        this.carapacePlateMat,
        Math.sin(ang) * 0.64,
        0.04,
        Math.cos(ang) * 0.64,
      );
      wing.rotation.y = ang;
      wing.rotation.x = 0.25;
    }

    return rig;
  }

  // 6. APEX_BRUTE — Massive 3.5m juggernaut with hydraulic ram forearms, jagged dorsal thermal spines & chest furnace core
  private buildApexBrute(): ProceduralEnemyRig {
    const rig = this.createBaseRig('APEX_BRUTE', 1.45, 1.85, 1.8);

    // Heavy armored pelvis & pillar legs
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('brute_pelvis', () => new THREE.BoxGeometry(1.18, 0.48, 0.86)),
      this.obsidianChitinMat,
      0,
      1.36,
      0,
    );

    const buildLeg = (x: number): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(x, 1.28, 0);
      rig.bodyGroup.add(g);
      this.addMesh(
        rig,
        g,
        this.geo('brute_thigh', () => new THREE.BoxGeometry(0.46, 0.66, 0.5)),
        this.carapacePlateMat,
        0,
        -0.34,
        0.06,
      );
      this.addMesh(
        rig,
        g,
        this.geo('brute_shin', () => new THREE.BoxGeometry(0.42, 0.68, 0.48)),
        this.weatheredSteelMat,
        0,
        -0.88,
        0,
      );
      this.addMesh(
        rig,
        g,
        this.geo('brute_foot', () => new THREE.BoxGeometry(0.52, 0.24, 0.74)),
        this.hydraulicDarkMat,
        0,
        -1.16,
        0.1,
      );
      return g;
    };
    rig.leftLeg = buildLeg(-0.48);
    rig.rightLeg = buildLeg(0.48);

    // Colossal hunched chest armor
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('brute_chest', () => new THREE.BoxGeometry(1.76, 1.28, 1.24)),
      this.obsidianChitinMat,
      0,
      2.22,
      0.1,
    );
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('brute_shoulders', () => new THREE.BoxGeometry(2.15, 0.56, 1.06)),
      this.carapacePlateMat,
      0,
      2.76,
      0.06,
    );

    // Pulsing chest furnace core
    this.addMesh(
      rig,
      rig.bodyGroup,
      this.geo('brute_furnace', () => new THREE.OctahedronGeometry(0.32, 1)),
      this.reactorAmberMat,
      0,
      2.18,
      0.72,
      false,
    );

    // Armored jaw-slit head
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 2.78, 0.64);
    rig.bodyGroup.add(headGroup);
    rig.headGroup = headGroup;

    this.addMesh(
      rig,
      headGroup,
      this.geo('brute_head', () => new THREE.BoxGeometry(0.58, 0.48, 0.58)),
      this.weatheredSteelMat,
      0,
      0.12,
      0.06,
    );
    this.addMesh(
      rig,
      headGroup,
      this.geo('brute_jaw_visor', () => new THREE.BoxGeometry(0.48, 0.14, 0.1)),
      this.reactorAmberMat,
      0,
      0.08,
      0.34,
      false,
    );

    // Jagged dorsal thermal exhaust spines (exposed weakpoint when stunned!)
    const spines = new THREE.Group();
    spines.position.set(0, 2.95, -0.34);
    rig.bodyGroup.add(spines);
    rig.spinesGroup = spines;

    for (let i = 0; i < 4; i++) {
      const sx = (i - 1.5) * 0.42;
      const spine = this.addMesh(
        rig,
        spines,
        this.geo('brute_spine', () => new THREE.ConeGeometry(0.14, 0.72, 5)),
        this.carapacePlateMat,
        sx,
        0.24 - Math.abs(sx) * 0.12,
        -0.08,
      );
      spine.rotation.x = -0.38;
      const vent = this.addMesh(
        rig,
        spines,
        this.geo('brute_spine_glow', () => new THREE.BoxGeometry(0.12, 0.34, 0.12)),
        this.reactorAmberMat,
        sx,
        0.04,
        -0.22,
        false,
      );
      if (i === 1) rig.reactorVentMesh = vent;
    }

    // Twin oversized hydraulic ram forearms
    const buildRamArm = (side: -1 | 1): THREE.Group => {
      const g = new THREE.Group();
      g.position.set(side * 1.18, 2.58, 0.14);
      rig.bodyGroup.add(g);

      this.addMesh(
        rig,
        g,
        this.geo('brute_uarm', () => new THREE.BoxGeometry(0.46, 0.84, 0.48)),
        this.carapacePlateMat,
        0,
        -0.38,
        0.06,
      );
      // Oversized pneumatic ram gauntlet
      this.addMesh(
        rig,
        g,
        this.geo('brute_ram', () => new THREE.BoxGeometry(0.62, 1.02, 0.74)),
        this.weatheredSteelMat,
        side * 0.04,
        -1.12,
        0.26,
      );
      this.addMesh(
        rig,
        g,
        this.geo('brute_ram_strip', () => new THREE.BoxGeometry(0.66, 0.18, 0.42)),
        this.crimsonOpticMat,
        side * 0.04,
        -1.36,
        0.46,
        false,
      );
      return g;
    };
    rig.leftArm = buildRamArm(-1);
    rig.rightArm = buildRamArm(1);

    return rig;
  }

  public applyMaterialState(
    rig: ProceduralEnemyRig,
    state: 'normal' | 'flash' | 'cryo' | 'cloak',
  ): void {
    const meshes = rig.bodyMeshes;
    for (let i = 0; i < meshes.length; i++) {
      const entry = meshes[i];
      if (state === 'flash') {
        entry.mesh.material = this.hitFlashMat;
      } else if (state === 'cryo') {
        entry.mesh.material = this.cryoOverrideMat;
      } else if (state === 'cloak') {
        entry.mesh.material = this.cloakShimmerMat;
      } else {
        entry.mesh.material = entry.baseMat;
      }
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.geoCache.clear();
  }
}
