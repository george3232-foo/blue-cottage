import * as T from 'three';
import { box, cylinder, ellipsoid, mesh, point, random, type Surface, type XYZ } from './geometry';
import type { Materials } from './materials';

const cedar = 0xa36643;
const honey = 0xc28757;
const darkWood = 0x774a34;
const ceramic = 0xf3e4ca;

export function lathe(group: T.Group, name: string, profile: [number, number][], at: XYZ, material: Surface, color: number, segments = 24) {
  return mesh(group, name, new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), segments), material, at, color);
}

export function cupOfCoffee(group: T.Group, m: Materials, at: XYZ, scale: number, tilt = 0) {
  const cup = new T.Group();
  cup.name = 'Cup and saucer';
  cup.position.set(...at);
  cup.rotation.x = tilt;
  cup.scale.setScalar(scale);
  group.add(cup);
  lathe(cup, 'Soft ceramic saucer', [[0, 0], [.22, 0], [.36, .03], [.40, .065], [.39, .093], [.32, .079], [.22, .055], [0, .055]], [0, 0, 0], m.plain, ceramic);
  lathe(cup, 'Hollow glazed cup', [[0, .058], [.125, .058], [.154, .086], [.204, .19], [.235, .32], [.231, .346], [.212, .35], [.198, .32], [.178, .19], [.095, .105], [0, .104]], [0, 0, 0], m.plain, 0xfff0d7);
  const handle = new T.TorusGeometry(.080, .025, 8, 20);
  mesh(cup, 'Cup handle', handle, m.plain, [.224, .235, 0], ceramic).scale.y = 1.1;
  cylinder(cup, 'Coffee surface', .201, .203, .013, [0, .321, 0], m.plain, 0xa9663c, 28);
  mesh(cup, 'Crema ring', new T.TorusGeometry(.157, .017, 8, 28), m.plain, [0, .331, 0], 0xeab47a).rotation.x = -Math.PI / 2;
  ellipsoid(cup, 'Milk foam', [.094, .011, .076], [-.014, .332, .025], m.plain, 0xffead0);
  for (const x of [-.046, .020]) {
    ellipsoid(cup, 'Latte art lobe', [.044, .010, .049], [x, .333, -.034], m.plain, 0xffead0);
  }
}

function timberRail(group: T.Group, m: Materials, name: string, start: XYZ, end: XYZ, width: number, depth: number, color: number) {
  const a = point(start), b = point(end);
  const rail = box(group, name, [width, a.distanceTo(b), depth], a.clone().lerp(b, .5).toArray(), m.wood, color, .024);
  rail.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), b.sub(a).normalize());
}

function fixture(parent: T.Group, name: string, position: XYZ, yaw = 0) {
  const group = new T.Group();
  group.name = name;
  group.position.set(...position);
  group.rotation.y = yaw;
  parent.add(group);
  return group;
}

function chair(group: T.Group, m: Materials, at: XYZ, yaw: number) {
  const seat = fixture(group, 'Slatted café chair', at, yaw);
  for (const [i, x] of [-.185, -.061, .064, .184].entries()) {
    box(seat, 'Individual seat slat', [.117, .070, .49], [x, .445 + .004 * Math.sin(i), .011], m.wood, i % 2 ? cedar : honey, .023);
  }
  for (let i = 0; i < 3; i++) {
    box(seat, 'Chair back slat', [.47, .113, .064], [0, .71 + i * .104, -.224 - i * .019], m.wood, i === 1 ? cedar : honey, .028).rotation.x = -.12;
  }
  for (const side of [-1, 1]) {
    timberRail(seat, m, 'Splayed front leg', [side * .225, .009, .234], [side * .183, .463, .19], .067, .069, darkWood);
    timberRail(seat, m, 'Raked rear leg and back support', [side * .225, .009, -.225], [side * .205, .953, -.271], .071, .076, cedar);
    box(seat, 'Side stretcher', [.048, .076, .426], [side * .206, .396, -.008], m.wood, darkWood);
  }
}

