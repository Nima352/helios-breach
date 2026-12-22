import * as THREE from 'three';
import { hash2D, tileableFbm } from '../combat/CombatMath';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

export interface MaterialLibrary {
  wetHelipad: THREE.MeshStandardMaterial;
  helipadCenterPlate: THREE.MeshStandardMaterial;
  gratingDeck: THREE.MeshStandardMaterial;
  brutalistConcrete: THREE.MeshStandardMaterial;
  hazardArmor: THREE.MeshStandardMaterial;
  techConduit: THREE.MeshStandardMaterial;
  energyCrateCyan: THREE.MeshStandardMaterial;
  energyCrateAmber: THREE.MeshStandardMaterial;
  darkSteelTrim: THREE.MeshStandardMaterial;
  contactShadowTex: THREE.CanvasTexture;
  softGlowTex: THREE.CanvasTexture;
  dispose: () => void;
}

const TEX_SIZE = 512;

function createCanvas(size = TEX_SIZE): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

/**
 * Sobel 3x3 height-to-normal tangent-space normal map generator.
 * Reads red channel of heightCanvas and writes wrapped seamless RGB normal canvas.
 */
function buildNormalMapFromHeight(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const size = heightCanvas.width;
  const srcCtx = heightCanvas.getContext('2d')!;
  const srcData = srcCtx.getImageData(0, 0, size, size).data;

  const [outCanvas, outCtx] = createCanvas(size);
  const outImg = outCtx.createImageData(size, size);
  const dst = outImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return srcData[(wy * size + wx) * 4] / 255;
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

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * size + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX: number,
  repeatY: number,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (!clamp) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** 1. Rain-Slicked Helipad Asphalt/Steel with high-contrast wet puddles */
function createWetHelipadTextures(anisotropy: number, repeat = 6): PBRTextureSet {
  const [albedoC, aCtx] = createCanvas();
  const [heightC, hCtx] = createCanvas();
  const [roughC, rCtx] = createCanvas();

  const aImg = aCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const grain = tileableFbm(u, v, 16, 4, 11);
      const puddleField = tileableFbm(u, v, 3, 4, 42);
      const micro = hash2D(x, y, 7);

      // Sharp organic wet puddle mask: puddles have roughness ~0.06, damp asphalt ~0.68
      const puddleMask = Math.max(0, Math.min(1, (puddleField - 0.51) * 7.5));

      // Wet areas appear darker & richer slate-blue
      const baseR = 26 + grain * 18 + micro * 5;
      const baseG = 32 + grain * 21 + micro * 5;
      const baseB = 44 + grain * 25 + micro * 6;

      const darken = 1 - puddleMask * 0.36;
      const idx = (y * TEX_SIZE + x) * 4;

      aImg.data[idx] = Math.round(baseR * darken);
      aImg.data[idx + 1] = Math.round(baseG * darken);
      aImg.data[idx + 2] = Math.round(baseB * (1 - puddleMask * 0.24));
      aImg.data[idx + 3] = 255;

      // Height flattens out in puddles so reflections look mirror-like
      const hVal = Math.round(((grain * 0.75 + micro * 0.25) * (1 - puddleMask * 0.88) + 0.1) * 255);
      hImg.data[idx] = hVal;
      hImg.data[idx + 1] = hVal;
      hImg.data[idx + 2] = hVal;
      hImg.data[idx + 3] = 255;

      // Roughness: wet puddle = ~16/255 (0.06), damp tarmac = ~175/255 (0.69)
      const roughVal = Math.round((0.72 * (1 - puddleMask) + 0.06 * puddleMask + (micro - 0.5) * 0.05) * 255);
      const clampedR = Math.max(12, Math.min(240, roughVal));
      rImg.data[idx] = clampedR;
      rImg.data[idx + 1] = clampedR;
      rImg.data[idx + 2] = clampedR;
      rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Draw steel tarmac plate expansion seams & corner bolts
  const drawSeam = (ctx: CanvasRenderingContext2D, color: string, width: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    for (const pos of [0, TEX_SIZE / 2]) {
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, TEX_SIZE);
      ctx.moveTo(0, pos);
      ctx.lineTo(TEX_SIZE, pos);
      ctx.stroke();
    }
  };

  drawSeam(aCtx, 'rgba(7, 10, 15, 0.92)', 4);
  drawSeam(aCtx, 'rgba(62, 78, 102, 0.28)', 1.5);
  drawSeam(hCtx, '#0b0b0b', 5);
  drawSeam(rCtx, '#d4d4d4', 4);

  // Subtle industrial painted lane ticks
  aCtx.fillStyle = 'rgba(218, 128, 36, 0.32)';
  aCtx.fillRect(14, 14, 34, 5);
  aCtx.fillRect(TEX_SIZE / 2 + 14, TEX_SIZE / 2 + 14, 34, 5);
  aCtx.fillStyle = 'rgba(148, 168, 195, 0.22)';
  aCtx.fillRect(TEX_SIZE / 2 - 44, 14, 28, 3);

  // Corner tie-down bolt recesses
  for (const bx of [16, TEX_SIZE / 2 - 16, TEX_SIZE / 2 + 16, TEX_SIZE - 16]) {
    for (const by of [16, TEX_SIZE / 2 - 16, TEX_SIZE / 2 + 16, TEX_SIZE - 16]) {
      aCtx.fillStyle = '#0c1018';
      aCtx.beginPath();
      aCtx.arc(bx, by, 3.2, 0, Math.PI * 2);
      aCtx.fill();

      hCtx.fillStyle = '#181818';
      hCtx.beginPath();
      hCtx.arc(bx, by, 3.5, 0, Math.PI * 2);
      hCtx.fill();
    }
  }

  return {
    map: finalizeTexture(albedoC, true, anisotropy, repeat, repeat),
    normalMap: buildNormalMapFromHeight(heightC, 2.2, anisotropy, repeat, repeat),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, repeat, repeat),
  };
}

