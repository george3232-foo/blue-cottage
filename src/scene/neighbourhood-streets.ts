import * as T from 'three';
import { box, cylinder, mesh, random, surfacePatch, type XYZ } from './geometry';
import type { Materials } from './materials';
import { bar, bench, cream, fixture, iron, pebble, pot, sign, timber, tube } from './neighbourhood-craft';
import type { PropSpec } from './world-objects';

export const streetNear = 6.71;
export const streetFar = 13.16;
export const parkWest = -6.42;
export const parkEast = 24.53;
export const parkSouth = 33.66;
export const townMin = -40.5;
export const townMax = 41.3;
export const townBack = -25.2;
export const townFront = 41.6;
export const townGround = -.14;
export const highStreetWalkBack = 4.65;
export const westLoopWalkEdge = -14.08;

const curbTints = [0xb8a38d, 0xc6b49e, 0xcfb9a0, 0xbba991, 0xd3c1a6];
const paint = 0xead8b8;
const stopBarOffset = 1.50;
const stopBarDepth = .129;
const crossingReach = stopBarOffset + stopBarDepth / 2;

export function cobbles(parent: T.Group, m: Materials, x: number, z: number, w: number, d: number, cell: number, seed: number, height = .009) {
  const rng = random(seed);
  box(parent, 'Mortared sidewalk base', [w, .097, d], [x, height - .052, z], m.stone, 0xa28f7b, .021);
  const rows = Math.ceil(d / cell), dz = d / rows;
  for (let row = 0; row < rows; row++) {
    let start = -w / 2;
    while (start < w / 2 - .06) {
      const dx = Math.min(start === -w / 2 && row % 2 ? cell * .61 : cell * 1.48, w / 2 - start);
      box(parent, 'Individual rounded paving slab', [dx - .026, .038, dz - .027], [x + start + dx / 2, height + rng() * .006, z - d / 2 + (row + .5) * dz], m.stone, curbTints[Math.floor(rng() * curbTints.length)], .014);
      start += dx;
    }
  }
}

function kerb(parent: T.Group, m: Materials, a: XYZ, b: XYZ, seed: number) {
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const angle = Math.atan2(a[2] - b[2], b[0] - a[0]);
  const count = Math.ceil(span / 1.15);
  const rng = random(seed);
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count;
    const x = T.MathUtils.lerp(a[0], b[0], t), z = T.MathUtils.lerp(a[2], b[2], t);
    box(parent, 'Soft granite curb stone', [span / count - .021, .172, .244], [x, -.025, z], m.stone, curbTints[Math.floor(rng() * curbTints.length)], .033).rotation.y = angle;
  }
}

function asphalt(parent: T.Group, m: Materials, west: number, east: number, north: number, south: number) {
  const geom = surfacePatch(1, 1, (u, v) => [T.MathUtils.lerp(west, east, u), -.132, T.MathUtils.lerp(south, north, v)]);
  const { uv, position } = geom.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 5, -position.getZ(i) / 5);
  mesh(parent, 'Laid asphalt with fine aggregate', geom, m.road, [0, 0, 0], 0x696768);
}

function marking(parent: T.Group, m: Materials, x: number, z: number, w: number, d: number, color = paint) {
  box(parent, 'Painted road marking', [w, .009, d], [x, -.124, z], m.stone, color, .004);
}

function crossing(parent: T.Group, m: Materials, x: number, z: number, yaw: number, width = 5.48) {
  const g = fixture(parent, 'Zebra crossing with stop bars', [x, 0, z], yaw);
  const count = Math.round(width / .72);
  for (let i = 0; i < count; i++) marking(g, m, (i - (count - 1) / 2) * width / count, 0, .413, 2.19, i % 4 === 1 ? 0xdecbb0 : paint);
  for (const side of [-1, 1]) marking(g, m, side * width / 4, side * stopBarOffset, width / 2, stopBarDepth);
}