export function buildSeating(group: T.Group, m: Materials) {
  const table = fixture(group, 'West patio table', [-3.40, .04, -.04], -.035);
  box(table, 'Rounded table skirt', [1.03, .13, 1.23], [0, .697, 0], m.wood, darkWood, .084);
  for (const [i, width] of [1.02, 1.11, 1.15, 1.11, 1.02].entries()) {
    box(table, 'Rounded tabletop board', [width, .074, .237], [0, .789 + .004 * Math.cos(i), (i - 2) * .24], m.wood, i % 2 ? honey : cedar, .034);
  }
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      timberRail(table, m, 'Tapered table leg', [x * .47, .005, z * .52], [x * .41, .728, z * .45], .101, .090, cedar);
    }
  }
  cupOfCoffee(table, m, [-.14, .830, -.24], .30);
  box(table, 'Table menu and napkin holder', [.12, .21, .215], [.22, .929, -.36], m.wood, 0xc79865, .026);
  box(table, 'Folded paper napkins', [.042, .18, .17], [.156, .951, -.36], m.plain, 0xeee4ca, .009);
  chair(group, m, [-3.41, .04, -1.02], .12);
  chair(group, m, [-3.44, .04, 1.06], Math.PI - .20);
  chair(group, m, [-3.18, .04, 1.86], 1.15);

  const bench = fixture(group, 'Slatted sidewalk bench', [1.62, .043, 2.476], -.04);
  for (let i = 0; i < 4; i++) {
    box(bench, 'Rounded bench back slat', [1.55, .117, .085], [0, .64 + i * .123, -.208 - i * .023], m.wood, i % 2 ? cedar : honey, .027).rotation.x = -.15;
  }
  for (let i = 0; i < 3; i++) {
    box(bench, 'Bench seat slat', [1.58, .084, .145], [0, .482, -.12 + i * .155], m.wood, i % 2 ? honey : cedar, .027);
  }
  for (const side of [-1, 1]) {
    timberRail(bench, m, 'Bench back support', [side * .61, .004, -.235], [side * .61, 1.021, -.291], .112, .108, darkWood);
    timberRail(bench, m, 'Bench front leg', [side * .62, .006, .234], [side * .62, .531, .143], .135, .116, cedar);
    box(bench, 'Curved seat end block', [.16, .13, .56], [side * .61, .452, .019], m.wood, cedar, .045);
  }

  const bistro = fixture(group, 'Small front bistro table', [-.91, .042, 2.85]);
  lathe(bistro, 'Turned bistro pedestal', [[0, 0], [.23, 0], [.24, .042], [.17, .067], [.075, .122], [.056, .50], [.105, .54], [.105, .59], [0, .59]], [0, 0, 0], m.iron, 0xb2aea2);
  lathe(bistro, 'Bistro table top', [[0, 0], [.39, 0], [.422, .023], [.409, .063], [.36, .073], [0, .073]], [0, .57, 0], m.wood, honey);
  cupOfCoffee(bistro, m, [.107, .646, .064], .255);
  cylinder(bistro, 'Blue water tumbler', .058, .074, .14, [-.17, .713, -.13], m.glass, 0x257e92);
  cylinder(bistro, 'Water tumbler lip', .076, .074, .025, [-.17, .78, -.13], m.plain, 0x73b0ad);
}