/** 1b. Central Helipad Stencil Decal Plate ("H-09 // DECK 01") */
function createHelipadCenterTextures(anisotropy: number): PBRTextureSet {
  const [albedoC, aCtx] = createCanvas(TEX_SIZE);
  const [heightC, hCtx] = createCanvas(TEX_SIZE);
  const [roughC, rCtx] = createCanvas(TEX_SIZE);

  // Dark rain-slicked composite base with puddles
  const aImg = aCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const g = tileableFbm(u, v, 8, 4, 91);
      const puddle = Math.max(0, Math.min(1, (tileableFbm(u, v, 3, 3, 19) - 0.5) * 6.5));
      const idx = (y * TEX_SIZE + x) * 4;
      const dark = 1 - puddle * 0.3;

      aImg.data[idx] = Math.round((28 + g * 16) * dark);
      aImg.data[idx + 1] = Math.round((35 + g * 19) * dark);
      aImg.data[idx + 2] = Math.round((47 + g * 24) * dark);
      aImg.data[idx + 3] = 255;

      const hv = Math.round((g * (1 - puddle * 0.85) + 0.15) * 255);
      hImg.data[idx] = hv;
      hImg.data[idx + 1] = hv;
      hImg.data[idx + 2] = hv;
      hImg.data[idx + 3] = 255;

      const rv = Math.round((0.64 * (1 - puddle) + 0.08 * puddle) * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const cx = TEX_SIZE / 2;
  const cy = TEX_SIZE / 2;

  // Octagonal double border ring
  const drawOctagon = (ctx: CanvasRenderingContext2D, r: number, stroke: string, lw: number) => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = cx + Math.cos(a) * r;
      const py = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  };

  drawOctagon(aCtx, 232, 'rgba(255, 132, 32, 0.72)', 8);
  drawOctagon(aCtx, 214, 'rgba(203, 213, 225, 0.22)', 2);
  drawOctagon(hCtx, 224, '#242424', 6);

  // Dashed landing circle
  aCtx.save();
  aCtx.setLineDash([28, 16]);
  aCtx.beginPath();
  aCtx.arc(cx, cy, 168, 0, Math.PI * 2);
  aCtx.strokeStyle = 'rgba(255, 148, 48, 0.55)';
  aCtx.lineWidth = 6;
  aCtx.stroke();
  aCtx.restore();

  // Giant industrial "H" landing mark
  aCtx.fillStyle = 'rgba(226, 234, 244, 0.62)';
  aCtx.fillRect(cx - 72, cy - 86, 26, 172);
  aCtx.fillRect(cx + 46, cy - 86, 26, 172);
  aCtx.fillRect(cx - 46, cy - 14, 92, 28);

  // Stenciled "H-09 // DECK 01" markings
  aCtx.font = '700 22px "JetBrains Mono", monospace';
  aCtx.textAlign = 'center';
  aCtx.fillStyle = 'rgba(255, 154, 60, 0.85)';
  aCtx.fillText('H-09 // DECK 01', cx, cy + 132);
  aCtx.font = '600 13px "JetBrains Mono", monospace';
  aCtx.fillStyle = 'rgba(186, 204, 226, 0.52)';
  aCtx.fillText('HELIOS ORBITAL DROP ZONE · CLASS IV', cx, cy - 118);

  // Subtle grime scratches over painted markings so it looks weathered
  for (let i = 0; i < 65; i++) {
    const sx = hash2D(i, 1, 5) * TEX_SIZE;
    const sy = hash2D(i, 2, 5) * TEX_SIZE;
    const len = 18 + hash2D(i, 3, 5) * 48;
    const ang = hash2D(i, 4, 5) * Math.PI * 2;
    aCtx.strokeStyle = 'rgba(15, 20, 29, 0.45)';
    aCtx.lineWidth = 2.2;
    aCtx.beginPath();
    aCtx.moveTo(sx, sy);
    aCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    aCtx.stroke();
  }

  return {
    map: finalizeTexture(albedoC, true, anisotropy, 1, 1, true),
    normalMap: buildNormalMapFromHeight(heightC, 2.0, anisotropy, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 1, true),
  };
}

