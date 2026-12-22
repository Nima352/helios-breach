import type { AABB2D, GraphicsPreset, GraphicsSettings } from '../../types/game';

export interface Vec2 {
  x: number;
  z: number;
}

export interface RayHit2D {
  t: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
  boxId: string;
}

export const PRESET_CONFIGS: Record<GraphicsPreset, GraphicsSettings> = {
  low: {
    preset: 'low',
    pixelRatioCap: 1.0,
    resolutionScale: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 0,
    shadowSoft: false,
    bloomEnabled: false,
    bloomStrength: 0.0,
    cinematicShaderEnabled: false,
    vignetteGrainEnabled: false,
    cameraShakeEnabled: true,
    rainCount: 400,
    rippleCount: 40,
    maxDynamicLights: 2,
  },
  medium: {
    preset: 'medium',
    pixelRatioCap: 1.25,
    resolutionScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowSoft: false,
    bloomEnabled: true,
    bloomStrength: 0.55,
    cinematicShaderEnabled: false,
    vignetteGrainEnabled: false,
    cameraShakeEnabled: true,
    rainCount: 1000,
    rippleCount: 100,
    maxDynamicLights: 4,
  },
  high: {
    preset: 'high',
    pixelRatioCap: 1.5,
    resolutionScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    shadowSoft: true,
    bloomEnabled: true,
    bloomStrength: 0.65,
    cinematicShaderEnabled: true,
    vignetteGrainEnabled: true,
    cameraShakeEnabled: true,
    rainCount: 2000,
    rippleCount: 180,
    maxDynamicLights: 6,
  },
  ultra: {
    preset: 'ultra',
    pixelRatioCap: 2.0,
    resolutionScale: 1.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    shadowSoft: true,
    bloomEnabled: true,
    bloomStrength: 0.72,
    cinematicShaderEnabled: true,
    vignetteGrainEnabled: true,
    cameraShakeEnabled: true,
    rainCount: 3500,
    rippleCount: 300,
    maxDynamicLights: 8,
  },
};

export function createSettingsForPreset(
  preset: GraphicsPreset,
  overrides?: Partial<GraphicsSettings>,
): GraphicsSettings {
  return {
    ...PRESET_CONFIGS[preset],
    ...overrides,
    preset,
  };
}

/**
 * Resolves circle vs AABB collisions in XZ plane with smooth wall-sliding.
 * Iterates twice to handle corner wedging cleanly without snagging.
 */
export function resolveCircleAABBs(
  pos: Vec2,
  radius: number,
  boxes: readonly AABB2D[],
  arenaHalfExtent: number,
): Vec2 {
  let x = pos.x;
  let z = pos.z;

  const limit = arenaHalfExtent - radius;
  x = Math.max(-limit, Math.min(limit, x));
  z = Math.max(-limit, Math.min(limit, z));

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      const closestX = Math.max(b.minX, Math.min(x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(z, b.maxZ));

      const dx = x - closestX;
      const dz = z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          x += (dx / dist) * overlap;
          z += (dz / dist) * overlap;
        } else {
          // Center is inside box; push out along minimum penetration axis
          const penLeft = Math.abs(x - b.minX);
          const penRight = Math.abs(b.maxX - x);
          const penTop = Math.abs(z - b.minZ);
          const penBottom = Math.abs(b.maxZ - z);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);

          if (minPen === penLeft) x = b.minX - radius;
          else if (minPen === penRight) x = b.maxX + radius;
          else if (minPen === penTop) z = b.minZ - radius;
          else z = b.maxZ + radius;
        }
      }
    }

    x = Math.max(-limit, Math.min(limit, x));
    z = Math.max(-limit, Math.min(limit, z));
  }

  return { x, z };
}

/**
 * Ray-vs-AABB slab intersection in XZ plane.
 * Direction (dirX, dirZ) must be normalized.
 */
export function raycastAABBs2D(
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
  maxDistance: number,
  boxes: readonly AABB2D[],
  minHeight = 0.2,
): RayHit2D | null {
  let closestT = maxDistance;
  let hit: RayHit2D | null = null;

  const invX = Math.abs(dirX) > 1e-8 ? 1 / dirX : Number.POSITIVE_INFINITY;
  const invZ = Math.abs(dirZ) > 1e-8 ? 1 / dirZ : Number.POSITIVE_INFINITY;

  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (b.height < minHeight) continue;

    let tmin = 0;
    let tmax = closestT;
    let hitNx = 0;
    let hitNz = 0;

    if (Number.isFinite(invX)) {
      const tx1 = (b.minX - originX) * invX;
      const tx2 = (b.maxX - originX) * invX;
      const tNearX = Math.min(tx1, tx2);
      const tFarX = Math.max(tx1, tx2);
      if (tNearX > tmin) {
        tmin = tNearX;
        hitNx = dirX > 0 ? -1 : 1;
        hitNz = 0;
      }
      tmax = Math.min(tmax, tFarX);
      if (tmin > tmax) continue;
    } else if (originX < b.minX || originX > b.maxX) {
      continue;
    }

    if (Number.isFinite(invZ)) {
      const tz1 = (b.minZ - originZ) * invZ;
      const tz2 = (b.maxZ - originZ) * invZ;
      const tNearZ = Math.min(tz1, tz2);
      const tFarZ = Math.max(tz1, tz2);
      if (tNearZ > tmin) {
        tmin = tNearZ;
        hitNx = 0;
        hitNz = dirZ > 0 ? -1 : 1;
      }
      tmax = Math.min(tmax, tFarZ);
      if (tmin > tmax) continue;
    } else if (originZ < b.minZ || originZ > b.maxZ) {
      continue;
    }

    if (tmin >= 0 && tmin < closestT) {
      closestT = tmin;
      hit = {
        t: tmin,
        x: originX + dirX * tmin,
        z: originZ + dirZ * tmin,
        nx: hitNx,
        nz: hitNz,
        boxId: b.id,
      };
    }
  }

  return hit;
}

/**
 * Checks whether a target circle lies inside a melee sweep arc.
 * halfArcRad is half of the total swing angle (e.g., 65 deg = 130 deg total sweep).
 */
export function isTargetInMeleeArc(
  originX: number,
  originZ: number,
  aimDirX: number,
  aimDirZ: number,
  targetX: number,
  targetZ: number,
  targetRadius: number,
  reach: number,
  halfArcRad: number,
): boolean {
  const dx = targetX - originX;
  const dz = targetZ - originZ;
  const distSq = dx * dx + dz * dz;
  const maxReach = reach + targetRadius;
  if (distSq > maxReach * maxReach) return false;
  if (distSq < 1e-6) return true;

  const dist = Math.sqrt(distSq);
  const dot = (dx * aimDirX + dz * aimDirZ) / dist;
  // Slightly generous angular forgiveness when target is very close
  const angularBonus = dist < targetRadius * 1.4 ? 0.35 : 0;
  return dot >= Math.cos(Math.min(Math.PI, halfArcRad + angularBonus));
}

/**
 * Computes shortest signed angle difference between two yaw angles in radians (-PI..PI).
 */
export function shortestAngleDelta(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}
