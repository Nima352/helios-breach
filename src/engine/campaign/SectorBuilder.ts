import * as THREE from 'three';
import type { BiomeId, MissionId } from '../../types/campaign';
import type { AABB2D, GraphicsSettings } from '../../types/game';
import type { MaterialLibrary } from '../materials/ProceduralPBR';
import type { BiomeMaterialSuite, BiomePBRRegistry } from '../materials/BiomePBRRegistry';
import { RainDeckSector } from '../world/RainDeckSector';
import { BIOME_PROFILES } from './MissionRegistry';

interface ZoneCircle {
  x: number;
  z: number;
  radius: number;
}

interface RotatingBeacon {
  pivot: THREE.Group;
  light: THREE.PointLight;
  speed: number;
  phase: number;
}

interface WeatherMote {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  age: number;
  lifetime: number;
}

interface OrbitingShard {
  mesh: THREE.Mesh;
  radius: number;
  angle: number;
  speed: number;
  yBase: number;
  yAmp: number;
}

const _dummy = new THREE.Object3D();

/**
 * Custom GLSL Swirling Singularity Event Horizon shader for Mission 9 (The Singularity Chamber).
 */
function createSingularityCoreShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec2 vUv;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);

        float swirl = sin(vUv.x * 24.0 + uTime * 2.8 + sin(vUv.y * 14.0 - uTime * 1.9));
        float band = smoothstep(-0.2, 0.85, swirl);

        vec3 voidCore = vec3(0.015, 0.008, 0.03);
        vec3 violetRim = vec3(0.68, 0.25, 0.98);
        vec3 solarGold = vec3(1.0, 0.62, 0.08);

        vec3 rimCol = mix(violetRim, solarGold, band * 0.65);
        vec3 col = mix(voidCore, rimCol * 2.2, fresnel);
        col += solarGold * smoothstep(0.75, 1.0, fresnel) * 0.9;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createAccretionDiskShader(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        float a = atan(p.y, p.x);
        float ring = smoothstep(0.36, 0.50, r) * (1.0 - smoothstep(0.82, 1.0, r));
        float spiral = 0.55 + 0.45 * sin(a * 6.0 - r * 16.0 + uTime * 3.2);
        float spiral2 = 0.55 + 0.45 * cos(a * 3.0 + r * 10.0 - uTime * 2.1);
        vec3 gold = vec3(1.0, 0.62, 0.12);
        vec3 violet = vec3(0.66, 0.30, 0.98);
        vec3 col = mix(violet, gold, spiral) * (0.65 + spiral2 * 0.8);
        float alpha = ring * (0.45 + 0.55 * spiral) * 0.88;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Unified Sector Controller that wraps RainDeckSector (M1 / Skirmish / Range)
 * and builds parametric zero-leak 3D sectors for Missions 2–9 across all 7 biomes.
 * Exposes the exact RainDeckSector surface so Phases 1-4 subsystems work seamlessly!
 */
export class SectorController {
  public readonly arenaHalfExtent = 23.0;

  private activeBiome: BiomeId = 'orbital_rain';
  private activeMissionId: MissionId | null = null;
  private rainDeck: RainDeckSector | null = null;

  // Parametric sector container & strictly tracked disposables (zero leaks on switch!)
  private customGroup: THREE.Group | null = null;
  private customColliders: AABB2D[] = [];
  private customDisposables: Array<{ dispose: () => void }> = [];
  private customGeometriesCount = 0;

  // Biome-specific gameplay zones
  private puddles: ZoneCircle[] = [];
  private cryoZones: ZoneCircle[] = [];
  private acidZones: ZoneCircle[] = [];

  // Lighting & dynamic visuals inside custom sector
  private customKeyLight: THREE.DirectionalLight | null = null;
  private customAccentLights: THREE.PointLight[] = [];
  private rotatingBeacons: RotatingBeacon[] = [];
  private weatherMesh: THREE.InstancedMesh | null = null;
  private weatherData: WeatherMote[] = [];
  private activeWeatherCount = 0;
  private singularityCoreMat: THREE.ShaderMaterial | null = null;
  private accretionDiskMat: THREE.ShaderMaterial | null = null;
  private orbitingShards: OrbitingShard[] = [];
  private chasmMat: THREE.MeshStandardMaterial | null = null;

  private lastSettings: GraphicsSettings | null = null;
  private lastIsSoftwareGl = false;

  constructor(
    private readonly scene: THREE.Scene,
    private readonly baseMats: MaterialLibrary,
    private readonly biomePBR: BiomePBRRegistry,
  ) {
    // Default boot into Phase 1 Rain Deck 01!
    this.loadRainDeckDefault();
  }

  public getActiveBiome(): BiomeId {
    return this.activeBiome;
  }

  public getActiveMissionId(): MissionId | null {
    return this.activeMissionId;
  }

  public getGeometryCount(): number {
    if (this.rainDeck) {
      return 34; // Stable baseline RainDeckSector unique BufferGeometry count
    }
    return this.customGeometriesCount;
  }

  /** Switches cleanly back to original Phase 1 RainDeckSector (Skirmish, Calibration Range, or M01). */
  public loadRainDeckDefault(missionId: MissionId | null = null): void {
    const alreadyRainDeck = this.rainDeck !== null && this.customGroup === null;
    this.activeBiome = 'orbital_rain';
    this.activeMissionId = missionId;

    if (alreadyRainDeck) {
      this.applySceneAtmosphere('orbital_rain');
      return;
    }

    this.disposeCurrentSector();
    this.rainDeck = new RainDeckSector(this.scene, this.baseMats);
    this.applySceneAtmosphere('orbital_rain');
    if (this.lastSettings) {
      this.rainDeck.applyGraphicsSettings(this.lastSettings, this.lastIsSoftwareGl);
    }
  }

  /** Disposes current sector cleanly and builds the parametric 3D sector for Mission 1..9. */
  public loadMissionSector(missionId: MissionId, biomeId: BiomeId): void {
    if (missionId === 1) {
      this.loadRainDeckDefault(1);
      return;
    }

    this.disposeCurrentSector();
    this.activeMissionId = missionId;
    this.activeBiome = biomeId;

    const suite = this.biomePBR.getBiomeMaterials(biomeId);
    const profile = BIOME_PROFILES[biomeId];

    this.customGroup = new THREE.Group();
    this.scene.add(this.customGroup);
    this.applySceneAtmosphere(biomeId);

    // 1. Lighting Rig tuned per biome
    const hemi = new THREE.HemisphereLight(
      profile.hemiSkyHex,
      profile.hemiGroundHex,
      profile.hemiIntensity,
    );
    hemi.position.set(0, 32, 0);
    this.customGroup.add(hemi);

    const key = new THREE.DirectionalLight(profile.keyLightHex, profile.keyLightIntensity);
    key.position.set(-20, 26, -18);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 4;
    key.shadow.camera.far = 75;
    const d = 26;
    key.shadow.camera.left = -d;
    key.shadow.camera.right = d;
    key.shadow.camera.top = d;
    key.shadow.camera.bottom = -d;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.025;
    this.customGroup.add(key);
    this.customKeyLight = key;

    const rim = new THREE.DirectionalLight(profile.rimLightHex, profile.rimLightIntensity);
    rim.position.set(22, 16, 20);
    this.customGroup.add(rim);

    // 2. Build Base Deck & Perimeter Framing + Mission-Specific Landmarks
    if (missionId === 5) {
      this.buildReactorCoreSector(suite);
    } else if (missionId === 9) {
      this.buildSingularityChamberSector(suite);
    } else {
      this.buildStandardDeckBase(suite);
      if (missionId === 2) this.buildMonorailLandmarks(suite);
      else if (missionId === 3) this.buildCryoVaultLandmarks(suite);
      else if (missionId === 4) this.buildHydroponicsLandmarks(suite);
      else if (missionId === 6) this.buildArchiveCathedralLandmarks(suite);
      else if (missionId === 7) this.buildDarkQuarantineLandmarks(suite);
      else if (missionId === 8) this.buildObsidianDescentLandmarks(suite);
    }

    // 3. Build Perimeter Railings / Bulkheads & Instanced Biome Weather
    this.buildPerimeterFrame(suite, missionId === 7);
    this.buildBiomeWeather(profile.weatherKind, profile.accentHex);

    if (this.lastSettings) {
      this.applyGraphicsSettings(this.lastSettings, this.lastIsSoftwareGl);
    }
  }

  private applySceneAtmosphere(biomeId: BiomeId): void {
    const p = BIOME_PROFILES[biomeId];
    this.scene.background = new THREE.Color(p.backgroundHex);
    this.scene.fog = new THREE.FogExp2(p.fogHex, p.fogDensity);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.customDisposables.push(g);
    this.customGeometriesCount++;
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.customDisposables.push(m);
    return m;
  }

  private addCollider(id: string, cx: number, cz: number, w: number, d: number, height: number): void {
    this.customColliders.push({
      id,
      minX: cx - w * 0.5,
      maxX: cx + w * 0.5,
      minZ: cz - d * 0.5,
      maxZ: cz + d * 0.5,
      height,
    });
  }

  private addAccentLight(color: number, intensity: number, distance: number, x: number, y: number, z: number): THREE.PointLight {
    const pt = new THREE.PointLight(color, intensity, distance, 1.65);
    pt.position.set(x, y, z);
    this.customGroup!.add(pt);
    this.customAccentLights.push(pt);
    return pt;
  }

  private buildStandardDeckBase(suite: BiomeMaterialSuite): void {
    const g = this.customGroup!;
    const deckGeo = this.trackGeo(new THREE.BoxGeometry(48, 2.4, 48));
    const deck = new THREE.Mesh(deckGeo, suite.floor);
    deck.position.set(0, -1.2, 0);
    deck.receiveShadow = true;
    g.add(deck);

    const skirt = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(49.2, 0.85, 49.2)),
      suite.trim,
    );
    skirt.position.set(0, -0.45, 0);
    g.add(skirt);

    // Recessed cross walkways
    const walkNS = this.trackGeo(new THREE.BoxGeometry(4.2, 0.04, 44));
    const walkEW = this.trackGeo(new THREE.BoxGeometry(44, 0.04, 4.2));
    const mNS = new THREE.Mesh(walkNS, suite.walkway);
    mNS.position.set(0, 0.02, 0);
    mNS.receiveShadow = true;
    const mEW = new THREE.Mesh(walkEW, suite.walkway);
    mEW.position.set(0, 0.022, 0);
    mEW.receiveShadow = true;
    g.add(mNS, mEW);
  }

  /** M2: Neon Monorail Terminal — Elevated rail beam + Armored Monorail Car + Rain Puddles */
  private buildMonorailLandmarks(suite: BiomeMaterialSuite): void {
    const g = this.customGroup!;

    // Elevated Northern Monorail Viaduct
    const railBeam = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(48, 1.1, 2.2)),
      suite.trim,
    );
    railBeam.position.set(0, 4.4, -19.8);
    railBeam.castShadow = true;
    g.add(railBeam);

    const railStrip = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(46, 0.16, 0.18)),
      suite.emissivePrimary,
    );
    railStrip.position.set(0, 4.4, -18.65);
    g.add(railStrip);

    // Parked Armored Monorail Transit Car along the viaduct
    const carBody = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(17.5, 3.2, 3.6)),
      suite.accentProp,
    );
    carBody.position.set(-4.5, 6.5, -19.8);
    carBody.castShadow = true;
    g.add(carBody);

    const carWindow = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(14.0, 0.75, 3.7)),
      suite.emissiveSecondary,
    );
    carWindow.position.set(-4.5, 6.8, -19.8);
    g.add(carWindow);

    // Viaduct Support Piers
    const pierGeo = this.trackGeo(new THREE.BoxGeometry(2.6, 5.2, 2.6));
    for (const px of [-16.5, 0, 16.5]) {
      const pier = new THREE.Mesh(pierGeo, suite.wall);
      pier.position.set(px, 2.6, -19.8);
      pier.castShadow = true;
      pier.receiveShadow = true;
      g.add(pier);
      this.addCollider(`mono_pier_${px}`, px, -19.8, 2.8, 2.8, 5.2);
    }

    // Transit Ticket Kiosks / Platform Shelters
    const kioskGeo = this.trackGeo(new THREE.BoxGeometry(2.4, 2.8, 5.4));
    for (const [kx, kz] of [[-17.8, 4.5], [17.8, -4.5]] as Array<[number, number]>) {
      const k = new THREE.Mesh(kioskGeo, suite.wall);
      k.position.set(kx, 1.4, kz);
      k.castShadow = true;
      k.receiveShadow = true;
      g.add(k);
      this.addCollider(`kiosk_${kx}`, kx, kz, 2.6, 5.6, 2.8);
    }

    // Glossy rain puddles (Arc-SMG synergy active!)
    this.puddles = [
      { x: -6.5, z: -3.0, radius: 3.4 },
      { x: 7.2, z: 3.5, radius: 3.6 },
      { x: -3.0, z: 10.2, radius: 3.2 },
    ];
    this.buildVisualZones(this.puddles, 0x0b1a2c, 0x38bdf8, 0.65);

    this.addAccentLight(0x00d4ff, 28, 26, -12, 6.8, -14);
    this.addAccentLight(0xff8c24, 30, 26, 12, 6.8, 12);
  }

  /** M3: Cryo-Logistics Vault — Tall Frosted Cryo Silos + Slick Low-Friction Cryo Frost Lanes */
  private buildCryoVaultLandmarks(suite: BiomeMaterialSuite): void {
    const g = this.customGroup!;

    // 4 Towering Cryo-Logistics Storage Silos at corners
    const siloGeo = this.trackGeo(new THREE.CylinderGeometry(2.1, 2.25, 8.6, 12));
    const bandGeo = this.trackGeo(new THREE.CylinderGeometry(2.3, 2.3, 0.35, 12));
    const gaugeGeo = this.trackGeo(new THREE.BoxGeometry(0.4, 5.4, 0.4));

    const siloPos: Array<[number, number]> = [
      [-17.5, -16.5],
      [17.5, -16.5],
      [-17.5, 16.5],
      [17.5, 16.5],
    ];
    for (let i = 0; i < siloPos.length; i++) {
      const [sx, sz] = siloPos[i];
      const silo = new THREE.Mesh(siloGeo, suite.accentProp);
      silo.position.set(sx, 4.3, sz);
      silo.castShadow = true;
      silo.receiveShadow = true;
      g.add(silo);

      const ring = new THREE.Mesh(bandGeo, suite.emissivePrimary);
      ring.position.set(sx, 6.2, sz);
      g.add(ring);

      const gauge = new THREE.Mesh(gaugeGeo, suite.emissivePrimary);
      gauge.position.set(sx * 0.88, 3.6, sz * 0.88);
      g.add(gauge);

      this.addCollider(`cryo_silo_${i}`, sx, sz, 4.4, 4.4, 8.6);
    }

    // Overhead Cryo Coolant Manifold Pipes
    const pipeGeo = this.trackGeo(new THREE.CylinderGeometry(0.45, 0.45, 36, 8));
    pipeGeo.rotateZ(Math.PI / 2);
    for (const pz of [-16.5, 16.5]) {
      const pipe = new THREE.Mesh(pipeGeo, suite.trim);
      pipe.position.set(0, 7.6, pz);
      g.add(pipe);
    }

    // Slick Low-Friction Cryo-Frost Ice Patches (real traction gameplay!)
    this.cryoZones = [
      { x: -7.5, z: -2.0, radius: 4.2 },
      { x: 7.5, z: 2.0, radius: 4.2 },
      { x: 0, z: -11.5, radius: 3.8 },
    ];
    this.buildVisualZones(this.cryoZones, 0x7dd3fc, 0x67e8f9, 0.45);

    this.addAccentLight(0x38e8ff, 34, 28, -14, 7.0, -12);
    this.addAccentLight(0x67e8f9, 32, 28, 14, 7.0, 12);
    this.addAccentLight(0xcbeeff, 24, 22, 0, 7.5, 0);
  }

  /** M4: Infested Hydroponics — Glass-Ribbed Biodome Planters + Glowing Acid Pools */
  private buildHydroponicsLandmarks(suite: BiomeMaterialSuite): void {
    const g = this.customGroup!;

    // 4 Glass-Ribbed Biodome Planter Bays along outer flanks
    const planterBaseGeo = this.trackGeo(new THREE.BoxGeometry(6.8, 1.3, 3.0));
    const ribGeo = this.trackGeo(new THREE.TorusGeometry(1.5, 0.14, 6, 12, Math.PI));
    const stalkGeo = this.trackGeo(new THREE.CylinderGeometry(0.22, 0.36, 2.6, 7));

    const planters: Array<[number, number]> = [
      [-16.5, -9.5],
      [16.5, -9.5],
      [-16.5, 9.5],
      [16.5, 9.5],
    ];
    for (let i = 0; i < planters.length; i++) {
      const [px, pz] = planters[i];
      const base = new THREE.Mesh(planterBaseGeo, suite.wall);
      base.position.set(px, 0.65, pz);
      base.castShadow = true;
      base.receiveShadow = true;
      g.add(base);

      for (const rx of [-2.2, 0, 2.2]) {
        const rib = new THREE.Mesh(ribGeo, suite.trim);
        rib.position.set(px + rx, 1.3, pz);
        rib.rotation.y = Math.PI / 2;
        g.add(rib);
      }

      const stalk = new THREE.Mesh(stalkGeo, suite.emissivePrimary);
      stalk.position.set(px, 2.2, pz);
      g.add(stalk);

      this.addCollider(`planter_${i}`, px, pz, 7.0, 3.2, 3.0);
    }

    // Pulsing Rift-Acid floor hazard pockets
    this.acidZones = [
      { x: -6.8, z: -4.2, radius: 2.9 },
      { x: 6.8, z: 4.2, radius: 2.9 },
      { x: 0, z: 11.2, radius: 2.8 },
    ];
    this.buildVisualZones(this.acidZones, 0x365314, 0x84cc16, 0.62);

    this.addAccentLight(0x84cc16, 32, 26, -12, 6.2, -9);
    this.addAccentLight(0x10b981, 28, 26, 12, 6.2, 9);
  }

  /** M5: Geothermal Reactor Spine — Recessed Molten Chasm + Steel Cross-Bridges + Heat Towers */
  private buildReactorCoreSector(suite: BiomeMaterialSuite): void {
    const g = this.customGroup!;

    // Recessed Molten Geothermal Chasm Floor at y = -5.5
    this.chasmMat = suite.chasmSurface ?? suite.emissivePrimary;
    const chasm = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(110, 110)),
      this.chasmMat,
    );
    chasm.rotation.x = -Math.PI / 2;
    chasm.position.y = -5.5;
    g.add(chasm);

    // Central Heavy Octagonal Reactor Deck (radius 13m)
    const centerDeck = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(12.6, 13.4, 2.2, 8)),
      suite.floor,
    );
    centerDeck.position.set(0, -1.1, 0);
    centerDeck.receiveShadow = true;
    g.add(centerDeck);

    // Glowing Thermal Containment Ring embedded around center
    const coreRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(4.4, 4.85, 32)),
      suite.emissivePrimary,
    );
    coreRing.rotation.x = -Math.PI / 2;
    coreRing.position.y = 0.04;
    g.add(coreRing);

    // Outer Catwalk Ring Framing the Chasm (walkable 48m perimeter deck + 4 steel bridges)
    const bridgeNS = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(10.5, 1.8, 48)),
      suite.floor,
    );
    bridgeNS.position.set(0, -0.9, 0);
    bridgeNS.receiveShadow = true;
    const bridgeEW = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(48, 1.8, 10.5)),
      suite.floor,
    );
    bridgeEW.position.set(0, -0.9, 0);
    bridgeEW.receiveShadow = true;
    g.add(bridgeNS, bridgeEW);

    // Four Corner Deck Pads connected by steel grating spans
    const cornerGeo = this.trackGeo(new THREE.BoxGeometry(14.5, 1.8, 14.5));
    const towerGeo = this.trackGeo(new THREE.CylinderGeometry(1.7, 2.1, 9.5, 8));
    for (const [cx, cz] of [[-17, -17], [17, -17], [-17, 17], [17, 17]] as Array<[number, number]>) {
      const pad = new THREE.Mesh(cornerGeo, suite.floor);
      pad.position.set(cx, -0.9, cz);
      pad.receiveShadow = true;
      g.add(pad);

      // Geothermal Heat-Exchanger Tower
      const tower = new THREE.Mesh(towerGeo, suite.wall);
      tower.position.set(cx * 1.06, 4.75, cz * 1.06);
      tower.castShadow = true;
      g.add(tower);

      const glowCap = new THREE.Mesh(
        this.trackGeo(new THREE.CylinderGeometry(1.9, 1.9, 0.55, 8)),
        suite.emissivePrimary,
      );
      glowCap.position.set(cx * 1.06, 7.6, cz * 1.06);
      g.add(glowCap);

      this.addCollider(`reactor_tower_${cx}_${cz}`, cx * 1.06, cz * 1.06, 4.2, 4.2, 9.5);
    }

    // Recessed chasm grates so player/enemies never visually float over open lava gaps
    const grateGeo = this.trackGeo(new THREE.BoxGeometry(11.5, 0.2, 11.5));
    const grateMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x261c1a,
        map: this.baseMats.gratingDeck.map,
        roughness: 0.5,
        metalness: 0.85,
        transparent: true,
        opacity: 0.72,
      }),
    );
    for (const [gx, gz] of [[-11.5, -11.5], [11.5, -11.5], [-11.5, 11.5], [11.5, 11.5]] as Array<[number, number]>) {
      const grate = new THREE.Mesh(grateGeo, grateMat);
      grate.position.set(gx, -0.12, gz);
      grate.receiveShadow = true;
      g.add(grate);
    }

    // Warm geothermal uplighting from molten chasm
    this.addAccentLight(0xff5a00, 48, 32, 0, -1.8, 0);
    this.addAccentLight(0xff7b00, 32, 26, -15, 6.5, -15);
    this.addAccentLight(0xff3b00, 32, 26, 15, 6.5, 15);
  }

  /** M6: Neural Archive Cathedral — Towering Obsidian Server Monoliths + Data LED Strips */
  private buildArchiveCathedralLandmarks(suite: BiomeMaterialSuite): void {
    const g = this.customGroup!;

    const monoGeo = this.trackGeo(new THREE.BoxGeometry(2.8, 10.5, 3.8));
    const ledGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 9.2, 0.18));
    const archGeo = this.trackGeo(new THREE.BoxGeometry(28, 0.9, 1.2));

    const monoCoords: Array<[number, number]> = [
      [-15.5, -13.5], [15.5, -13.5],
      [-15.5, -3.5], [15.5, -3.5],
      [-15.5, 6.5], [15.5, 6.5],
    ];
    for (let i = 0; i < monoCoords.length; i++) {
      const [mx, mz] = monoCoords[i];
      const mono = new THREE.Mesh(monoGeo, suite.wall);
      mono.position.set(mx, 5.25, mz);
      mono.castShadow = true;
      mono.receiveShadow = true;
      g.add(mono);

      const strip = new THREE.Mesh(
        ledGeo,
        i % 2 === 0 ? suite.emissivePrimary : suite.emissiveSecondary,
      );
      strip.position.set(mx + (mx < 0 ? 1.46 : -1.46), 5.0, mz);
      g.add(strip);

      this.addCollider(`archive_mono_${i}`, mx, mz, 3.0, 4.0, 10.5);
    }

    // Overhead Gold-Trimmed Cathedral Server Gantries
    for (const az of [-13.5, 6.5]) {
      const arch = new THREE.Mesh(archGeo, suite.trim);
      arch.position.set(0, 10.2, az);
      g.add(arch);
    }

    this.addAccentLight(0x00d4ff, 34, 28, -10, 7.0, -8);
    this.addAccentLight(0xff9d00, 34, 28, 10, 7.0, 6);
  }

  /** M7: Dark Quarantine Sector — Pitch-Black Horror Bulkheads + Rotating Crimson Emergency Beacons */
  private buildDarkQuarantineLandmarks(suite: BiomeMaterialSuite): void {
    const g = this.customGroup!;

    // Claustrophobic Armored Quarantine Bulkhead Partitions
    const bulkSpecs: Array<[number, number, number, number]> = [
      [-12.5, -10.5, 6.5, 1.6],
      [12.5, -10.5, 6.5, 1.6],
      [-13.0, 10.5, 1.6, 6.5],
      [13.0, 10.5, 1.6, 6.5],
      [0, -17.5, 12.0, 1.8],
    ];
    for (let i = 0; i < bulkSpecs.length; i++) {
      const [bx, bz, bw, bd] = bulkSpecs[i];
      const wall = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(bw, 4.6, bd)),
        suite.wall,
      );
      wall.position.set(bx, 2.3, bz);
      wall.castShadow = true;
      wall.receiveShadow = true;
      g.add(wall);
      this.addCollider(`quarantine_wall_${i}`, bx, bz, bw + 0.2, bd + 0.2, 4.6);
    }

    // 3 Rotating Crimson Emergency Beacons sweeping the pitch-black quarantine deck
    const poleGeo = this.trackGeo(new THREE.CylinderGeometry(0.18, 0.26, 4.2, 8));
    const headGeo = this.trackGeo(new THREE.BoxGeometry(0.7, 0.35, 0.35));
    const beaconCoords: Array<[number, number, number]> = [
      [-15.5, -15.5, 2.6],
      [15.5, -4.0, -3.1],
      [-4.0, 15.5, 2.2],
    ];
    for (let i = 0; i < beaconCoords.length; i++) {
      const [rx, rz, spd] = beaconCoords[i];
      const pole = new THREE.Mesh(poleGeo, suite.trim);
      pole.position.set(rx, 2.1, rz);
      g.add(pole);

      const pivot = new THREE.Group();
      pivot.position.set(rx, 4.35, rz);
      const lens = new THREE.Mesh(headGeo, suite.emissivePrimary);
      pivot.add(lens);
      g.add(pivot);

      const light = new THREE.PointLight(0xff1e3c, 22, 18, 1.8);
      light.position.set(rx, 4.4, rz);
      g.add(light);
      this.customAccentLights.push(light);
      this.rotatingBeacons.push({ pivot, light, speed: spd, phase: i * 2.1 });
    }
  }

  /** M8: Obsidian Descent — Tiered Brutalist Abyss Platform + 4 Gilded Obelisk Pylons */
  private buildObsidianDescentLandmarks(suite: BiomeMaterialSuite): void {
    const g = this.customGroup!;

    const obeliskGeo = this.trackGeo(new THREE.CylinderGeometry(0.85, 1.65, 11.2, 4));
    const ringGeo = this.trackGeo(new THREE.TorusGeometry(2.1, 0.14, 6, 16));

    for (const [ox, oz] of [[-16.5, -15.5], [16.5, -15.5], [-16.5, 15.5], [16.5, 15.5]] as Array<[number, number]>) {
      const ob = new THREE.Mesh(obeliskGeo, suite.wall);
      ob.position.set(ox, 5.6, oz);
      ob.rotation.y = Math.PI / 4;
      ob.castShadow = true;
      g.add(ob);

      const halo = new THREE.Mesh(ringGeo, suite.emissiveSecondary);
      halo.position.set(ox, 8.8, oz);
      halo.rotation.x = Math.PI / 2;
      g.add(halo);

      this.addCollider(`obelisk_${ox}_${oz}`, ox, oz, 3.2, 3.2, 11.2);
    }

    // Central abyssal ceremonial gold inlay strip leading north toward M9 Singularity Gate
    const inlay = new THREE.Mesh(
      this.trackGeo(new THREE.BoxGeometry(2.4, 0.05, 36)),
      suite.trim,
    );
    inlay.position.set(0, 0.03, 0);
    g.add(inlay);

    this.addAccentLight(0xff9d00, 36, 30, 0, 7.5, -14);
    this.addAccentLight(0x00d4ff, 30, 28, 0, 7.5, 14);
  }

  /** M9: The Singularity Chamber — Octagonal Obsidian Sanctum + Custom GLSL Swirling Singularity Rift! */
  private buildSingularityChamberSector(suite: BiomeMaterialSuite): void {
    const g = this.customGroup!;

    // Octagonal Gold-Trimmed Obsidian Floor Slab
    const chamberFloor = new THREE.Mesh(
      this.trackGeo(new THREE.CylinderGeometry(24.8, 26.2, 2.6, 8)),
      suite.floor,
    );
    chamberFloor.rotation.y = Math.PI / 8;
    chamberFloor.position.set(0, -1.3, 0);
    chamberFloor.receiveShadow = true;
    g.add(chamberFloor);

    // Gilded Outer Trim Ring
    const trimRing = new THREE.Mesh(
      this.trackGeo(new THREE.TorusGeometry(22.4, 0.32, 8, 8)),
      suite.trim,
    );
    trimRing.rotation.x = Math.PI / 2;
    trimRing.rotation.z = Math.PI / 8;
    trimRing.position.y = 0.14;
    g.add(trimRing);

    // Inner Event Horizon Floor Glyph Ring
    const glyphRing = new THREE.Mesh(
      this.trackGeo(new THREE.RingGeometry(8.8, 9.25, 32)),
      suite.emissivePrimary,
    );
    glyphRing.rotation.x = -Math.PI / 2;
    glyphRing.position.y = 0.04;
    g.add(glyphRing);

    // 6 Tall Gilded Obsidian Containment Pylons framing the Rift
    const pylonGeo = this.trackGeo(new THREE.BoxGeometry(2.0, 11.5, 2.0));
    const crystalGeo = this.trackGeo(new THREE.OctahedronGeometry(0.65, 0));
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const px = Math.cos(ang) * 18.8;
      const pz = Math.sin(ang) * 18.8;
      const pylon = new THREE.Mesh(pylonGeo, suite.wall);
      pylon.position.set(px, 5.75, pz);
      pylon.rotation.y = -ang;
      pylon.castShadow = true;
      g.add(pylon);

      const tip = new THREE.Mesh(
        crystalGeo,
        i % 2 === 0 ? suite.emissivePrimary : suite.emissiveSecondary,
      );
      tip.position.set(px, 12.4, pz);
      g.add(tip);

      this.addCollider(`sing_pylon_${i}`, px, pz, 2.3, 2.3, 11.5);
    }

    // === CUSTOM GLSL SWIRLING SINGULARITY RIFT SPHERE + ACCRETION RING ===
    this.singularityCoreMat = this.trackMat(createSingularityCoreShader());
    this.accretionDiskMat = this.trackMat(createAccretionDiskShader());

    const riftCenter = new THREE.Vector3(0, 6.2, -16.8);
    const riftSphere = new THREE.Mesh(
      this.trackGeo(new THREE.SphereGeometry(3.4, 32, 24)),
      this.singularityCoreMat,
    );
    riftSphere.position.copy(riftCenter);
    g.add(riftSphere);

    const disk = new THREE.Mesh(
      this.trackGeo(new THREE.PlaneGeometry(13.5, 13.5)),
      this.accretionDiskMat,
    );
    disk.position.copy(riftCenter);
    disk.rotation.x = -Math.PI * 0.36;
    disk.rotation.z = 0.25;
    g.add(disk);

    // Orbiting Basalt Debris Shards around the Event Horizon
    const shardGeo = this.trackGeo(new THREE.DodecahedronGeometry(0.55, 0));
    for (let i = 0; i < 12; i++) {
      const shard = new THREE.Mesh(shardGeo, i % 3 === 0 ? suite.trim : suite.wall);
      const radius = 5.2 + (i % 4) * 1.15;
      const angle = (i / 12) * Math.PI * 2;
      shard.scale.set(0.7 + (i % 3) * 0.35, 0.5 + (i % 2) * 0.5, 0.8);
      g.add(shard);
      this.orbitingShards.push({
        mesh: shard,
        radius,
        angle,
        speed: 0.45 + (i % 3) * 0.22,
        yBase: riftCenter.y + ((i % 3) - 1) * 1.4,
        yAmp: 0.45 + (i % 2) * 0.35,
      });
    }

    this.addAccentLight(0xff9d00, 48, 34, 0, 7.5, -13);
    this.addAccentLight(0xa855f7, 42, 32, -11, 6.5, 6);
    this.addAccentLight(0xa855f7, 42, 32, 11, 6.5, 6);
  }

  private buildVisualZones(
    zones: ZoneCircle[],
    baseColor: number,
    rimColor: number,
    opacity: number,
  ): void {
    const g = this.customGroup!;
    const fillMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: new THREE.Color(rimColor),
        emissiveIntensity: 0.38,
        transparent: true,
        opacity,
        roughness: 0.08,
        metalness: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: rimColor,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    for (const z of zones) {
      const disc = new THREE.Mesh(this.trackGeo(new THREE.CircleGeometry(z.radius, 24)), fillMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(z.x, 0.052, z.z);
      g.add(disc);

      const rim = new THREE.Mesh(
        this.trackGeo(new THREE.RingGeometry(z.radius - 0.14, z.radius, 24)),
        ringMat,
      );
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(z.x, 0.058, z.z);
      g.add(rim);
    }
  }

  private buildPerimeterFrame(suite: BiomeMaterialSuite, highBulkhead: boolean): void {
    const g = this.customGroup!;
    const half = 23.6;
    const h = highBulkhead ? 2.6 : 1.05;
    const railLong = this.trackGeo(new THREE.BoxGeometry(47.2, h, 0.22));
    const stripLong = this.trackGeo(new THREE.BoxGeometry(45.0, 0.12, 0.26));

    for (let side = 0; side < 4; side++) {
      const grp = new THREE.Group();
      if (side === 0) grp.position.set(0, 0, -half);
      else if (side === 1) grp.position.set(0, 0, half);
      else if (side === 2) {
        grp.position.set(-half, 0, 0);
        grp.rotation.y = Math.PI / 2;
      } else {
        grp.position.set(half, 0, 0);
        grp.rotation.y = Math.PI / 2;
      }

      const bar = new THREE.Mesh(railLong, highBulkhead ? suite.wall : suite.trim);
      bar.position.y = h * 0.5;
      grp.add(bar);

      const led = new THREE.Mesh(stripLong, suite.emissivePrimary);
      led.position.y = highBulkhead ? 1.8 : 0.92;
      grp.add(led);

      g.add(grp);
    }
  }

  private buildBiomeWeather(
    kind: (typeof BIOME_PROFILES)[BiomeId]['weatherKind'],
    accentHex: string,
  ): void {
    const g = this.customGroup!;
    const maxCount = kind === 'rain' ? 1200 : 260;
    const isRain = kind === 'rain';
    const geo = this.trackGeo(
      isRain
        ? new THREE.BoxGeometry(0.02, 0.95, 0.02)
        : new THREE.BoxGeometry(0.11, 0.11, 0.11),
    );
    const mat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(accentHex),
        transparent: true,
        opacity: isRain ? 0.34 : kind === 'blackout_dust' ? 0.22 : 0.65,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    const mesh = new THREE.InstancedMesh(geo, mat, maxCount);
    mesh.frustumCulled = false;
    g.add(mesh);
    this.weatherMesh = mesh;
    this.activeWeatherCount = maxCount;
    this.weatherData = [];

    for (let i = 0; i < maxCount; i++) {
      const rise = kind === 'embers' || kind === 'spores' || kind === 'rift_shards';
      this.weatherData.push({
        x: (Math.random() - 0.5) * 42,
        y: Math.random() * 14,
        z: (Math.random() - 0.5) * 42,
        vx: isRain ? 3.8 : (Math.random() - 0.5) * 1.4,
        vy: isRain ? -(20 + Math.random() * 10) : rise ? 0.9 + Math.random() * 1.6 : -(0.4 + Math.random() * 0.8),
        vz: isRain ? 2.2 : (Math.random() - 0.5) * 1.4,
        scale: isRain ? 0.65 + Math.random() * 0.5 : 0.6 + Math.random() * 1.3,
        age: Math.random() * 4,
        lifetime: 2.5 + Math.random() * 3.0,
      });
    }
  }

  // ── SURFACE & BIOME GAMEPLAY QUERIES ──────────────────────────────

  public isPositionWet(x: number, z: number): boolean {
    if (this.rainDeck) return this.rainDeck.isPositionWet(x, z);
    for (let i = 0; i < this.puddles.length; i++) {
      const p = this.puddles[i];
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz <= p.radius * p.radius) return true;
    }
    return false;
  }

  public isPointInPuddle(x: number, z: number): boolean {
    if (this.rainDeck) return this.rainDeck.isPointInPuddle(x, z);
    return this.isPositionWet(x, z);
  }

  public isPointCryo(x: number, z: number): boolean {
    for (let i = 0; i < this.cryoZones.length; i++) {
      const c = this.cryoZones[i];
      const dx = x - c.x;
      const dz = z - c.z;
      if (dx * dx + dz * dz <= c.radius * c.radius) return true;
    }
    return false;
  }

  public isPointInAcidHazard(x: number, z: number): boolean {
    for (let i = 0; i < this.acidZones.length; i++) {
      const a = this.acidZones[i];
      const dx = x - a.x;
      const dz = z - a.z;
      if (dx * dx + dz * dz <= a.radius * a.radius) return true;
    }
    return false;
  }

  public getActiveColliders(out: AABB2D[]): AABB2D[] {
    if (this.rainDeck) return this.rainDeck.getActiveColliders(out);
    out.length = 0;
    for (let i = 0; i < this.customColliders.length; i++) {
      out.push(this.customColliders[i]);
    }
    return out;
  }

  public applyGraphicsSettings(settings: GraphicsSettings, isSoftwareGl: boolean): void {
    this.lastSettings = { ...settings };
    this.lastIsSoftwareGl = isSoftwareGl;

    if (this.rainDeck) {
      this.rainDeck.applyGraphicsSettings(settings, isSoftwareGl);
      return;
    }

    if (this.customKeyLight) {
      const shadowsActive = settings.shadowsEnabled && !isSoftwareGl && settings.shadowMapSize > 0;
      this.customKeyLight.castShadow = shadowsActive;
      if (shadowsActive && this.customKeyLight.shadow.mapSize.width !== settings.shadowMapSize) {
        this.customKeyLight.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
        if (this.customKeyLight.shadow.map) {
          this.customKeyLight.shadow.map.dispose();
          this.customKeyLight.shadow.map = null;
        }
        this.customKeyLight.shadow.needsUpdate = true;
      }
    }

    const budget = Math.max(1, Math.min(this.customAccentLights.length, settings.maxDynamicLights - 1));
    for (let i = 0; i < this.customAccentLights.length; i++) {
      this.customAccentLights[i].visible = i < budget;
    }

    if (this.weatherMesh) {
      const scale = settings.preset === 'low' ? 0.35 : settings.preset === 'medium' ? 0.65 : 1.0;
      this.activeWeatherCount = Math.max(24, Math.floor(this.weatherData.length * scale));
      this.weatherMesh.count = this.activeWeatherCount;
    }
  }

  public getActiveLightCount(): number {
    if (this.rainDeck) return this.rainDeck.getActiveLightCount();
    let c = 3;
    for (let i = 0; i < this.customAccentLights.length; i++) {
      if (this.customAccentLights[i].visible) c++;
    }
    return c;
  }

  public getActiveParticleCount(): number {
    if (this.rainDeck) return this.rainDeck.getActiveParticleCount();
    return this.activeWeatherCount;
  }

  public update(dt: number, elapsedTime: number, focusX: number, focusZ: number): void {
    if (this.rainDeck) {
      this.rainDeck.update(dt, elapsedTime, focusX, focusZ);
      return;
    }

    // M5 Molten Chasm pulse
    if (this.chasmMat) {
      this.chasmMat.emissiveIntensity = 2.1 + Math.sin(elapsedTime * 2.2) * 0.35;
    }

    // M7 Dark Quarantine Rotating Crimson Emergency Beacons
    for (let i = 0; i < this.rotatingBeacons.length; i++) {
      const b = this.rotatingBeacons[i];
      b.pivot.rotation.y = elapsedTime * b.speed + b.phase;
      const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * Math.abs(b.speed) * 2.2 + b.phase);
      b.light.intensity = 6 + pulse * 26;
    }

    // M9 Singularity GLSL Shader + Orbiting Basalt Debris
    if (this.singularityCoreMat) {
      this.singularityCoreMat.uniforms.uTime.value = elapsedTime;
    }
    if (this.accretionDiskMat) {
      this.accretionDiskMat.uniforms.uTime.value = elapsedTime;
    }
    for (let i = 0; i < this.orbitingShards.length; i++) {
      const s = this.orbitingShards[i];
      const a = s.angle + elapsedTime * s.speed;
      s.mesh.position.set(
        Math.cos(a) * s.radius,
        s.yBase + Math.sin(elapsedTime * 1.4 + i) * s.yAmp,
        -16.8 + Math.sin(a) * s.radius * 0.68,
      );
      s.mesh.rotation.x = elapsedTime * 0.7 + i;
      s.mesh.rotation.y = elapsedTime * 1.1 + i;
    }

    // Instanced Biome Weather (Rain / Cryo Mist / Spores / Embers / Data Dust / Rift Shards)
    if (this.weatherMesh && this.activeWeatherCount > 0) {
      const isRain = this.activeBiome === 'orbital_rain';
      for (let i = 0; i < this.activeWeatherCount; i++) {
        const w = this.weatherData[i];
        w.x += w.vx * dt;
        w.y += w.vy * dt;
        w.z += w.vz * dt;
        if (w.y < 0.1) {
          w.y = 14 + Math.random() * 4;
          w.x = focusX + (Math.random() - 0.5) * 38;
          w.z = focusZ + (Math.random() - 0.5) * 38;
        } else if (w.y > 16) {
          w.y = 0.3 + Math.random() * 1.2;
          w.x = (Math.random() - 0.5) * 40;
          w.z = (Math.random() - 0.5) * 40;
        }
        _dummy.position.set(w.x, w.y, w.z);
        if (isRain) {
          _dummy.rotation.set(0.11, 0, -0.17);
          _dummy.scale.set(1, w.scale, 1);
        } else {
          _dummy.rotation.set(elapsedTime + i, elapsedTime * 0.8 + i, 0);
          _dummy.scale.setScalar(w.scale);
        }
        _dummy.updateMatrix();
        this.weatherMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.weatherMesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Strictly disposes every unique geometry, material, instanced mesh & light of the previous sector. */
  private disposeCurrentSector(): void {
    if (this.rainDeck) {
      this.rainDeck.dispose();
      this.rainDeck = null;
    }
    if (this.customGroup) {
      this.scene.remove(this.customGroup);
      this.customGroup = null;
    }
    if (this.customKeyLight?.shadow.map) {
      this.customKeyLight.shadow.map.dispose();
    }
    this.customKeyLight = null;
    this.customAccentLights.length = 0;
    this.rotatingBeacons.length = 0;
    this.orbitingShards.length = 0;
    this.weatherMesh = null;
    this.weatherData.length = 0;
    this.activeWeatherCount = 0;
    this.singularityCoreMat = null;
    this.accretionDiskMat = null;
    this.chasmMat = null;
    this.customColliders.length = 0;
    this.puddles.length = 0;
    this.cryoZones.length = 0;
    this.acidZones.length = 0;

    for (let i = 0; i < this.customDisposables.length; i++) {
      this.customDisposables[i].dispose();
    }
    this.customDisposables.length = 0;
    this.customGeometriesCount = 0;
  }

  public dispose(): void {
    this.disposeCurrentSector();
  }
}