/** 2. Industrial Grating Deck (diamond steel tread + drainage slits) */
function createGratingDeckTextures(anisotropy: number, repeat = 4): PBRTextureSet {
  const [albedoC, aCtx] = createCanvas();
  const [heightC, hCtx] = createCanvas();
  const [roughC, rCtx] = createCanvas();

  aCtx.fillStyle = '#18202c';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#383838';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#888888';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Dark recessed perforation slots
  const step = 32;
  for (let y = 0; y < TEX_SIZE; y += step) {
    for (let x = 0; x < TEX_SIZE; x += step) {
      const alt = ((x / step + y / step) % 2) === 0;
      aCtx.fillStyle = '#090d14';
      aCtx.fillRect(x + 4, y + 4, 12, 22);
      hCtx.fillStyle = '#080808';
      hCtx.fillRect(x + 4, y + 4, 12, 22);
      rCtx.fillStyle = '#e0e0e0';
      rCtx.fillRect(x + 4, y + 4, 12, 22);

      // Raised brushed steel diamond tread ribs
      aCtx.save();
      aCtx.translate(x + 23, y + 16);
      aCtx.rotate(alt ? Math.PI / 4 : -Math.PI / 4);
      aCtx.fillStyle = '#38465a';
      aCtx.fillRect(-7, -2.5, 14, 5);
      aCtx.restore();

      hCtx.save();
      hCtx.translate(x + 23, y + 16);
      hCtx.rotate(alt ? Math.PI / 4 : -Math.PI / 4);
      hCtx.fillStyle = '#e5e5e5';
      hCtx.fillRect(-7, -2.5, 14, 5);
      hCtx.restore();

      rCtx.save();
      rCtx.translate(x + 23, y + 16);
      rCtx.rotate(alt ? Math.PI / 4 : -Math.PI / 4);
      rCtx.fillStyle = '#343434';
      rCtx.fillRect(-7, -2.5, 14, 5);
      rCtx.restore();
    }
  }

  // Heavy outer steel frame border
  aCtx.strokeStyle = '#2d394b';
  aCtx.lineWidth = 10;
  aCtx.strokeRect(5, 5, TEX_SIZE - 10, TEX_SIZE - 10);
  hCtx.strokeStyle = '#c8c8c8';
  hCtx.lineWidth = 10;
  hCtx.strokeRect(5, 5, TEX_SIZE - 10, TEX_SIZE - 10);

  return {
    map: finalizeTexture(albedoC, true, anisotropy, repeat, repeat),
    normalMap: buildNormalMapFromHeight(heightC, 3.0, anisotropy, repeat, repeat),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, repeat, repeat),
  };
}

