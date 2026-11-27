import * as T from 'three';
import { facade } from './architecture';
import { clayBlock, moldedBeam } from './clay';
import { box, ellipsoid, mesh, point, random, sweptBranch, type XYZ, type Surface, type Tint } from './geometry';
import type { Materials } from './materials';

type Patch = [XYZ, XYZ, XYZ, XYZ]; // The two eave points, followed by the corresponding ridge points.
type RoofPoint = (u: number, v: number) => T.Vector3;
type Edge = (t: number) => T.Vector3;
type FasciaColors = [shadow: number, board: number, lip: number];

const warmTiles = [0xe19049, 0xec994e, 0xe99549, 0xf0a258, 0xdf8b49, 0xe99950, 0xda8547, 0xec9d54, 0xea9f55, 0xe49851];
const shadedTiles = [0xc77551, 0xd18155, 0xbe6d4b, 0xcf7950, 0xd68058, 0xc77950, 0xc57952];
const redTiles = [0xc9663c, 0xcd663d, 0xc66237, 0xd26e43, 0xc7663c, 0xd46e42, 0xc45e36];
const rakeColors: FasciaColors = [0x5b474e, 0x8f6875, 0xc67354];
const porchColors: FasciaColors = [0x5b4137, 0x98664f, 0xc57a56];

function surface([a, b, c, d]: Patch) {
  const av = point(a), bv = point(b), cv = point(c), dv = point(d);
  return (u: number, v: number) => av.clone().lerp(cv, v).lerp(bv.clone().lerp(dv, v), u);
}

function frame(sample: RoofPoint, u: number, v: number) {
  const edge = Math.min(v, .999);
  const x = sample(1, edge).sub(sample(0, edge)).normalize();
  const slope = sample(u, 1).sub(sample(u, 0)).normalize();
  const y = x.clone().cross(slope).normalize();
  if (y.y < 0) y.negate();
  const z = x.clone().cross(y).normalize();
  return { y, basis: new T.Matrix4().makeBasis(x, y, z) };
}

function sheathing(group: T.Group, name: string, sample: RoofPoint, material: Surface, color: Tint, thickness = .12, across = 1, uphill = 1) {
  const origin = sample(0, .2);
  const forward = sample(1, .2).sub(origin).cross(sample(0, .8).sub(origin)).y > 0;
  const geometry = new T.BufferGeometry();
  const xyz: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  function face(columns: number, rows: number, at: RoofPoint, reverse: boolean) {
    const base = xyz.length / 3;
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= columns; col++) {
        const u = col / columns, v = row / rows;
        xyz.push(...at(u, v).toArray());
        uv.push(u, v);
        if (row === rows || col === columns) continue;
        const a = base + row * (columns + 1) + col;
        const b = a + 1, c = a + columns + 1, d = c + 1;
        if (reverse) indices.push(a, d, b, a, c, d);
        else indices.push(a, b, d, a, d, c);
      }
    }
  }
  const shift = (p: T.Vector3, depth: number) => p.setY(p.y - depth);
  face(across, uphill, sample, !forward);
  face(across, uphill, (u, v) => shift(sample(u, v), thickness), forward);
  face(across, 1, (u, v) => shift(sample(u, 0), v * thickness), forward);
  face(uphill, 1, (u, v) => shift(sample(1, u), v * thickness), forward);
  face(across, 1, (u, v) => shift(sample(1 - u, 1), v * thickness), forward);
  face(uphill, 1, (u, v) => shift(sample(0, 1 - u), v * thickness), forward);
  geometry.setIndex(indices);
  geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.computeVertexNormals();
  return mesh(group, name, geometry, material, [0, 0, 0], color);
}

