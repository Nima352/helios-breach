/**
 * Zero-GC-friendly 2D Spatial Hash Grid covering the 48m x 48m Rain Deck arena
 * with 4m cells (12 x 12 = 144 buckets) for O(1) Boids separation, enemy collision,
 * Arc-SMG chain lightning lookups, Singularity pulls, and splash queries.
 */
export interface SpatialItem {
  id: string;
  x: number;
  z: number;
  radius: number;
}

export class SpatialHashGrid<T extends SpatialItem> {
  public readonly cellSize: number;
  public readonly minCoord: number;
  public readonly gridDim: number;
  private readonly buckets: T[][];
  private nodeCount = 0;

  constructor(arenaHalfExtent = 24, cellSize = 4) {
    this.cellSize = cellSize;
    this.minCoord = -arenaHalfExtent;
    this.gridDim = Math.ceil((arenaHalfExtent * 2) / cellSize);
    this.buckets = [];
    const total = this.gridDim * this.gridDim;
    for (let i = 0; i < total; i++) {
      this.buckets.push([]);
    }
  }

  public clear(): void {
    for (let i = 0; i < this.buckets.length; i++) {
      this.buckets[i].length = 0;
    }
    this.nodeCount = 0;
  }

  private toCell(coord: number): number {
    const idx = Math.floor((coord - this.minCoord) / this.cellSize);
    if (idx < 0) return 0;
    if (idx >= this.gridDim) return this.gridDim - 1;
    return idx;
  }

  public insert(item: T): void {
    const cx = this.toCell(item.x);
    const cz = this.toCell(item.z);
    this.buckets[cz * this.gridDim + cx].push(item);
    this.nodeCount++;
  }

  public getNodeCount(): number {
    return this.nodeCount;
  }

  /**
   * Appends all items within `radius` (circle-to-circle using item.radius) into `out`.
   * Reuses caller-provided array to maintain zero GC allocations inside the 60 FPS loop.
   */
  public queryRadius(x: number, z: number, radius: number, out: T[], excludeId?: string): T[] {
    out.length = 0;
    const minCx = this.toCell(x - radius - 1.5);
    const maxCx = this.toCell(x + radius + 1.5);
    const minCz = this.toCell(z - radius - 1.5);
    const maxCz = this.toCell(z + radius + 1.5);

    for (let cz = minCz; cz <= maxCz; cz++) {
      const rowOffset = cz * this.gridDim;
      for (let cx = minCx; cx <= maxCx; cx++) {
        const bucket = this.buckets[rowOffset + cx];
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (excludeId !== undefined && item.id === excludeId) continue;
          const dx = item.x - x;
          const dz = item.z - z;
          const maxR = radius + item.radius;
          if (dx * dx + dz * dz <= maxR * maxR) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }
}
