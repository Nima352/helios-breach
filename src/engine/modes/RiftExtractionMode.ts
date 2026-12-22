import * as THREE from 'three';
import type { BiomeId } from '../../types/campaign';
import type {
  ExtractionDecisionState,
  ExtractionRecords,
  ExtractionResultSnapshot,
  ExtractionStashState,
  RiftMutatorDef,
  RiftMutatorId,
} from '../../types/endgame';
import { RARITY_ORDER, type InventoryGearItem, type PlayerRPGState } from '../../types/rpg';

export const RIFT_MUTATOR_CATALOG: Record<RiftMutatorId, RiftMutatorDef> = {
  STORM_SURGE: {
    id: 'STORM_SURGE',
    label: 'STORM SURGE',
    shortDesc: '+35% Arc damage for Player & Voltaic hostiles',
    accentHex: '#00e5ff',
  },
  GLASS_CANNON: {
    id: 'GLASS_CANNON',
    label: 'GLASS CANNON',
    shortDesc: '+40% Player & Enemy damage — ultra-lethal',
    accentHex: '#ff2e4c',
  },
  ELITE_VANGUARD: {
    id: 'ELITE_VANGUARD',
    label: 'ELITE VANGUARD',
    shortDesc: '2x Elite spawns · +50% Rift Core chance',
    accentHex: '#ff9d00',
  },
  RAPID_FLUX: {
    id: 'RAPID_FLUX',
    label: 'RAPID FLUX',
    shortDesc: '-30% dash/grenade/turret CD · Enemies +20% speed',
    accentHex: '#a855f7',
  },
  CRYO_STORM: {
    id: 'CRYO_STORM',
    label: 'CRYO STORM',
    shortDesc: 'Cryo shatter deals +50% bonus damage',
    accentHex: '#38bdf8',
  },
  BOUNTY_HUNT: {
    id: 'BOUNTY_HUNT',
    label: 'BOUNTY HUNT',
    shortDesc: 'Apex Brute mini-boss joins every 3 waves',
    accentHex: '#ffd700',
  },
};

export const RIFT_MUTATOR_ORDER: RiftMutatorId[] = [
  'STORM_SURGE',
  'GLASS_CANNON',
  'ELITE_VANGUARD',
  'RAPID_FLUX',
  'CRYO_STORM',
  'BOUNTY_HUNT',
];

export const EXTRACTION_BIOME_ROTATION: BiomeId[] = [
  'orbital_rain',
  'cryo_vault',
  'bio_hydroponics',
  'reactor_core',
  'obsidian_archive',
];

export function computeRiskMultiplier(wave: number): number {
  if (wave >= 16) return 3.5;
  if (wave >= 11) return 2.25;
  if (wave >= 6) return 1.5;
  return 1.0;
}

export function getTargetMutatorCount(wave: number): number {
  if (wave >= 11) return 2;
  if (wave >= 6) return 1;
  return 0;
}

export function pickNextMutator(
  existing: RiftMutatorId[],
  rng: () => number = Math.random,
): RiftMutatorId {
  const pool = RIFT_MUTATOR_ORDER.filter((id) => !existing.includes(id));
  const list = pool.length > 0 ? pool : RIFT_MUTATOR_ORDER;
  return list[Math.floor(rng() * list.length)];
}

export function computeExtractionPayout(
  stash: ExtractionStashState,
  extracted: boolean,
  records: ExtractionRecords,
): ExtractionResultSnapshot {
  const mult = stash.riskMultiplier;
  if (extracted) {
    const bonusCr = Math.round(stash.wave * 120 * mult);
    const bonusScrap = Math.round(stash.wave * 8 * mult);
    const bonusCores = stash.wave >= 10 ? 2 : stash.wave >= 5 ? 1 : 0;
    return {
      extracted: true,
      waveReached: stash.wave,
      creditsAwarded: Math.round(stash.credits + bonusCr),
      scrapAwarded: Math.round(stash.scrap + bonusScrap),
      riftCoresAwarded: Math.round(stash.riftCores + bonusCores),
      xpAwarded: Math.round(stash.xp * (1 + mult * 0.15)),
      itemsAwardedCount: stash.items.length,
      keptBestItemName: stash.bestItemName,
      riskMultiplier: mult,
      newBestWave: stash.wave > records.bestWave,
    };
  }
  // Emergency teleport death penalty: salvage 50% currencies/XP + keep single highest-rarity item
  return {
    extracted: false,
    waveReached: stash.wave,
    creditsAwarded: Math.round(stash.credits * 0.5),
    scrapAwarded: Math.round(stash.scrap * 0.5),
    riftCoresAwarded: Math.floor(stash.riftCores * 0.5),
    xpAwarded: Math.round(stash.xp * 0.5),
    itemsAwardedCount: stash.bestItemName ? 1 : 0,
    keptBestItemName: stash.bestItemName,
    riskMultiplier: mult,
    newBestWave: stash.wave > records.bestWave,
  };
}