function shinglePatch(group: T.Group, m: Materials, patch: Patch, seed: number, palette: number[], tileWidth = .405, course = .282) {
  const rng = random(seed);
  const sample = surface(patch);
  const rows = Math.ceil(sample(.5, 0).distanceTo(sample(.5, 1)) / course);
  const phase = rng() * Math.PI * 2;
  sheathing(group, 'Roof decking', sample, m.wood, 0x834932);
  const courseAt = (u: number, row: number) => {
    const t = T.MathUtils.clamp(row / rows, 0, 1);
    const drape = .155 * Math.sin(u * 6.7 + t * 4 + phase) + .09 * Math.sin(u * 14.6 - t * 6 + phase) + .085 * Math.sin(row * 1.6 + phase);
    return t + drape * Math.sin(t * Math.PI) / rows;
  };
  for (let row = 0; row < rows; row++) {
    const t = courseAt(.5, row);
    const span = sample(0, t).distanceTo(sample(1, t));
    const bounds = [0];
    let edge = tileWidth * ((row % 2 ? .64 : .91) + rng() * .41);
    while (edge < span - tileWidth * .38) {
      bounds.push(edge / span);
      edge += tileWidth * (.76 + rng() * .53);
    }
    bounds.push(1);
    for (let i = 0; i + 1 < bounds.length; i++) {
      const a = bounds[i], b = bounds[i + 1];
      const u = (a + b) / 2;
      const v0 = courseAt(u, row) + (row === 0 ? 0 : (rng() - .5) * .15 / rows);
      const v1 = Math.min(1, courseAt(u, row + 1.25 + rng() * .19));
      const v = (v0 + v1) / 2;
      const { y, basis } = frame(sample, u, v);
      const length = Math.max(.075, sample(u, v0).distanceTo(sample(u, v1)));
      const width = Math.max(.06, sample(a, v).distanceTo(sample(b, v)) - (.004 + rng() * .018));
      const lift = .033 + rng() * .012;
      const center = sample(u, v).addScaledVector(y, lift);
      const tint = new T.Color(palette[Math.floor(rng() * palette.length)]);
      if (patch === mainFront) {
        const west = 1 - T.MathUtils.smoothstep(center.x, -3.5, 3.0);
        tint.lerp(new T.Color(redTiles[(row + i * 3) % redTiles.length]), (1 - west) * .94);
        tint.lerp(new T.Color(0xffbc69), west * .50).multiplyScalar(.80 + west * .29);
      }
      const uphill = sample(u, 1).sub(sample(u, 0)).dot(new T.Vector3().setFromMatrixColumn(basis, 2)) > 0;
      const fall = uphill ? -1 : 1;
      const pinch = (rng() - .5) * .089;
      const corner = (rng() - .5) * .031;
      const curl = (rng() - .34) * .035;
      const wave = rng() * 6.28;
      const tile = clayBlock(group, 'Pressed terracotta shingle', [width, .061 + rng() * .021, length], center.toArray(), m.tile, tint, .011 + rng() * .018, [2, 1, 2], (p, x, _y, z) => {
        const lip = .5 + .5 * z * fall;
        p.x += width * (pinch * x * z + .027 * Math.sin(z * 2.1 + wave));
        p.z += lip * (corner * x + .015 * Math.sin(x * 2.1 + wave));
        p.y += lip * (.009 * (1 - x * x) + curl * x) + .006 * Math.sin(2.4 * x + wave) * Math.cos(z * 1.76);
      });
      tile.quaternion.setFromRotationMatrix(basis);
      tile.rotateZ((rng() - .5) * .056);
      tile.rotateY((rng() - .5) * .066);
      tile.rotateX((.062 + rng() * .080) * -fall);
    }
  }
}

function crown(group: T.Group, m: Materials, start: XYZ, end: XYZ, width: number, tiles: number) {
  const a = point(start), b = point(end);
  const rng = random(451 + tiles);
  const ridge: Edge = (t) => a.clone().lerp(b, t).add(new T.Vector3(.019 * Math.sin(t * 13) * Math.sin(t * Math.PI),
    Math.sin(Math.PI * t) * (-.017 + .015 * Math.sin(t * 19)), .014 * Math.sin(t * 13)));
  let from = 0;
  for (let i = 0; i < tiles; i++) {
    const to = i === tiles - 1 ? 1 : (i + .78 + rng() * .45) / tiles;
    const rise = rng() * .018;
    const size = width * (.92 + rng() * .16);
    moldedBeam(group, 'Pressed ridge tile', t => ridge(T.MathUtils.lerp(from, to + .004, t)).add(new T.Vector3(0, rise, 0)),
      size, size * (.49 + rng() * .16), m.tile, warmTiles[(i * 3 + 2) % warmTiles.length], .053, 2, i);
    from = to;
  }
}

function bentEdge(a: XYZ, b: XYZ): Edge {
  const from = point(a), to = point(b);
  const run = from.distanceTo(to);
  const phase = (a[0] * 1.5 + b[2] * 1.1);
  const bow = Math.min(.037, run * .013);
  return t => from.clone().lerp(to, t).add(new T.Vector3(0,
    Math.sin(t * Math.PI) * bow * (-.65 + .39 * Math.sin(t * 8 + phase)),
    Math.sin(t * Math.PI) * bow * (.52 * Math.sin(t * 7.3 + phase))));
}