/** 3. Brutalist Weathered Concrete (poured architectural slabs, tie-bolts, rain streaks) */
function createBrutalistConcreteTextures(anisotropy: number, repeat = 2): PBRTextureSet {
  const [albedoC, aCtx] = createCanvas();
  const [heightC, hCtx] = createCanvas();
  const [roughC, rCtx] = createCanvas();

  const aImg = aCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const hImg = hCtx.createImageData(TEX_SIZE, TEX_SIZE);
  const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE);

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE;
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE;
      const n = tileableFbm(u, v, 8, 4, 23);
      const streaks = tileableFbm(u * 4, v * 0.5, 8, 3, 61);
      const grimeBottom = Math.pow(Math.max(0, v - 0.55) / 0.45, 1.6) * 0.35;
      const streakMask = Math.max(0, streaks - 0.58) * 0.6;
      const wet = Math.max(0, Math.min(1, grimeBottom + streakMask));

      const base = 58 + n * 24 - wet * 24;
      const idx = (y * TEX_SIZE + x) * 4;
      aImg.data[idx] = Math.max(18, Math.round(base * 0.92));
      aImg.data[idx + 1] = Math.max(22, Math.round(base * 0.98));
      aImg.data[idx + 2] = Math.max(28, Math.round(base * 1.12));
      aImg.data[idx + 3] = 255;

      const hv = Math.round((0.55 + (n - 0.5) * 0.55) * 255);
      hImg.data[idx] = hv;
      hImg.data[idx + 1] = hv;
      hImg.data[idx + 2] = hv;
      hImg.data[idx + 3] = 255;

      // Wet rain streaks are glossier than dry porous concrete
      const rv = Math.round((0.86 - wet * 0.48) * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Brutalist formwork seams
  aCtx.strokeStyle = 'rgba(12, 16, 22, 0.8)';
  aCtx.lineWidth = 4;
  aCtx.strokeRect(2, 2, TEX_SIZE - 4, TEX_SIZE / 2 - 2);
  aCtx.strokeRect(2, TEX_SIZE / 2, TEX_SIZE - 4, TEX_SIZE / 2 - 2);

  hCtx.strokeStyle = '#141414';
  hCtx.lineWidth = 5;
  hCtx.strokeRect(2, 2, TEX_SIZE - 4, TEX_SIZE / 2 - 2);
  hCtx.strokeRect(2, TEX_SIZE / 2, TEX_SIZE - 4, TEX_SIZE / 2 - 2);

  // Form-tie bolt holes with subtle downward rust/rain drip
  const bolts = [
    [72, 64], [256, 64], [440, 64],
    [72, 192], [256, 192], [440, 192],
    [72, 320], [256, 320], [440, 320],
    [72, 448], [256, 448], [440, 448],
  ];
  for (const [bx, by] of bolts) {
    const grad = aCtx.createLinearGradient(bx, by, bx, by + 34);
    grad.addColorStop(0, 'rgba(16, 20, 26, 0.55)');
    grad.addColorStop(1, 'rgba(16, 20, 26, 0)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(bx - 3, by, 6, 34);

    aCtx.fillStyle = '#11161f';
    aCtx.beginPath();
    aCtx.arc(bx, by, 5, 0, Math.PI * 2);
    aCtx.fill();

    hCtx.fillStyle = '#0c0c0c';
    hCtx.beginPath();
    hCtx.arc(bx, by, 6, 0, Math.PI * 2);
    hCtx.fill();
  }

  return {
    map: finalizeTexture(albedoC, true, anisotropy, repeat, repeat),
    normalMap: buildNormalMapFromHeight(heightC, 2.4, anisotropy, repeat, repeat),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, repeat, repeat),
  };
}

