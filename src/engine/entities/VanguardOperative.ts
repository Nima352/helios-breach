import * as THREE from 'three';
import type { WeaponId } from '../../types/combat';
import type { MaterialLibrary } from '../materials/ProceduralPBR';
import { shortestAngleDelta } from '../physics/CollisionMath';
import { WEAPON_ORDER } from '../weapons/WeaponCatalog';
import { buildWeaponRig, type ProceduralWeaponRig } from '../weapons/WeaponMeshFactory';

interface GhostAfterimage {
  group: THREE.Group;
  material: THREE.MeshBasicMaterial;
  age: number;
  lifetime: number;
  active: boolean;
}

const GHOST_POOL_SIZE = 5;
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();

export class VanguardOperative {
  public readonly root = new THREE.Group();
  public readonly lowerBody = new THREE.Group();
  public readonly upperBody = new THREE.Group();
  public readonly weaponPivot = new THREE.Group();

  // All 6 procedural weapon rigs pre-built once & toggled cleanly on swap
  private readonly weaponRigs: Record<WeaponId, ProceduralWeaponRig>;
  private activeWeaponId: WeaponId = 'carbine';

  // Articulated limbs & attachments
  private readonly leftHip = new THREE.Group();
  private readonly leftKnee = new THREE.Group();
  private readonly rightHip = new THREE.Group();
  private readonly rightKnee = new THREE.Group();
  private readonly leftArm = new THREE.Group();
  private readonly rightArm = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly bracerBladeMesh: THREE.Mesh;
  private readonly thrusterFlames: THREE.Mesh[] = [];
  private readonly reloadRingMesh: THREE.Mesh;
  private readonly reloadRingMat: THREE.MeshBasicMaterial;

  // 3-segment spring-physics tactical shoulder scarf / streamer
  private readonly scarfJoints: THREE.Group[] = [];
  private readonly scarfAngles = [0, 0, 0];
  private readonly scarfVelocities = [0, 0, 0];
  private readonly scarfLateralAngles = [0, 0, 0];
  private readonly scarfLateralVels = [0, 0, 0];

  // Tactical lights on operative
  public readonly tacticalSpotLight: THREE.SpotLight;
  public readonly tacticalSpotTarget = new THREE.Object3D();
  private readonly flashlightConeMesh: THREE.Mesh;
  private readonly flashlightConeMat: THREE.MeshBasicMaterial;
  public readonly dashLight: THREE.PointLight;

  // Holographic dash afterimage pool
  private readonly ghosts: GhostAfterimage[] = [];
  private ghostSpawnTimer = 0;

  // Kinematic & animation state
  public readonly position = new THREE.Vector3(0, 0, 3.2);
  public readonly velocity = new THREE.Vector3();
  public readonly collisionRadius = 0.56;
  public aimYaw = -0.25;
  public lowerYaw = -0.25;
  public isInvulnerable = false;

  private stridePhase = 0;
  private weaponRecoilKick = 0;
  private weaponRecoilPitch = 0;
  private swapAnimTimer = 0;
  private meleeAnimTimer = 0;
  private meleeAnimDuration = 0.24;
  private meleeComboStep: 1 | 2 | 3 = 1;
  private dashTimer = 0;
  private readonly dashDuration = 0.22;
  private readonly dashDir = new THREE.Vector3(0, 0, -1);
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly cloakableMats: THREE.MeshStandardMaterial[] = [];
  private cyanEmissiveMatRef!: THREE.MeshStandardMaterial;
  private phaseCloaked = false;
  private spineFlashTimer = 0;
  private readonly weaponRarityColors: Record<WeaponId, number> = {
    carbine: 0x94a3b8,
    shotgun: 0x94a3b8,
    railgun: 0x94a3b8,
    arc_smg: 0x94a3b8,
    plasma_blade: 0x94a3b8,
    micro_pod: 0x94a3b8,
  };
  private readonly ascensionHaloGroup = new THREE.Group();
  private readonly ascensionHaloRings: THREE.Mesh[] = [];

