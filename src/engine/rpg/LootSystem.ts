import * as THREE from 'three';
import type { EnemyDeathEvent } from '../../types/enemies';
import type { AABB2D } from '../../types/game';
import {
  RARITY_META,
  RARITY_ORDER,
  type EffectivePlayerStats,
  type InventoryGearItem,
  type LootDropKind,
  type LootFilterConfig,
  type LootLabelProjection,
  type PlayerRPGState,
  type Rarity,
  type RPGAudioHooks,
  type WeaponModInstance,
} from '../../types/rpg';
import { resolveCircleAABBs } from '../physics/CollisionMath';
import {
  generateRandomGearDrop,
  generateWeaponModInstance,
  rollRarity,
} from './ItemGenerator';
import { computeLevelDeltaScaling } from './RPGCalculator';

const MAX_CURRENCY_DROPS = 96;
const MAX_ITEM_DROPS = 24;
const MAX_LOOT_LIGHTS = 4;
const FLOOR_Y = 0.06;
const GRAVITY = -19.5;
const PICKUP_INTERACT_RADIUS = 4.2;
const LABEL_SHOW_RADIUS = 9.5;

const BEAM_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const BEAM_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vViewPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  void main() {
    // Soft vertical fade: intense near crate base, soaring smoothly upward
    float baseGlow = smoothstep(0.0, 0.05, vUv.y);
    float topFade = pow(1.0 - vUv.y, 1.25);

    // Fresnel cylindrical core focus (bright inner beam + soft outer aura)
    vec3 viewDir = normalize(vViewPos);
    float ndv = abs(dot(normalize(vNormal), viewDir));
    float core = pow(ndv, 1.15);
    float innerLaser = pow(ndv, 4.0) * 0.85;

    // Rising energy shimmer streaks
    float streak1 = sin(vUv.x * 18.8495 + uTime * 1.4) * 0.5 + 0.5;
    float rising = fract(vUv.y * 3.0 - uTime * 0.85);
    float shimmer = 0.78 + 0.22 * sin((vUv.y * 10.0 - uTime * 4.2) + streak1 * 2.0);
    float moteBand = smoothstep(0.84, 0.99, rising) * 0.5;

    float alpha = baseGlow * topFade * (core * (shimmer + moteBand) + innerLaser * 0.55) * min(uIntensity, 1.35);
    vec3 finalCol = mix(uColor, vec3(1.0, 0.96, 0.86), clamp(innerLaser * 0.45 + core * 0.16 * (1.0 - vUv.y * 0.65), 0.0, 0.55));
    gl_FragColor = vec4(finalCol * (0.85 * min(uIntensity, 1.35)), clamp(alpha, 0.0, 0.88));
  }
`;

const HALO_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HALO_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;

  void main() {
    vec2 c = vUv * 2.0 - 1.0;
    float r = length(c);
    float ang = atan(c.y, c.x);

    float outerRing = smoothstep(0.95, 0.86, r) * smoothstep(0.72, 0.82, r);
    float innerRing = smoothstep(0.54, 0.48, r) * smoothstep(0.38, 0.44, r);
    float ticks = smoothstep(0.35, 0.7, sin(ang * 8.0 + uTime * 1.8));
    float innerFill = smoothstep(0.42, 0.0, r) * 0.25;

    float pulse = 0.82 + 0.18 * sin(uTime * 3.8);
    float alpha = (outerRing * (0.55 + 0.45 * ticks) + innerRing * 0.65 + innerFill) * pulse * uIntensity;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(uColor * (1.1 + 0.35 * outerRing), clamp(alpha, 0.0, 0.92));
  }
`;

interface CurrencyDropSlot {
  active: boolean;
  id: number;
  kind: 'xp' | 'credits' | 'scrap' | 'rift_core';
  amount: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  grounded: boolean;
  magnetized: boolean;
  spinPhase: number;
  mesh: THREE.Mesh;
}

interface ItemDropSlot {
  active: boolean;
  id: number;
  kind: 'gear' | 'mod';
  rarity: Rarity;
  gearItem: InventoryGearItem | null;
  modItem: WeaponModInstance | null;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  grounded: boolean;
  group: THREE.Group;
  crateGroup: THREE.Group;
  modGroup: THREE.Group;
  trimMat: THREE.MeshStandardMaterial;
  beamMesh: THREE.Mesh;
  beamMat: THREE.ShaderMaterial;
  haloMesh: THREE.Mesh;
  haloMat: THREE.ShaderMaterial;
  moteGroup: THREE.Group;
  moteMat: THREE.MeshBasicMaterial;
  lightIdx: number;
}