/** 4. Hazard Armor Steel (brushed gunmetal + industrial amber/black caution stripe band) */
function createHazardArmorTextures(anisotropy: number): PBRTextureSet {
  const [albedoC, aCtx] = createCanvas();
  const [heightC, hCtx] = createCanvas();
  const [roughC, rCtx] = createCanvas();

  aCtx.fillStyle = '#202836';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#6c6c6c';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Horizontal brushed steel grain
  for (let y = 0; y < TEX_SIZE; y += 2) {
    const lum = 28 + Math.floor(hash2D(y, 3, 12) * 16);
    aCtx.fillStyle = `rgb(${lum}, ${lum + 6}, ${lum + 16})`;
    aCtx.fillRect(0, y, TEX_SIZE, 2);
  }

  // Diagonal Amber/Black hazard stripe band along bottom third
  const bandY = 368;
  const bandH = 92;
  aCtx.save();
  aCtx.beginPath();
  aCtx.rect(0, bandY, TEX_SIZE, bandH);
  aCtx.clip();

  aCtx.fillStyle = '#12161f';
  aCtx.fillRect(0, bandY, TEX_SIZE, bandH);
  aCtx.fillStyle = '#e87818';
  for (let x = -TEX_SIZE; x < TEX_SIZE * 2; x += 64) {
    aCtx.beginPath();
    aCtx.moveTo(x, bandY + bandH);
    aCtx.lineTo(x + 30, bandY + bandH);
    aCtx.lineTo(x + 86, bandY);
    aCtx.lineTo(x + 56, bandY);
    aCtx.closePath();
    aCtx.fill();
  }
  aCtx.restore();

  // Panel weld seams & armored bevels
  aCtx.strokeStyle = '#0b0e14';
  aCtx.lineWidth = 6;
  aCtx.strokeRect(10, 10, TEX_SIZE - 20, 344);
  aCtx.strokeRect(10, bandY, TEX_SIZE - 20, bandH);

  hCtx.strokeStyle = '#242424';
  hCtx.lineWidth = 7;
  hCtx.strokeRect(10, 10, TEX_SIZE - 20, 344);
  hCtx.strokeRect(10, bandY, TEX_SIZE - 20, bandH);

  // Edge scratches (bright metal + low roughness)
  for (let i = 0; i < 42; i++) {
    const sx = hash2D(i, 11, 31) * TEX_SIZE;
    const sy = hash2D(i, 19, 31) * TEX_SIZE;
    const sl = 12 + hash2D(i, 29, 31) * 32;
    const sa = (hash2D(i, 37, 31) - 0.5) * 0.7;
    aCtx.strokeStyle = 'rgba(160, 178, 200, 0.35)';
    aCtx.lineWidth = 1.6;
    aCtx.beginPath();
    aCtx.moveTo(sx, sy);
    aCtx.lineTo(sx + Math.cos(sa) * sl, sy + Math.sin(sa) * sl);
    aCtx.stroke();

    rCtx.strokeStyle = '#222222';
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    rCtx.moveTo(sx, sy);
    rCtx.lineTo(sx + Math.cos(sa) * sl, sy + Math.sin(sa) * sl);
    rCtx.stroke();
  }

  // Rivets
  for (let x = 28; x < TEX_SIZE - 20; x += 56) {
    for (const y of [28, 336, 480]) {
      aCtx.fillStyle = '#38465b';
      aCtx.beginPath();
      aCtx.arc(x, y, 4.5, 0, Math.PI * 2);
      aCtx.fill();
      hCtx.fillStyle = '#dcdcdc';
      hCtx.beginPath();
      hCtx.arc(x, y, 5, 0, Math.PI * 2);
      hCtx.fill();
    }
  }

  return {
    map: finalizeTexture(albedoC, true, anisotropy, 1, 1),
    normalMap: buildNormalMapFromHeight(heightC, 2.6, anisotropy, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 1),
  };
}

