import type { AABB2D } from '../../types/game';

const GRID_SIZE = 48; // 48 x 48 cells at 1m resolution covering [-24, +24]
const HALF_EXTENT = 24;
const UNREACHABLE = 0xffff;

export interface FlowVector2D {
  x: number;
  z: number;
}

/**
 * Real-time 48x48 (1m cell) Grid Flow-Field Navigator.
 * - Syncs solid obstacle cells from RainDeckSector walls, Drop-Pod, and intact destructible cover.
 * - Dynamically opens cells to walkable the moment concrete cover breaks into rubble!
 * - Recomputes BFS integration + smooth gradient vectors at ~10 Hz (or when player changes cell).
 */
export class NavigationSystem {
  public readonly gridSize = GRID_SIZE;
  public readonly halfExtent = HALF_EXTENT;

  private readonly blocked = new Uint8Array(GRID_SIZE * GRID_SIZE);
  private readonly costField = new Uint16Array(GRID_SIZE * GRID_SIZE);
  private readonly flowX = new Float32Array(GRID_SIZE * GRID_SIZE);
  private readonly flowZ = new Float32Array(GRID_SIZE * GRID_SIZE);
  private readonly bfsQueue = new Int32Array(GRID_SIZE * GRID_SIZE);

  private obstaclesDirty = true;
  private lastGoalCellX = -999;
  private lastGoalCellZ = -999;
  private rebuildTimer = 0;
  private lastComputeMs = 0;

  public worldToCell(coord: number): number {
    const c = Math.floor(coord + HALF_EXTENT);
    if (c < 0) return 0;
    if (c >= GRID_SIZE) return GRID_SIZE - 1;
    return c;
  }

  public cellToWorldCenter(cell: number): number {
    return cell - HALF_EXTENT + 0.5;
  }

  public isCellBlocked(cx: number, cz: number): boolean {
    if (cx < 0 || cx >= GRID_SIZE || cz < 0 || cz >= GRID_SIZE) return true;
    return this.blocked[cz * GRID_SIZE + cx] === 1;
  }

  public isWorldBlocked(x: number, z: number): boolean {
    return this.isCellBlocked(this.worldToCell(x), this.worldToCell(z));
  }

  public markObstaclesDirty(): void {
    this.obstaclesDirty = true;
  }

  public getLastComputeMs(): number {
    return this.lastComputeMs;
  }

  /**
   * Re-rasterizes active AABB obstacles into the 48x48 navigation grid.
   * Ignores low/destroyed cover (Stage 3) and small non-blocking hazards so enemies navigate cleanly.
   */
  public syncObstacles(colliders: readonly AABB2D[]): void {
    this.blocked.fill(0);

    // Outer 1-cell border margin keeps agents smoothly inside railings (arenaHalfExtent = 23)
    for (let i = 0; i < GRID_SIZE; i++) {
      this.blocked[i] = 1;
      this.blocked[(GRID_SIZE - 1) * GRID_SIZE + i] = 1;
      this.blocked[i * GRID_SIZE] = 1;
      this.blocked[i * GRID_SIZE + (GRID_SIZE - 1)] = 1;
    }

    const pad = 0.22;
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.isDummy || box.isHazard) continue;
      if (box.isCover && box.damageStage === 3) continue;

      const minCx = Math.max(0, Math.floor(box.minX - pad + HALF_EXTENT));
      const maxCx = Math.min(GRID_SIZE - 1, Math.floor(box.maxX + pad + HALF_EXTENT));
      const minCz = Math.max(0, Math.floor(box.minZ - pad + HALF_EXTENT));
      const maxCz = Math.min(GRID_SIZE - 1, Math.floor(box.maxZ + pad + HALF_EXTENT));

