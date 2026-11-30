import { random } from './geometry';
import { streetFar, streetNear, townBack, townFront, townMax, townMin } from './neighbourhood-streets';

export const chunkWidth = townMax - townMin;
export const chunkDepth = townFront - townBack;
export const roadHalf = 3.23;
export const hubKey = '0,0';
export const northBridges = [-29, 25] as const;
export const northApproaches = [
  [[[-38.55, -8.1], [-36.7, -9.3], [-34.2, -10.6], [-33.7, -14.9], [-32.4, -17.2], [northBridges[0], -20.5], [northBridges[0], townBack]], 2.85],
  [[[38.5, -8.3], [36.1, -11.2], [34.15, -15.1], [31.7, -16], [27.5, -16.6], [northBridges[1], -19.8], [northBridges[1], townBack]], 1.85],
] as const;

export type ChunkIndex = { col: number; row: number };
export type Plot = { x: number; z: number; width: number; depth: number; kind: 'homes' | 'shops' | 'flats' | 'park' | 'market' | 'garden' | 'parking' };
type Access = { street: number; direction: 1 | -1 };
export type ParkingSpace = {
  id: string; x: number; z: number; yaw: number; stop?: boolean; curb?: Access;
  court?: Access & { aisle: number; driveway: number };
};

const districts = ['Garden Quarter', 'Market Quarter', 'Terrace District', 'Parkside'] as const;

function districtIndex(col: number, row: number) {
  return citySeed(Math.floor(col / 2.5), Math.floor(row / 2.5)) % districts.length;
}

export function districtName(col: number, row: number) {
  return districts[districtIndex(col, row)];
}

export function atChunk(x: number, z: number): ChunkIndex {
  return { col: Math.floor((x - townMin) / chunkWidth), row: Math.floor((z - townBack) / chunkDepth) };
}

export const keyOf = (col: number, row: number) => `${col},${row}`;
export function chunkKey(x: number, z: number) {
  const { col, row } = atChunk(x, z);
  return keyOf(col, row);
}

export function citySeed(col: number, row: number) {
  // Hash both halves so the sequence does not repeat every 2^32 blocks.
  let h = Math.imul(col | 0, 0x45d9f3b) ^ Math.imul(row | 0, 0x27d4eb2d)
    ^ Math.imul(Math.floor(col / 4294967296), 1597334677) ^ Math.imul(Math.floor(row / 4294967296), 3812015801);
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

function lotsBetween(roads: readonly number[], span: number) {
  const gaps: [number, number][] = [];
  let edge = 0;
  for (const road of roads) {
    gaps.push([edge, road - roadHalf]);
    edge = road + roadHalf;
  }
  gaps.push([edge, span]);
  return gaps;
}

export function planChunk(col: number, row: number) {
  const key = keyOf(col, row);
  const x = townMin + col * chunkWidth, z = townBack + row * chunkDepth;
  const seed = citySeed(col, row);
  const rng = random(seed);
  const xVariation = random(citySeed(col, 67));
  const zVariation = random(citySeed(-43, row));
  // The lanes align across seams. The authored hub connects the north bridge
  // approaches and the south avenues via its existing street network.
  const avenues = col === 0 ? (row < 0 ? northBridges : [-9.62, 27.88]).map(x => x - townMin)
    : [16 + xVariation() * 8, 56 + xVariation() * 9];
  const streets = row === 0 ? [(streetNear + streetFar) / 2 - townBack, 36.72 - townBack]
    : [16 + zVariation() * 9, 44 + zVariation() * 10];
  const plots: Plot[] = [];
  const district = districtIndex(col, row);
  const mixes: Plot['kind'][][] = [
    ['homes', 'homes', 'homes', 'garden', 'park', 'shops', 'flats'],
    ['shops', 'market', 'flats', 'shops', 'park', 'homes', 'flats'],
    ['flats', 'flats', 'homes', 'shops', 'garden', 'park', 'market'],
    ['garden', 'homes', 'market', 'park', 'garden', 'homes', 'shops'],
  ];
  for (const [x0, x1] of lotsBetween(avenues, chunkWidth)) {
    for (const [z0, z1] of lotsBetween(streets, chunkDepth)) {
      const width = x1 - x0, depth = z1 - z0;
      const mix = mixes[district];
      const kind = Math.min(width, depth) < 9 ? 'garden' : mix[Math.floor(rng() * mix.length)];
      plots.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, width, depth, kind });
    }
  }

  const parking: ParkingSpace[] = [];
  if (key !== hubKey) {
    for (const [index, street] of streets.entries()) {
      for (const direction of [1, -1] as const) {
        const offset = direction === 1 ? .54 : .46;
        parking.push({ id: `${key}:curb:${index}:${direction}`, x: x + avenues[0] + (avenues[1] - avenues[0])*offset,
          z: z + street - direction * 4.40, yaw: direction * Math.PI / 2, stop: index === seed%2 && direction === 1,
          curb: { street: index, direction } });
      }
    }
    const compatible = plots.filter(plot => plot.x > avenues[0] && plot.x < avenues[1] && plot.width > 25 && plot.depth > 16);
    if (seed % 3 === 0 && compatible.length && !['-1,0', '0,-1', '-1,-1'].includes(key)) {
      const court = compatible[(seed >>> 8) % compatible.length];
      court.kind = 'parking';
      const street = Math.abs(streets[0]-court.z) < Math.abs(streets[1]-court.z) ? 0 : 1;
      const direction = court.z < streets[street] ? 1 : -1;
      const aisle = z + court.z + direction*1.5;
      const driveway = x + court.x + direction * Math.min(9, court.width*.34);
      for (let i = 0; i < 5; i++) parking.push({ id: `${key}:court:${i}`, x: x + court.x + (i - 2)*2.55,
        z: aisle-direction*5.0, yaw: direction === 1 ? Math.PI : 0, court: { street, direction, aisle, driveway } });
    }
  }
  return { key, col, row, x, z, seed, district, avenues, streets, plots, parking };
}

export type ChunkPlan = ReturnType<typeof planChunk>;