function fascia(group: T.Group, m: Materials, edge: Edge, depth: number, height: number, [shadow, board, lip] = rakeColors) {
  const shift = (dy: number, dz: number): Edge => (t) => edge(t).add(new T.Vector3(0, dy, dz));
  moldedBeam(group, 'Deep shadow fascia', shift(-.139, -.045), height * 1.06, depth, m.wood, shadow, .047, 10, 0);
  moldedBeam(group, 'Soft hand-shaped fascia', shift(-.111, .078), height * .78, depth * .80, m.wood, board, .037, 10, 4.2);
  moldedBeam(group, 'Rolled clay-colored drip edge', shift(.004, .086), height * .39, depth * .58, m.tile, lip, .023, 10, 2.9);
}

const mainFront: Patch = [[-4.28, 4.46, 2.48], [4.64, 4.58, 2.48], [-3.57, 6.69, -.49], [4.05, 6.74, -.49]];
const mainBack: Patch = [[-4.28, 4.45, -3.35], [4.64, 4.53, -3.35], mainFront[2], mainFront[3]];

export function buildMainRoof(group: T.Group, m: Materials) {
  shinglePatch(group, m, mainFront, 865, warmTiles);
  shinglePatch(group, m, mainBack, 961, shadedTiles);
  fascia(group, m, bentEdge(mainFront[0], mainFront[1]), .23, .22);
  fascia(group, m, bentEdge(mainBack[0], mainBack[1]), .23, .22);
  for (const patch of [mainFront, mainBack]) {
    for (let i = 0; i < 2; i++) fascia(group, m, bentEdge(patch[i], patch[i + 2]), .215, .17);
  }
  crown(group, m, [-3.57, 6.76, -.48], [4.06, 6.82, -.48], .217, 25);

  const rng = random(2962);
  const roof = surface(mainFront);
  const stains = [[-2.28, .942, .37], [-1.28, .957, 1.22], [2.47, .955, .60], [2.91, .961, .42], [3.97, .43, .72]];
  for (const [x, v, width] of stains) {
    const u = (x - roof(0, v).x) / (roof(1, v).x - roof(0, v).x);
    const { y, basis } = frame(roof, u, v);
    for (let i = 0; i < 15; i++) {
      const dx = (rng() - .5) * width;
      const dz = (rng() - .5) * .24;
      const p = roof(u, v).addScaledVector(y, .105 + rng() * .018).add(new T.Vector3(dx, 0, dz).applyMatrix4(basis));
      const clump = ellipsoid(group, 'Olive moss on roof tile', [.12 + rng() * .12, .027 + rng() * .021, .105 + rng() * .069], p.toArray(), m.leaves, [0x9ba34d, 0x9aa04d, 0xa3a652, 0xa6a859][i % 4]);
      clump.quaternion.setFromRotationMatrix(basis);
    }
  }
}

export function buildCrossRoof(group: T.Group, m: Materials) {
  const x = facade.gableX;
  const a: XYZ = [-1.91, 5.06, 3.48];
  const b: XYZ = [3.44, 5.13, 3.48];
  const tip: XYZ = [x, 7.945, 3.48];
  const back: XYZ = [x, 6.805, -.69];
  shinglePatch(group, m, [a, [-1.91, 5, -.69], tip, back], 417, warmTiles, .40, .262);
  shinglePatch(group, m, [b, [3.44, 5.02, -.69], tip, back], 653, shadedTiles, .40, .262);
  fascia(group, m, bentEdge(a, tip), .36, .266);
  fascia(group, m, bentEdge(b, tip), .36, .266);
  crown(group, m, [x, 8.015, 3.49], [x, 6.88, -.71], .20, 19);
  const tipTile = mesh(group, 'Pointed gable finial', new T.ConeGeometry(.135, .246, 7), m.tile, [x, 8.095, 3.49], 0xd58563);
  tipTile.rotation.z = .25;

  // The siding above the main roof is a volume, so the rake stays closed from the sides.
  const cut = new T.Shape();
  cut.moveTo(facade.gableLeft, 4.29);
  cut.lineTo(facade.gableRight, 4.29);
  cut.lineTo(facade.gableRight, facade.gableEave + .10);
  cut.lineTo(x, facade.gableTop - .025);
  cut.lineTo(facade.gableLeft, facade.gableEave + .10);
  cut.closePath();
  const fill = new T.ExtrudeGeometry(cut, { depth: .95, bevelEnabled: false });
  const positions = fill.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const rear = 1 - positions.getZ(i) / .95;
    positions.setY(i, positions.getY(i) - rear * T.MathUtils.smoothstep(positions.getY(i), 4.4, 7.45) * .47);
  }
  fill.computeVertexNormals();
  mesh(group, 'Timber gable infill volume', fill, m.wood, [0, 0, 2.19], 0x327e9a);
}