/** 5. Tech Server / Conduit Wall with crisp cyan/amber status LEDs in emissiveMap */
function createTechConduitTextures(anisotropy: number): PBRTextureSet {
  const [albedoC, aCtx] = createCanvas();
  const [heightC, hCtx] = createCanvas();
  const [roughC, rCtx] = createCanvas();
  const [emissiveC, eCtx] = createCanvas();

  aCtx.fillStyle = '#121822';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#505050';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#707070';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Recessed modular server bays
  for (let col = 0; col < 2; col++) {
    const x0 = col * 256 + 18;
    const w = 220;
    for (let row = 0; row < 4; row++) {
      const y0 = row * 124 + 16;
      const h = 102;

      aCtx.fillStyle = '#1b2434';
      aCtx.fillRect(x0, y0, w, h);
      aCtx.strokeStyle = '#0a0e16';
      aCtx.lineWidth = 4;
      aCtx.strokeRect(x0, y0, w, h);

      hCtx.fillStyle = '#a8a8a8';
      hCtx.fillRect(x0 + 4, y0 + 4, w - 8, h - 8);
      rCtx.fillStyle = '#4a4a4a';
      rCtx.fillRect(x0 + 4, y0 + 4, w - 8, h - 8);

      // Louver vent slits
      for (let vy = y0 + 18; vy < y0 + h - 18; vy += 11) {
        aCtx.fillStyle = '#0a0e16';
        aCtx.fillRect(x0 + 16, vy, w - 66, 5);
        hCtx.fillStyle = '#181818';
        hCtx.fillRect(x0 + 16, vy, w - 66, 5);
      }

      // Crisp micro status LEDs in emissive map
      const ledX = x0 + w - 34;
      const isAmber = (col + row) % 3 === 0;
      const ledColor = isAmber ? '#ff7b14' : '#00e5ff';

      aCtx.fillStyle = ledColor;
      aCtx.fillRect(ledX, y0 + 22, 14, 5);
      eCtx.fillStyle = ledColor;
      eCtx.fillRect(ledX, y0 + 22, 14, 5);

      if (row % 2 === 0) {
        aCtx.fillStyle = '#00e5ff';
        aCtx.fillRect(ledX, y0 + 36, 8, 4);
        eCtx.fillStyle = '#00e5ff';
        eCtx.fillRect(ledX, y0 + 36, 8, 4);
      }
    }
  }

  // Vertical power conduit pipe between columns
  aCtx.fillStyle = '#2a364a';
  aCtx.fillRect(249, 0, 14, TEX_SIZE);
  hCtx.fillStyle = '#e8e8e8';
  hCtx.fillRect(249, 0, 14, TEX_SIZE);
  rCtx.fillStyle = '#303030';
  rCtx.fillRect(249, 0, 14, TEX_SIZE);

  return {
    map: finalizeTexture(albedoC, true, anisotropy, 1, 1),
    normalMap: buildNormalMapFromHeight(heightC, 2.8, anisotropy, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 1),
    emissiveMap: finalizeTexture(emissiveC, true, anisotropy, 1, 1),
  };
}