function utilityCover(parent: T.Group, m: Materials, x: number, z: number, square: boolean) {
  const g = fixture(parent, square ? 'Cast sidewalk storm drain' : 'Patterned iron manhole cover', [x, -.114, z], .22);
  if (square) {
    box(g, 'Rectangular iron frame', [.61, .052, .39], [0, 0, 0], m.iron, 0x4d514e, .023);
    for (let i = 0; i < 6; i++) box(g, 'Dark drain aperture', [.041, .009, .28], [(i - 2.5) * .085, .029, 0], m.plain, 0x302f31, .003);
  } else {
    cylinder(g, 'Manhole rim', .417, .41, .031, [0, 0, 0], m.iron, 0x4f5050, 24);
    cylinder(g, 'Recessed manhole disk', .346, .342, .024, [0, .016, 0], m.iron, 0x64605f, 22);
    for (let i = 0; i < 5; i++) {
      const l = .62 - Math.abs(i - 2) ** 2 * .066;
      box(g, 'Cast chequer pattern', [l, .014, .029], [0, .033, (i - 2) * .111], m.iron, 0x454849, .006);
      box(g, 'Cast chequer pattern', [.029, .014, l], [(i - 2) * .111, .026, 0], m.iron, 0x454849, .006);
    }
  }
}

export function buildStreets(parent: T.Group, m: Materials) {
  const mainZ = (streetNear + streetFar) / 2;
  const harborStreet = 33.63;
  const westLaneEnd = -7.64;
  const eastRoadEdge = 36.705;
  box(parent, 'Coastal clay landform', [townMax - townMin, 1.40, townFront - townBack], [(townMin + townMax) / 2, townGround - .7, (townBack + townFront) / 2], m.stone, 0xb7a183, .40);
  // Join the side streets at the edges of the two continuous east–west roads.
  asphalt(parent, m, townMin, townMax, streetNear, streetFar);
  asphalt(parent, m, townMin, townMax, harborStreet, 39.81);
  asphalt(parent, m, -12.865, -6.395, streetFar, harborStreet);
  asphalt(parent, m, 24.51, 31.27, streetFar, harborStreet);
  asphalt(parent, m, -40.46, -37.34, streetFar, harborStreet);
  asphalt(parent, m, 36.965, 40.875, streetFar, harborStreet);
  asphalt(parent, m, -40.175, -37.025, westLaneEnd, streetNear);
  asphalt(parent, m, -39.51, -4.61, -10.16, westLaneEnd);
  asphalt(parent, m, eastRoadEdge, 40.315, -10.46, streetNear);
  asphalt(parent, m, 5.97, eastRoadEdge, -6.705, -4.335);

  const sidewalks = [
    [-16.41, 5.61, 30.0, 1.90], [30.17, highStreetWalkBack + .99, 20.15, 1.98],
    [-25.21, 14.01, 24.67, 1.61], [8.98, 14.01, 30.20, 1.62], [35.66, 14.01, 8.61, 1.61],
    [-7.25, 24.12, 1.66, 19.4], [23.72, 23.46, 1.61, 17.28],
    [westLoopWalkEdge + .60, 23.44, 1.20, 17.23], [31.88, 23.44, 1.22, 17.23],
    // Little Saffron's terrace supplies the sidewalk between these two runs.
    [-33.42, 32.86, 8.02, 1.59], [-17.06, 32.86, 8.26, 1.59],
    [9.05, 32.88, 30.20, 1.56], [35.66, 32.86, 8.61, 1.59],
    [34.89, 15.49, 4.80, 1.35], // Deeper sidewalk behind the bus shelter.
    [-21.7, -7.31, 30.1, .86], [21.6, -4.03, 31.2, .89],
  ];
  for (const [x, z, w, d] of sidewalks) {
    cobbles(parent, m, x, z, w, d, .61, Math.round((x + 42) * 81 + z));
  }
  // The preserved cottage sidewalk supplies the central north curb. East and west runs tie into it.
  kerb(parent, m, [-39.55, 0, 6.57], [-16, 0, 6.57], 40);
  kerb(parent, m, [22, 0, 6.57], [40.24, 0, 6.57], 41);
  for (const [a, b] of [[-37.4, -12.91], [parkWest + .20, parkEast - .20], [31.35, 36.8]]) {
    for (const z of [streetFar + .133, parkSouth - .101]) kerb(parent, m, [a, 0, z], [b, 0, z], Math.floor(Math.abs(a) * 13 + z));
  }
  for (const x of [-13.0, parkWest + .12, parkEast - .12, 31.36]) kerb(parent, m, [x, 0, 13.36], [x, 0, 33.49], Math.floor(x * 31));
  const mainCrossings = [-13.92, -5.14, 22.94, 32.34];
  const harborCrossings = [-14.46, 32.60];
  const sideCrossings = [14.74, 31.93];
  const clearOfCrossings = (center: number, length: number, crossings: number[]) =>
    crossings.every(at => Math.abs(at - center) > crossingReach + length / 2 + .04);
  for (let x = -36; x <= 38; x += 3.25) {
    if (x < -13.7 || (x > -5.4 && x < 23.45) || x > 32.3) {
      if (clearOfCrossings(x, 1.43, mainCrossings)) marking(parent, m, x, mainZ, 1.43, .113);
      if (clearOfCrossings(x, 1.43, harborCrossings)) marking(parent, m, x, 36.75, 1.43, .113);
    }
  }
  for (const x of [-9.62, 27.88]) {
    for (let z = 16.8; z <= 30; z += 3.25) {
      if (clearOfCrossings(z, 1.40, sideCrossings)) marking(parent, m, x, z, .105, 1.40);
    }
  }
  for (const x of mainCrossings) crossing(parent, m, x, mainZ, Math.PI / 2);
  for (const x of [-9.65, 27.87]) {
    for (const z of sideCrossings) crossing(parent, m, x, z, 0, 5.32);
  }
  for (const x of harborCrossings) crossing(parent, m, x, 36.73, Math.PI / 2);
  for (const x of [-30.5, 10.4, 36.03]) {
    for (const dx of [-2.03, 2.03]) marking(parent, m, x + dx, 7.325, .105, 1.08);
    marking(parent, m, x, 7.92, 4.14, .105);
  }
  for (const [x, z] of [[-24, 9.72], [-2.36, 10.42], [17.76, 9.53], [-9.11, 23.64], [28.3, 27.0], [10.83, 35.87], [34.30, 10.4]]) utilityCover(parent, m, x, z, false);
  for (const [x, z] of [[-18.91, 6.89], [4.3, 6.87], [17.95, 6.89], [22.82, 13.07], [-6.75, 28.94], [24.86, 28.16]]) utilityCover(parent, m, x, z, true);
}