export function buildDormerRoof(group: T.Group, m: Materials) {
  const x = facade.dormerX;
  const front = facade.dormerFront + .23;
  const left: XYZ = [x - 1.01, 5.12, front];
  const right: XYZ = [x + 1.0, 5.10, front];
  const peak: XYZ = [x, 6.255, front];
  const rear: XYZ = [x, 6.20, 1.02];
  shinglePatch(group, m, [left, [x - .90, 5.13, 1.02], peak, rear], 624, warmTiles, .347, .225);
  shinglePatch(group, m, [right, [x + .88, 5.13, 1.02], peak, rear], 713, shadedTiles, .347, .225);
  fascia(group, m, bentEdge(left, peak), .216, .185);
  fascia(group, m, bentEdge(right, peak), .216, .185);
  crown(group, m, [x, 6.33, front], [x, 6.27, .98], .139, 8);
}

export function buildChimney(group: T.Group, m: Materials) {
  const x = 3.71, z = .80;
  const color = [0xb76a65, 0xaf635d, 0xbe6b64, 0xba6e65, 0xa96157, 0xb56c68];
  const rng = random(8706);
  box(group, 'Chimney flashing', [.87, .41, .83], [x, 5.78, z], m.iron, 0x827477, .025);
  box(group, 'Chimney mortar body', [.704, 1.74, .675], [x, 6.82, z], m.stone, 0x935a54, .018);
  for (let row = 0; row < 10; row++) {
    const y = 5.98 + row * .171;
    for (const direction of [0, 1, 2, 3]) {
      const azimuth = direction * Math.PI / 2;
      const local = row % 2 === direction % 2 ? [-.358, -.014, .358] : [-.358, -.197, .159, .358];
      for (let i = 0; i < local.length - 1; i++) {
        const u = (local[i] + local[i + 1]) / 2;
        const phase = rng() * 6.28;
        const brick = clayBlock(group, 'Hand-pressed chimney brick', [local[i + 1] - local[i] - .011, .15 + rng() * .013, .074], [
          x + u * Math.cos(azimuth) + .348 * Math.sin(azimuth), y + (rng() - .5) * .014, z - u * Math.sin(azimuth) + .348 * Math.cos(azimuth),
        ], m.stone, color[Math.floor(rng() * color.length)], .014 + rng() * .010, [2, 1, 1], (p, x) => {
          p.y += .009 * Math.sin(x * 1.7 + phase);
          p.z += .007 * Math.cos(x * 2.6 + phase);
        });
        brick.rotation.y = azimuth;
      }
    }
  }
  box(group, 'Chimney cap lower molding', [.842, .091, .826], [x, 7.635, z], m.stone, 0xa4615a, .024);
  box(group, 'Chimney top coping', [.925, .114, .899], [x, 7.725, z], m.stone, 0xb8796b, .029);
  box(group, 'Dark chimney flue', [.544, .016, .503], [x, 7.783, z], m.stone, 0x493536, .048);
}

function awningSurface(patch: Patch, west: boolean): RoofPoint {
  const flat = surface(patch);
  return (u, v) => {
    const p = flat(u, v);
    const fall = 1 - v;
    const phase = west ? .9 : 2.8;
    p.y += fall * (.022 * Math.sin(p.x * 1.3 + phase) + .012 * Math.sin(p.x * 3.1 - .9));
    p.y += Math.sin(v * Math.PI) * (.029 + .014 * Math.sin(p.x * 2.01 + phase));
    p.z += fall * (.039 * Math.sin(p.x * 1.4 - phase) + .012 * Math.sin(p.x * 3.3 + phase));
    return p;
  };
}

