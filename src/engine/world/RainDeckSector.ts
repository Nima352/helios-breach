import * as THREE from 'three';
import type { AABB2D, DestructibleProp, GraphicsSettings } from '../../types/game';
import type { MaterialLibrary } from '../materials/ProceduralPBR';
import { sampleDeckWetness } from '../combat/CombatMath';

const MAX_RAIN = 3500;
const MAX_RIPPLES = 300;
const MAX_STEAM = 48;
const MAX_EMBERS = 36;

interface PuddleZone {
  x: number;
  z: number;
  radius: number;
}

interface RainParticle {
  x: number;
  y: number;
  z: number;
  speed: number;
  length: number;
}

interface RippleParticle {
  x: number;
  z: number;
  age: number;
  lifetime: number;
  maxScale: number;
}

interface SteamParticle {
  originX: number;
  originZ: number;
  x: number;
  y: number;
  z: number;
  vy: number;
  age: number;
  lifetime: number;
  baseScale: number;
  isEmber: boolean;
}

const _dummy = new THREE.Object3D();

export class RainDeckSector {
  public readonly group = new THREE.Group();
  public readonly arenaHalfExtent = 23.0; // Playable inside 48m x 48m deck railings
  public readonly staticColliders: AABB2D[] = [];
  public readonly destructibles: DestructibleProp[] = [];
  public readonly worldRayTargets: THREE.Object3D[] = [];
  public readonly explicitPuddles: PuddleZone[] = [
    { x: 6.8, z: -2.4, radius: 3.6 },
    { x: -7.6, z: 4.4, radius: 3.4 },
    { x: 5.5, z: 7.4, radius: 3.3 },
    { x: -1.2, z: -11.6, radius: 3.5 },
  ];

  public readonly keyLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  private readonly accentLights: THREE.PointLight[] = [];
  private readonly dropPodLight: THREE.PointLight;
  private readonly dropPodGlowMat: THREE.MeshStandardMaterial;
  private readonly beaconAmberMat: THREE.MeshStandardMaterial;
  private readonly beaconCyanMat: THREE.MeshStandardMaterial;

  // Weather & atmospheric instanced systems
  private readonly rainMesh: THREE.InstancedMesh;
  private readonly rainData: RainParticle[] = [];
  private activeRainCount = 2000;

  private readonly rippleMesh: THREE.InstancedMesh;
  private readonly rippleData: RippleParticle[] = [];
  private activeRippleCount = 180;

  private readonly steamSprites: THREE.Sprite[] = [];
  private readonly steamData: SteamParticle[] = [];
  private readonly emberMesh: THREE.InstancedMesh;
  private readonly emberData: SteamParticle[] = [];

  private readonly oceanMat: THREE.ShaderMaterial;
  private readonly disposables: Array<{ dispose: () => void }> = [];

  constructor(scene: THREE.Scene, private readonly mats: MaterialLibrary) {
    scene.add(this.group);

    // Atmospheric stormy horizon & exponential fog
    scene.background = new THREE.Color(0x070a10);
    scene.fog = new THREE.FogExp2(0x070a10, 0.0175);

    // Shared emissive architectural accents
    this.beaconAmberMat = new THREE.MeshStandardMaterial({
      color: 0xff9b3d,
      emissive: new THREE.Color(0xff6a00),
      emissiveIntensity: 2.8,
      roughness: 0.25,
      metalness: 0.2,
    });
    this.beaconCyanMat = new THREE.MeshStandardMaterial({
      color: 0x7ceeff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 2.5,
      roughness: 0.25,
      metalness: 0.2,
    });
    this.dropPodGlowMat = new THREE.MeshStandardMaterial({
      color: 0x3b1205,
      emissive: new THREE.Color(0xff4d00),
      emissiveIntensity: 2.3,
      roughness: 0.35,
      metalness: 0.5,
    });
    this.disposables.push(this.beaconAmberMat, this.beaconCyanMat, this.dropPodGlowMat);

    // Lighting rig: cool stormy hemisphere + dramatic warm-amber angled floodlight key light
    this.hemiLight = new THREE.HemisphereLight(0x52739e, 0x101826, 0.95);
    this.hemiLight.position.set(0, 32, 0);
    this.group.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffcb99, 2.25);
    this.keyLight.position.set(-22, 26, -18);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 4;
    this.keyLight.shadow.camera.far = 75;
    const d = 26;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.group.add(this.keyLight);

    // Cool rim directional light from opposite abyssal side for sculptural armor readability
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(22, 16, 20);
    this.group.add(rimLight);

    // Drop-pod warm cooling ember point light
    this.dropPodLight = new THREE.PointLight(0xff6a00, 14, 13, 1.8);
    this.dropPodLight.position.set(-5.2, 2.1, -4.4);
    this.group.add(this.dropPodLight);
    this.accentLights.push(this.dropPodLight);

    // Build ocean abyss shader below platform
    this.oceanMat = this.buildStormyOceanAbyss();

    // Build architectural deck, markings, Drop-Pod, gantry, cargo flanks, railings, pylons, glossy puddles
    this.buildDeckPlatform();
    this.buildGlossyPuddlePools();
    this.buildOrbitalDropPod(-5.2, -4.4);
    this.buildNorthernGantry();
    this.buildFloodlightPylons();
    this.buildOuterCargoContainers();
    this.buildPerimeterRailings();

