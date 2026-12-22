import * as THREE from 'three';
import type { BiomeId } from '../../types/campaign';
import { hash2D, tileableFbm } from '../combat/CombatMath';
import type { MaterialLibrary } from './ProceduralPBR';

export interface BiomeMaterialSuite {
  biomeId: BiomeId;
  floor: THREE.MeshStandardMaterial;
  walkway: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  accentProp: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  emissivePrimary: THREE.MeshStandardMaterial;
  emissiveSecondary: THREE.MeshStandardMaterial;
  chasmSurface?: THREE.MeshStandardMaterial;
}

const TEX_SIZE = 256; // Fast, crisp 256px procedural PBR per biome (cached permanently across mission transitions)

function makeCanvas(size = TEX_SIZE): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function buildSobelNormal(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
  repeat: number,
): THREE.CanvasTexture {
  const size = heightCanvas.width;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, size, size).data;
  const [outC, outCtx] = makeCanvas(size);
  const outImg = outCtx.createImageData(size, size);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return src[(wy * size + wx) * 4] / 255;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;

      const idx = (y * size + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outC);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function toTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeat: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates & caches procedural PBR material suites for all 7 biomes.
 * Textures stay warm in GPU memory across mission transitions and are disposed ONLY on engine shutdown.
 */
export class BiomePBRRegistry {
  private readonly cache = new Map<BiomeId, BiomeMaterialSuite>();
  private readonly ownedTextures: THREE.Texture[] = [];
  private readonly ownedMaterials: THREE.Material[] = [];
  private readonly anisotropy: number;

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly baseMats: MaterialLibrary,
  ) {
    this.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }

  public getBiomeMaterials(biomeId: BiomeId): BiomeMaterialSuite {
    const existing = this.cache.get(biomeId);
    if (existing) return existing;

    const suite = this.buildSuite(biomeId);
    this.cache.set(biomeId, suite);
    return suite;
  }

  private trackTex<T extends THREE.Texture>(t: T): T {
    this.ownedTextures.push(t);
    return t;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.ownedMaterials.push(m);
    return m;
  }

  private makeEmissive(colorHex: number, emissiveHex: number, intensity: number): THREE.MeshStandardMaterial {
    return this.trackMat(
      new THREE.MeshStandardMaterial({
        color: colorHex,
        emissive: new THREE.Color(emissiveHex),
        emissiveIntensity: intensity,
        roughness: 0.24,
        metalness: 0.25,
      }),
    );
  }

  private buildSuite(biomeId: BiomeId): BiomeMaterialSuite {
    if (biomeId === 'orbital_rain') {
      return {
        biomeId,
        floor: this.baseMats.wetHelipad,
        walkway: this.baseMats.gratingDeck,
        wall: this.baseMats.brutalistConcrete,
        accentProp: this.baseMats.hazardArmor,
        trim: this.baseMats.darkSteelTrim,
        emissivePrimary: this.makeEmissive(0x7ceeff, 0x00d4ff, 2.3),
        emissiveSecondary: this.makeEmissive(0xffaa44, 0xff6a00, 2.5),
      };
    }

    if (biomeId === 'cryo_vault') {
      return this.buildCryoSuite();
    }
    if (biomeId === 'bio_hydroponics') {
      return this.buildBioSuite();
    }
    if (biomeId === 'reactor_core') {
      return this.buildReactorSuite();
    }
    if (biomeId === 'obsidian_archive') {
      return this.buildObsidianSuite();
    }
    if (biomeId === 'dark_quarantine') {
      return this.buildDarkQuarantineSuite();
    }
    return this.buildSingularitySuite();
  }

  /** CRYO-LOGISTICS VAULT: Frosted ceramic deck + glacial frost veins + pale cyan cryo conduits */
  private buildCryoSuite(): BiomeMaterialSuite {
    const [aC, aCtx] = makeCanvas();
    const [hC, hCtx] = makeCanvas();
    const [rC, rCtx] = makeCanvas();

    const aImg = aCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      const v = y / TEX_SIZE;
      for (let x = 0; x < TEX_SIZE; x++) {
        const u = x / TEX_SIZE;
        const grain = tileableFbm(u, v, 10, 4, 17);
        const frost = Math.max(0, Math.min(1, (tileableFbm(u, v, 4, 4, 83) - 0.44) * 4.2));
        const micro = hash2D(x, y, 29);

        const idx = (y * TEX_SIZE + x) * 4;
        // Cool frosted alloy-ceramic base + glassy pale-ice patches
        const r = 42 + grain * 24 + frost * 62;
        const g = 58 + grain * 30 + frost * 78;
        const b = 76 + grain * 34 + frost * 92;
        aImg.data[idx] = Math.min(235, Math.round(r));
        aImg.data[idx + 1] = Math.min(242, Math.round(g));
        aImg.data[idx + 2] = Math.min(252, Math.round(b));
        aImg.data[idx + 3] = 255;

        const hv = Math.round(((grain * 0.65 + micro * 0.35) * (1 - frost * 0.72) + 0.15) * 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
        hImg.data[idx + 3] = 255;

        // Slick low-roughness ice patches (~0.09) vs matte ceramic (~0.58)
        const rv = Math.round((0.58 * (1 - frost) + 0.08 * frost) * 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(16, Math.min(220, rv));
        rImg.data[idx + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    hCtx.putImageData(hImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    // Clean insulated cryo tile panel grid
    aCtx.strokeStyle = 'rgba(14, 26, 40, 0.85)';
    aCtx.lineWidth = 3;
    for (const p of [0, 128]) {
      aCtx.beginPath();
      aCtx.moveTo(p, 0);
      aCtx.lineTo(p, TEX_SIZE);
      aCtx.moveTo(0, p);
      aCtx.lineTo(TEX_SIZE, p);
      aCtx.stroke();
    }
    aCtx.fillStyle = 'rgba(103, 232, 249, 0.36)';
    aCtx.fillRect(10, 10, 26, 4);
    aCtx.fillRect(138, 138, 26, 4);

    const floorMap = this.trackTex(toTex(aC, true, this.anisotropy, 6));
    const floorNorm = this.trackTex(buildSobelNormal(hC, 2.1, this.anisotropy, 6));
    const floorRough = this.trackTex(toTex(rC, false, this.anisotropy, 6));

    const floor = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: floorMap,
        normalMap: floorNorm,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: floorRough,
        roughness: 1.0,
        metalness: 0.38,
        envMapIntensity: 1.55,
      }),
    );

    const wall = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6f8ca6,
        map: this.baseMats.brutalistConcrete.map,
        normalMap: this.baseMats.brutalistConcrete.normalMap,
        roughness: 0.48,
        metalness: 0.32,
        envMapIntensity: 1.25,
      }),
    );

    const accentProp = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x93c5db,
        map: this.baseMats.hazardArmor.map,
        normalMap: this.baseMats.hazardArmor.normalMap,
        roughness: 0.34,
        metalness: 0.65,
        envMapIntensity: 1.4,
      }),
    );

    const trim = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x26384b,
        roughness: 0.3,
        metalness: 0.82,
        envMapIntensity: 1.35,
      }),
    );

    return {
      biomeId: 'cryo_vault',
      floor,
      walkway: this.baseMats.gratingDeck,
      wall,
      accentProp,
      trim,
      emissivePrimary: this.makeEmissive(0xbef7ff, 0x38e8ff, 2.5),
      emissiveSecondary: this.makeEmissive(0xe0f2fe, 0x67e8f9, 1.9),
    };
  }

  /** INFESTED HYDROPONICS: Damp moss-stained deck grating + bioluminescent acid veins */
  private buildBioSuite(): BiomeMaterialSuite {
    const [aC, aCtx] = makeCanvas();
    const [hC, hCtx] = makeCanvas();
    const [rC, rCtx] = makeCanvas();
    const [eC, eCtx] = makeCanvas();

    const aImg = aCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const eImg = eCtx.createImageData(TEX_SIZE, TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      const v = y / TEX_SIZE;
      for (let x = 0; x < TEX_SIZE; x++) {
        const u = x / TEX_SIZE;
        const grain = tileableFbm(u, v, 12, 4, 31);
        const moss = Math.max(0, Math.min(1, (tileableFbm(u, v, 5, 4, 67) - 0.48) * 5.0));
        const vein = Math.max(0, 1 - Math.abs(tileableFbm(u, v, 6, 3, 105) - 0.52) * 28);
        const idx = (y * TEX_SIZE + x) * 4;

        aImg.data[idx] = Math.round(24 + grain * 18 + moss * 14 + vein * 65);
        aImg.data[idx + 1] = Math.round(34 + grain * 24 + moss * 44 + vein * 135);
        aImg.data[idx + 2] = Math.round(28 + grain * 16 + moss * 18 + vein * 18);
        aImg.data[idx + 3] = 255;

        const hv = Math.round((grain * 0.6 + moss * 0.4) * 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
        hImg.data[idx + 3] = 255;

        const rv = Math.round((0.68 - moss * 0.22 - vein * 0.35) * 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(25, rv);
        rImg.data[idx + 3] = 255;

        eImg.data[idx] = Math.round(vein * 110);
        eImg.data[idx + 1] = Math.round(vein * 210);
        eImg.data[idx + 2] = Math.round(vein * 30);
        eImg.data[idx + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    hCtx.putImageData(hImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    eCtx.putImageData(eImg, 0, 0);

    aCtx.strokeStyle = 'rgba(10, 18, 14, 0.85)';
    aCtx.lineWidth = 4;
    aCtx.strokeRect(2, 2, TEX_SIZE - 4, TEX_SIZE - 4);

    const floorMap = this.trackTex(toTex(aC, true, this.anisotropy, 6));
    const floorNorm = this.trackTex(buildSobelNormal(hC, 2.4, this.anisotropy, 6));
    const floorRough = this.trackTex(toTex(rC, false, this.anisotropy, 6));
    const floorEm = this.trackTex(toTex(eC, true, this.anisotropy, 6));

    const floor = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: floorMap,
        normalMap: floorNorm,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: floorRough,
        roughness: 1.0,
        metalness: 0.22,
        emissive: new THREE.Color(0x84cc16),
        emissiveMap: floorEm,
        emissiveIntensity: 1.15,
        envMapIntensity: 1.1,
      }),
    );

    const wall = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b4d44,
        map: this.baseMats.brutalistConcrete.map,
        normalMap: this.baseMats.brutalistConcrete.normalMap,
        roughness: 0.72,
        metalness: 0.22,
      }),
    );

    const accentProp = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x33473a,
        map: this.baseMats.techConduit.map,
        normalMap: this.baseMats.techConduit.normalMap,
        roughness: 0.48,
        metalness: 0.5,
      }),
    );

    const trim = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1d2b24,
        roughness: 0.42,
        metalness: 0.72,
      }),
    );

    return {
      biomeId: 'bio_hydroponics',
      floor,
      walkway: this.baseMats.gratingDeck,
      wall,
      accentProp,
      trim,
      emissivePrimary: this.makeEmissive(0xbef264, 0x84cc16, 2.4),
      emissiveSecondary: this.makeEmissive(0x6ee7b7, 0x10b981, 2.0),
    };
  }

  /** GEOTHERMAL REACTOR CORE: Scorched heavy forged iron + glowing molten magma-coolant chasm */
  private buildReactorSuite(): BiomeMaterialSuite {
    const [aC, aCtx] = makeCanvas();
    const [hC, hCtx] = makeCanvas();
    const [rC, rCtx] = makeCanvas();

    const aImg = aCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      const v = y / TEX_SIZE;
      for (let x = 0; x < TEX_SIZE; x++) {
        const u = x / TEX_SIZE;
        const grain = tileableFbm(u, v, 14, 4, 53);
        const scorch = tileableFbm(u, v, 5, 3, 71);
        const idx = (y * TEX_SIZE + x) * 4;

        aImg.data[idx] = Math.round(36 + grain * 24 + scorch * 14);
        aImg.data[idx + 1] = Math.round(28 + grain * 18 + scorch * 8);
        aImg.data[idx + 2] = Math.round(26 + grain * 14);
        aImg.data[idx + 3] = 255;

        const hv = Math.round((grain * 0.7 + scorch * 0.3) * 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
        hImg.data[idx + 3] = 255;

        const rv = Math.round((0.52 + (1 - grain) * 0.34) * 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    hCtx.putImageData(hImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    // Heavy bolted deck steel plates + thermal hazard stripes
    aCtx.strokeStyle = '#0c090a';
    aCtx.lineWidth = 5;
    aCtx.strokeRect(3, 3, TEX_SIZE - 6, TEX_SIZE - 6);
    aCtx.fillStyle = 'rgba(255, 110, 20, 0.38)';
    aCtx.fillRect(10, 10, 38, 6);
    aCtx.fillRect(TEX_SIZE - 48, TEX_SIZE - 16, 38, 6);

    const floorMap = this.trackTex(toTex(aC, true, this.anisotropy, 6));
    const floorNorm = this.trackTex(buildSobelNormal(hC, 2.5, this.anisotropy, 6));
    const floorRough = this.trackTex(toTex(rC, false, this.anisotropy, 6));

    // Molten geothermal chasm surface texture
    const [mC, mCtx] = makeCanvas();
    const mImg = mCtx.createImageData(TEX_SIZE, TEX_SIZE);
    for (let y = 0; y < TEX_SIZE; y++) {
      const v = y / TEX_SIZE;
      for (let x = 0; x < TEX_SIZE; x++) {
        const u = x / TEX_SIZE;
        const n = tileableFbm(u, v, 6, 4, 137);
        const hot = Math.max(0, Math.min(1, (n - 0.35) * 2.4));
        const idx = (y * TEX_SIZE + x) * 4;
        mImg.data[idx] = Math.round(50 + hot * 205);
        mImg.data[idx + 1] = Math.round(14 + hot * 115);
        mImg.data[idx + 2] = Math.round(6 + hot * 26);
        mImg.data[idx + 3] = 255;
      }
    }
    mCtx.putImageData(mImg, 0, 0);
    const magmaTex = this.trackTex(toTex(mC, true, this.anisotropy, 3));

    const floor = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: floorMap,
        normalMap: floorNorm,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughnessMap: floorRough,
        roughness: 1.0,
        metalness: 0.72,
        envMapIntensity: 1.25,
      }),
    );

    const chasmSurface = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff5a12,
        map: magmaTex,
        emissive: new THREE.Color(0xff5200),
        emissiveMap: magmaTex,
        emissiveIntensity: 2.35,
        roughness: 0.4,
        metalness: 0.1,
      }),
    );

    const wall = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b2f2d,
        map: this.baseMats.brutalistConcrete.map,
        normalMap: this.baseMats.brutalistConcrete.normalMap,
        roughness: 0.64,
        metalness: 0.55,
      }),
    );

    const trim = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x261c1a,
        roughness: 0.35,
        metalness: 0.85,
      }),
    );

    return {
      biomeId: 'reactor_core',
      floor,
      walkway: this.baseMats.gratingDeck,
      wall,
      accentProp: this.baseMats.hazardArmor,
      trim,
      emissivePrimary: this.makeEmissive(0xffaa44, 0xff6a00, 2.7),
      emissiveSecondary: this.makeEmissive(0xff5533, 0xff2a00, 2.4),
      chasmSurface,
    };
  }

  /** OBSIDIAN ARCHIVE CATHEDRAL: Mirror-black basalt tiles + hairline gold/crimson data traces */
  private buildObsidianSuite(): BiomeMaterialSuite {
    const [aC, aCtx] = makeCanvas();
    const [hC, hCtx] = makeCanvas();
    const [rC, rCtx] = makeCanvas();
    const [eC, eCtx] = makeCanvas();

    const aImg = aCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      const v = y / TEX_SIZE;
      for (let x = 0; x < TEX_SIZE; x++) {
        const u = x / TEX_SIZE;
        const grain = tileableFbm(u, v, 8, 4, 191);
        const idx = (y * TEX_SIZE + x) * 4;
        const base = 14 + grain * 14;
        aImg.data[idx] = Math.round(base * 0.95);
        aImg.data[idx + 1] = Math.round(base * 1.0);
        aImg.data[idx + 2] = Math.round(base * 1.25);
        aImg.data[idx + 3] = 255;

        const hv = Math.round((0.45 + grain * 0.45) * 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
        hImg.data[idx + 3] = 255;

        // Polished obsidian sheen
        const rv = Math.round((0.18 + grain * 0.24) * 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    hCtx.putImageData(hImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    // Geometric gold/cyan inlaid server seams
    aCtx.strokeStyle = 'rgba(212, 165, 68, 0.45)';
    aCtx.lineWidth = 2;
    aCtx.strokeRect(4, 4, TEX_SIZE - 8, TEX_SIZE - 8);
    aCtx.strokeRect(64, 64, 128, 128);

    eCtx.strokeStyle = '#ff9d00';
    eCtx.lineWidth = 2;
    eCtx.strokeRect(64, 64, 128, 128);
    eCtx.fillStyle = '#00d4ff';
    eCtx.fillRect(122, 6, 12, 4);
    eCtx.fillRect(122, TEX_SIZE - 10, 12, 4);

    const floorMap = this.trackTex(toTex(aC, true, this.anisotropy, 6));
    const floorNorm = this.trackTex(buildSobelNormal(hC, 1.8, this.anisotropy, 6));
    const floorRough = this.trackTex(toTex(rC, false, this.anisotropy, 6));
    const floorEm = this.trackTex(toTex(eC, true, this.anisotropy, 6));

    const floor = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: floorMap,
        normalMap: floorNorm,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughnessMap: floorRough,
        roughness: 1.0,
        metalness: 0.78,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: floorEm,
        emissiveIntensity: 1.05,
        envMapIntensity: 1.75,
      }),
    );

    const wall = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a202c,
        map: this.baseMats.techConduit.map,
        normalMap: this.baseMats.techConduit.normalMap,
        emissive: new THREE.Color(0x00d4ff),
        emissiveMap: this.baseMats.techConduit.emissiveMap,
        emissiveIntensity: 1.45,
        roughness: 0.28,
        metalness: 0.82,
      }),
    );

    const trim = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x9c7b38,
        roughness: 0.26,
        metalness: 0.92,
        envMapIntensity: 1.6,
      }),
    );

    return {
      biomeId: 'obsidian_archive',
      floor,
      walkway: this.baseMats.darkSteelTrim,
      wall,
      accentProp: wall,
      trim,
      emissivePrimary: this.makeEmissive(0x7ceeff, 0x00d4ff, 2.6),
      emissiveSecondary: this.makeEmissive(0xffd077, 0xff9d00, 2.3),
    };
  }

  /** DARK QUARANTINE SECTOR (M7): Matte scorched steel + crimson biohazard containment markings */
  private buildDarkQuarantineSuite(): BiomeMaterialSuite {
    const [aC, aCtx] = makeCanvas();
    const [hC, hCtx] = makeCanvas();
    const [rC, rCtx] = makeCanvas();

    const aImg = aCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      const v = y / TEX_SIZE;
      for (let x = 0; x < TEX_SIZE; x++) {
        const u = x / TEX_SIZE;
        const grain = tileableFbm(u, v, 14, 4, 211);
        const grime = tileableFbm(u, v, 4, 3, 223);
        const idx = (y * TEX_SIZE + x) * 4;
        const base = 18 + grain * 14 + grime * 8;
        aImg.data[idx] = Math.round(base * 1.08);
        aImg.data[idx + 1] = Math.round(base * 0.96);
        aImg.data[idx + 2] = Math.round(base * 1.0);
        aImg.data[idx + 3] = 255;

        const hv = Math.round((grain * 0.75 + grime * 0.25) * 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
        hImg.data[idx + 3] = 255;

        // Damp spotlight-catching scuffed concrete/steel
        const rv = Math.round((0.36 + grain * 0.42) * 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    hCtx.putImageData(hImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    // Subtle crimson quarantine lane stripe (catches player flashlight!)
    aCtx.strokeStyle = 'rgba(185, 28, 44, 0.55)';
    aCtx.lineWidth = 4;
    aCtx.strokeRect(4, 4, TEX_SIZE - 8, TEX_SIZE - 8);

    const floorMap = this.trackTex(toTex(aC, true, this.anisotropy, 6));
    const floorNorm = this.trackTex(buildSobelNormal(hC, 2.3, this.anisotropy, 6));
    const floorRough = this.trackTex(toTex(rC, false, this.anisotropy, 6));

    const floor = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: floorMap,
        normalMap: floorNorm,
        normalScale: new THREE.Vector2(1.2, 1.2),
        roughnessMap: floorRough,
        roughness: 1.0,
        metalness: 0.45,
        envMapIntensity: 0.45, // Low ambient env so player SpotLight cuts dramatic contrast!
      }),
    );

    const wall = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x262a33,
        map: this.baseMats.brutalistConcrete.map,
        normalMap: this.baseMats.brutalistConcrete.normalMap,
        roughness: 0.65,
        metalness: 0.4,
        envMapIntensity: 0.35,
      }),
    );

    const trim = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a1d24,
        roughness: 0.4,
        metalness: 0.78,
        envMapIntensity: 0.4,
      }),
    );

    return {
      biomeId: 'dark_quarantine',
      floor,
      walkway: this.baseMats.gratingDeck,
      wall,
      accentProp: this.baseMats.hazardArmor,
      trim,
      emissivePrimary: this.makeEmissive(0xff6b7e, 0xff1e3c, 3.0),
      emissiveSecondary: this.makeEmissive(0xffaa55, 0xff5a00, 1.8),
    };
  }

  /** THE SINGULARITY CHAMBER (M9): Deep obsidian basalt + solar-gold conduits & violet rift resonance */
  private buildSingularitySuite(): BiomeMaterialSuite {
    const obsidian = this.getBiomeMaterials('obsidian_archive');

    const [aC, aCtx] = makeCanvas();
    const [hC, hCtx] = makeCanvas();
    const [rC, rCtx] = makeCanvas();
    const [eC, eCtx] = makeCanvas();

    const aImg = aCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);
    const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);
    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

    for (let y = 0; y < TEX_SIZE; y++) {
      const v = y / TEX_SIZE;
      for (let x = 0; x < TEX_SIZE; x++) {
        const u = x / TEX_SIZE;
        const g = tileableFbm(u, v, 8, 4, 251);
        const idx = (y * TEX_SIZE + x) * 4;
        aImg.data[idx] = Math.round(14 + g * 16);
        aImg.data[idx + 1] = Math.round(11 + g * 13);
        aImg.data[idx + 2] = Math.round(22 + g * 20);
        aImg.data[idx + 3] = 255;

        const hv = Math.round((0.4 + g * 0.5) * 255);
        hImg.data[idx] = hImg.data[idx + 1] = hImg.data[idx + 2] = hv;
        hImg.data[idx + 3] = 255;

        const rv = Math.round((0.14 + g * 0.22) * 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
        rImg.data[idx + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    hCtx.putImageData(hImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    // Concentric gilded gold-alloy containment seams
    aCtx.strokeStyle = 'rgba(245, 176, 56, 0.58)';
    aCtx.lineWidth = 3;
    aCtx.strokeRect(4, 4, TEX_SIZE - 8, TEX_SIZE - 8);
    eCtx.strokeStyle = '#ff9d00';
    eCtx.lineWidth = 2;
    eCtx.strokeRect(4, 4, TEX_SIZE - 8, TEX_SIZE - 8);
    eCtx.strokeStyle = '#a855f7';
    eCtx.lineWidth = 2;
    eCtx.strokeRect(84, 84, 88, 88);

    const floorMap = this.trackTex(toTex(aC, true, this.anisotropy, 6));
    const floorNorm = this.trackTex(buildSobelNormal(hC, 1.9, this.anisotropy, 6));
    const floorRough = this.trackTex(toTex(rC, false, this.anisotropy, 6));
    const floorEm = this.trackTex(toTex(eC, true, this.anisotropy, 6));

    const floor = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: floorMap,
        normalMap: floorNorm,
        normalScale: new THREE.Vector2(1.05, 1.05),
        roughnessMap: floorRough,
        roughness: 1.0,
        metalness: 0.84,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: floorEm,
        emissiveIntensity: 1.25,
        envMapIntensity: 1.8,
      }),
    );

    return {
      biomeId: 'singularity_rift',
      floor,
      walkway: obsidian.walkway,
      wall: obsidian.wall,
      accentProp: obsidian.wall,
      trim: obsidian.trim,
      emissivePrimary: this.makeEmissive(0xffd277, 0xff9d00, 2.8),
      emissiveSecondary: this.makeEmissive(0xd8b4fe, 0xa855f7, 2.7),
    };
  }

  public dispose(): void {
    for (const m of this.ownedMaterials) m.dispose();
    for (const t of this.ownedTextures) t.dispose();
    this.ownedMaterials.length = 0;
    this.ownedTextures.length = 0;
    this.cache.clear();
  }
}