export function streetLamp(parent: T.Group, m: Materials, at: XYZ, height = 3.27, twin = false) {
  const g = fixture(parent, 'Cast iron street lantern', at);
  g.userData.lantern = height + .14;
  cylinder(g, 'Octagonal lantern foot', .191, .164, .113, [0, .064, 0], m.iron, iron, 8);
  cylinder(g, 'Fluted pole base', .126, .085, .53, [0, .325, 0], m.iron, iron, 10);
  cylinder(g, 'Slender upright', .055, .041, height - .45, [0, (height + .45) / 2, 0], m.iron, iron, 12);
  for (const x of twin ? [-.44, .44] : [0]) {
    if (twin) tube(g, 'Curved double lantern arm', [[0, height - .38, 0], [x * .6, height - .31, 0], [x, height - .09, 0]], .042, m.iron, iron);
    cylinder(g, 'Lantern amber glass', .12, .177, .405, [x, height + .14, 0], m.lantern, 0xeac481, 6);
    cylinder(g, 'Faceted lantern bonnet', .226, .073, .188, [x, height + .43, 0], m.iron, iron, 6);
    cylinder(g, 'Cast lamp foot', .083, .137, .112, [x, height - .09, 0], m.iron, iron, 6);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      bar(g, 'Iron glazing bar', [x + Math.sin(a) * .115, height - .07, Math.cos(a) * .115], [x + Math.sin(a) * .18, height + .36, Math.cos(a) * .18], .017, m.iron, iron);
    }
    pebble(g, 'Lamp finial', [.061, .074, .061], [x, height + .554, 0], m.iron, 0x6a6e58);
  }
}

export function stopSign(parent: T.Group, m: Materials, at: XYZ, yaw: number) {
  const g = fixture(parent, 'Painted octagonal stop sign', at, yaw);
  g.userData.physicsProp = { width: .13, depth: .13, height: 2.19, mass: 18, release: 780, material: 'metal' } satisfies PropSpec;
  cylinder(g, 'Stop sign post', .040, .04, 1.85, [0, .925, 0], m.iron, iron, 10);
  cylinder(g, 'Octagon trimmed in white', .348, .348, .052, [0, 1.85, 0], m.iron, cream, 8).rotation.x = Math.PI / 2;
  cylinder(g, 'Pressed red octagon', .318, .318, .037, [0, 1.85, .023], m.iron, 0xa6423d, 8).rotation.x = Math.PI / 2;
  sign(g, m, 'STOP', '', [0, 1.849, .031], .39, .238, '#a34238');
}