    // Build 3D Rain, Ripples, Steam & Embers
    this.rainMesh = this.buildRainSystem();
    this.rippleMesh = this.buildRippleSystem();
    this.buildSteamPlumes();
    this.emberMesh = this.buildDropPodEmbers();
  }

  /**
   * Returns true if world (x, z) sits inside a standing rain puddle (from either
   * explicit reflective pools or the procedural wet-puddle roughness mask).
   */
  public isPositionWet(x: number, z: number): boolean {
    for (let i = 0; i < this.explicitPuddles.length; i++) {
      const p = this.explicitPuddles[i];
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz <= p.radius * p.radius) {
        return true;
      }
    }
    return sampleDeckWetness(x, z) >= 0.42;
  }

  public getWetnessAt(x: number, z: number): number {
    let maxW = sampleDeckWetness(x, z);
    for (let i = 0; i < this.explicitPuddles.length; i++) {
      const p = this.explicitPuddles[i];
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.radius) {
        const k = 1 - (d / p.radius) * (d / p.radius);
        if (k > maxW) maxW = k;
      }
    }
    return maxW;
  }

  private buildGlossyPuddlePools(): void {
    // Low-roughness mirror-sheen standing rain puddles for unmistakable Arc-SMG Wet Synergy cues
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(64, 64, 14, 64, 64, 62);
    grad.addColorStop(0, 'rgba(130, 195, 240, 0.42)');
    grad.addColorStop(0.62, 'rgba(90, 155, 210, 0.24)');
    grad.addColorStop(1, 'rgba(60, 110, 160, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const puddleAlphaTex = new THREE.CanvasTexture(canvas);
    puddleAlphaTex.colorSpace = THREE.SRGBColorSpace;
    const puddleMat = new THREE.MeshStandardMaterial({
      color: 0x0b1624,
      map: puddleAlphaTex,
      transparent: true,
      opacity: 0.72,
      roughness: 0.05,
      metalness: 0.82,
      envMapIntensity: 2.2,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.disposables.push(puddleAlphaTex, puddleMat);

    for (const p of this.explicitPuddles) {
      const geo = this.trackGeo(new THREE.CircleGeometry(p.radius, 24));
      const mesh = new THREE.Mesh(geo, puddleMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(p.x, 0.053, p.z);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(geo: T): T {
    this.disposables.push(geo);
    return geo;
  }

  private addStaticCollider(id: string, cx: number, cz: number, w: number, d: number, height: number): void {
    this.staticColliders.push({
      id,
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
      height,
    });
  }

  private buildStormyOceanAbyss(): THREE.ShaderMaterial {
    const oceanGeo = this.trackGeo(new THREE.PlaneGeometry(280, 280, 1, 1));
    const oceanMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vWorldPos;
        void main() {
          float w1 = sin(vWorldPos.x * 0.14 + uTime * 1.1) * cos(vWorldPos.y * 0.12 - uTime * 0.8);
          float w2 = sin((vWorldPos.x - vWorldPos.y) * 0.24 + uTime * 1.7);
          float crest = smoothstep(0.55, 1.0, (w1 + w2) * 0.5 + 0.5);
          float dist = length(vWorldPos);
          float fogFactor = 1.0 - exp(-pow(dist * 0.015, 2.0));
          vec3 deepSea = vec3(0.02, 0.035, 0.06);
          vec3 glint = vec3(0.07, 0.14, 0.21);
          vec3 col = mix(deepSea, glint, crest * 0.55);
          col = mix(col, vec3(0.027, 0.039, 0.063), clamp(fogFactor, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.disposables.push(oceanMat);

    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -14;
    this.group.add(ocean);

    // Distant offshore monolith towers in the fog so horizon feels vast and grounded
    const towerGeo = this.trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const towerMat = new THREE.MeshStandardMaterial({
      color: 0x0d131d,
      roughness: 0.85,
      metalness: 0.35,
    });
    this.disposables.push(towerMat);

    const towerCoords: Array<[number, number, number, number, number]> = [
      [-48, -56, 12, 48, 12],
      [18, -68, 16, 62, 14],
      [58, -42, 10, 40, 10],
      [-64, 18, 14, 38, 14],
      [62, 34, 11, 44, 11],
    ];
    for (const [tx, tz, tw, th, td] of towerCoords) {
      const m = new THREE.Mesh(towerGeo, towerMat);
      m.position.set(tx, -14 + th * 0.5, tz);
      m.scale.set(tw, th, td);
      this.group.add(m);

      // High altitude amber aviation warning beacon
      const beacon = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(0.9, 0.9, 0.9)),
        this.beaconAmberMat,
      );
      beacon.position.set(tx, -14 + th + 0.6, tz);
      this.group.add(beacon);
    }

    return oceanMat;
  }

  private buildDeckPlatform(): void {
    // Main 48m x 48m Rain-Slicked Helipad Deck slab (top surface strictly at y = 0)
    const deckGeo = this.trackGeo(new THREE.BoxGeometry(48, 2.4, 48));
    const deck = new THREE.Mesh(deckGeo, this.mats.wetHelipad);
    deck.position.set(0, -1.2, 0);
    deck.receiveShadow = true;
    this.group.add(deck);

    // Architectural under-deck structural trusses / pilings descending into the abyss
    const skirtGeo = this.trackGeo(new THREE.BoxGeometry(49.2, 0.8, 49.2));
    const skirt = new THREE.Mesh(skirtGeo, this.mats.darkSteelTrim);
    skirt.position.set(0, -0.45, 0);
    this.group.add(skirt);

    const pillarGeo = this.trackGeo(new THREE.BoxGeometry(3.2, 16, 3.2));
    for (const px of [-20, 0, 20]) {
      for (const pz of [-20, 20]) {
        const p = new THREE.Mesh(pillarGeo, this.mats.brutalistConcrete);
        p.position.set(px, -9.2, pz);
        this.group.add(p);
      }
    }

    // Central Octagonal Landing Pad Plate (raised +0.025m to prevent Z-fighting)
    const octGeo = this.trackGeo(new THREE.CylinderGeometry(10.6, 10.9, 0.05, 8));
    octGeo.rotateY(Math.PI / 8);
    const octPad = new THREE.Mesh(octGeo, this.mats.helipadCenterPlate);
    octPad.position.set(0, 0.025, 0);
    octPad.receiveShadow = true;
    this.group.add(octPad);

    // Recessed glowing amber perimeter beacon strips around the octagonal landing pad
    const stripGeo = this.trackGeo(new THREE.BoxGeometry(4.4, 0.06, 0.2));
    const frameGeo = this.trackGeo(new THREE.BoxGeometry(4.8, 0.05, 0.44));
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const r = 10.65;
      const sx = Math.cos(ang) * r;
      const sz = Math.sin(ang) * r;

      const frame = new THREE.Mesh(frameGeo, this.mats.darkSteelTrim);
      frame.position.set(sx, 0.025, sz);
      frame.rotation.y = -ang + Math.PI / 2;
      frame.receiveShadow = true;
      this.group.add(frame);

      const strip = new THREE.Mesh(stripGeo, this.beaconAmberMat);
      strip.position.set(sx, 0.055, sz);
      strip.rotation.y = -ang + Math.PI / 2;
      this.group.add(strip);
    }

    // Industrial Grating Deck drainage trenches & walkways leading N/S/E/W from helipad
    const grateGeoNS = this.trackGeo(new THREE.BoxGeometry(4.2, 0.04, 11.5));
    const grateGeoEW = this.trackGeo(new THREE.BoxGeometry(11.5, 0.04, 4.2));
    const grateCoords: Array<[THREE.BufferGeometry, number, number]> = [
      [grateGeoNS, 0, -16.5],
      [grateGeoNS, 0, 16.5],
      [grateGeoEW, -16.5, 0],
      [grateGeoEW, 16.5, 0],
    ];
    for (const [g, gx, gz] of grateCoords) {
      const m = new THREE.Mesh(g, this.mats.gratingDeck);
      m.position.set(gx, 0.02, gz);
      m.receiveShadow = true;
      this.group.add(m);
    }
  }

  private buildOrbitalDropPod(x: number, z: number): void {
    const podGroup = new THREE.Group();
    podGroup.position.set(x, 0, z);
    podGroup.rotation.y = 0.55;

    // Scorched impact crater ring embedded in deck with procedural charred blast cracks
    const scorchCanvas = document.createElement('canvas');
    scorchCanvas.width = 256;
    scorchCanvas.height = 256;
    const sCtx = scorchCanvas.getContext('2d')!;
    const emCanvas = document.createElement('canvas');
    emCanvas.width = 256;
    emCanvas.height = 256;
    const eCtx = emCanvas.getContext('2d')!;

    const grad = sCtx.createRadialGradient(128, 128, 18, 128, 128, 126);
    grad.addColorStop(0, 'rgba(8, 9, 12, 0.98)');
    grad.addColorStop(0.58, 'rgba(12, 14, 18, 0.92)');
    grad.addColorStop(0.84, 'rgba(15, 18, 24, 0.45)');
    grad.addColorStop(1, 'rgba(15, 18, 24, 0.0)');
    sCtx.fillStyle = grad;
    sCtx.fillRect(0, 0, 256, 256);

    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, 256, 256);

    // Radiating scorch fracture fissures glowing dull ember orange near pod base
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + (i % 3) * 0.14;
      const r0 = 36 + (i % 2) * 8;
      const r1 = 84 + (i % 3) * 14;
      sCtx.strokeStyle = 'rgba(5, 6, 8, 0.9)';
      sCtx.lineWidth = 3.5;
      sCtx.beginPath();
      sCtx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
      sCtx.lineTo(128 + Math.cos(a + 0.06) * r1, 128 + Math.sin(a + 0.06) * r1);
      sCtx.stroke();

      const cGrad = eCtx.createLinearGradient(
        128 + Math.cos(a) * r0,
        128 + Math.sin(a) * r0,
        128 + Math.cos(a) * (r0 + 38),
        128 + Math.sin(a) * (r0 + 38),
      );
      cGrad.addColorStop(0, '#ff5200');
      cGrad.addColorStop(0.6, '#b82800');
      cGrad.addColorStop(1, '#000000');
      eCtx.strokeStyle = cGrad;
      eCtx.lineWidth = 2.4;
      eCtx.beginPath();
      eCtx.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0);
      eCtx.lineTo(128 + Math.cos(a + 0.04) * (r0 + 38), 128 + Math.sin(a + 0.04) * (r0 + 38));
      eCtx.stroke();
    }

    const scorchTex = new THREE.CanvasTexture(scorchCanvas);
    scorchTex.colorSpace = THREE.SRGBColorSpace;
    const scorchEmTex = new THREE.CanvasTexture(emCanvas);
    scorchEmTex.colorSpace = THREE.SRGBColorSpace;

    const craterMat = new THREE.MeshStandardMaterial({
      map: scorchTex,
      emissive: new THREE.Color(0xff5a12),
      emissiveMap: scorchEmTex,
      emissiveIntensity: 2.2,
      transparent: true,
      roughness: 0.9,
      metalness: 0.2,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.disposables.push(scorchTex, scorchEmTex, craterMat);

    const scorchPlate = new THREE.Mesh(
      this.trackGeo(new THREE.CircleGeometry(3.4, 24)),
      craterMat,
    );
    scorchPlate.rotation.x = -Math.PI / 2;
    scorchPlate.position.y = 0.065;
    scorchPlate.receiveShadow = true;
    podGroup.add(scorchPlate);

    // Subtle deformed steel collar around pod impact lip
    const lipMat = new THREE.MeshStandardMaterial({
      color: 0x161b24,
      roughness: 0.85,
      metalness: 0.45,
    });
    this.disposables.push(lipMat);
    const craterLip = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.75, 2.25, 0.24, 10)),
      lipMat,
    );
    craterLip.position.y = 0.12;
    craterLip.receiveShadow = true;
    podGroup.add(craterLip);

    // Tilted embedded Drop-Pod hull assembly (multi-part composite)
    const hullTilt = new THREE.Group();
    hullTilt.position.set(0, 0.3, 0);
    hullTilt.rotation.z = 0.16;
    hullTilt.rotation.x = -0.11;

    // Primary armored octagonal capsule body
    const mainHull = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(1.15, 1.55, 2.85, 8)),
      this.mats.hazardArmor,
    );
    mainHull.position.y = 1.45;
    mainHull.castShadow = true;
    mainHull.receiveShadow = true;
    hullTilt.add(mainHull);
    this.worldRayTargets.push(mainHull);

    // Upper retro-thruster nosecone cap
    const cap = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.65, 1.18, 0.72, 8)),
      this.mats.darkSteelTrim,
    );
    cap.position.y = 3.22;
    cap.castShadow = true;
    hullTilt.add(cap);

    // Top telemetry antenna mast + cyan status beacon
    const mast = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(0.05, 0.08, 1.25, 6)),
      this.mats.darkSteelTrim,
    );
    mast.position.set(0.25, 4.05, -0.15);
    hullTilt.add(mast);

    const mastLight = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(0.11, 8, 8)),
      this.beaconCyanMat,
    );
    mastLight.position.set(0.25, 4.7, -0.15);
    hullTilt.add(mastLight);

    // 4 Deployed airbrake stabilizers + glowing cooling radiator heat-fins
    const finArmGeo = this.trackGeo(new THREE.BoxGeometry(0.24, 1.45, 0.65));
    const heatFinGeo = this.trackGeo(new THREE.BoxGeometry(0.12, 1.15, 0.22));
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2 + Math.PI / 4;
      const finPivot = new THREE.Group();
      finPivot.rotation.y = ang;

      const arm = new THREE.Mesh(finArmGeo, this.mats.darkSteelTrim);
      arm.position.set(0, 1.75, 1.48);
      arm.rotation.x = 0.28;
      arm.castShadow = true;
      finPivot.add(arm);

      const glowFin = new THREE.Mesh(heatFinGeo, this.dropPodGlowMat);
      glowFin.position.set(0, 1.65, 1.68);
      glowFin.rotation.x = 0.28;
      finPivot.add(glowFin);

      hullTilt.add(finPivot);
    }

    // Blown-open front hydraulic hatch lying on the deck
    const hatch = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(1.1, 0.14, 1.7)),
      this.mats.hazardArmor,
    );
    hatch.position.set(0.35, 0.14, 2.35);
    hatch.rotation.y = 0.18;
    hatch.castShadow = true;
    hatch.receiveShadow = true;
    podGroup.add(hatch);

    podGroup.add(hullTilt);
    this.group.add(podGroup);

    // Accurate AABB collider around Drop-Pod base
    this.addStaticCollider('drop_pod', x, z, 3.6, 3.6, 3.8);
  }

  private buildNorthernGantry(): void {
    const gantry = new THREE.Group();

    // Twin massive brutalist concrete support piers along northern edge
    const pierGeo = this.trackGeo(new THREE.BoxGeometry(3.4, 9.6, 3.8));
    const capGeo = this.trackGeo(new THREE.BoxGeometry(4.0, 0.7, 4.4));
    const conduitFaceGeo = this.trackGeo(new THREE.BoxGeometry(2.6, 4.6, 0.35));

    for (const px of [-13.5, 13.5]) {
      const pier = new THREE.Mesh(pierGeo, this.mats.brutalistConcrete);
      pier.position.set(px, 4.8, -20.5);
      pier.castShadow = true;
      pier.receiveShadow = true;
      gantry.add(pier);
      this.worldRayTargets.push(pier);

      const basePlinth = new THREE.Mesh(capGeo, this.mats.hazardArmor);
      basePlinth.position.set(px, 0.35, -20.5);
      basePlinth.receiveShadow = true;
      gantry.add(basePlinth);

      // Tech conduit server bay recessed on the south-facing side of each pier
      const serverBay = new THREE.Mesh(conduitFaceGeo, this.mats.techConduit);
      serverBay.position.set(px, 2.9, -18.55);
      serverBay.receiveShadow = true;
      gantry.add(serverBay);

      this.addStaticCollider(`gantry_pier_${px}`, px, -20.5, 4.0, 4.4, 9.6);
    }

    // Overhead twin steel gantry box girders spanning 32m
    const girderGeo = this.trackGeo(new THREE.BoxGeometry(32.5, 1.25, 1.1));
    for (const gz of [-19.4, -21.6]) {
      const girder = new THREE.Mesh(girderGeo, this.mats.darkSteelTrim);
      girder.position.set(0, 9.1, gz);
      girder.castShadow = true;
      gantry.add(girder);
    }

    // Cross-bracing struts & overhead hoist carriage
    const strutGeo = this.trackGeo(new THREE.BoxGeometry(0.45, 0.9, 2.8));
    for (let sx = -12; sx <= 12; sx += 4) {
      const strut = new THREE.Mesh(strutGeo, this.mats.darkSteelTrim);
      strut.position.set(sx, 9.1, -20.5);
      gantry.add(strut);
    }

    const hoist = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(4.2, 1.4, 3.1)),
      this.mats.hazardArmor,
    );
    hoist.position.set(4.5, 8.2, -20.5);
    hoist.castShadow = true;
    gantry.add(hoist);

    // Overhead amber beacon strip on gantry bridge
    const gantryBeacon = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(8.5, 0.22, 0.22)),
      this.beaconAmberMat,
    );
    gantryBeacon.position.set(0, 8.42, -18.85);
    gantry.add(gantryBeacon);

    // Northern armored bulkhead server wall segment between piers
    const wallPanel = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(10.5, 3.2, 1.2)),
      this.mats.techConduit,
    );
    wallPanel.position.set(0, 1.6, -22.1);
    wallPanel.castShadow = true;
    wallPanel.receiveShadow = true;
    gantry.add(wallPanel);
    this.worldRayTargets.push(wallPanel);
    this.addStaticCollider('north_server_bulkhead', 0, -22.1, 10.6, 1.4, 3.2);

    this.group.add(gantry);
  }

  private buildFloodlightPylons(): void {
    const pylonCoords: Array<{ x: number; z: number; color: number; isCyan: boolean }> = [
      { x: -19.8, z: -18.5, color: 0xffa040, isCyan: false },
      { x: 19.8, z: -18.5, color: 0x38bdf8, isCyan: true },
      { x: -19.8, z: 18.8, color: 0x38bdf8, isCyan: true },
      { x: 19.8, z: 18.8, color: 0xffa040, isCyan: false },
    ];

    const baseGeo = this.trackGeo(new THREE.BoxGeometry(1.8, 0.7, 1.8));
    const mastGeo = this.trackGeo(new THREE.CylinderGeometry(0.24, 0.42, 8.8, 6));
    const headGeo = this.trackGeo(new THREE.BoxGeometry(2.1, 0.75, 0.9));
    const lensGeo = this.trackGeo(new THREE.BoxGeometry(1.75, 0.46, 0.14));

    for (let i = 0; i < pylonCoords.length; i++) {
      const cfg = pylonCoords[i];
      const pylon = new THREE.Group();
      pylon.position.set(cfg.x, 0, cfg.z);

      const base = new THREE.Mesh(baseGeo, this.mats.hazardArmor);
      base.position.y = 0.35;
      base.castShadow = true;
      base.receiveShadow = true;
      pylon.add(base);

      const mast = new THREE.Mesh(mastGeo, this.mats.darkSteelTrim);
      mast.position.y = 4.9;
      mast.castShadow = true;
      pylon.add(mast);

      // Angled floodlight housing aimed toward deck center
      const headPivot = new THREE.Group();
      headPivot.position.set(0, 9.2, 0);
      headPivot.lookAt(0, 1.2, 0);

      const head = new THREE.Mesh(headGeo, this.mats.darkSteelTrim);
      headPivot.add(head);

      const lens = new THREE.Mesh(lensGeo, cfg.isCyan ? this.beaconCyanMat : this.beaconAmberMat);
      lens.position.z = 0.46;
      headPivot.add(lens);

      pylon.add(headPivot);
      this.group.add(pylon);

      // Local specular pool light illuminating wet puddles near pylon
      const pt = new THREE.PointLight(cfg.color, cfg.isCyan ? 26 : 32, 26, 1.65);
      pt.position.set(cfg.x * 0.84, 7.2, cfg.z * 0.84);
      this.group.add(pt);
      this.accentLights.push(pt);

      this.addStaticCollider(`pylon_${i}`, cfg.x, cfg.z, 1.9, 1.9, 9.5);
    }
  }

  private buildOuterCargoContainers(): void {
    // Industrial Cargo Containers (immovable flank monoliths framing the arena)
    const containerSpecs: Array<{
      id: string;
      x: number;
      z: number;
      w: number;
      h: number;
      d: number;
      mat: THREE.Material;
      isCyan: boolean;
    }> = [
      { id: 'cargo_w_1', x: -18.2, z: -6.0, w: 3.2, h: 2.9, d: 6.8, mat: this.mats.hazardArmor, isCyan: false },
      { id: 'cargo_e_1', x: 18.2, z: 6.4, w: 3.2, h: 2.9, d: 6.8, mat: this.mats.techConduit, isCyan: true },
      { id: 'cargo_sw_2', x: -17.8, z: 11.4, w: 3.0, h: 2.7, d: 5.8, mat: this.mats.brutalistConcrete, isCyan: false },
    ];

    for (const c of containerSpecs) {
      const grp = new THREE.Group();
      grp.position.set(c.x, 0, c.z);

      const hull = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(c.w, c.h, c.d)), c.mat);
      hull.position.y = c.h * 0.5;
      hull.castShadow = true;
      hull.receiveShadow = true;
      grp.add(hull);
      this.worldRayTargets.push(hull);

      const roofTrim = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(c.w + 0.18, 0.22, c.d + 0.18)),
        this.mats.darkSteelTrim,
      );
      roofTrim.position.y = c.h + 0.06;
      roofTrim.castShadow = true;
      grp.add(roofTrim);

      const accentStrip = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(c.w + 0.22, 0.14, 1.8)),
        c.isCyan ? this.beaconCyanMat : this.beaconAmberMat,
      );
      accentStrip.position.y = c.h - 0.35;
      grp.add(accentStrip);

      this.group.add(grp);
      this.addStaticCollider(c.id, c.x, c.z, c.w + 0.2, c.d + 0.2, c.h + 0.2);
    }
  }

  private buildPerimeterRailings(): void {
    const half = 23.75;
    const postGeo = this.trackGeo(new THREE.BoxGeometry(0.14, 1.15, 0.14));
    const railLongGeo = this.trackGeo(new THREE.BoxGeometry(47.5, 0.07, 0.07));
    const kickLongGeo = this.trackGeo(new THREE.BoxGeometry(47.5, 0.24, 0.16));

    const postPositions: Array<[number, number]> = [];

    for (const side of [0, 1, 2, 3]) {
      const railGrp = new THREE.Group();
      if (side === 0) railGrp.position.set(0, 0, -half);
      if (side === 1) railGrp.position.set(0, 0, half);
      if (side === 2) {
        railGrp.position.set(-half, 0, 0);
        railGrp.rotation.y = Math.PI / 2;
      }
      if (side === 3) {
        railGrp.position.set(half, 0, 0);
        railGrp.rotation.y = Math.PI / 2;
      }

      const topRail = new THREE.Mesh(railLongGeo, this.mats.darkSteelTrim);
      topRail.position.y = 1.12;
      railGrp.add(topRail);

      const midRail = new THREE.Mesh(railLongGeo, this.mats.darkSteelTrim);
      midRail.position.y = 0.65;
      railGrp.add(midRail);

      const kick = new THREE.Mesh(kickLongGeo, this.mats.hazardArmor);
      kick.position.y = 0.12;
      railGrp.add(kick);

      for (let x = -22.5; x <= 22.5; x += 3.75) {
        if (side === 0) postPositions.push([x, -half]);
        else if (side === 1) postPositions.push([x, half]);
        else if (side === 2) postPositions.push([-half, x]);
        else postPositions.push([half, x]);
      }

      this.group.add(railGrp);
    }

    const postInst = new THREE.InstancedMesh(postGeo, this.mats.darkSteelTrim, postPositions.length);
    for (let i = 0; i < postPositions.length; i++) {
      _dummy.position.set(postPositions[i][0], 0.575, postPositions[i][1]);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      postInst.setMatrixAt(i, _dummy.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    postInst.computeBoundingSphere();
    this.group.add(postInst);
  }

  private buildRainSystem(): THREE.InstancedMesh {
    const rainGeo = this.trackGeo(new THREE.BoxGeometry(0.018, 1.0, 0.018));
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0x9ec5e8,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(rainMat);

    const mesh = new THREE.InstancedMesh(rainGeo, rainMat, MAX_RAIN);
    mesh.frustumCulled = false;

    for (let i = 0; i < MAX_RAIN; i++) {
      this.rainData.push({
        x: (Math.random() - 0.5) * 44,
        y: Math.random() * 20,
        z: (Math.random() - 0.5) * 44,
        speed: 22 + Math.random() * 11,
        length: 0.65 + Math.random() * 0.55,
      });
    }
    this.group.add(mesh);
    return mesh;
  }

  private buildRippleSystem(): THREE.InstancedMesh {
    const ripGeo = this.trackGeo(new THREE.RingGeometry(0.14, 0.19, 14));
    ripGeo.rotateX(-Math.PI / 2);
    const ripMat = new THREE.MeshBasicMaterial({
      color: 0x8cc8f5,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.disposables.push(ripMat);

    const mesh = new THREE.InstancedMesh(ripGeo, ripMat, MAX_RIPPLES);
    mesh.frustumCulled = false;

    for (let i = 0; i < MAX_RIPPLES; i++) {
      this.rippleData.push({
        x: (Math.random() - 0.5) * 42,
        z: (Math.random() - 0.5) * 42,
        age: Math.random() * 0.65,
        lifetime: 0.42 + Math.random() * 0.35,
        maxScale: 0.75 + Math.random() * 0.75,
      });
    }
    this.group.add(mesh);
    return mesh;
  }

  private buildSteamPlumes(): void {
    // 4 deck floor vent plumes + Drop-Pod cooling steam plume
    const origins: Array<[number, number, number]> = [
      [-5.2, -4.4, 0xffaa66], // Drop-Pod warm illuminated steam
      [0, -14.2, 0x7ab4db],
      [0, 14.2, 0x7ab4db],
      [-14.2, 0, 0x7ab4db],
      [14.2, 0, 0x7ab4db],
    ];

    for (let i = 0; i < MAX_STEAM; i++) {
      const origin = origins[i % origins.length];
      const mat = new THREE.SpriteMaterial({
        map: this.mats.softGlowTex,
        color: origin[2],
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      this.disposables.push(mat);

      const sprite = new THREE.Sprite(mat);
      const lifetime = 2.0 + Math.random() * 2.2;
      const p: SteamParticle = {
        originX: origin[0] + (Math.random() - 0.5) * 1.4,
        originZ: origin[1] + (Math.random() - 0.5) * 1.4,
        x: origin[0],
        y: Math.random() * 4.5,
        z: origin[1],
        vy: 1.15 + Math.random() * 0.9,
        age: Math.random() * lifetime,
        lifetime,
        baseScale: i % origins.length === 0 ? 1.85 : 1.35,
        isEmber: false,
      };
      this.steamSprites.push(sprite);
      this.steamData.push(p);
      this.group.add(sprite);
    }
  }

  private buildDropPodEmbers(): THREE.InstancedMesh {
    const geo = this.trackGeo(new THREE.BoxGeometry(0.06, 0.06, 0.06));
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff8822,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.disposables.push(mat);

    const mesh = new THREE.InstancedMesh(geo, mat, MAX_EMBERS);
    mesh.frustumCulled = false;

    for (let i = 0; i < MAX_EMBERS; i++) {
      const lifetime = 1.4 + Math.random() * 2.2;
      this.emberData.push({
        originX: -5.2,
        originZ: -4.4,
        x: -5.2 + (Math.random() - 0.5) * 2.2,
        y: 0.3 + Math.random() * 4.5,
        z: -4.4 + (Math.random() - 0.5) * 2.2,
        vy: 1.4 + Math.random() * 1.5,
        age: Math.random() * lifetime,
        lifetime,
        baseScale: 0.7 + Math.random() * 1.1,
        isEmber: true,
      });
    }
    this.group.add(mesh);
    return mesh;
  }

  public applyGraphicsSettings(settings: GraphicsSettings, isSoftwareGl: boolean): void {
    this.activeRainCount = Math.min(MAX_RAIN, settings.rainCount);
    this.activeRippleCount = Math.min(MAX_RIPPLES, settings.rippleCount);
    this.rainMesh.count = this.activeRainCount;
    this.rippleMesh.count = this.activeRippleCount;

    // Shadow map hot-swap
    const shadowsActive = settings.shadowsEnabled && !isSoftwareGl && settings.shadowMapSize > 0;
    this.keyLight.castShadow = shadowsActive;
    if (shadowsActive && this.keyLight.shadow.mapSize.width !== settings.shadowMapSize) {
      this.keyLight.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
      if (this.keyLight.shadow.map) {
        this.keyLight.shadow.map.dispose();
        this.keyLight.shadow.map = null;
      }
      this.keyLight.shadow.needsUpdate = true;
    }

    // Scale active local accent lights cleanly against maxDynamicLights budget
    const staticBudget = Math.max(1, Math.min(this.accentLights.length, settings.maxDynamicLights - 1));
    for (let i = 0; i < this.accentLights.length; i++) {
      this.accentLights[i].visible = i < staticBudget;
    }
  }

  public getActiveColliders(out: AABB2D[]): AABB2D[] {
    out.length = 0;
    for (let i = 0; i < this.staticColliders.length; i++) {
      out.push(this.staticColliders[i]);
    }
    for (let i = 0; i < this.destructibles.length; i++) {
      const p = this.destructibles[i];
      if (!p.destroyed) {
        out.push(p.aabb);
      }
    }
    return out;
  }

  public getDestroyedCount(): number {
    let count = 0;
    for (let i = 0; i < this.destructibles.length; i++) {
      if (this.destructibles[i].destroyed) count++;
    }
    return count;
  }

  public getActiveLightCount(): number {
    let count = 3; // hemi + key + rim
    for (let i = 0; i < this.accentLights.length; i++) {
      if (this.accentLights[i].visible) count++;
    }
    return count;
  }

  public getActiveParticleCount(): number {
    return this.activeRainCount + this.activeRippleCount + MAX_STEAM + MAX_EMBERS;
  }

  public resetDestructibles(): void {
    for (let i = 0; i < this.destructibles.length; i++) {
      const p = this.destructibles[i];
      p.hp = p.maxHp;
      p.destroyed = false;
      p.hitFlashTimer = 0;
      p.mesh.visible = true;
      p.mesh.position.copy(p.initialPosition);
      p.mesh.rotation.y = p.initialRotationY;
      p.mesh.scale.set(1, 1, 1);
      for (const hm of p.hitMeshes) {
        const mat = hm.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = p.kind === 'energy_crate' ? 1.9 : 0.25;
      }
    }
  }

  public update(dt: number, elapsedTime: number, focusX: number, focusZ: number): void {
    this.oceanMat.uniforms.uTime.value = elapsedTime;

    // Subtle organic cooling pulse on Drop-Pod radiator fins & local amber glow
    const heatPulse = 2.6 + Math.sin(elapsedTime * 2.8) * 0.45 + Math.sin(elapsedTime * 7.3) * 0.15;
    this.dropPodGlowMat.emissiveIntensity = heatPulse;
    this.dropPodLight.intensity = 12 + Math.sin(elapsedTime * 3.5) * 2.5;

    // Update hit-flash decay on damaged destructible props
    for (let i = 0; i < this.destructibles.length; i++) {
      const p = this.destructibles[i];
      if (!p.destroyed && p.hitFlashTimer > 0) {
        p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
        const flashFactor = p.hitFlashTimer / 0.08;
        const baseScale = 1 + flashFactor * 0.06;
        p.mesh.scale.set(baseScale, baseScale, baseScale);
        for (const hm of p.hitMeshes) {
          const mat = hm.material as THREE.MeshStandardMaterial;
          const baseEm = p.kind === 'energy_crate' ? 1.9 : 0.2;
          mat.emissiveIntensity = baseEm + flashFactor * 5.0;
        }
      }
    }

    // 1. Update angled falling rain streaks around focus point
    const windX = 4.2;
    const windZ = 2.4;
    const boxSpan = 40;
    const halfSpan = boxSpan * 0.5;

    for (let i = 0; i < this.activeRainCount; i++) {
      const r = this.rainData[i];
      r.x += windX * dt;
      r.z += windZ * dt;
      r.y -= r.speed * dt;

      if (r.y < 0.1) {
        r.y = 18 + Math.random() * 4;
        r.x = focusX + (Math.random() - 0.5) * boxSpan;
        r.z = focusZ + (Math.random() - 0.5) * boxSpan;
      }
      // Keep rain wrapped tightly inside camera focus volume
      if (r.x - focusX > halfSpan) r.x -= boxSpan;
      else if (r.x - focusX < -halfSpan) r.x += boxSpan;
      if (r.z - focusZ > halfSpan) r.z -= boxSpan;
      else if (r.z - focusZ < -halfSpan) r.z += boxSpan;

      _dummy.position.set(r.x, r.y, r.z);
      _dummy.rotation.set(0.11, 0, -0.17);
      _dummy.scale.set(1, r.length, 1);
      _dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    // 2. Update expanding puddle ripple rings on the wet deck
    for (let i = 0; i < this.activeRippleCount; i++) {
      const rp = this.rippleData[i];
      rp.age += dt;
      if (rp.age >= rp.lifetime) {
        rp.age = 0;
        rp.x = Math.max(-22, Math.min(22, focusX + (Math.random() - 0.5) * 32));
        rp.z = Math.max(-22, Math.min(22, focusZ + (Math.random() - 0.5) * 32));
        rp.lifetime = 0.38 + Math.random() * 0.32;
      }
      const t = rp.age / rp.lifetime;
      const scale = (0.25 + t * rp.maxScale) * (1 - t * 0.18);
      _dummy.position.set(rp.x, 0.056, rp.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(scale, 1, scale);
      _dummy.updateMatrix();
      this.rippleMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.rippleMesh.instanceMatrix.needsUpdate = true;

    // 3. Update rising illuminated steam plumes
    for (let i = 0; i < MAX_STEAM; i++) {
      const s = this.steamData[i];
      s.age += dt;
      if (s.age >= s.lifetime) {
        s.age = 0;
        s.x = s.originX + (Math.random() - 0.5) * 1.1;
        s.y = 0.25;
        s.z = s.originZ + (Math.random() - 0.5) * 1.1;
      } else {
        s.y += s.vy * dt;
        s.x += (0.55 + Math.sin(elapsedTime + i) * 0.25) * dt;
        s.z += 0.3 * dt;
      }
      const t = s.age / s.lifetime;
      const sprite = this.steamSprites[i];
      sprite.position.set(s.x, s.y, s.z);
      const sz = s.baseScale * (0.65 + t * 1.55);
      sprite.scale.set(sz, sz, 1);
      (sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.14;
    }

    // 4. Update rising Drop-Pod embers
    for (let i = 0; i < MAX_EMBERS; i++) {
      const e = this.emberData[i];
      e.age += dt;
      if (e.age >= e.lifetime) {
        e.age = 0;
        const a = Math.random() * Math.PI * 2;
        const rad = 0.5 + Math.random() * 1.5;
        e.x = e.originX + Math.cos(a) * rad;
        e.y = 0.4 + Math.random() * 0.8;
        e.z = e.originZ + Math.sin(a) * rad;
      } else {
        e.y += e.vy * dt;
        e.x += (Math.sin(elapsedTime * 3 + i) * 0.7 + 0.5) * dt;
        e.z += (Math.cos(elapsedTime * 2.5 + i) * 0.5 + 0.25) * dt;
      }
      const t = e.age / e.lifetime;
      const sc = e.baseScale * (1 - t * 0.8);
      _dummy.position.set(e.x, e.y, e.z);
      _dummy.rotation.set(0, elapsedTime * 2 + i, 0);
      _dummy.scale.set(sc, sc, sc);
      _dummy.updateMatrix();
      this.emberMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.emberMesh.instanceMatrix.needsUpdate = true;
  }

  public isPointInPuddle(x: number, z: number): boolean {
    for (let i = 0; i < this.explicitPuddles.length; i++) {
      const p = this.explicitPuddles[i];
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz <= p.radius * p.radius) {
        return true;
      }
    }
    return sampleDeckWetness(x, z) >= 0.48;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.group.parent?.remove(this.group);
  }
}