/** 6. Glowing Energy Crate (reinforced shipping cube with glowing power seam) */
function createEnergyCrateTextures(anisotropy: number): PBRTextureSet {
  const [albedoC, aCtx] = createCanvas();
  const [heightC, hCtx] = createCanvas();
  const [roughC, rCtx] = createCanvas();
  const [emissiveC, eCtx] = createCanvas();

  aCtx.fillStyle = '#1b2330';
  aCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  hCtx.fillStyle = '#606060';
  hCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  rCtx.fillStyle = '#787878';
  rCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, TEX_SIZE, TEX_SIZE);

  // Outer reinforced chamfered frame
  aCtx.strokeStyle = '#303c4e';
  aCtx.lineWidth = 44;
  aCtx.strokeRect(22, 22, TEX_SIZE - 44, TEX_SIZE - 44);
  hCtx.strokeStyle = '#dcdcdc';
  hCtx.lineWidth = 44;
  hCtx.strokeRect(22, 22, TEX_SIZE - 44, TEX_SIZE - 44);
  rCtx.strokeStyle = '#454545';
  rCtx.lineWidth = 44;
  rCtx.strokeRect(22, 22, TEX_SIZE - 44, TEX_SIZE - 44);

  // Inner recessed containment cavity
  aCtx.fillStyle = '#131924';
  aCtx.fillRect(64, 64, TEX_SIZE - 128, TEX_SIZE - 128);
  hCtx.fillStyle = '#2c2c2c';
  hCtx.fillRect(64, 64, TEX_SIZE - 128, TEX_SIZE - 128);

  // Structural X-brace ribs
  aCtx.strokeStyle = '#273244';
  aCtx.lineWidth = 22;
  aCtx.beginPath();
  aCtx.moveTo(76, 76);
  aCtx.lineTo(TEX_SIZE - 76, TEX_SIZE - 76);
  aCtx.moveTo(TEX_SIZE - 76, 76);
  aCtx.lineTo(76, TEX_SIZE - 76);
  aCtx.stroke();

  hCtx.strokeStyle = '#b8b8b8';
  hCtx.lineWidth = 22;
  hCtx.beginPath();
  hCtx.moveTo(76, 76);
  hCtx.lineTo(TEX_SIZE - 76, TEX_SIZE - 76);
  hCtx.moveTo(TEX_SIZE - 76, 76);
  hCtx.lineTo(76, TEX_SIZE - 76);
  hCtx.stroke();

  // Central power core housing + glowing seam (white in emissiveMap so material.emissive tints it)
  aCtx.fillStyle = '#202b3c';
  aCtx.fillRect(184, 184, 144, 144);
  hCtx.fillStyle = '#d0d0d0';
  hCtx.fillRect(184, 184, 144, 144);

  eCtx.fillStyle = '#ffffff';
  eCtx.fillRect(198, 246, 116, 20);
  eCtx.fillRect(246, 198, 20, 116);
  // Corner charge slits
  eCtx.fillRect(72, 248, 38, 16);
  eCtx.fillRect(TEX_SIZE - 110, 248, 38, 16);

  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(198, 246, 116, 20);
  aCtx.fillRect(246, 198, 20, 116);

  return {
    map: finalizeTexture(albedoC, true, anisotropy, 1, 1),
    normalMap: buildNormalMapFromHeight(heightC, 2.6, anisotropy, 1, 1),
    roughnessMap: finalizeTexture(roughC, false, anisotropy, 1, 1),
    emissiveMap: finalizeTexture(emissiveC, true, anisotropy, 1, 1),
  };
}

