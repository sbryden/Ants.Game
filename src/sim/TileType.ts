/**
 * Numeric tile and chamber role identifiers for the underground grid.
 * Stored in flat Uint8Array buffers for compact memory layout (~96 KB total).
 */
export enum TileType {
  SKY = 0,
  DIRT = 1,
  TUNNEL = 2,
  CHAMBER = 3,
  ENTRANCE = 4,
}

export enum ChamberRole {
  NONE = 0,
  QUEEN = 1,
  NURSERY = 2,
  STORAGE = 3,
}