function chalkboard(m: Materials) {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 480;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#314746';
  ctx.fillRect(0, 0, 384, 480);
  const rng = random(6287);
  for (let i = 0; i < 1550; i++) {
    ctx.fillStyle = `rgba(226,223,191,${.015 + rng() * .075})`;
    ctx.fillRect(rng() * 383, rng() * 479, rng() * 12 + 1, 1 + rng());
  }
  ctx.strokeStyle = '#c9c5a1';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 356, 452);
  ctx.fillStyle = '#f3e5c7';
  ctx.textAlign = 'center';
  ctx.font = 'bold 42px Georgia';
  ctx.fillText('COFFEE', 192, 76);
  ctx.font = 'italic 24px Georgia';
  ctx.fillText('Freshly brewed', 192, 113);
  ctx.textAlign = 'left';
  ctx.font = 'bold 25px Georgia';
  for (const [i, item] of [['Espresso', '2.50'], ['Flat white', '3.50'], ['Cappuccino', '3.80'], ['Mocha', '4.00'], ['Pastries', '3.00']].entries()) {
    const y = 170 + i * 44;
    ctx.fillText(item[0], 30, y);
    ctx.fillText(item[1], 294, y);
    ctx.fillStyle = '#7a887d';
    ctx.fillRect(31, y + 10, 322, 1);
    ctx.fillStyle = '#f3e5c7';
  }
  ctx.textAlign = 'center';
  ctx.font = 'italic 22px Georgia';
  ctx.fillText('Take a seat', 192, 426);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const board = m.plain.clone();
  board.name = 'Hand-lettered chalk';
  board.map = map;
  return board;
}

export function buildMenus(group: T.Group, m: Materials) {
  const easel = fixture(group, 'A-frame pavement menu', [2.53, .04, 3.27], -.29);
  const front = fixture(easel, 'Lettered easel face', [0, .655, .116]);
  front.rotation.x = -.24;
  box(front, 'Thick chalkboard backing', [1.05, 1.22, .085], [0, 0, 0], m.wood, darkWood, .037);
  mesh(front, 'Chalk menu lettering', new T.PlaneGeometry(.865, 1.034), chalkboard(m), [0, 0, .051]);
  for (const side of [-1, 1]) {
    box(front, 'Easel upright', [.112, 1.33, .12], [side * .493, -.014, .034], m.wood, honey, .028);
    box(front, 'Easel crosspiece', [.96, .102, .11], [0, side * .565, .031], m.wood, cedar, .027);
    timberRail(easel, m, 'Easel rear leg', [side * .489, .012, -.385], [side * .489, 1.26, -.047], .103, .11, darkWood);
    timberRail(easel, m, 'Easel folding stay', [side * .489, .42, -.282], [side * .489, .42, .148], .042, .047, 0x836047);
  }

  const post = fixture(group, 'Freestanding walnut signpost', [3.26, .04, 2.74], -.17);
  const signHeight = 3.08;
  cylinder(post, 'Signpost pedestal', .163, .108, .100, [0, .05, 0], m.iron, 0x555c56);
  cylinder(post, 'Slender charcoal post', .049, .058, 3.38, [0, 1.75, 0], m.iron, 0x444e49);
  box(post, 'Soft walnut plaque', [1.00, 1.125, .165], [0, signHeight, .055], m.wood, 0x966044, .085);
  box(post, 'Recessed walnut sign field', [.856, .975, .057], [0, signHeight, .131], m.wood, 0xaf7451, .061);
  for (const offset of [-.25, 0, .25]) {
    box(post, 'Milled sign rule', [.71, .018, .007], [0, signHeight + offset, .164], m.wood, 0x815238, .006);
  }
  ellipsoid(post, 'Spherical post finial', [.096, .105, .096], [0, signHeight + .625, 0], m.iron, 0x52605a);
}

export function pastryTub(group: T.Group, m: Materials, at: XYZ, scale: number, seed: number) {
  const tub = fixture(group, 'Bakery display cup', at);
  tub.scale.setScalar(scale);
  lathe(tub, 'Tapered paper tub and rolled rim', [[0, 0], [.104, 0], [.124, .037], [.157, .20], [.168, .21], [.166, .233], [.144, .233], [.141, .188], [.099, .05], [0, .05]], [0, 0, 0], m.plain, 0xd1a16c);
  const rng = random(seed);
  for (let i = 0; i < 13; i++) {
    const a = rng() * Math.PI * 2;
    const r = .125 * Math.sqrt(rng());
    const muffin = ellipsoid(tub, 'Small scored pastry', [.032, .046, .030], [r * Math.cos(a), .223 + (.13 - r) * .41, r * Math.sin(a)], m.tile, i % 2 ? 0xa96a39 : 0xe0ab66);
    muffin.rotation.z = (rng() - .5) * .65;
  }
}