/** Soft radial contact shadow decal texture */
function createContactShadowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(128);
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(2, 4, 9, 0.85)');
  grad.addColorStop(0.55, 'rgba(2, 4, 9, 0.42)');
  grad.addColorStop(1, 'rgba(2, 4, 9, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft radial glow sprite texture for steam plumes, embers, and volumetric light halos */
function createSoftGlowTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.35, 'rgba(220, 238, 255, 0.55)');
  grad.addColorStop(0.7, 'rgba(160, 195, 230, 0.16)');
  grad.addColorStop(1, 'rgba(120, 160, 210, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralMaterialLibrary(renderer: THREE.WebGLRenderer): MaterialLibrary {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackSet = (s: PBRTextureSet) => {
    textures.push(s.map, s.normalMap, s.roughnessMap);
    if (s.emissiveMap) textures.push(s.emissiveMap);
    return s;
  };

  const helipadSet = trackSet(createWetHelipadTextures(anisotropy, 7));
  const centerSet = trackSet(createHelipadCenterTextures(anisotropy));
  const gratingSet = trackSet(createGratingDeckTextures(anisotropy, 3));
  const concreteSet = trackSet(createBrutalistConcreteTextures(anisotropy, 2));
  const hazardSet = trackSet(createHazardArmorTextures(anisotropy));
  const conduitSet = trackSet(createTechConduitTextures(anisotropy));
  const crateSet = trackSet(createEnergyCrateTextures(anisotropy));

  const contactShadowTex = createContactShadowTexture();
  const softGlowTex = createSoftGlowTexture();
  textures.push(contactShadowTex, softGlowTex);

  const wetHelipad = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: helipadSet.map,
    normalMap: helipadSet.normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: helipadSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.34,
    envMapIntensity: 1.45,
  });

  const helipadCenterPlate = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: centerSet.map,
    normalMap: centerSet.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: centerSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.3,
    envMapIntensity: 1.35,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  const gratingDeck = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: gratingSet.map,
    normalMap: gratingSet.normalMap,
    normalScale: new THREE.Vector2(1.3, 1.3),
    roughnessMap: gratingSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.68,
    envMapIntensity: 1.25,
  });

  const brutalistConcrete = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: concreteSet.map,
    normalMap: concreteSet.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: concreteSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.12,
    envMapIntensity: 0.9,
  });

  const hazardArmor = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hazardSet.map,
    normalMap: hazardSet.normalMap,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: hazardSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.62,
    envMapIntensity: 1.2,
  });

  const techConduit = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: conduitSet.map,
    normalMap: conduitSet.normalMap,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: conduitSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.56,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: conduitSet.emissiveMap,
    emissiveIntensity: 1.7,
    envMapIntensity: 1.1,
  });

  const energyCrateCyan = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: crateSet.map,
    normalMap: crateSet.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: crateSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.55,
    emissive: new THREE.Color(0x00e5ff),
    emissiveMap: crateSet.emissiveMap,
    emissiveIntensity: 1.85,
    envMapIntensity: 1.15,
  });

  const energyCrateAmber = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: crateSet.map,
    normalMap: crateSet.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: crateSet.roughnessMap,
    roughness: 1.0,
    metalness: 0.55,
    emissive: new THREE.Color(0xff6a00),
    emissiveMap: crateSet.emissiveMap,
    emissiveIntensity: 1.95,
    envMapIntensity: 1.15,
  });

  const darkSteelTrim = new THREE.MeshStandardMaterial({
    color: 0x1e2736,
    roughness: 0.36,
    metalness: 0.82,
    envMapIntensity: 1.3,
  });

  materials.push(
    wetHelipad,
    helipadCenterPlate,
    gratingDeck,
    brutalistConcrete,
    hazardArmor,
    techConduit,
    energyCrateCyan,
    energyCrateAmber,
    darkSteelTrim,
  );

  return {
    wetHelipad,
    helipadCenterPlate,
    gratingDeck,
    brutalistConcrete,
    hazardArmor,
    techConduit,
    energyCrateCyan,
    energyCrateAmber,
    darkSteelTrim,
    contactShadowTex,
    softGlowTex,
    dispose: () => {
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