export interface LootPickupCallbacks {
  onCollectXP: (amount: number, worldPos: THREE.Vector3) => void;
  onCollectCurrency: (
    kind: 'credits' | 'scrap' | 'rift_core',
    amount: number,
    worldPos: THREE.Vector3,
  ) => void;
  onCollectGear: (item: InventoryGearItem, autoScrapped: boolean) => void;
  onCollectMod: (mod: WeaponModInstance, autoScrapped: boolean) => void;
}

const _projVec = new THREE.Vector3();
const _pickupPos = new THREE.Vector3();

function rarityIndex(r: Rarity): number {
  return RARITY_ORDER.indexOf(r);
}

export class LootSystem {
  private readonly root = new THREE.Group();
  private readonly currencySlots: CurrencyDropSlot[] = [];
  private readonly itemSlots: ItemDropSlot[] = [];
  private readonly lootLights: THREE.PointLight[] = [];
  private readonly lootLightOwners: number[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private nextDropId = 1;
  private nearestItemSlotIdx = -1;
  private audioHooks: RPGAudioHooks;

  constructor(scene: THREE.Scene, audioHooks: RPGAudioHooks) {
    this.audioHooks = audioHooks;
    this.root.name = 'RPG_LootSystem';
    scene.add(this.root);

    // Shared geometries
    const xpGeo = new THREE.OctahedronGeometry(0.14, 0);
    xpGeo.scale(0.7, 1.45, 0.7);
    const creditGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.045, 6);
    const scrapGeo = new THREE.BoxGeometry(0.19, 0.14, 0.19);
    const coreGeo = new THREE.OctahedronGeometry(0.21, 0);
    const beamGeo = new THREE.CylinderGeometry(0.22, 0.34, 1.0, 14, 1, true);
    beamGeo.translate(0, 0.5, 0);
    const haloGeo = new THREE.PlaneGeometry(1.95, 1.95);
    haloGeo.rotateX(-Math.PI / 2);

    // Gear crate & mod capsule sub-geometries
    const crateBaseGeo = new THREE.BoxGeometry(0.56, 0.3, 0.42);
    const crateLidGeo = new THREE.BoxGeometry(0.6, 0.09, 0.46);
    const crateTrimGeo = new THREE.BoxGeometry(0.62, 0.045, 0.47);
    const modBodyGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.44, 10);
    const modCapGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.07, 10);
    const modRingGeo = new THREE.TorusGeometry(0.165, 0.024, 6, 14);
    const moteGeo = new THREE.BoxGeometry(0.055, 0.16, 0.055);

    this.geometries.push(
      xpGeo,
      creditGeo,
      scrapGeo,
      coreGeo,
      beamGeo,
      haloGeo,
      crateBaseGeo,
      crateLidGeo,
      crateTrimGeo,
      modBodyGeo,
      modCapGeo,
      modRingGeo,
      moteGeo,
    );

    // Shared materials for currency tokens
    const xpMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.85,
      roughness: 0.2,
      metalness: 0.5,
    });
    const creditMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xff8c1a,
      emissiveIntensity: 1.45,
      roughness: 0.25,
      metalness: 0.85,
    });
    const scrapMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      emissive: 0x94a3b8,
      emissiveIntensity: 0.45,
      roughness: 0.48,
      metalness: 0.82,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0xff9d00,
      emissiveIntensity: 2.1,
      roughness: 0.18,
      metalness: 0.7,
    });
    const crateHullMat = new THREE.MeshStandardMaterial({
      color: 0x1a2230,
      roughness: 0.42,
      metalness: 0.82,
    });
    const crateLidMat = new THREE.MeshStandardMaterial({
      color: 0x263143,
      roughness: 0.36,
      metalness: 0.86,
    });

    this.materials.push(xpMat, creditMat, scrapMat, coreMat, crateHullMat, crateLidMat);

    // Pre-allocate currency pool (rotate geometry/mat on spawn by swapping refs cleanly)
    for (let i = 0; i < MAX_CURRENCY_DROPS; i++) {
      const mesh = new THREE.Mesh(xpGeo, xpMat);
      mesh.visible = false;
      mesh.castShadow = false;
      this.root.add(mesh);
      this.currencySlots.push({
        active: false,
        id: 0,
        kind: 'xp',
        amount: 0,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        grounded: false,
        magnetized: false,
        spinPhase: Math.random() * Math.PI * 2,
        mesh,
      });
    }

    // Store geometry/mat map on instance via helper closure
    this.currencyVisuals = {
      xp: { geo: xpGeo, mat: xpMat },
      credits: { geo: creditGeo, mat: creditMat },
      scrap: { geo: scrapGeo, mat: scrapMat },
      rift_core: { geo: coreGeo, mat: coreMat },
    };

    // Pre-allocate pooled puddle-reflecting PointLights for Epic/Legendary beams
    for (let i = 0; i < MAX_LOOT_LIGHTS; i++) {
      const light = new THREE.PointLight(0xff9d00, 0, 8.5, 1.8);
      light.visible = false;
      this.root.add(light);
      this.lootLights.push(light);
      this.lootLightOwners.push(-1);
    }

    // Pre-allocate Gear & Mod Drop Pool with custom GLSL Light Beams & Ground Halo
    for (let i = 0; i < MAX_ITEM_DROPS; i++) {
      const group = new THREE.Group();
      group.visible = false;

      const trimMat = new THREE.MeshStandardMaterial({
        color: 0x94a3b8,
        emissive: 0x94a3b8,
        emissiveIntensity: 2.1,
        roughness: 0.2,
        metalness: 0.6,
      });
      this.materials.push(trimMat);

      // Gear Crate Mesh Assembly
      const crateGroup = new THREE.Group();
      const baseMesh = new THREE.Mesh(crateBaseGeo, crateHullMat);
      baseMesh.position.y = 0.15;
      baseMesh.castShadow = true;
      const lidMesh = new THREE.Mesh(crateLidGeo, crateLidMat);
      lidMesh.position.y = 0.33;
      const trimMesh = new THREE.Mesh(crateTrimGeo, trimMat);
      trimMesh.position.y = 0.25;
      crateGroup.add(baseMesh, lidMesh, trimMesh);
      group.add(crateGroup);

      // Mod Capsule Mesh Assembly
      const modGroup = new THREE.Group();
      const modBody = new THREE.Mesh(modBodyGeo, crateHullMat);
      modBody.position.y = 0.28;
      const capTop = new THREE.Mesh(modCapGeo, crateLidMat);
      capTop.position.y = 0.51;
      const capBot = new THREE.Mesh(modCapGeo, crateLidMat);
      capBot.position.y = 0.05;
      const ringA = new THREE.Mesh(modRingGeo, trimMat);
      ringA.rotation.x = Math.PI / 2;
      ringA.position.y = 0.22;
      const ringB = new THREE.Mesh(modRingGeo, trimMat);
      ringB.rotation.x = Math.PI / 2;
      ringB.position.y = 0.36;
      modGroup.add(modBody, capTop, capBot, ringA, ringB);
      modGroup.visible = false;
      group.add(modGroup);

      // GLSL Vertical Rarity Light Beam
      const beamMat = new THREE.ShaderMaterial({
        vertexShader: BEAM_VERTEX_SHADER,
        fragmentShader: BEAM_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: new THREE.Color(0x94a3b8) },
          uTime: { value: 0 },
          uIntensity: { value: 0.8 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      this.materials.push(beamMat);
      const beamMesh = new THREE.Mesh(beamGeo, beamMat);
      beamMesh.position.y = 0.04;
      beamMesh.frustumCulled = false;
      beamMesh.renderOrder = 8;
      group.add(beamMesh);

      // GLSL Rotating Ground Halo Ring
      const haloMat = new THREE.ShaderMaterial({
        vertexShader: HALO_VERTEX_SHADER,
        fragmentShader: HALO_FRAGMENT_SHADER,
        uniforms: {
          uColor: { value: new THREE.Color(0xff9d00) },
          uTime: { value: 0 },
          uIntensity: { value: 0.9 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      this.materials.push(haloMat);
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.position.y = 0.04;
      group.add(haloMesh);

      // Rising Energy Motes for Rare/Epic/Legendary
      const moteGroup = new THREE.Group();
      const moteMat = new THREE.MeshBasicMaterial({
        color: 0xff9d00,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.materials.push(moteMat);
      for (let m = 0; m < 6; m++) {
        const mote = new THREE.Mesh(moteGeo, moteMat);
        const angle = (m / 6) * Math.PI * 2;
        mote.position.set(Math.cos(angle) * 0.34, 0.4 + m * 0.48, Math.sin(angle) * 0.34);
        moteGroup.add(mote);
      }
      group.add(moteGroup);

      this.root.add(group);
      this.itemSlots.push({
        active: false,
        id: 0,
        kind: 'gear',
        rarity: 'common',
        gearItem: null,
        modItem: null,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        grounded: false,
        group,
        crateGroup,
        modGroup,
        trimMat,
        beamMesh,
        beamMat,
        haloMesh,
        haloMat,
        moteGroup,
        moteMat,
        lightIdx: -1,
      });
    }
  }

  private readonly currencyVisuals: Record<
    'xp' | 'credits' | 'scrap' | 'rift_core',
    { geo: THREE.BufferGeometry; mat: THREE.MeshStandardMaterial }
  >;

  public setAudioHooks(hooks: RPGAudioHooks): void {
    this.audioHooks = hooks;
  }

  public getActiveDropCount(): number {
    let count = 0;
    for (let i = 0; i < this.currencySlots.length; i++) {
      if (this.currencySlots[i].active) count += 1;
    }
    for (let i = 0; i < this.itemSlots.length; i++) {
      if (this.itemSlots[i].active) count += 1;
    }
    return count;
  }

  /** Subscribes to Phase 3 `EnemyDeathEvent` and bursts physical drops. */
  public spawnFromEnemyDeath(
    evt: EnemyDeathEvent,
    rpg: PlayerRPGState,
    stats: EffectivePlayerStats,
    difficultyXpMult: number,
  ): void {
    const pos = evt.position;
    const scaling = computeLevelDeltaScaling(rpg.level, evt.level);
    const totalXp = Math.max(
      12,
      Math.round(evt.xpReward * scaling.xpBonusMult * difficultyXpMult),
    );

    // 1. XP Shards (split into 2-4 glowing crystals)
    const shardCount = evt.isElite ? 4 : 2;
    const xpPerShard = Math.max(4, Math.round(totalXp / shardCount));
    for (let i = 0; i < shardCount; i++) {
      this.spawnCurrencyDrop('xp', xpPerShard, pos.x, pos.z);
    }

    // 2. Credits
    const creditsTotal = Math.max(
      8,
      Math.round(evt.creditReward * stats.currencyGainMult),
    );
    this.spawnCurrencyDrop('credits', creditsTotal, pos.x, pos.z);

    // 3. Scrap Alloy (65% standard, 100% elite)
    if (evt.isElite || Math.random() < 0.65) {
      const scrapAmt = Math.max(
        1,
        Math.round((evt.isElite ? 5 : 2) * stats.currencyGainMult),
      );
      this.spawnCurrencyDrop('scrap', scrapAmt, pos.x, pos.z);
    }

    // 4. Rift Core (Elites 45% or Apex Brute high chance)
    if (
      (evt.isElite && Math.random() < 0.45) ||
      (evt.archetypeId === 'APEX_BRUTE' && Math.random() < 0.65)
    ) {
      this.spawnCurrencyDrop('rift_core', 1, pos.x, pos.z);
    }

    // 5. Gear Crate or Mod Capsule drop roll
    const gearChance = evt.isElite
      ? 0.85
      : evt.archetypeId === 'APEX_BRUTE'
        ? 0.72
        : 0.24 + Math.min(0.18, stats.rarityLuckBonus * 0.14);

    if (Math.random() < gearChance) {
      const minRarity: Rarity = evt.isElite ? 'uncommon' : 'common';
      const rolled = rollRarity(stats.rarityLuckBonus, minRarity);
      const dropLevel = Math.max(1, Math.min(50, Math.round((evt.level + rpg.level) * 0.5)));

      if (Math.random() < 0.3) {
        const mod = generateWeaponModInstance(dropLevel, rolled);
        this.spawnModDrop(mod, pos.x, pos.z);
      } else {
        const item = generateRandomGearDrop(dropLevel, rolled);
        this.spawnGearDrop(item, pos.x, pos.z);
      }
    }
  }

  public spawnCurrencyDrop(
    kind: 'xp' | 'credits' | 'scrap' | 'rift_core',
    amount: number,
    x: number,
    z: number,
  ): void {
    // Find free slot, or overflow-merge into nearest active drop of same kind
    let slot = this.currencySlots.find((s) => !s.active);
    if (!slot) {
      let best: CurrencyDropSlot | null = null;
      let bestDistSq = Infinity;
      for (let i = 0; i < this.currencySlots.length; i++) {
        const cand = this.currencySlots[i];
        if (cand.active && cand.kind === kind) {
          const dSq = (cand.x - x) * (cand.x - x) + (cand.z - z) * (cand.z - z);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = cand;
          }
        }
      }
      if (best) {
        best.amount += amount;
        return;
      }
      slot = this.currencySlots[0];
    }

    const vis = this.currencyVisuals[kind];
    slot.mesh.geometry = vis.geo;
    slot.mesh.material = vis.mat;
    slot.mesh.visible = true;

    const angle = Math.random() * Math.PI * 2;
    const speed = 2.1 + Math.random() * 2.6;
    slot.active = true;
    slot.id = this.nextDropId++;
    slot.kind = kind;
    slot.amount = amount;
    slot.x = x;
    slot.y = 0.65;
    slot.z = z;
    slot.vx = Math.cos(angle) * speed;
    slot.vy = 4.6 + Math.random() * 2.6;
    slot.vz = Math.sin(angle) * speed;
    slot.age = 0;
    slot.grounded = false;
    slot.magnetized = false;
    slot.mesh.position.set(x, slot.y, z);
  }

  public spawnGearDrop(item: InventoryGearItem, x: number, z: number, gentle = false): void {
    const slotIdx = this.allocateItemSlot();
    const slot = this.itemSlots[slotIdx];
    this.configureItemSlot(slot, slotIdx, 'gear', item.rarity, item, null, x, z, gentle);
    this.audioHooks.onLootDrop(item.rarity, 'gear');
  }

  public spawnModDrop(mod: WeaponModInstance, x: number, z: number, gentle = false): void {
    const slotIdx = this.allocateItemSlot();
    const slot = this.itemSlots[slotIdx];
    this.configureItemSlot(slot, slotIdx, 'mod', mod.rarity, null, mod, x, z, gentle);
    this.audioHooks.onLootDrop(mod.rarity, 'mod');
  }

  private allocateItemSlot(): number {
    for (let i = 0; i < this.itemSlots.length; i++) {
      if (!this.itemSlots[i].active) return i;
    }
    // Evict oldest lowest-rarity slot
    let evictIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < this.itemSlots.length; i++) {
      const s = this.itemSlots[i];
      const score = rarityIndex(s.rarity) * 1000 - s.age;
      if (score < bestScore) {
        bestScore = score;
        evictIdx = i;
      }
    }
    this.releaseItemSlotLight(this.itemSlots[evictIdx]);
    return evictIdx;
  }

  private configureItemSlot(
    slot: ItemDropSlot,
    slotIdx: number,
    kind: 'gear' | 'mod',
    rarity: Rarity,
    gearItem: InventoryGearItem | null,
    modItem: WeaponModInstance | null,
    x: number,
    z: number,
    gentle = false,
  ): void {
    const meta = RARITY_META[rarity];
    const angle = Math.random() * Math.PI * 2;
    const speed = gentle ? 0.35 : 2.1 + Math.random() * 1.6;

    slot.active = true;
    slot.id = this.nextDropId++;
    slot.kind = kind;
    slot.rarity = rarity;
    slot.gearItem = gearItem;
    slot.modItem = modItem;
    slot.x = x;
    slot.y = gentle ? 0.32 : 0.75;
    slot.z = z;
    slot.vx = Math.cos(angle) * speed;
    slot.vy = gentle ? 2.4 : 4.8 + Math.random() * 1.5;
    slot.vz = Math.sin(angle) * speed;
    slot.age = 0;
    slot.grounded = false;

    slot.crateGroup.visible = kind === 'gear';
    slot.modGroup.visible = kind === 'mod';

    slot.trimMat.color.setHex(meta.num);
    slot.trimMat.emissive.setHex(meta.num);
    slot.trimMat.emissiveIntensity = 1.6 + rarityIndex(rarity) * 0.4;

    slot.beamMat.uniforms.uColor.value.setHex(meta.num);
    slot.beamMat.uniforms.uIntensity.value = meta.beamIntensity;
    slot.beamMesh.scale.set(meta.beamRadius / 0.2, meta.beamHeight, meta.beamRadius / 0.2);

    const showHalo = rarity === 'rare' || rarity === 'epic' || rarity === 'legendary';
    slot.haloMesh.visible = showHalo;
    slot.haloMat.uniforms.uColor.value.setHex(meta.num);
    slot.haloMat.uniforms.uIntensity.value =
      rarity === 'legendary' ? 1.25 : rarity === 'epic' ? 0.95 : 0.65;
    const haloScale = rarity === 'legendary' ? 1.35 : rarity === 'epic' ? 1.12 : 0.88;
    slot.haloMesh.scale.set(haloScale, 1, haloScale);

    slot.moteGroup.visible = rarity === 'epic' || rarity === 'legendary';
    slot.moteMat.color.setHex(meta.num);

    slot.group.position.set(x, slot.y, z);
    slot.group.visible = true;

    // Assign a puddle-reflecting PointLight for Rare+/Epic/Legendary drops
    this.releaseItemSlotLight(slot);
    if (rarity === 'legendary' || rarity === 'epic' || rarity === 'rare') {
      const lightIdx = this.acquireLootLight(slotIdx, rarity);
      if (lightIdx >= 0) {
        slot.lightIdx = lightIdx;
        const light = this.lootLights[lightIdx];
        light.color.setHex(meta.num);
        light.intensity = rarity === 'legendary' ? 6.8 : rarity === 'epic' ? 4.4 : 2.6;
        light.distance = rarity === 'legendary' ? 10.5 : 7.5;
        light.position.set(x, 1.35, z);
        light.visible = true;
      }
    }
  }

  private acquireLootLight(slotIdx: number, rarity: Rarity): number {
    for (let i = 0; i < MAX_LOOT_LIGHTS; i++) {
      if (this.lootLightOwners[i] === -1) {
        this.lootLightOwners[i] = slotIdx;
        return i;
      }
    }
    // Preempt a lower-rarity light owner if needed
    const myRank = rarityIndex(rarity);
    for (let i = 0; i < MAX_LOOT_LIGHTS; i++) {
      const ownerIdx = this.lootLightOwners[i];
      if (ownerIdx >= 0 && this.itemSlots[ownerIdx].active) {
        if (rarityIndex(this.itemSlots[ownerIdx].rarity) < myRank) {
          this.itemSlots[ownerIdx].lightIdx = -1;
          this.lootLightOwners[i] = slotIdx;
          return i;
        }
      }
    }
    return -1;
  }

  private releaseItemSlotLight(slot: ItemDropSlot): void {
    if (slot.lightIdx >= 0) {
      this.lootLights[slot.lightIdx].visible = false;
      this.lootLightOwners[slot.lightIdx] = -1;
      slot.lightIdx = -1;
    }
  }

  /** Used by E6 Singularity Mesh double-implosion to tug loose loot closer! */
  public pullDropsToward(
    cx: number,
    cz: number,
    radius: number,
    strength: number,
    dt: number,
  ): void {
    const rSq = radius * radius;
    for (let i = 0; i < this.currencySlots.length; i++) {
      const s = this.currencySlots[i];
      if (!s.active) continue;
      const dx = cx - s.x;
      const dz = cz - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 0.04 && dSq < rSq) {
        const inv = 1 / Math.sqrt(dSq);
        s.x += dx * inv * strength * dt;
        s.z += dz * inv * strength * dt;
        s.mesh.position.set(s.x, s.y, s.z);
      }
    }
    for (let i = 0; i < this.itemSlots.length; i++) {
      const s = this.itemSlots[i];
      if (!s.active) continue;
      const dx = cx - s.x;
      const dz = cz - s.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 0.25 && dSq < rSq) {
        const inv = 1 / Math.sqrt(dSq);
        s.x += dx * inv * (strength * 0.55) * dt;
        s.z += dz * inv * (strength * 0.55) * dt;
        s.group.position.set(s.x, s.y, s.z);
        if (s.lightIdx >= 0) {
          this.lootLights[s.lightIdx].position.set(s.x, 1.35, s.z);
        }
      }
    }
  }

  /** Triggered by `[E]` key — picks up the nearest Gear Crate or Mod Capsule in range. */
  public tryPickupNearestItem(
    lootFilter: LootFilterConfig,
    callbacks: LootPickupCallbacks,
    playerPos?: THREE.Vector3,
  ): boolean {
    let idx = this.nearestItemSlotIdx;
    if ((idx < 0 || !this.itemSlots[idx]?.active) && playerPos) {
      let bestDistSq = PICKUP_INTERACT_RADIUS * PICKUP_INTERACT_RADIUS;
      idx = -1;
      for (let i = 0; i < this.itemSlots.length; i++) {
        const s = this.itemSlots[i];
        if (!s.active) continue;
        const dx = playerPos.x - s.x;
        const dz = playerPos.z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          idx = i;
        }
      }
    }
    if (idx < 0) return false;
    const slot = this.itemSlots[idx];
    if (!slot || !slot.active) return false;
    this.consumeItemSlot(slot, lootFilter, callbacks);
    this.nearestItemSlotIdx = -1;
    return true;
  }

  private shouldAutoScrap(rarity: Rarity, filter: LootFilterConfig): boolean {
    if (filter.autoScrapBelowRarity === 'none') return false;
    return rarityIndex(rarity) < rarityIndex(filter.autoScrapBelowRarity);
  }

  private shouldAutoPickup(rarity: Rarity, filter: LootFilterConfig): boolean {
    if (filter.autoPickupMinRarity === 'none') return false;
    return rarityIndex(rarity) >= rarityIndex(filter.autoPickupMinRarity);
  }

  private consumeItemSlot(
    slot: ItemDropSlot,
    lootFilter: LootFilterConfig,
    callbacks: LootPickupCallbacks,
  ): void {
    const autoScrapped = this.shouldAutoScrap(slot.rarity, lootFilter);
    this.audioHooks.onLootPickup(slot.rarity, slot.kind);
    if (slot.kind === 'gear' && slot.gearItem) {
      callbacks.onCollectGear(slot.gearItem, autoScrapped);
    } else if (slot.kind === 'mod' && slot.modItem) {
      callbacks.onCollectMod(slot.modItem, autoScrapped);
    }
    slot.active = false;
    slot.gearItem = null;
    slot.modItem = null;
    slot.group.visible = false;
    this.releaseItemSlotLight(slot);
  }

  public update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
    magnetRadius: number,
    colliders: readonly AABB2D[],
    lootFilter: LootFilterConfig,
    callbacks: LootPickupCallbacks,
  ): void {
    const magnetSq = magnetRadius * magnetRadius;

    // 1. Update physical currencies & XP shards
    for (let i = 0; i < this.currencySlots.length; i++) {
      const s = this.currencySlots[i];
      if (!s.active) continue;
      s.age += dt;

      const dx = playerPos.x - s.x;
      const dz = playerPos.z - s.z;
      const distSq = dx * dx + dz * dz;

      if (s.age > 0.22 && distSq < magnetSq) {
        s.magnetized = true;
      }

      if (s.magnetized) {
        const dist = Math.max(0.001, Math.sqrt(distSq));
        const pullSpeed = 13.5 + Math.min(18, (magnetRadius - dist) * 3.8);
        s.x += (dx / dist) * pullSpeed * dt;
        s.z += (dz / dist) * pullSpeed * dt;
        s.y += (playerPos.y + 0.95 - s.y) * Math.min(1, dt * 11);

        if (dist < 0.72) {
          _pickupPos.set(s.x, s.y, s.z);
          this.audioHooks.onLootPickup(
            s.kind === 'rift_core' ? 'epic' : 'common',
            s.kind,
          );
          if (s.kind === 'xp') {
            callbacks.onCollectXP(s.amount, _pickupPos);
          } else {
            callbacks.onCollectCurrency(s.kind, s.amount, _pickupPos);
          }
          s.active = false;
          s.mesh.visible = false;
          continue;
        }
      } else if (!s.grounded) {
        s.vy += GRAVITY * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        const resolved = resolveCircleAABBs(
          { x: s.x, z: s.z },
          0.22,
          colliders,
          26,
        );
        s.x = resolved.x;
        s.z = resolved.z;

        if (s.y <= FLOOR_Y + 0.16) {
          s.y = FLOOR_Y + 0.16;
          if (Math.abs(s.vy) > 1.8) {
            s.vy = -s.vy * 0.42;
            s.vx *= 0.62;
            s.vz *= 0.62;
          } else {
            s.vy = 0;
            s.vx = 0;
            s.vz = 0;
            s.grounded = true;
          }
        }
      }

      const hover = s.grounded ? Math.sin(elapsedTime * 3.6 + s.spinPhase) * 0.065 : 0;
      s.mesh.position.set(s.x, s.y + hover, s.z);
      s.mesh.rotation.y = elapsedTime * 2.4 + s.spinPhase;
      if (s.kind === 'credits') {
        s.mesh.rotation.x = Math.PI * 0.38;
      } else {
        s.mesh.rotation.x = 0;
      }
    }

    // 2. Update Gear Crates & Mod Capsules
    let bestIdx = -1;
    let bestDistSq = PICKUP_INTERACT_RADIUS * PICKUP_INTERACT_RADIUS;

    for (let i = 0; i < this.itemSlots.length; i++) {
      const s = this.itemSlots[i];
      if (!s.active) continue;
      s.age += dt;

      if (!s.grounded) {
        s.vy += GRAVITY * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        const resolved = resolveCircleAABBs(
          { x: s.x, z: s.z },
          0.35,
          colliders,
          26,
        );
        s.x = resolved.x;
        s.z = resolved.z;

        if (s.y <= FLOOR_Y) {
          s.y = FLOOR_Y;
          if (Math.abs(s.vy) > 1.9) {
            s.vy = -s.vy * 0.34;
            s.vx *= 0.55;
            s.vz *= 0.55;
          } else {
            s.vy = 0;
            s.vx = 0;
            s.vz = 0;
            s.grounded = true;
          }
        }
      }

      s.group.position.set(s.x, s.y, s.z);
      s.beamMat.uniforms.uTime.value = elapsedTime;
      if (s.haloMesh.visible) {
        s.haloMat.uniforms.uTime.value = elapsedTime;
      }
      if (s.kind === 'mod') {
        s.modGroup.rotation.y = elapsedTime * 1.4;
        s.modGroup.position.y = Math.sin(elapsedTime * 2.8 + s.id) * 0.05;
      } else {
        s.crateGroup.rotation.y = Math.sin(elapsedTime * 0.6 + s.id) * 0.14;
      }
      if (s.moteGroup.visible) {
        s.moteGroup.rotation.y = elapsedTime * 1.1;
        for (let m = 0; m < s.moteGroup.children.length; m++) {
          const child = s.moteGroup.children[m];
          const phase = (elapsedTime * 0.85 + m * 0.17) % 1;
          child.position.y = 0.25 + phase * (s.rarity === 'legendary' ? 4.4 : 3.0);
        }
      }
      if (s.lightIdx >= 0) {
        const pulse = 0.88 + 0.12 * Math.sin(elapsedTime * 4.5 + s.id);
        const baseI =
          s.rarity === 'legendary' ? 6.8 : s.rarity === 'epic' ? 4.4 : 2.6;
        this.lootLights[s.lightIdx].intensity = baseI * pulse;
        this.lootLights[s.lightIdx].position.set(s.x, s.y + 1.35, s.z);
      }

      // Proximity check for Auto-Pickup or `[E]` interaction
      const dx = playerPos.x - s.x;
      const dz = playerPos.z - s.z;
      const distSq = dx * dx + dz * dz;

      if (s.grounded && s.age > 0.45 && distSq < 2.2 * 2.2) {
        if (
          this.shouldAutoPickup(s.rarity, lootFilter) ||
          this.shouldAutoScrap(s.rarity, lootFilter)
        ) {
          this.consumeItemSlot(s, lootFilter, callbacks);
          continue;
        }
      }

      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIdx = i;
      }
    }

    this.nearestItemSlotIdx = bestIdx;
  }

  /** Projects screen-space pickup cards for nearby Gear Crates & Mod Capsules. */
  public collectLootLabelProjections(
    camera: THREE.Camera,
    viewportWidth: number,
    viewportHeight: number,
    playerPos: THREE.Vector3,
    rpg: PlayerRPGState,
    out: LootLabelProjection[],
  ): void {
    out.length = 0;
    const maxDistSq = LABEL_SHOW_RADIUS * LABEL_SHOW_RADIUS;

    // Ensure nearestItemSlotIdx is valid even on the very first frame after spawn
    if (this.nearestItemSlotIdx < 0 || !this.itemSlots[this.nearestItemSlotIdx]?.active) {
      let bestIdx = -1;
      let bestDistSq = PICKUP_INTERACT_RADIUS * PICKUP_INTERACT_RADIUS;
      for (let i = 0; i < this.itemSlots.length; i++) {
        const s = this.itemSlots[i];
        if (!s.active) continue;
        const dx = playerPos.x - s.x;
        const dz = playerPos.z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      this.nearestItemSlotIdx = bestIdx;
    }

    for (let i = 0; i < this.itemSlots.length; i++) {
      const s = this.itemSlots[i];
      if (!s.active) continue;
      const dx = playerPos.x - s.x;
      const dz = playerPos.z - s.z;
      if (dx * dx + dz * dz > maxDistSq && s.rarity !== 'legendary') continue;

      _projVec.set(s.x, s.y + 1.35, s.z);
      _projVec.project(camera);
      if (_projVec.z > 1) continue;

      const screenX = (_projVec.x * 0.5 + 0.5) * viewportWidth;
      const screenY = (-_projVec.y * 0.5 + 0.5) * viewportHeight;
      if (
        screenX < -80 ||
        screenX > viewportWidth + 80 ||
        screenY < -40 ||
        screenY > viewportHeight + 40
      ) {
        continue;
      }

      const meta = RARITY_META[s.rarity];
      let name = '';
      let subtitle = '';
      let powerDelta: number | null = null;

      if (s.kind === 'gear' && s.gearItem) {
        name = s.gearItem.name;
        if (s.gearItem.kind === 'weapon') {
          subtitle = `LVL ${s.gearItem.level} WEAPON · PR ${s.gearItem.powerRating}`;
          const equipped = rpg.equippedWeapons[s.gearItem.weaponId];
          powerDelta = s.gearItem.powerRating - equipped.powerRating;
        } else {
          subtitle = `LVL ${s.gearItem.level} ${s.gearItem.slot.replace('_', ' ').toUpperCase()} · PR ${s.gearItem.powerRating}`;
          const equipped = rpg.equippedExo[s.gearItem.slot];
          powerDelta = s.gearItem.powerRating - equipped.powerRating;
        }
      } else if (s.kind === 'mod' && s.modItem) {
        name = s.modItem.name;
        subtitle = `LVL ${s.modItem.level} ${s.modItem.category.toUpperCase()} MOD`;
      }

      out.push({
        id: s.id,
        x: screenX,
        y: screenY,
        name,
        subtitle,
        rarity: s.rarity,
        rarityHex: meta.hex,
        powerDelta,
        isNearest: i === this.nearestItemSlotIdx,
        kind: s.kind,
      });
    }
  }

  public clearAll(): void {
    for (let i = 0; i < this.currencySlots.length; i++) {
      this.currencySlots[i].active = false;
      this.currencySlots[i].mesh.visible = false;
    }
    for (let i = 0; i < this.itemSlots.length; i++) {
      const s = this.itemSlots[i];
      s.active = false;
      s.gearItem = null;
      s.modItem = null;
      s.group.visible = false;
      this.releaseItemSlotLight(s);
    }
    this.nearestItemSlotIdx = -1;
  }

  public dispose(): void {
    this.clearAll();
    this.root.parent?.remove(this.root);
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