/**
 * MODE 2: RIFT EXTRACTION
 * Manages Unsecured Stash risk/reward loop, Rift Mutators, Biome Shift every 5 waves,
 * and the 3D Orbital Extraction Beacon holographic spire.
 */
export class RiftExtractionMode {
  private readonly scene: THREE.Scene;
  private beaconGroup = new THREE.Group();
  private beaconBeamMat: THREE.MeshBasicMaterial | null = null;
  private beaconRingMesh: THREE.Mesh | null = null;
  private beaconPos = new THREE.Vector3(0, 0, -2.5);

  private stash: ExtractionStashState = {
    active: false,
    startBiome: 'biome_shift',
    activeBiome: 'orbital_rain',
    wave: 1,
    riskMultiplier: 1.0,
    activeMutators: [],
    credits: 0,
    scrap: 0,
    riftCores: 0,
    xp: 0,
    items: [],
    bestItemName: null,
    bestItemRarity: null,
  };
  private decision: ExtractionDecisionState | null = null;
  private pendingMutator: RiftMutatorId | null = null;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.buildBeaconMesh();
  }

  private buildBeaconMesh(): void {
    this.beaconGroup.name = 'extraction_beacon';
    this.beaconGroup.visible = false;

    const padGeo = new THREE.RingGeometry(2.6, 3.05, 48);
    padGeo.rotateX(-Math.PI / 2);
    const padMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pad = new THREE.Mesh(padGeo, padMat);
    pad.position.y = 0.08;
    this.beaconGroup.add(pad);
    this.beaconRingMesh = pad;

    const beamGeo = new THREE.CylinderGeometry(0.45, 1.3, 18, 16, 1, true);
    beamGeo.translate(0, 9, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x00e5ff,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    this.beaconGroup.add(beam);
    this.beaconBeamMat = beamMat;

    const coreGeo = new THREE.OctahedronGeometry(0.55, 0);
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x00e5ff,
      emissiveIntensity: 1.6,
      roughness: 0.25,
      metalness: 0.7,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.y = 1.8;
    this.beaconGroup.add(core);

    this.scene.add(this.beaconGroup);
  }

  public isActive(): boolean {
    return this.stash.active;
  }

  public getStash(): ExtractionStashState | null {
    if (!this.stash.active) return null;
    return {
      ...this.stash,
      activeMutators: [...this.stash.activeMutators],
      items: [...this.stash.items],
    };
  }

  public getDecision(): ExtractionDecisionState | null {
    return this.decision ? { ...this.decision } : null;
  }

  public start(startBiome: BiomeId | 'biome_shift' = 'biome_shift'): BiomeId {
    const resolved: BiomeId = startBiome === 'biome_shift' ? 'orbital_rain' : startBiome;
    this.stash = {
      active: true,
      startBiome,
      activeBiome: resolved,
      wave: 1,
      riskMultiplier: 1.0,
      activeMutators: [],
      credits: 0,
      scrap: 0,
      riftCores: 0,
      xp: 0,
      items: [],
      bestItemName: null,
      bestItemRarity: null,
    };
    this.decision = null;
    this.pendingMutator = null;
    this.beaconGroup.visible = false;
    return resolved;
  }

  public stop(): void {
    this.stash.active = false;
    this.decision = null;
    this.beaconGroup.visible = false;
  }

  public recordWaveCleared(waveJustCleared: number): boolean {
    if (!this.stash.active) return false;
    this.stash.wave = Math.max(this.stash.wave, waveJustCleared);
    this.stash.riskMultiplier = computeRiskMultiplier(waveJustCleared);
    // Bank bonus wave stipend into Unsecured Stash
    this.stash.credits += Math.round(90 * this.stash.riskMultiplier);
    this.stash.scrap += Math.round(6 * this.stash.riskMultiplier);
    this.stash.xp += Math.round(140 * this.stash.riskMultiplier);

    if (waveJustCleared % 5 === 0) {
      this.openExtractionDecision(waveJustCleared);
      return true;
    }
    return false;
  }

  public openExtractionDecision(waveCleared: number): void {
    if (!this.stash.active) return;
    this.stash.wave = Math.max(this.stash.wave, waveCleared);
    const nextWave = waveCleared + 1;
    const desiredMutators = getTargetMutatorCount(nextWave);
    this.pendingMutator =
      desiredMutators > this.stash.activeMutators.length
        ? pickNextMutator(this.stash.activeMutators)
        : null;
    this.decision = {
      waveCleared,
      countdownSec: 15,
      maxCountdownSec: 15,
      beaconProgress: 0,
      nextMutatorPreview: this.pendingMutator,
      nextRiskMultiplier: computeRiskMultiplier(nextWave),
    };
    this.beaconPos.set(0, 0, -2.5);
    this.beaconGroup.position.copy(this.beaconPos);
    this.beaconGroup.visible = true;
  }

  public pushDeeper(): { nextWave: number; newBiome: BiomeId | null; newMutator: RiftMutatorId | null } {
    const nextWave = (this.decision?.waveCleared ?? this.stash.wave) + 1;
    this.stash.wave = nextWave;
    this.stash.riskMultiplier = computeRiskMultiplier(nextWave);
    let addedMutator: RiftMutatorId | null = null;
    if (this.pendingMutator && !this.stash.activeMutators.includes(this.pendingMutator)) {
      this.stash.activeMutators.push(this.pendingMutator);
      addedMutator = this.pendingMutator;
    }
    this.pendingMutator = null;
    this.decision = null;
    this.beaconGroup.visible = false;

    let newBiome: BiomeId | null = null;
    if (this.stash.startBiome === 'biome_shift') {
      const idx = Math.floor((nextWave - 1) / 5) % EXTRACTION_BIOME_ROTATION.length;
      newBiome = EXTRACTION_BIOME_ROTATION[idx];
      this.stash.activeBiome = newBiome;
    }
    return { nextWave, newBiome, newMutator: addedMutator };
  }

  public addLootToStash(delta: {
    credits?: number;
    scrap?: number;
    riftCores?: number;
    xp?: number;
    item?: InventoryGearItem;
  }): void {
    if (!this.stash.active) return;
    if (delta.credits) this.stash.credits += Math.round(delta.credits);
    if (delta.scrap) this.stash.scrap += Math.round(delta.scrap);
    if (delta.riftCores) this.stash.riftCores += Math.round(delta.riftCores);
    if (delta.xp) this.stash.xp += Math.round(delta.xp);
    if (delta.item) {
      this.stash.items.push(delta.item);
      const currIdx = this.stash.bestItemRarity
        ? RARITY_ORDER.indexOf(this.stash.bestItemRarity)
        : -1;
      const newIdx = RARITY_ORDER.indexOf(delta.item.rarity);
      if (newIdx >= currIdx) {
        this.stash.bestItemRarity = delta.item.rarity;
        this.stash.bestItemName = delta.item.name;
      }
    }
  }

  public resolveExtraction(extracted: boolean, rpg: PlayerRPGState): ExtractionResultSnapshot {
    const records: ExtractionRecords = rpg.extractionRecords ?? {
      bestWave: 0,
      totalExtractedValue: 0,
      successfulExtractions: 0,
    };
    const res = computeExtractionPayout(this.stash, extracted, records);

    rpg.currencies.credits += res.creditsAwarded;
    rpg.currencies.scrap += res.scrapAwarded;
    rpg.currencies.riftCores += res.riftCoresAwarded;

    if (extracted) {
      for (const item of this.stash.items) {
        if (rpg.inventory.length < 60) rpg.inventory.push(item);
      }
    } else if (this.stash.bestItemName) {
      const best = this.stash.items.find((i) => i.name === this.stash.bestItemName);
      if (best && rpg.inventory.length < 60) rpg.inventory.push(best);
    }

    rpg.extractionRecords = {
      bestWave: Math.max(records.bestWave, res.waveReached),
      totalExtractedValue: records.totalExtractedValue + (extracted ? res.creditsAwarded : 0),
      successfulExtractions: records.successfulExtractions + (extracted ? 1 : 0),
    };
    rpg.highestWave = Math.max(rpg.highestWave, res.waveReached);

    this.stop();
    return res;
  }

  public update(
    dt: number,
    elapsedTime: number,
    playerPos: THREE.Vector3,
  ): 'none' | 'auto_extract' | 'auto_push' {
    if (!this.stash.active || !this.decision) return 'none';

    if (this.beaconRingMesh) {
      this.beaconRingMesh.rotation.y = elapsedTime * 0.7;
      const pulse = 1 + Math.sin(elapsedTime * 4) * 0.04;
      this.beaconRingMesh.scale.setScalar(pulse);
    }
    if (this.beaconBeamMat) {
      this.beaconBeamMat.opacity = 0.22 + Math.sin(elapsedTime * 3.2) * 0.09;
    }

    const dist = Math.hypot(playerPos.x - this.beaconPos.x, playerPos.z - this.beaconPos.z);
    if (dist <= 3.1) {
      this.decision.beaconProgress = Math.min(1, this.decision.beaconProgress + dt / 3.0);
      if (this.decision.beaconProgress >= 1) {
        return 'auto_extract';
      }
    } else {
      this.decision.beaconProgress = Math.max(0, this.decision.beaconProgress - dt * 0.5);
    }

    this.decision.countdownSec = Math.max(0, this.decision.countdownSec - dt);
    if (this.decision.countdownSec <= 0) {
      return 'auto_push';
    }
    return 'none';
  }

  public hasMutator(id: RiftMutatorId): boolean {
    return this.stash.active && this.stash.activeMutators.includes(id);
  }

  public dispose(): void {
    this.beaconGroup.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
    this.scene.remove(this.beaconGroup);
  }
}