function seamRoof(group: T.Group, m: Materials, sample: RoofPoint, count: number, seed: number, west = false) {
  const rng = random(seed);
  const copper = west ? [0xe6aa64, 0xe5a06a, 0xedab71, 0xe4a969, 0xecb476, 0xe89c5d] : [0xcf7445, 0xd07646, 0xd77e49, 0xd07948, 0xdb8952, 0xce7144];
  const joints = Array.from({ length: count + 1 }, (_, i) => ({
    u: (i + (i === 0 || i === count ? 0 : (rng() - .5) * .48)) / count,
    lean: (rng() - .5) * .28 / count,
    wander: (rng() - .5) * .30 / count,
    phase: rng() * 6.28,
  }));
  const joint = (i: number, v: number) => {
    if (i === 0 || i === count) return i / count;
    const { u, lean, wander, phase } = joints[i];
    const roll = Math.sin(v * Math.PI);
    return u + lean * v + wander * roll * Math.sin(v * 5 + phase) + .004 * roll * Math.sin(13 * u + v * 5) * Math.sin(Math.PI * u);
  };
  sheathing(group, 'Curved copper soffit', sample, m.wood, 0x875233, .142, 25, 9);
  for (let i = 0; i < count; i++) {
    const tint = copper[Math.floor(rng() * copper.length)];
    const press = .009 + rng() * .015;
    const phase = rng() * 6.28;
    const pan: RoofPoint = (t, v) => {
      const p = sample(T.MathUtils.lerp(joint(i, v), joint(i + 1, v), t), v);
      const dish = Math.sin(t * Math.PI) * (.58 + .42 * Math.sin(v * 4.1 + phase));
      p.y += .047 - dish * press + .005 * Math.sin(v * 10 + phase) * Math.sin(t * Math.PI);
      return p;
    };
    sheathing(group, 'Hand-shaped copper pan', pan, m.copper, tint, .037, 3, 8);
    const ribTint = new T.Color(tint).lerp(new T.Color(west ? 0xeeaf73 : 0xe69864), rng() * .63).multiplyScalar(.87 + rng() * .22);
    moldedBeam(group, 'Uneven rolled copper rib', t => {
      const v = T.MathUtils.lerp(.004 + .006 * Math.sin(phase), .993, t);
      const p = pan(0, v);
      p.y += .012 + .0035 * Math.sin(t * 13 + phase);
      return p;
    }, .016 + rng() * .017, .023 + rng() * .020, m.copper, ribTint, .012, 8, phase);
  }
  fascia(group, m, t => sample(t, 0), .198, .190, porchColors);
}

export function buildCanopies(veranda: T.Group, entry: T.Group, m: Materials) {
  const west: Patch = [[-4.98, 3.57, 4.49], [-1.27, 3.59, 4.49], [-4.34, 4.14, 2.27], [-.95, 4.18, 2.27]];
  const porch = awningSurface(west, true);
  seamRoof(veranda, m, porch, 28, 201, true);
  fascia(veranda, m, t => porch(0, t), .136, .13, porchColors);
  const a: XYZ = [-1.22, 3.625, 4.62];
  const b: XYZ = [3.31, 3.666, 4.62];
  const c: XYZ = [-.26, 4.126, 3.25];
  const d: XYZ = [2.27, 4.144, 3.25];
  const left: XYZ = [-1.65, 3.58, 4.11];
  const right: XYZ = [3.63, 3.62, 4.01];
  const middle = awningSurface([a, b, c, d], false);
  const westHip = awningSurface([left, a, c, c], false);
  const eastHip = awningSurface([b, right, d, d], false);
  seamRoof(entry, m, middle, 26, 904);
  seamRoof(entry, m, westHip, 5, 114);
  seamRoof(entry, m, eastHip, 4, 325);
  moldedBeam(entry, 'Wall flashing above the entry canopy', t => middle(t, 1).add(new T.Vector3(0, .066 + .013 * Math.sin(t * 4.5), .019)),
    .092, .10, m.copper, 0xa86748, .026, 8, 1.5);
  const hips: Edge[] = [t => westHip(0, t), t => middle(0, t), t => middle(1, t), t => eastHip(1, t)];
  for (const [i, hip] of hips.entries()) {
    moldedBeam(entry, 'Rounded folded copper hip', t => hip(t).add(new T.Vector3(0, .061 + .012 * Math.sin(t * 9 + i), 0)),
      [.077, .108, .10, .085][i], .073, m.copper, 0xa65c40, .031, 8, i + 1);
  }
  for (const p of [left, right]) {
    sweptBranch(entry, 'Rounded rain-channel tip', [[p[0] - .074, p[1], p[2]], [p[0], p[1] - .022, p[2]], [p[0] + .075, p[1] - .029, p[2]]], [.034, .035, .029], m.iron, 0xa76545);
  }
}