export function buildCrates(group: T.Group, m: Materials) {
  const crates: [XYZ, number, number][] = [
    [[-2.29, .043, 2.63], -.07, .45], [[-1.83, .043, 3.24], .09, .43], [[-1.42, .043, 2.57], -.10, .59], [[-.80, .043, 2.36], .045, .65],
  ];
  for (const [i, [at, yaw, height]] of crates.entries()) {
    const crate = fixture(group, 'Separate slatted produce crate', at, yaw);
    const width = i === 1 ? .69 : .53;
    const depth = .49;
    box(crate, 'Recessed crate bottom', [width, .068, depth], [0, .058, 0], m.wood, darkWood, .021);
    for (const s of [-1, 1]) {
      for (let n = 0; n < 5; n++) {
        box(crate, 'Vertical crate stave', [width / 5 - .009, height, .067], [width * (n - 2) / 5, height / 2 + .011, s * (depth / 2 - .025)], m.wood, (n + i) % 3 ? cedar : honey, .022);
      }
      box(crate, 'Side crate panel', [.068, height, depth - .075], [s * (width - .075) / 2, height / 2 + .011, 0], m.wood, i % 2 ? honey : cedar, .025);
      box(crate, 'Crate foot', [width, .04, .073], [0, .023, s * (depth / 2 - .05)], m.wood, darkWood);
    }
    if (i === 1 || i === 2) {
      box(crate, 'Filled produce bed', [width - .10, .045, depth - .104], [0, height - .075, 0], m.tile, darkWood, .018);
      const rng = random(357 + i);
      for (let n = 0; n < 16; n++) {
        const produce = ellipsoid(crate, 'Loaves in produce crate', [.05 + rng() * .035, .04 + rng() * .024, .05], [(rng() - .5) * (width - .15), height - .035 + rng() * .04, (rng() - .5) * .35], m.tile, n % 3 ? 0xbb824d : 0xe9bf89);
        produce.rotation.y = rng() * 6.28;
      }
    } else {
      box(crate, 'Rounded crate lid', [width + .015, .053, depth + .021], [0, height, 0], m.wood, honey, .022);
    }
  }

  const planters: XYZ[] = [[-2.29, .52, 2.60], [-.78, .714, 2.34]];
  for (const [i, at] of planters.entries()) {
    const pot = fixture(group, 'Potted round shrub', at);
    lathe(pot, 'Tapered ivory planter', [[0, 0], [.103, 0], [.139, .044], [.179, .22], [.174, .259], [.152, .259], [.145, .225], [.105, .06], [0, .06]], [0, 0, 0], m.plain, i ? 0xe2e5c8 : 0xf6e8d1);
    cylinder(pot, 'Exposed soil', .143, .148, .027, [0, .225, 0], m.stone, 0x564932);
    const rng = random(7056 + i);
    ellipsoid(pot, 'Pinched shrub crown', [.162, .157, .156], [0, .327, 0], m.leaves, 0x527345);
    for (let n = 0; n < 19; n++) {
      const a = 2.39996 * n;
      const h = n / 18;
      const r = .133 * Math.sqrt(1 - h * h);
      const size = .042 + rng() * .029;
      ellipsoid(pot, 'Compact clusters of leaves', [size, size * .86, size * .91], [Math.cos(a) * r, .283 + .165 * h, Math.sin(a) * r], m.leaves, n % 3 ? 0x638948 : 0x809c51);
    }
  }
}
