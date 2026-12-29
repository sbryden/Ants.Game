import { UNDERGROUND_CONFIG } from '../config/sim';
import { Egg } from './Egg';
import { Entrance } from './Entrance';
import { fallbackRandom, RandomFn } from './prng';
import { Queen } from './Queen';
import { ChamberRole, TileType } from './TileType';

export interface GridCoord {
  x: number;
  y: number;
}

const CARDINAL_DIRS = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
] as const;

const NEIGHBOR_8_DIRS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
] as const;

/**
 * UndergroundWorld - engine-agnostic side-view underground colony state.
 *
 * Uses flat typed arrays (~96 KB total for 128 × 96) completely decoupled from
 * the 100× expanded surface world dimensions.
 */
export class UndergroundWorld {
  public readonly width: number;
  public readonly height: number;
  public readonly tileSize: number;
  public readonly pixelWidth: number;
  public readonly pixelHeight: number;
  public readonly entrance: Entrance;

  /** Flat grid of TileType values indexed by y * width + x */
  public readonly tiles: Uint8Array;

  /** Flat grid of ChamberRole values indexed by y * width + x */
  public readonly chamberRoles: Uint8Array;

  /** BFS distance (in tiles) from each passable tile to the entrance (-1 = unreachable) */
  public readonly distanceToEntrance: Int16Array;

  private readonly bfsQueue: Int32Array;
  private navDirty: boolean = true;

  public queen: Queen | null = null;
  public eggs: Egg[] = [];
  private nextEggId: number = 0;

  /** Incremented on every terrain or chamber-role change so renderers redraw only when dirty */
  public revision: number = 0;

  /** Incremental tile counters (avoid scanning grid each tick) */
  public tunnelCount: number = 0;
  public chamberCount: number = 0;
  public storageTileCount: number = 0;
  public nurseryTileCount: number = 0;
  public totalExcavated: number = 0;
  public readonly totalDiggableSoil: number;

  /** Cached grid coordinates for the initial queen chamber and storage chamber */
  public queenChamberCenterX: number = 0;
  public queenChamberCenterY: number = 0;
  public storageChamberCenterX: number = 0;
  public storageChamberCenterY: number = 0;

  constructor(width: number, height: number, tileSize: number, entrance: Entrance) {
    this.width = width;
    this.height = height;
    this.tileSize = tileSize;
    this.pixelWidth = width * tileSize;
    this.pixelHeight = height * tileSize;
    this.entrance = entrance;

    const totalCells = width * height;
    this.tiles = new Uint8Array(totalCells);
    this.tiles.fill(TileType.DIRT);
    this.chamberRoles = new Uint8Array(totalCells);
    this.distanceToEntrance = new Int16Array(totalCells);
    this.distanceToEntrance.fill(-1);
    this.bfsQueue = new Int32Array(totalCells);

    const soilRows = Math.max(1, height - UNDERGROUND_CONFIG.SURFACE_SKY_ROWS - 1);
    this.totalDiggableSoil = width * soilRows;

    this.createInitialTunnel();
    this.ensureNavigationField();
  }

