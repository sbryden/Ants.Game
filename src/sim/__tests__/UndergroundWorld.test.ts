import { describe, expect, it } from 'vitest';
import { UNDERGROUND_CONFIG } from '../../config/sim';
import { createEntrance } from '../Entrance';
import { createSeededRandom } from '../prng';
import { ChamberRole, TileType } from '../TileType';
import { UndergroundWorld } from '../UndergroundWorld';

function createTestUnderground(): UndergroundWorld {
  const tileSize = UNDERGROUND_CONFIG.TILE_SIZE;
  const ex = Math.floor(UNDERGROUND_CONFIG.GRID_WIDTH / 2);
  const ey = UNDERGROUND_CONFIG.SURFACE_SKY_ROWS;
  const entrance = createEntrance(500, 500, ex * tileSize + tileSize / 2, ey * tileSize + tileSize / 2);
  return new UndergroundWorld(
    UNDERGROUND_CONFIG.GRID_WIDTH,
    UNDERGROUND_CONFIG.GRID_HEIGHT,
    tileSize,
    entrance
  );
}

describe('UndergroundWorld', () => {
  it('initializes sky, entrance, vertical shaft, queen chamber, and storage alcove', () => {
    const uw = createTestUnderground();
    const entranceGrid = uw.worldToGrid(uw.entrance.undergroundX, uw.entrance.undergroundY);

    expect(uw.getTile(0, 0)).toBe(TileType.SKY);
    expect(uw.getTile(entranceGrid.x, entranceGrid.y)).toBe(TileType.ENTRANCE);
    expect(uw.getTile(entranceGrid.x, entranceGrid.y + 1)).toBe(TileType.TUNNEL);
    expect(uw.tunnelCount).toBeGreaterThan(0);
    expect(uw.chamberCount).toBeGreaterThan(0);
    expect(uw.storageTileCount).toBeGreaterThan(0);
    expect(uw.getChamberRole(uw.queenChamberCenterX, uw.queenChamberCenterY)).toBe(
      ChamberRole.QUEEN
    );
    expect(uw.getChamberRole(uw.storageChamberCenterX, uw.storageChamberCenterY)).toBe(
      ChamberRole.STORAGE
    );
    expect(uw.isDiggable(entranceGrid.x, UNDERGROUND_CONFIG.SURFACE_SKY_ROWS - 1)).toBe(false);
    expect(uw.isDiggable(entranceGrid.x, UNDERGROUND_CONFIG.SURFACE_SKY_ROWS)).toBe(false);
  });

  it('computes BFS distance-to-entrance gradient so ants can climb out of any connected tile', () => {
    const uw = createTestUnderground();
    const entranceGrid = uw.worldToGrid(uw.entrance.undergroundX, uw.entrance.undergroundY);
    const out = { x: 0, y: 0 };

    let x = uw.queenChamberCenterX;
    let y = uw.queenChamberCenterY;
    const distStart = uw.distanceToEntrance[y * uw.width + x] ?? -1;
    expect(distStart).toBeGreaterThan(0);

    let steps = 0;
    while ((x !== entranceGrid.x || y !== entranceGrid.y) && steps < 100) {
      const ok = uw.getStepTowardEntrance(x, y, out);
      expect(ok).toBe(true);
      x = out.x;
      y = out.y;
      steps++;
    }

    expect(x).toBe(entranceGrid.x);
    expect(y).toBe(entranceGrid.y);
    expect(steps).toBe(distStart);
  });

  it('tracks revision bumps and updates cached counters on tile and chamber role mutations', () => {
    const uw = createTestUnderground();
    const rev0 = uw.revision;
    const tunnel0 = uw.tunnelCount;
    const nursery0 = uw.nurseryTileCount;

    const tx = 10;
    const ty = UNDERGROUND_CONFIG.SURFACE_SKY_ROWS + 10;
    expect(uw.getTile(tx, ty)).toBe(TileType.DIRT);

    uw.setTile(tx, ty, TileType.TUNNEL);
    expect(uw.tunnelCount).toBe(tunnel0 + 1);
    expect(uw.revision).toBe(rev0 + 1);

    uw.setTile(tx, ty, TileType.CHAMBER);
    uw.setChamberRole(tx, ty, ChamberRole.NURSERY);
    expect(uw.tunnelCount).toBe(tunnel0);
    expect(uw.nurseryTileCount).toBe(nursery0 + 1);

    // Reverting to DIRT clears chamber role and decrements nurseryTileCount
    uw.setTile(tx, ty, TileType.DIRT);
    expect(uw.getChamberRole(tx, ty)).toBe(ChamberRole.NONE);
    expect(uw.nurseryTileCount).toBe(nursery0);
  });

  it('spawns queen, lays eggs respecting MAX_EGGS, and classifies emergent chambers without overwriting QUEEN', () => {
    const uw = createTestUnderground();
    const rng = createSeededRandom(42);
    const queen = uw.spawnQueen(0);

    expect(queen.x).toBeCloseTo(uw.gridToWorld(uw.queenChamberCenterX, uw.queenChamberCenterY).x);

    // First egg placed in queen chamber
    const firstEgg = uw.layEgg(0, rng);
    expect(firstEgg).not.toBeNull();
    expect(uw.eggs.length).toBe(1);

    // Emergent chamber promotion never overwrites ChamberRole.QUEEN
    uw.classifyEmergentChamber(uw.queenChamberCenterX, uw.queenChamberCenterY, ChamberRole.STORAGE);
    expect(uw.getChamberRole(uw.queenChamberCenterX, uw.queenChamberCenterY)).toBe(
      ChamberRole.QUEEN
    );

    // Emergent chamber promotion converts surrounded tunnel tile into chamber with preferred role
    const cx = 30;
    const cy = 30;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        uw.setTile(cx + dx, cy + dy, TileType.TUNNEL);
      }
    }
    const promoted = uw.classifyEmergentChamber(cx, cy, ChamberRole.NURSERY);
    expect(promoted).toBe(true);
    expect(uw.getTile(cx, cy)).toBe(TileType.CHAMBER);
    expect(uw.getChamberRole(cx, cy)).toBe(ChamberRole.NURSERY);

    // Fill nursery enough to hit MAX_EGGS cap
    for (let i = 0; i < UNDERGROUND_CONFIG.MAX_EGGS + 10; i++) {
      uw.setTile(10 + (i % 40), 40 + Math.floor(i / 40) * 2, TileType.CHAMBER);
      uw.setChamberRole(10 + (i % 40), 40 + Math.floor(i / 40) * 2, ChamberRole.NURSERY);
    }
    for (let i = 0; i < UNDERGROUND_CONFIG.MAX_EGGS + 20; i++) {
      uw.layEgg(0, rng);
    }
    expect(uw.eggs.length).toBe(UNDERGROUND_CONFIG.MAX_EGGS);
  });
});