export function wasteBin(parent: T.Group, m: Materials, at: XYZ, tint: number) {
  const bin = fixture(parent, 'Street litter bin', at);
  bin.userData.physicsProp = { width: .58, depth: .58, height: .77, mass: 16, release: 32, material: 'metal', pushable: true } satisfies PropSpec;
  cylinder(bin, 'Tapered litter basket', .235, .281, .68, [0, .35, 0], m.iron, tint, 16);
  cylinder(bin, 'Raised litter-bin rim', .297, .301, .091, [0, .71, 0], m.iron, iron, 16);
  cylinder(bin, 'Open hole in litter bin', .223, .225, .030, [0, .762, 0], m.plain, 0x333f36, 16);
  for (let i = 0; i < 12; i++) {
    const a = i / 6 * Math.PI;
    bar(bin, 'Basket stave', [Math.cos(a) * .227, .08, Math.sin(a) * .227], [Math.cos(a) * .277, .67, Math.sin(a) * .277], .027, m.iron, tint);
  }
}

export function shelter(parent: T.Group, m: Materials) {
  const w = 4.42;
  const glass = new T.MeshPhysicalMaterial({ color: 0xb2e2e2, roughness: .23, transparent: true, opacity: .22, depthWrite: false, side: T.DoubleSide });
  for (const x of [-w / 2, 0, w / 2]) {
    for (const z of [-.79, .78]) bar(parent, 'Transit shelter steel column', [x, .038, z], [x, 2.57, z], .055, m.iron, iron);
  }
  for (const x of [-w / 4, w / 4]) {
    const panel = fixture(parent, 'Bus shelter glazing', [x, .23, -.80]);
    panel.userData.physicsProp = { width: w / 2 - .075, depth: .035, height: 2.10, mass: 11,
      release: 420, material: 'glass', glass: true } satisfies PropSpec;
    const pane = new T.Mesh(new T.PlaneGeometry(w / 2 - .075, 2.10), glass);
    pane.name = 'Tinted bus shelter windscreen';
    pane.position.y = 1.05;
    panel.add(pane);
  }
  for (let i = 0; i < 10; i++) {
    const z = (i - 4.5) * .188;
    box(parent, 'Curved enamel-blue shelter roof segment', [w + .28, .109, .233], [0, 2.65 + .47 * (1 - z * z), z], m.iron, i % 2 ? 0x497fb2 : 0x598dbc, .029).rotation.x = .81 * z;
  }
  for (const x of [-w / 2, 0, w / 2]) tube(parent, 'Continuous curved shelter rib', [[x, 2.71, -.94], [x, 3.09, -.52], [x, 3.18, 0], [x, 3.09, .52], [x, 2.71, .94]], .032, m.iron, 0x3d6591);
  bench(parent, m, [0, .03, -.31], 0, 0xa16b4f);
  sign(parent, m, 'BUS STOP', '03 · HARBOR LOOP', [1.49, 1.79, -.69], 1.05, .57, '#385f87');
  const stop = fixture(parent, 'Tall bus stop flag', [-2.84, .03, .81]);
  cylinder(stop, 'Transit flag pole', .043, .039, 2.65, [0, 1.31, 0], m.iron, iron, 10);
  sign(stop, m, 'BUS', '03', [0, 2.41, .045], .53, .71, '#376695');
  wasteBin(parent, m, [2.56, .018, .49], 0x5b7462);
}

export function curbFittings(parent: T.Group, m: Materials, at: XYZ, yaw: number) {
  const g = fixture(parent, 'Sidewalk bench, flowers and bins', at, yaw);
  bench(g, m, [0, .025, 0], 0);
  wasteBin(g, m, [-1.43, .013, 0], 0x677861);
  pot(g, m, [1.47, .02, .065], .306, 0xab6b54, Math.round(at[0] * 29 + at[2]));
}