  /**
   * Build the starter cross-section:
   * - Sky rows at top (y < SURFACE_SKY_ROWS)
   * - Entrance opening on the surface line
   * - Vertical main shaft
   * - Horizontal tunnel right into the 5×3 QUEEN chamber
   * - Short left alcove into a 3×2 STORAGE chamber
   */
  private createInitialTunnel(): void {
    const skyRows = Math.min(UNDERGROUND_CONFIG.SURFACE_SKY_ROWS, this.height - 2);
    for (let y = 0; y < skyRows; y++) {
      for (let x = 0; x < this.width; x++) {
        this.setTile(x, y, TileType.SKY);
      }
    }

    const entranceX = Math.max(
      0,
      Math.min(this.width - 1, Math.floor(this.entrance.undergroundX / this.tileSize))
    );
    const entranceY = Math.max(
      0,
      Math.min(this.height - 1, Math.floor(this.entrance.undergroundY / this.tileSize))
    );

    this.setTile(entranceX, entranceY, TileType.ENTRANCE);

    // Vertical main shaft down from entrance
    const shaftDepth = UNDERGROUND_CONFIG.INITIAL_SHAFT_DEPTH;
    const junctionY = Math.min(this.height - 3, entranceY + shaftDepth);
    for (let y = entranceY + 1; y <= junctionY; y++) {
      this.setTile(entranceX, y, TileType.TUNNEL);
    }

    // Horizontal tunnel to the right leading into the queen chamber
    const tunnelLength = UNDERGROUND_CONFIG.INITIAL_TUNNEL_LENGTH;
    const queenX = Math.min(
      this.width - UNDERGROUND_CONFIG.INITIAL_CHAMBER_HALF_W - 2,
      entranceX + tunnelLength + UNDERGROUND_CONFIG.INITIAL_CHAMBER_HALF_W
    );
    for (let x = entranceX + 1; x <= queenX; x++) {
      this.setTile(x, junctionY, TileType.TUNNEL);
    }

    this.queenChamberCenterX = queenX;
    this.queenChamberCenterY = junctionY;
    const qHalfW = UNDERGROUND_CONFIG.INITIAL_CHAMBER_HALF_W;
    const qHalfH = UNDERGROUND_CONFIG.INITIAL_CHAMBER_HALF_H;
    for (let dy = -qHalfH; dy <= qHalfH; dy++) {
      for (let dx = -qHalfW; dx <= qHalfW; dx++) {
        const tx = queenX + dx;
        const ty = junctionY + dy;
        if (ty > skyRows) {
          this.setTile(tx, ty, TileType.CHAMBER);
          this.setChamberRole(tx, ty, ChamberRole.QUEEN);
        }
      }
    }

    // Short left tunnel into initial 3×2 storage alcove
    const storageOffset = UNDERGROUND_CONFIG.INITIAL_STORAGE_OFFSET_X;
    const storageCenterX = Math.max(3, entranceX + storageOffset);
    const storageCenterY = Math.min(this.height - 3, junctionY + 1);
    for (let x = entranceX - 1; x >= storageCenterX; x--) {
      this.setTile(x, junctionY, TileType.TUNNEL);
    }
    this.storageChamberCenterX = storageCenterX;
    this.storageChamberCenterY = storageCenterY;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = storageCenterX + dx;
        const ty = junctionY + dy;
        if (ty > skyRows) {
          this.setTile(tx, ty, TileType.CHAMBER);
          this.setChamberRole(tx, ty, ChamberRole.STORAGE);
        }
      }
    }
  }

  public isInBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  public getTile(x: number, y: number): TileType {
    if (!this.isInBounds(x, y)) {
      return TileType.DIRT;
    }
    return this.tiles[y * this.width + x] as TileType;
  }

  public setTile(x: number, y: number, type: TileType): void {
    if (!this.isInBounds(x, y)) return;
    const idx = y * this.width + x;
    const prev = this.tiles[idx] as TileType;
    if (prev === type) return;

    this.adjustTileCounts(prev, -1);
    this.tiles[idx] = type;
    this.adjustTileCounts(type, 1);

    // Clear chamber role if tile is no longer a chamber
    if (type !== TileType.CHAMBER && (this.chamberRoles[idx] as ChamberRole) !== ChamberRole.NONE) {
      this.setChamberRole(x, y, ChamberRole.NONE);
    }

    this.navDirty = true;
    this.revision++;
  }

  private adjustTileCounts(type: TileType, delta: number): void {
    if (type === TileType.TUNNEL) {
      this.tunnelCount += delta;
      this.totalExcavated += delta;
    } else if (type === TileType.CHAMBER) {
      this.chamberCount += delta;
      this.totalExcavated += delta;
    }
  }

  public getChamberRole(x: number, y: number): ChamberRole {
    if (!this.isInBounds(x, y)) {
      return ChamberRole.NONE;
    }
    return this.chamberRoles[y * this.width + x] as ChamberRole;
  }

  public setChamberRole(x: number, y: number, role: ChamberRole): void {
    if (!this.isInBounds(x, y)) return;
    const idx = y * this.width + x;
    const prev = this.chamberRoles[idx] as ChamberRole;
    if (prev === role) return;

    if (prev === ChamberRole.STORAGE) this.storageTileCount--;
    else if (prev === ChamberRole.NURSERY) this.nurseryTileCount--;

    this.chamberRoles[idx] = role;

    if (role === ChamberRole.STORAGE) this.storageTileCount++;
    else if (role === ChamberRole.NURSERY) this.nurseryTileCount++;

    this.revision++;
  }

  public worldToGrid(worldX: number, worldY: number): GridCoord {
    return {
      x: Math.floor(worldX / this.tileSize),
      y: Math.floor(worldY / this.tileSize),
    };
  }

  public gridToWorld(gridX: number, gridY: number): { x: number; y: number } {
    return {
      x: gridX * this.tileSize + this.tileSize * 0.5,
      y: gridY * this.tileSize + this.tileSize * 0.5,
    };
  }

  public isPassable(x: number, y: number): boolean {
    const tile = this.getTile(x, y);
    return tile === TileType.TUNNEL || tile === TileType.CHAMBER || tile === TileType.ENTRANCE;
  }

  public isDiggable(x: number, y: number): boolean {
    return y > UNDERGROUND_CONFIG.SURFACE_SKY_ROWS && this.getTile(x, y) === TileType.DIRT;
  }

  /**
   * Recompute BFS distance-to-entrance across passable tiles when terrain has changed.
   * Uses a pre-allocated Int32Array queue for zero heap allocations.
   */
  public ensureNavigationField(): void {
    if (!this.navDirty) return;
    this.navDirty = false;

    const dist = this.distanceToEntrance;
    dist.fill(-1);

    const entranceX = Math.max(
      0,
      Math.min(this.width - 1, Math.floor(this.entrance.undergroundX / this.tileSize))
    );
    const entranceY = Math.max(
      0,
      Math.min(this.height - 1, Math.floor(this.entrance.undergroundY / this.tileSize))
    );
    const startIdx = entranceY * this.width + entranceX;

    let head = 0;
    let tail = 0;
    dist[startIdx] = 0;
    this.bfsQueue[tail++] = startIdx;

    const w = this.width;
    const h = this.height;
    const tiles = this.tiles;

    while (head < tail) {
      const idx = this.bfsQueue[head++] as number;
      const cx = idx % w;
      const cy = (idx - cx) / w;
      const nextDist = (dist[idx] as number) + 1;

      if (cy > 0) {
        const nIdx = idx - w;
        const t = tiles[nIdx] as TileType;
        if (
          dist[nIdx] === -1 &&
          (t === TileType.TUNNEL || t === TileType.CHAMBER || t === TileType.ENTRANCE)
        ) {
          dist[nIdx] = nextDist;
          this.bfsQueue[tail++] = nIdx;
        }
      }
      if (cy < h - 1) {
        const nIdx = idx + w;
        const t = tiles[nIdx] as TileType;
        if (
          dist[nIdx] === -1 &&
          (t === TileType.TUNNEL || t === TileType.CHAMBER || t === TileType.ENTRANCE)
        ) {
          dist[nIdx] = nextDist;
          this.bfsQueue[tail++] = nIdx;
        }
      }
      if (cx > 0) {
        const nIdx = idx - 1;
        const t = tiles[nIdx] as TileType;
        if (
          dist[nIdx] === -1 &&
          (t === TileType.TUNNEL || t === TileType.CHAMBER || t === TileType.ENTRANCE)
        ) {
          dist[nIdx] = nextDist;
          this.bfsQueue[tail++] = nIdx;
        }
      }
      if (cx < w - 1) {
        const nIdx = idx + 1;
        const t = tiles[nIdx] as TileType;
        if (
          dist[nIdx] === -1 &&
          (t === TileType.TUNNEL || t === TileType.CHAMBER || t === TileType.ENTRANCE)
        ) {
          dist[nIdx] = nextDist;
          this.bfsQueue[tail++] = nIdx;
        }
      }
    }
  }

  /**
   * Write the adjacent passable tile closest to the entrance into `out`.
   * Returns true if a step toward the entrance exists.
   */
  public getStepTowardEntrance(gridX: number, gridY: number, out: GridCoord): boolean {
    this.ensureNavigationField();

    if (!this.isInBounds(gridX, gridY)) return false;
    const currentDist = this.distanceToEntrance[gridY * this.width + gridX] ?? -1;
    let bestDist = currentDist >= 0 ? currentDist : Number.MAX_SAFE_INTEGER;
    let bestX = -1;
    let bestY = -1;

    for (let i = 0; i < CARDINAL_DIRS.length; i++) {
      const dir = CARDINAL_DIRS[i] as readonly [number, number];
      const nx = gridX + dir[0];
      const ny = gridY + dir[1];
      if (!this.isInBounds(nx, ny)) continue;
      const nd = this.distanceToEntrance[ny * this.width + nx] ?? -1;
      if (nd >= 0 && nd < bestDist) {
        bestDist = nd;
        bestX = nx;
        bestY = ny;
      }
    }

    if (bestX === -1) return false;
    out.x = bestX;
    out.y = bestY;
    return true;
  }

  /**
   * Write a randomly selected passable adjacent tile (4-directional, fallback 8-directional) into `out`.
   */
  public pickPassableNeighbor(
    gridX: number,
    gridY: number,
    rng: RandomFn,
    out: GridCoord
  ): boolean {
    let count = 0;
    let chosenX = -1;
    let chosenY = -1;

    // Reservoir sampling over cardinal neighbors (zero allocations)
    for (let i = 0; i < CARDINAL_DIRS.length; i++) {
      const dir = CARDINAL_DIRS[i] as readonly [number, number];
      const nx = gridX + dir[0];
      const ny = gridY + dir[1];
      if (this.isPassable(nx, ny)) {
        count++;
        if (count === 1 || rng() < 1 / count) {
          chosenX = nx;
          chosenY = ny;
        }
      }
    }

    if (count === 0) {
      for (let i = 0; i < NEIGHBOR_8_DIRS.length; i++) {
        const dir = NEIGHBOR_8_DIRS[i] as readonly [number, number];
        const nx = gridX + dir[0];
        const ny = gridY + dir[1];
        if (this.isPassable(nx, ny)) {
          count++;
          if (count === 1 || rng() < 1 / count) {
            chosenX = nx;
            chosenY = ny;
          }
        }
      }
    }

    if (chosenX === -1) return false;
    out.x = chosenX;
    out.y = chosenY;
    return true;
  }

  /**
   * Find the nearest passable tile to `(gridX, gridY)` and write it to `out`.
   */
  public findNearestPassableTile(
    gridX: number,
    gridY: number,
    out: GridCoord,
    maxRadius: number = 6
  ): boolean {
    if (this.isPassable(gridX, gridY)) {
      out.x = gridX;
      out.y = gridY;
      return true;
    }

    let bestDistSq = Number.MAX_SAFE_INTEGER;
    let bestX = -1;
    let bestY = -1;

    for (let radius = 1; radius <= maxRadius; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
          const tx = gridX + dx;
          const ty = gridY + dy;
          if (this.isPassable(tx, ty)) {
            const distSq = dx * dx + dy * dy;
            if (distSq < bestDistSq) {
              bestDistSq = distSq;
              bestX = tx;
              bestY = ty;
            }
          }
        }
      }
      if (bestX !== -1) {
        out.x = bestX;
        out.y = bestY;
        return true;
      }
    }

    return false;
  }

  /**
   * Promote a dug tile into an emergent chamber when surrounded by enough passable neighbors.
   * Assigns `preferredRole` only when the tile currently has ChamberRole.NONE (never overwrites QUEEN).
   */
  public classifyEmergentChamber(
    gridX: number,
    gridY: number,
    preferredRole: ChamberRole
  ): boolean {
    if (!this.isInBounds(gridX, gridY)) return false;
    const tile = this.getTile(gridX, gridY);
    if (tile !== TileType.TUNNEL && tile !== TileType.CHAMBER) return false;

    let passableNeighbors = 0;
    for (let i = 0; i < NEIGHBOR_8_DIRS.length; i++) {
      const dir = NEIGHBOR_8_DIRS[i] as readonly [number, number];
      if (this.isPassable(gridX + dir[0], gridY + dir[1])) {
        passableNeighbors++;
      }
    }

    if (passableNeighbors >= UNDERGROUND_CONFIG.CHAMBER_MIN_NEIGHBORS) {
      if (tile !== TileType.CHAMBER) {
        this.setTile(gridX, gridY, TileType.CHAMBER);
      }
      const existingRole = this.getChamberRole(gridX, gridY);
      if (existingRole === ChamberRole.NONE && preferredRole !== ChamberRole.NONE) {
        this.setChamberRole(gridX, gridY, preferredRole);
      }
      return true;
    }

    return false;
  }

  /**
   * Spawn the queen centered in the initial queen chamber.
   */
  public spawnQueen(colonyId: number): Queen {
    const pos = this.gridToWorld(this.queenChamberCenterX, this.queenChamberCenterY);
    this.queen = new Queen(0, pos.x, pos.y, colonyId);
    return this.queen;
  }

  /**
   * Place a new egg in a NURSERY chamber tile if available, otherwise near the queen.
   * Respects UNDERGROUND_CONFIG.MAX_EGGS and uses seeded RNG for subtle organic jitter.
   */
  public layEgg(colonyId: number, rng: RandomFn = fallbackRandom): Egg | null {
    if (!this.queen || this.eggs.length >= UNDERGROUND_CONFIG.MAX_EGGS) {
      return null;
    }

    const queenGrid = this.worldToGrid(this.queen.x, this.queen.y);
    const tileSize = this.tileSize;
    const halfTile = tileSize * 0.5;
    const eggSpacing = tileSize * 0.4;
    let chosenX = -1;
    let chosenY = -1;
    let nurseryMatchCount = 0;

    // Prefer an unoccupied nursery tile if any exist (inline coordinate math: zero allocations)
    if (this.nurseryTileCount > 0) {
      const startY = UNDERGROUND_CONFIG.SURFACE_SKY_ROWS + 1;
      for (let y = startY; y < this.height; y++) {
        const py = y * tileSize + halfTile;
        const rowOffset = y * this.width;
        for (let x = 0; x < this.width; x++) {
          if ((this.chamberRoles[rowOffset + x] as ChamberRole) !== ChamberRole.NURSERY) continue;
          const px = x * tileSize + halfTile;
          if (!this.hasEggNear(px, py, eggSpacing)) {
            nurseryMatchCount++;
            if (nurseryMatchCount === 1 || rng() < 1 / nurseryMatchCount) {
              chosenX = px;
              chosenY = py;
            }
          }
        }
      }
    }

    // Fallback: chamber tile near the queen
    if (chosenX === -1) {
      for (let radius = 0; radius <= 3 && chosenX === -1; radius++) {
        for (let dy = -radius; dy <= radius && chosenX === -1; dy++) {
          for (let dx = -radius; dx <= radius && chosenX === -1; dx++) {
            const tx = queenGrid.x + dx;
            const ty = queenGrid.y + dy;
            if (this.getTile(tx, ty) !== TileType.CHAMBER) continue;
            const px = tx * tileSize + halfTile;
            const py = ty * tileSize + halfTile;
            if (!this.hasEggNear(px, py, eggSpacing)) {
              chosenX = px;
              chosenY = py;
            }
          }
        }
      }
    }

    if (chosenX === -1) {
      return null;
    }

    const jitter = (rng() - 0.5) * this.tileSize * 0.35;
    const jitterY = (rng() - 0.5) * this.tileSize * 0.35;
    const egg = new Egg(this.nextEggId++, chosenX + jitter, chosenY + jitterY, colonyId);
    this.eggs.push(egg);
    return egg;
  }

  private hasEggNear(x: number, y: number, radius: number): boolean {
    const rSq = radius * radius;
    for (let i = 0; i < this.eggs.length; i++) {
      const egg = this.eggs[i];
      if (!egg) continue;
      const dx = egg.x - x;
      const dy = egg.y - y;
      if (dx * dx + dy * dy < rSq) {
        return true;
      }
    }
    return false;
  }
}