      for (let cz = minCz; cz <= maxCz; cz++) {
        const row = cz * GRID_SIZE;
        for (let cx = minCx; cx <= maxCx; cx++) {
          this.blocked[row + cx] = 1;
        }
      }
    }

    this.obstaclesDirty = false;
  }

  /**
   * Updates the BFS flow-field toward (goalX, goalZ) at ~10 Hz or immediately if
   * obstacles changed (e.g., cover destroyed!) or target changed grid cell.
   */
  public update(dt: number, goalX: number, goalZ: number, colliders: readonly AABB2D[]): void {
    this.rebuildTimer += dt;
    const gx = this.worldToCell(goalX);
    const gz = this.worldToCell(goalZ);

    const needsRebuild =
      this.obstaclesDirty ||
      gx !== this.lastGoalCellX ||
      gz !== this.lastGoalCellZ ||
      this.rebuildTimer >= 0.1;

    if (!needsRebuild) return;

    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;

    if (this.obstaclesDirty) {
      this.syncObstacles(colliders);
    }

    this.computeFlowField(gx, gz);
    this.lastGoalCellX = gx;
    this.lastGoalCellZ = gz;
    this.rebuildTimer = 0;

    if (typeof performance !== 'undefined') {
      this.lastComputeMs = performance.now() - t0;
    }
  }

  public computeFlowField(goalCx: number, goalCz: number): void {
    this.costField.fill(UNREACHABLE);

    // If player stands on edge of a blocked cell, find nearest open cell within 1-2 ring
    let startX = goalCx;
    let startZ = goalCz;
    if (this.isCellBlocked(startX, startZ)) {
      let found = false;
      for (let r = 1; r <= 3 && !found; r++) {
        for (let dz = -r; dz <= r && !found; dz++) {
          for (let dx = -r; dx <= r && !found; dx++) {
            if (!this.isCellBlocked(goalCx + dx, goalCz + dz)) {
              startX = goalCx + dx;
              startZ = goalCz + dz;
              found = true;
            }
          }
        }
      }
      if (!found) return;
    }

    const startIdx = startZ * GRID_SIZE + startX;
    this.costField[startIdx] = 0;

    let head = 0;
    let tail = 0;
    this.bfsQueue[tail++] = startIdx;

    // 4-connected BFS (with subtle wall-proximity cost penalty to keep agents off sharp corners)
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    while (head < tail) {
      const curr = this.bfsQueue[head++];
      const cx = curr % GRID_SIZE;
      const cz = (curr - cx) / GRID_SIZE;
      const nextCost = this.costField[curr] + 1;

      for (let d = 0; d < 4; d++) {
        const nx = cx + dirs[d][0];
        const nz = cz + dirs[d][1];
        if (nx < 0 || nx >= GRID_SIZE || nz < 0 || nz >= GRID_SIZE) continue;
        const nIdx = nz * GRID_SIZE + nx;
        if (this.blocked[nIdx] === 1) continue;
        if (nextCost < this.costField[nIdx]) {
          this.costField[nIdx] = nextCost;
          this.bfsQueue[tail++] = nIdx;
        }
      }
    }

    // Build smooth 8-neighbor flow gradient vectors with wall-push whisker bias
    for (let cz = 1; cz < GRID_SIZE - 1; cz++) {
      const row = cz * GRID_SIZE;
      for (let cx = 1; cx < GRID_SIZE - 1; cx++) {
        const idx = row + cx;
        if (this.blocked[idx] === 1 || this.costField[idx] === UNREACHABLE) {
          this.flowX[idx] = 0;
          this.flowZ[idx] = 0;
          continue;
        }

        const cSelf = this.costField[idx];
        const cL = this.blocked[idx - 1] ? cSelf + 2 : this.costField[idx - 1];
        const cR = this.blocked[idx + 1] ? cSelf + 2 : this.costField[idx + 1];
        const cU = this.blocked[idx - GRID_SIZE] ? cSelf + 2 : this.costField[idx - GRID_SIZE];
        const cD = this.blocked[idx + GRID_SIZE] ? cSelf + 2 : this.costField[idx + GRID_SIZE];

        let vx = cL - cR;
        let vz = cU - cD;

        // If gradient cancels near local tie, pick lowest cost 8-neighbor directly
        if (Math.abs(vx) < 0.01 && Math.abs(vz) < 0.01) {
          let bestC = cSelf;
          for (let dz = -1; dz <= 1; dz++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (dx === 0 && dz === 0) continue;
              const nIdx = (cz + dz) * GRID_SIZE + (cx + dx);
              if (this.blocked[nIdx] === 1) continue;
              // Prevent diagonal corner cutting through blocked orthogonal cells
              if (dx !== 0 && dz !== 0) {
                if (this.blocked[row + cx + dx] === 1 || this.blocked[(cz + dz) * GRID_SIZE + cx] === 1) {
                  continue;
                }
              }
              if (this.costField[nIdx] < bestC) {
                bestC = this.costField[nIdx];
                vx = dx;
                vz = dz;
              }
            }
          }
        }

        const len = Math.hypot(vx, vz);
        if (len > 0.001) {
          this.flowX[idx] = vx / len;
          this.flowZ[idx] = vz / len;
        } else {
          this.flowX[idx] = 0;
          this.flowZ[idx] = 0;
        }
      }
    }
  }

  public getCostAtWorld(x: number, z: number): number {
    const cx = this.worldToCell(x);
    const cz = this.worldToCell(z);
    return this.costField[cz * GRID_SIZE + cx];
  }

  /**
   * Samples smooth flow-field vector at world (x, z) with wall-avoidance nudge.
   */
  public sampleFlow(x: number, z: number, out: FlowVector2D): FlowVector2D {
    const cx = this.worldToCell(x);
    const cz = this.worldToCell(z);
    const idx = cz * GRID_SIZE + cx;

    let fx = this.flowX[idx];
    let fz = this.flowZ[idx];

    // If standing inside a blocked edge cell, push toward open neighbor
    if (Math.abs(fx) < 0.01 && Math.abs(fz) < 0.01) {
      let bestCost = UNREACHABLE;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nx >= GRID_SIZE || nz < 0 || nz >= GRID_SIZE) continue;
          const nIdx = nz * GRID_SIZE + nx;
          if (this.blocked[nIdx] === 0 && this.costField[nIdx] < bestCost) {
            bestCost = this.costField[nIdx];
            fx = dx;
            fz = dz;
          }
        }
      }
      const len = Math.hypot(fx, fz);
      if (len > 0.001) {
        fx /= len;
        fz /= len;
      }
    }

    out.x = fx;
    out.z = fz;
    return out;
  }
}