  constructor(private readonly scene: THREE.Scene, mats: MaterialLibrary) {
    this.root.position.copy(this.position);
    scene.add(this.root);

    const armorPlateMat = new THREE.MeshStandardMaterial({
      color: 0x263142,
      roughness: 0.42,
      metalness: 0.72,
      envMapIntensity: 1.35,
    });
    const underSuitMat = new THREE.MeshStandardMaterial({
      color: 0x111722,
      roughness: 0.78,
      metalness: 0.2,
      envMapIntensity: 0.9,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x3b4a61,
      roughness: 0.3,
      metalness: 0.85,
      envMapIntensity: 1.4,
    });
    const amberAccentMat = new THREE.MeshStandardMaterial({
      color: 0xe6731a,
      roughness: 0.48,
      metalness: 0.45,
    });
    const cyanEmissiveMat = new THREE.MeshStandardMaterial({
      color: 0x8ef3ff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 3.2,
      roughness: 0.15,
      metalness: 0.1,
    });
    this.cyanEmissiveMatRef = cyanEmissiveMat;
    this.cloakableMats.push(armorPlateMat, underSuitMat, trimMat, amberAccentMat);
    const scarfMat = new THREE.MeshStandardMaterial({
      color: 0x2d394b,
      roughness: 0.85,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });
    this.cloakableMats.push(scarfMat);
    const flameMat = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(
      armorPlateMat,
      underSuitMat,
      trimMat,
      amberAccentMat,
      cyanEmissiveMat,
      scarfMat,
      flameMat,
    );

    // Contact shadow grounded directly under Kael-04
    const shadowGeo = this.trackGeo(new THREE.CircleGeometry(0.75, 18));
    const shadowMat = new THREE.MeshBasicMaterial({
      map: mats.contactShadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.disposables.push(shadowMat);
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.058;
    this.root.add(contactShadow);

    // Diegetic reload progress ring around operative's feet
    this.reloadRingMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(this.reloadRingMat);
    this.reloadRingMesh = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(0.72, 0.84, 28)),
      this.reloadRingMat,
    );
    this.reloadRingMesh.rotation.x = -Math.PI / 2;
    this.reloadRingMesh.position.y = 0.068;
    this.root.add(this.reloadRingMesh);

    // === LOWER BODY ===
    this.root.add(this.lowerBody);

    const pelvis = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.46, 0.22, 0.3)), armorPlateMat);
    pelvis.position.y = 0.94;
    pelvis.castShadow = true;
    this.lowerBody.add(pelvis);

    const beltBuckle = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.14, 0.09, 0.33)), amberAccentMat);
    beltBuckle.position.set(0, 0.96, 0.02);
    this.lowerBody.add(beltBuckle);

    const buildLeg = (hipGroup: THREE.Group, kneeGroup: THREE.Group, xOffset: number) => {
      hipGroup.position.set(xOffset, 0.88, 0);
      this.lowerBody.add(hipGroup);

      const thigh = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.42, 0.2)), underSuitMat);
      thigh.position.y = -0.21;
      thigh.castShadow = true;
      hipGroup.add(thigh);

      const thighPlate = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.21, 0.28, 0.22)), armorPlateMat);
      thighPlate.position.set(xOffset > 0 ? 0.015 : -0.015, -0.18, 0.02);
      thighPlate.castShadow = true;
      hipGroup.add(thighPlate);

      kneeGroup.position.set(0, -0.42, 0);
      hipGroup.add(kneeGroup);

      const kneeGuard = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.14)), trimMat);
      kneeGuard.position.set(0, 0, 0.11);
      kneeGroup.add(kneeGuard);

      const shin = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.36, 0.18)), armorPlateMat);
      shin.position.y = -0.19;
      shin.castShadow = true;
      kneeGroup.add(shin);

      const boot = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.19, 0.14, 0.32)), trimMat);
      boot.position.set(0, -0.39, 0.05);
      boot.castShadow = true;
      kneeGroup.add(boot);
    };

    buildLeg(this.leftHip, this.leftKnee, -0.15);
    buildLeg(this.rightHip, this.rightKnee, 0.15);

    // === UPPER BODY ===
    this.upperBody.position.y = 1.04;
    this.root.add(this.upperBody);

    const torsoCore = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.46, 0.48, 0.32)), underSuitMat);
    torsoCore.position.y = 0.25;
    torsoCore.castShadow = true;
    this.upperBody.add(torsoCore);

    const chestPlate = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.54, 0.38, 0.38)), armorPlateMat);
    chestPlate.position.set(0, 0.31, 0.02);
    chestPlate.castShadow = true;
    this.upperBody.add(chestPlate);

    const chestCore = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.16, 0.06, 0.04)), cyanEmissiveMat);
    chestCore.position.set(0, 0.36, 0.21);
    this.upperBody.add(chestCore);

    const spineStrip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.06, 0.28, 0.05)), cyanEmissiveMat);
    spineStrip.position.set(0, 0.31, -0.2);
    this.upperBody.add(spineStrip);

    // Backpack Jet-Thruster module
    const packBody = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.38, 0.38, 0.22)), trimMat);
    packBody.position.set(0, 0.31, -0.27);
    packBody.castShadow = true;
    this.upperBody.add(packBody);

    const nozzleGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.08, 0.14, 8));
    const flameGeo = this.trackGeo(new THREE.ConeGeometry(0.09, 0.65, 8));
    flameGeo.rotateX(-Math.PI / 2);

    for (const nx of [-0.11, 0.11]) {
      const nozzle = new THREE.Mesh(nozzleGeo, armorPlateMat);
      nozzle.position.set(nx, 0.16, -0.34);
      nozzle.rotation.x = 0.55;
      this.upperBody.add(nozzle);

      const glowVent = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(0.042, 0.042, 0.04, 8)),
        cyanEmissiveMat,
      );
      glowVent.position.set(nx, 0.12, -0.37);
      glowVent.rotation.x = 0.55;
      this.upperBody.add(glowVent);

      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(nx, 0.11, -0.68);
      this.upperBody.add(flame);
      this.thrusterFlames.push(flame);
    }

    // 3-Segment Spring-Physics Tactical Shoulder Scarf
    const scarfSegGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.03, 0.28));
    let scarfParent: THREE.Object3D = this.upperBody;
    for (let s = 0; s < 3; s++) {
      const joint = new THREE.Group();
      if (s === 0) {
        joint.position.set(-0.22, 0.47, -0.14);
      } else {
        joint.position.set(0, -0.02, -0.26);
      }
      const seg = new THREE.Mesh(scarfSegGeo, s === 2 ? amberAccentMat : scarfMat);
      seg.position.set(0, -0.01, -0.14);
      seg.scale.set(1 - s * 0.14, 1, 1);
      seg.castShadow = true;
      joint.add(seg);
      scarfParent.add(joint);
      this.scarfJoints.push(joint);
      scarfParent = joint;
    }

    // Helmet & Visor
    this.headGroup.position.set(0, 0.58, 0.02);
    this.upperBody.add(this.headGroup);

    const helmet = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.28, 0.28, 0.31)), armorPlateMat);
    helmet.position.y = 0.12;
    helmet.castShadow = true;
    this.headGroup.add(helmet);

    const helmetCrest = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.1, 0.06, 0.33)), trimMat);
    helmetCrest.position.set(0, 0.27, -0.01);
    this.headGroup.add(helmetCrest);

    const visor = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.25, 0.085, 0.06)), cyanEmissiveMat);
    visor.position.set(0, 0.135, 0.145);
    this.headGroup.add(visor);

    // Shoulder Pauldrons & Arms
    this.leftArm.position.set(-0.34, 0.42, 0.02);
    this.rightArm.position.set(0.34, 0.42, 0.02);
    this.upperBody.add(this.leftArm, this.rightArm);

    const pauldronGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.22, 0.26));
    const armGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 0.34, 0.15));

    const lPauldron = new THREE.Mesh(pauldronGeo, amberAccentMat);
    lPauldron.castShadow = true;
    this.leftArm.add(lPauldron);
    const lForearm = new THREE.Mesh(armGeo, armorPlateMat);
    lForearm.position.set(0.04, -0.14, 0.18);
    lForearm.rotation.x = -1.1;
    lForearm.rotation.z = 0.35;
    this.leftArm.add(lForearm);

    const rPauldron = new THREE.Mesh(pauldronGeo, armorPlateMat);
    rPauldron.castShadow = true;
    this.rightArm.add(rPauldron);
    const rForearm = new THREE.Mesh(armGeo, armorPlateMat);
    rForearm.position.set(-0.04, -0.14, 0.16);
    rForearm.rotation.x = -1.25;
    this.rightArm.add(rForearm);

    // Quick-melee bracer blade (visible when swinging Quick-Melee while holding a ranged weapon)
    const bladeGeo = this.trackGeo(new THREE.BoxGeometry(0.045, 0.045, 1.12));
    bladeGeo.translate(0, 0, 0.56);
    this.bracerBladeMesh = new THREE.Mesh(bladeGeo, cyanEmissiveMat);
    this.bracerBladeMesh.position.set(-0.28, 0.24, 0.28);
    this.bracerBladeMesh.visible = false;
    this.upperBody.add(this.bracerBladeMesh);

    // === 6 PROCEDURAL 3D WEAPON RIGS ===
    this.weaponPivot.position.set(0.22, 0.26, 0.22);
    this.upperBody.add(this.weaponPivot);

    this.weaponRigs = {
      carbine: buildWeaponRig('carbine'),
      shotgun: buildWeaponRig('shotgun'),
      railgun: buildWeaponRig('railgun'),
      arc_smg: buildWeaponRig('arc_smg'),
      plasma_blade: buildWeaponRig('plasma_blade'),
      micro_pod: buildWeaponRig('micro_pod'),
    };
    for (const id of WEAPON_ORDER) {
      const rig = this.weaponRigs[id];
      rig.group.visible = id === this.activeWeaponId;
      this.weaponPivot.add(rig.group);
    }

    // Underbarrel tactical spotlight + subtle volumetric beam cone (dramatically boosted in M7 Dark Quarantine!)
    this.tacticalSpotLight = new THREE.SpotLight(0xd8f3ff, 22, 18, Math.PI / 5.2, 0.62, 1.6);
    this.tacticalSpotLight.position.set(0, -0.02, 0.82);
    this.tacticalSpotTarget.position.set(0, -0.35, 9.5);
    this.weaponPivot.add(this.tacticalSpotLight, this.tacticalSpotTarget);
    this.tacticalSpotLight.target = this.tacticalSpotTarget;

    const coneGeo = this.trackGeo(new THREE.ConeGeometry(2.6, 13.5, 18, 1, true));
    coneGeo.translate(0, -6.75, 0);
    coneGeo.rotateX(Math.PI / 2);
    this.flashlightConeMat = new THREE.MeshBasicMaterial({
      color: 0xd8f3ff,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(this.flashlightConeMat);
    this.flashlightConeMesh = new THREE.Mesh(coneGeo, this.flashlightConeMat);
    this.flashlightConeMesh.position.set(0, -0.02, 0.84);
    this.flashlightConeMesh.visible = false;
    this.weaponPivot.add(this.flashlightConeMesh);

    // Dynamic cyan burst PointLight for Jet-Dash
    this.dashLight = new THREE.PointLight(0x00e5ff, 0, 11, 1.8);
    this.dashLight.position.set(0, 1.1, 0);
    this.root.add(this.dashLight);

    // Ending B ("SYMBIOSIS") 3-Ring Gold Astrolabe Halo around Kael-04
    const haloGoldMat = new THREE.MeshStandardMaterial({
      color: 0xffd700,
      emissive: 0xffb703,
      emissiveIntensity: 2.2,
      metalness: 0.95,
      roughness: 0.16,
    });
    this.disposables.push(haloGoldMat);
    this.ascensionHaloGroup.position.set(0, 1.55, 0);
    this.ascensionHaloGroup.visible = false;
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(
        this.trackGeo(new THREE.TorusGeometry(0.95 + i * 0.28, 0.032, 8, 32)),
        haloGoldMat,
      );
      ring.rotation.x = i * 0.55;
      ring.rotation.y = i * 0.72;
      this.ascensionHaloGroup.add(ring);
      this.ascensionHaloRings.push(ring);
    }
    this.root.add(this.ascensionHaloGroup);

    this.buildDashGhostPool();
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposables.push(geo);
    return geo;
  }

  private buildDashGhostPool(): void {
    const torsoGeo = this.trackGeo(new THREE.BoxGeometry(0.52, 0.52, 0.34));
    const headGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.28, 0.3));
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.84, 0.2));

    for (let i = 0; i < GHOST_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(mat);

      const grp = new THREE.Group();
      grp.visible = false;

      const tMesh = new THREE.Mesh(torsoGeo, mat);
      tMesh.position.y = 1.32;
      const hMesh = new THREE.Mesh(headGeo, mat);
      hMesh.position.y = 1.74;
      const lLeg = new THREE.Mesh(legGeo, mat);
      lLeg.position.set(-0.15, 0.45, 0);
      const rLeg = new THREE.Mesh(legGeo, mat);
      rLeg.position.set(0.15, 0.45, 0);

      grp.add(tMesh, hMesh, lLeg, rLeg);
      this.scene.add(grp);
      this.ghosts.push({ group: grp, material: mat, age: 0, lifetime: 0.34, active: false });
    }
  }

  public setActiveWeapon(id: WeaponId): void {
    this.activeWeaponId = id;
    for (const wid of WEAPON_ORDER) {
      this.weaponRigs[wid].group.visible = wid === id;
    }
    this.swapAnimTimer = 0.18;
    this.weaponRecoilKick = 0;
    this.weaponRecoilPitch = 0;
  }

  public triggerRecoil(kick = 0.085, pitch = 0.12): void {
    this.weaponRecoilKick = Math.min(0.26, this.weaponRecoilKick + kick);
    this.weaponRecoilPitch = Math.min(0.45, this.weaponRecoilPitch + pitch);
  }

  private parryWindowTimer = 0;

  public triggerMeleeCombo(step: 1 | 2 | 3): void {
    this.meleeComboStep = step;
    this.meleeAnimDuration = step === 3 ? 0.34 : 0.22;
    this.meleeAnimTimer = this.meleeAnimDuration;
    this.parryWindowTimer = 0.16; // 160ms crisp Plasma Blade deflect glint window!
  }

  public isParryWindowActive(): boolean {
    return this.parryWindowTimer > 0;
  }

  /** S5 Ghost Shroud: toggles translucent cyan holographic Phase Cloak on Kael-04. */
  public setPhaseCloak(active: boolean): void {
    if (this.phaseCloaked === active) return;
    this.phaseCloaked = active;
    for (const mat of this.cloakableMats) {
      mat.transparent = active;
      mat.opacity = active ? 0.34 : 1.0;
      mat.emissive.setHex(active ? 0x00d4ff : 0x000000);
      mat.emissiveIntensity = active ? 0.85 : 0.0;
      mat.needsUpdate = true;
    }
  }

  /** Updates the rarity-colored LED accent on each weapon rig (including radiant Gold Overlord trim). */
  public setWeaponRarityAccent(weaponId: WeaponId, colorHex: number): void {
    this.weaponRarityColors[weaponId] = colorHex;
    const rig = this.weaponRigs[weaponId];
    if (rig) {
      rig.overchargeTrimMat.color.setHex(colorHex);
      rig.overchargeTrimMat.emissive.setHex(colorHex);
      if (colorHex === 0xffd700) {
        rig.chargeGlowMat.color.setHex(0xfff1a8);
        rig.chargeGlowMat.emissive.setHex(weaponId === 'plasma_blade' ? 0xd946ef : 0xffc300);
      }
    }
  }

  /** Toggles & spins the 3-Ring Gold Astrolabe Halo around Kael-04 for Ending B ("SYMBIOSIS"). */
  public setAscensionHaloVisible(visible: boolean, elapsedTime: number): void {
    this.ascensionHaloGroup.visible = visible;
    if (!visible) return;
    this.ascensionHaloRings[0].rotation.z = elapsedTime * 1.4;
    this.ascensionHaloRings[1].rotation.x = elapsedTime * 1.1;
    this.ascensionHaloRings[1].rotation.y = -elapsedTime * 1.6;
    this.ascensionHaloRings[2].rotation.y = elapsedTime * 1.25;
  }

  /** Brief cyan-amber pulse on Kael-04's spine core when absorbing XP shards. */
  public flashSpineCore(): void {
    this.spineFlashTimer = 0.24;
  }

  /** Switches Kael-04's underbarrel SpotLight between standard ambient fill and M7 Dark Quarantine horror blackout overdrive. */
  public setFlashlightMode(mode: 'standard' | 'horror_boost', allowShadows: boolean): void {
    if (mode === 'horror_boost') {
      this.tacticalSpotLight.color.setHex(0xeaf7ff);
      this.tacticalSpotLight.intensity = 135;
      this.tacticalSpotLight.distance = 32;
      this.tacticalSpotLight.angle = Math.PI / 4.2;
      this.tacticalSpotLight.penumbra = 0.48;
      this.tacticalSpotLight.decay = 1.35;
      this.tacticalSpotLight.castShadow = allowShadows;
      this.flashlightConeMesh.visible = true;
      this.flashlightConeMat.opacity = 0.085;
    } else {
      this.tacticalSpotLight.color.setHex(0xd8f3ff);
      this.tacticalSpotLight.intensity = 22;
      this.tacticalSpotLight.distance = 18;
      this.tacticalSpotLight.angle = Math.PI / 5.2;
      this.tacticalSpotLight.penumbra = 0.62;
      this.tacticalSpotLight.decay = 1.6;
      this.tacticalSpotLight.castShadow = false;
      this.flashlightConeMesh.visible = false;
      this.flashlightConeMat.opacity = 0.0;
    }
  }

  public startDash(dirX: number, dirZ: number): void {
    const len = Math.hypot(dirX, dirZ);
    if (len > 0.01) {
      this.dashDir.set(dirX / len, 0, dirZ / len);
    } else {
      this.dashDir.set(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw));
    }
    this.dashTimer = this.dashDuration;
    this.isInvulnerable = true;
    this.ghostSpawnTimer = 0;
    this.dashLight.intensity = 24;
  }

  public isDashing(): boolean {
    return this.dashTimer > 0;
  }

  public getDashVelocity(out: THREE.Vector3): THREE.Vector3 {
    const t = this.dashTimer / this.dashDuration;
    const speed = 22.5 * (0.45 + 0.55 * t);
    return out.copy(this.dashDir).multiplyScalar(speed);
  }

  public getMuzzleWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.weaponRigs[this.activeWeaponId].muzzleSocket.getWorldPosition(out);
  }

  public getEjectWorldPosition(out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    return this.weaponRigs[this.activeWeaponId].ejectSocket.getWorldPosition(out);
  }

  public getAimForward(out: THREE.Vector3): THREE.Vector3 {
    return out.set(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw)).normalize();
  }

  private spawnGhostAfterimage(): void {
    let slot = this.ghosts[0];
    for (let i = 0; i < this.ghosts.length; i++) {
      if (!this.ghosts[i].active) {
        slot = this.ghosts[i];
        break;
      }
      if (this.ghosts[i].age > slot.age) {
        slot = this.ghosts[i];
      }
    }
    slot.active = true;
    slot.age = 0;
    slot.group.visible = true;
    slot.group.position.copy(this.position);
    slot.group.rotation.y = this.aimYaw;
    slot.material.opacity = 0.52;
  }

  public update(
    dt: number,
    elapsedTime: number,
    targetAimPoint: THREE.Vector3 | null,
    isReloading: boolean,
    reloadProgress: number,
    chargeProgress: number,
    isOvercharged: boolean,
  ): void {
    if (this.parryWindowTimer > 0) {
      this.parryWindowTimer = Math.max(0, this.parryWindowTimer - dt);
    }

    // Dash & holographic afterimage pool
    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      this.ghostSpawnTimer -= dt;
      if (this.ghostSpawnTimer <= 0) {
        this.spawnGhostAfterimage();
        this.ghostSpawnTimer = this.dashDuration / GHOST_POOL_SIZE;
      }
      if (this.dashTimer <= 0) {
        this.isInvulnerable = false;
      }
    }

    for (let i = 0; i < this.ghosts.length; i++) {
      const g = this.ghosts[i];
      if (!g.active) continue;
      g.age += dt;
      if (g.age >= g.lifetime) {
        g.active = false;
        g.group.visible = false;
      } else {
        const k = 1 - g.age / g.lifetime;
        g.material.opacity = k * 0.48;
        g.group.scale.setScalar(1 + (1 - k) * 0.08);
      }
    }

    this.root.position.copy(this.position);

    // 1. Upper-body 360° Aiming
    if (targetAimPoint) {
      const dx = targetAimPoint.x - this.position.x;
      const dz = targetAimPoint.z - this.position.z;
      if (dx * dx + dz * dz > 0.02) {
        const desiredYaw = Math.atan2(dx, dz);
        const delta = shortestAngleDelta(this.aimYaw, desiredYaw);
        this.aimYaw += delta * (1 - Math.exp(-22 * dt));
      }
    }

    // 2. Lower-body stride animation
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    if (speed > 0.25) {
      const moveYaw = Math.atan2(this.velocity.x, this.velocity.z);
      const aimMoveDiff = shortestAngleDelta(this.aimYaw, moveYaw);
      const isBackpedaling = Math.abs(aimMoveDiff) > Math.PI * 0.62;
      const desiredLowerYaw = isBackpedaling ? moveYaw + Math.PI : moveYaw;

      const lowerDelta = shortestAngleDelta(this.lowerYaw, desiredLowerYaw);
      this.lowerYaw += lowerDelta * (1 - Math.exp(-14 * dt));

      const strideSign = isBackpedaling ? -1 : 1;
      this.stridePhase += speed * dt * 2.15 * strideSign;

      const strideAmp = Math.min(0.82, speed * 0.11);
      const lSwing = Math.sin(this.stridePhase) * strideAmp;
      const rSwing = Math.sin(this.stridePhase + Math.PI) * strideAmp;

      this.leftHip.rotation.x = lSwing;
      this.rightHip.rotation.x = rSwing;
      this.leftKnee.rotation.x = Math.max(0, -lSwing * 0.85) + 0.12;
      this.rightKnee.rotation.x = Math.max(0, -rSwing * 0.85) + 0.12;

      const bob = Math.abs(Math.cos(this.stridePhase)) * 0.055;
      this.lowerBody.position.y = bob;
      this.upperBody.position.y = 1.04 + bob;
    } else {
      const lowerDelta = shortestAngleDelta(this.lowerYaw, this.aimYaw);
      this.lowerYaw += lowerDelta * (1 - Math.exp(-6 * dt));

      const damp = 1 - Math.exp(-12 * dt);
      this.leftHip.rotation.x *= 1 - damp;
      this.rightHip.rotation.x *= 1 - damp;
      this.leftKnee.rotation.x = THREE.MathUtils.lerp(this.leftKnee.rotation.x, 0.08, damp);
      this.rightKnee.rotation.x = THREE.MathUtils.lerp(this.rightKnee.rotation.x, 0.08, damp);

      const breathe = Math.sin(elapsedTime * 2.4) * 0.015;
      this.lowerBody.position.y = 0;
      this.upperBody.position.y = 1.04 + breathe;
    }

    this.lowerBody.rotation.y = this.lowerYaw;

    // 3. 3-Hit Plasma Blade Combo Torso Twist (Hit 1 L->R, Hit 2 R->L, Hit 3 360° Spin-Cleave!)
    let meleeTwist = 0;
    if (this.meleeAnimTimer > 0) {
      this.meleeAnimTimer = Math.max(0, this.meleeAnimTimer - dt);
      const t = 1 - this.meleeAnimTimer / this.meleeAnimDuration;
      if (this.meleeComboStep === 1) {
        meleeTwist = -1.0 + t * 2.1;
      } else if (this.meleeComboStep === 2) {
        meleeTwist = 1.1 - t * 2.2;
      } else {
        meleeTwist = t * Math.PI * 2.0; // Full 360° Spin-Cleave finisher!
      }
      const showBracer = this.activeWeaponId !== 'plasma_blade';
      this.bracerBladeMesh.visible = showBracer;
      if (showBracer) {
        this.bracerBladeMesh.scale.set(1, 1, 0.35 + Math.sin(t * Math.PI) * 0.95);
      }
    } else {
      this.bracerBladeMesh.visible = false;
    }

    this.upperBody.rotation.y = this.aimYaw + meleeTwist;
    const forwardTilt = this.dashTimer > 0 ? 0.26 : Math.min(0.11, speed * 0.014);
    this.upperBody.rotation.x = THREE.MathUtils.lerp(this.upperBody.rotation.x, forwardTilt, 1 - Math.exp(-14 * dt));

    // 4. Weapon kickback, swap dip, Railgun charge glow & Active Reload Overcharge glow
    this.weaponRecoilKick = Math.max(0, this.weaponRecoilKick - dt * 1.6);
    this.weaponRecoilPitch = Math.max(0, this.weaponRecoilPitch - dt * 2.4);
    if (this.swapAnimTimer > 0) {
      this.swapAnimTimer = Math.max(0, this.swapAnimTimer - dt);
    }

    const swapDip = this.swapAnimTimer > 0 ? Math.sin((this.swapAnimTimer / 0.18) * Math.PI) * 0.55 : 0;
    const reloadTilt = isReloading ? Math.sin(reloadProgress * Math.PI) * 0.48 : 0;
    this.weaponPivot.position.set(
      this.activeWeaponId === 'micro_pod' ? 0.28 : 0.22,
      this.activeWeaponId === 'micro_pod' ? 0.38 : 0.26 - swapDip * 0.16,
      0.22 - this.weaponRecoilKick,
    );
    this.weaponPivot.rotation.set(
      -this.weaponRecoilPitch + reloadTilt + swapDip,
      0,
      reloadTilt * 0.65,
    );

    // Live weapon emissives (Railgun charge glow, rarity LED accent & Overcharge barrel trim)
    const activeRig = this.weaponRigs[this.activeWeaponId];
    if (this.activeWeaponId === 'railgun') {
      activeRig.chargeGlowMat.emissiveIntensity = 1.6 + chargeProgress * 6.5;
    }
    const rarityHex = this.weaponRarityColors[this.activeWeaponId];
    const baseRarityGlow =
      rarityHex === 0x94a3b8
        ? 0.12
        : rarityHex === 0xffd700
          ? 2.85 + Math.sin(elapsedTime * 6) * 0.45
          : rarityHex === 0xff9d00
            ? 1.85
            : 0.95;
    activeRig.overchargeTrimMat.emissiveIntensity = isOvercharged
      ? 2.8 + Math.sin(elapsedTime * 16) * 0.8
      : baseRarityGlow;

    if (this.spineFlashTimer > 0) {
      this.spineFlashTimer = Math.max(0, this.spineFlashTimer - dt);
      this.cyanEmissiveMatRef.emissiveIntensity = 3.2 + (this.spineFlashTimer / 0.24) * 5.0;
    } else {
      this.cyanEmissiveMatRef.emissiveIntensity = this.phaseCloaked ? 5.2 : 3.2;
    }

    // Diegetic reload ring at operative's feet
    if (isReloading) {
      const inSweetSpot = reloadProgress >= 0.55 && reloadProgress <= 0.72;
      this.reloadRingMat.color.setHex(inSweetSpot ? 0x38f2ff : 0xff8a24);
      this.reloadRingMat.opacity = inSweetSpot ? 0.82 : 0.45;
      const pulse = 0.85 + reloadProgress * 0.3;
      this.reloadRingMesh.scale.set(pulse, pulse, 1);
      this.reloadRingMesh.rotation.z = elapsedTime * 5.0;
    } else {
      this.reloadRingMat.opacity = Math.max(0, this.reloadRingMat.opacity - dt * 6);
    }

    // 5. Backpack thruster flare & dash light
    const flameTarget = this.dashTimer > 0 ? 0.92 : speed > 4.5 ? 0.25 : 0.0;
    const flameMat = this.thrusterFlames[0].material as THREE.MeshBasicMaterial;
    flameMat.opacity = THREE.MathUtils.lerp(flameMat.opacity, flameTarget, 1 - Math.exp(-20 * dt));
    const flameScale = this.dashTimer > 0 ? 1.55 + Math.sin(elapsedTime * 60) * 0.25 : 0.6;
    for (const f of this.thrusterFlames) {
      f.scale.set(1, 1, flameScale);
    }
    this.dashLight.intensity = THREE.MathUtils.lerp(this.dashLight.intensity, 0, 1 - Math.exp(-12 * dt));

    // 6. 3-Segment Spring-Physics Shoulder Scarf
    _tmpVecA.set(Math.sin(this.aimYaw), 0, Math.cos(this.aimYaw));
    _tmpVecB.set(Math.cos(this.aimYaw), 0, -Math.sin(this.aimYaw));
    const forwardVel = this.velocity.dot(_tmpVecA);
    const rightVel = this.velocity.dot(_tmpVecB);

    const windFlutter = Math.sin(elapsedTime * 7.5) * 0.08 + Math.cos(elapsedTime * 11.2) * 0.04;
    const targetPitch = -0.75 + Math.min(0.85, Math.max(-0.2, forwardVel * 0.08)) + windFlutter;
    const targetSide = Math.max(-0.55, Math.min(0.55, -rightVel * 0.06)) + Math.sin(elapsedTime * 5.1) * 0.06;

    const stiffness = 62;
    const damping = 9.5;
    for (let s = 0; s < 3; s++) {
      const parentPitch = s === 0 ? targetPitch : this.scarfAngles[s - 1] * 0.65 + windFlutter * (s + 1);
      const accel = (parentPitch - this.scarfAngles[s]) * stiffness - this.scarfVelocities[s] * damping;
      this.scarfVelocities[s] += accel * dt;
      this.scarfAngles[s] += this.scarfVelocities[s] * dt;

      const parentSide = s === 0 ? targetSide : this.scarfLateralAngles[s - 1] * 0.7;
      const latAccel =
        (parentSide - this.scarfLateralAngles[s]) * stiffness - this.scarfLateralVels[s] * damping;
      this.scarfLateralVels[s] += latAccel * dt;
      this.scarfLateralAngles[s] += this.scarfLateralVels[s] * dt;

      this.scarfJoints[s].rotation.x = this.scarfAngles[s];
      this.scarfJoints[s].rotation.y = this.scarfLateralAngles[s];
    }
  }

  public dispose(): void {
    for (const wid of WEAPON_ORDER) {
      this.weaponRigs[wid].dispose();
    }
    for (const g of this.ghosts) {
      this.scene.remove(g.group);
    }
    for (const d of this.disposables) {
      d.dispose();
    }
    this.scene.remove(this.root);
  }
}
