import * as T from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import signTypeface from 'three/examples/fonts/helvetiker_bold.typeface.json';
import { clayBlock } from './clay';
import { box, cylinder, ellipsoid, mesh, point, type Surface, type XYZ } from './geometry';
import type { Materials } from './materials';
import { buildCrates, buildMenus, buildSeating, cupOfCoffee, lathe, pastryTub } from './cafe-terrace';

export const cafeLot: XYZ = [13, 0, 1.68];
export const cafeCenter: XYZ = [0, 2.25, .35];

const wallX = 2.65;
const frontZ = 2.05;
const wallTop = 4.44;
const walnut = 0x855038;
const cream = 0xdec8a5;
const doorLeft = -.59;
const doorWidth = 1.18;
const doorBottom = .185;
const doorHeight = 2.28;
const glassBlue = 0x557b85;

type CafePart = (id: string, label: string, category: string, description: string, position?: XYZ, explode?: number) => T.Group;

function arch(path: T.Path, center: number, bottom: number, halfWidth: number, spring: number, rise: number) {
  path.moveTo(center - halfWidth, bottom);
  path.lineTo(center + halfWidth, bottom);
  path.lineTo(center + halfWidth, spring);
  path.absellipse(center, spring, halfWidth, rise, 0, Math.PI, false, 0);
  path.closePath();
}

function extruded(group: T.Group, name: string, profile: T.Shape, at: XYZ, material: Surface, color: number, depth: number, bevel: number) {
  return mesh(group, name, new T.ExtrudeGeometry(profile, {
    depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 24,
  }), material, at, color);
}

function buildShell(shell: T.Group, m: Materials) {
  const stucco = m.tile.clone();
  stucco.name = 'Softly pressed plaster';
  stucco.map = null;
  stucco.bumpScale = .0016;
  const plaster = (label: string, size: XYZ, at: XYZ, color = cream) =>
    clayBlock(shell, label, size, at, stucco, color, .063, [4, 5, 3], (p, x, y, z) => {
      p.x += .009 * Math.sin(y * 3.1 + z * 1.8);
      p.y += .008 * Math.sin(x * 2.9 - z * 1.3);
      p.z += .012 * Math.sin(x * 3.6 + y * 3.3);
    });

  plaster('Rear cream plaster wall', [5.30, wallTop, .27], [0, wallTop / 2, -frontZ + .135], 0xc9b392);
  plaster('East cream plaster wall', [.26, wallTop, 4.1], [wallX - .13, wallTop / 2, 0]);
  const west = new T.Shape().moveTo(-frontZ, 0).lineTo(frontZ, 0)
    .lineTo(frontZ, wallTop).lineTo(-frontZ, wallTop).closePath();
  const aperture = new T.Path();
  arch(aperture, .28, .49, .92, 3.02, .69);
  west.holes.push(aperture);
  const westWall = mesh(shell, 'Plaster return with round-headed opening', new T.ExtrudeGeometry(west, {
    depth: .21, bevelEnabled: true, bevelSize: .035, bevelThickness: .026, bevelSegments: 3, curveSegments: 20,
  }), stucco, [-wallX + .245, 0, 0], 0xdac5a0);
  westWall.rotation.y = -Math.PI / 2;

  for (const side of [-1, 1]) {
    plaster('Soft corner pilaster', [.35, 4.43, .32], [side * 2.50, 2.23, 1.99], side < 0 ? 0xe3cead : cream);
    box(shell, 'Painted pilaster foot', [.36, .24, .35], [side * 2.50, .136, 1.99], m.wood, walnut, .037);
    box(shell, 'Window apron and storefront plinth', [1.73, .44, .25], [side * 1.55, .22, frontZ - .08], m.wood, 0x9b6042, .041);
  }
  plaster('Plaster above the storefront', [4.98, 1.23, .26], [0, 3.83, frontZ - .13]);
  box(shell, 'Interior clay floor', [5.05, .15, 3.86], [0, .068, -.04], m.stone, 0x796656, .03);
  box(shell, 'Low west footing', [.09, .20, 3.87], [-2.66, .104, -.02], m.wood, 0x51392e, .025);
  box(shell, 'Low east footing', [.09, .20, 3.86], [2.66, .104, -.02], m.wood, 0x71523d, .025);
  box(shell, 'Low rear footing', [5.16, .20, .09], [0, .104, -2.06], m.wood, 0x71523d, .025);
  box(shell, 'Rear delivery door frame', [1.16, 2.27, .124], [.93, 1.20, -2.081], m.wood, 0x634a3d, .034);
  box(shell, 'Recessed timber delivery door', [.98, 2.13, .108], [.93, 1.16, -2.140], m.wood, 0x8a694e, .039);
  for (let i = 0; i < 4; i++) {
    box(shell, 'Delivery door plank', [.226, 1.93, .039], [.574 + i * .236, 1.193, -2.198], m.wood, i % 2 ? 0x937154 : 0x8a694e, .019);
  }
  ellipsoid(shell, 'Delivery door handle', [.045, .046, .049], [.58, 1.110, -2.23], m.iron, 0x4f5147);
  box(shell, 'Rear threshold', [1.23, .116, .288], [.93, .103, -2.075], m.stone, 0xa49780, .026);
  box(shell, 'Rear louver surround', [1.12, .43, .108], [-1.37, 3.20, -2.057], m.wood, 0x775340, .034);
  for (let i = 0; i < 4; i++) {
    box(shell, 'Rear louver slat', [.94, .049, .08], [-1.37, 3.064 + i * .093, -2.125], m.wood, 0x9b7757, .013).rotation.x = -.23;
  }
  box(shell, 'East service window casing', [.10, .88, 1.34], [2.661, 2.88, -.39], m.wood, 0x886247, .036);
  box(shell, 'Shadowed east glass', [.049, .64, 1.10], [2.72, 2.88, -.39], m.glass, 0x63817d, .024);
  box(shell, 'East service window sill', [.22, .095, 1.43], [2.70, 2.467, -.39], m.wood, 0xac835d, .024);
  box(shell, 'East service window mullion', [.065, .68, .072], [2.75, 2.88, -.39], m.wood, 0x987052, .015);
  box(shell, 'Interior counter body', [2.02, 1.0, .69], [-1.30, .65, .51], m.wood, 0x734733, .043);
  box(shell, 'Overhung café counter top', [2.15, .13, .82], [-1.30, 1.18, .51], m.wood, 0x986644, .044);
  box(shell, 'Espresso machine body', [.57, .42, .327], [-1.40, 1.44, .51], m.iron, 0x7b8a86, .050);
  box(shell, 'Espresso machine facing', [.49, .25, .105], [-1.40, 1.43, .68], m.iron, 0x526261, .029);
  box(shell, 'Interior service shelf', [2.0, .10, .44], [1.06, 1.63, -1.55], m.wood, walnut, .03);
  for (const x of [.43, .80, 1.45]) cupOfCoffee(shell, m, [x, 1.68, -1.52], .32);
}

function buildRoof(roof: T.Group, m: Materials) {
  const courses = [
    [4.28, .18, 5.55, 4.38, 0x5a3a30],
    [4.40, .13, 5.64, 4.44, 0xa46546],
    [4.69, .59, 5.47, 4.28, 0x9c6248],
    [5.015, .15, 5.66, 4.48, 0xb57b59],
  ];
  box(roof, 'Recessed blue-grey roof membrane', [5.10, .16, 3.91], [0, 4.54, 0], m.tile, 0x8c9e9f, .047);
  for (const [y, h, w, d, color] of courses) {
    const thickness = .22;
    for (const side of [-1, 1]) {
      box(roof, 'Parapet front and rear course', [w, h, thickness], [0, y, side * (d - thickness) / 2], m.tile, color, .045);
      box(roof, 'Parapet return course', [thickness, h, d - thickness * 1.55], [side * (w - thickness) / 2, y, 0], m.tile, color, .043);
    }
  }
  box(roof, 'Solid front sign fascia', [5.22, .62, .20], [0, 4.69, 2.17], m.wood, 0x9b5f44, .052);
  box(roof, 'Fascia lower bead', [5.58, .08, .095], [0, 4.46, 2.29], m.tile, 0xc88864, .028);
}

function buildPaving(paving: T.Group, m: Materials) {
  box(paving, 'Beveled pavement apron', [7.68, .14, 6.09], [-.36, -.045, .695], m.stone, 0x8d9b98, .045);
  const palette = [0x99a4a1, 0x939f9c, 0x96a2a0, 0x9da6a0];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      box(paving, 'Hand-set terrace paver', [1.255, .057, 1.487], [-3.54 + col * 1.275, .018, -1.56 + row * 1.507],
        m.stone, palette[(col * 3 + row) % palette.length], .016);
    }
  }
  box(paving, 'Entry step', [1.70, .12, .46], [0, .095, 2.19], m.stone, 0xacb4ad, .037);
  box(paving, 'Door sill', [1.34, .065, .26], [0, .154, 2.08], m.stone, 0xc0c0ac, .021);
}

function glassPane(group: T.Group, m: Materials, name: string, width: number, height: number, at: XYZ) {
  const pane = box(group, name, [width, height, .06], at, m.glass, 0xffffff, .021);
  const vertices = pane.geometry.getAttribute('position');
  const cool = new T.Color(0x3e5e63), high = new T.Color(0x89a6a4), mid = new T.Color(glassBlue);
  const colors = new Float32Array(vertices.count * 3);
  const shades = new T.Color();
  for (let i = 0; i < vertices.count; i++) {
    const t = T.MathUtils.clamp(vertices.getY(i) / height + .5, 0, 1);
    shades.copy(t > .46 ? mid : high).lerp(t > .46 ? cool : mid, t > .46 ? (t - .46) / .54 : t / .46);
    shades.toArray(colors, i * 3);
  }
  pane.geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
}

function buildFront(front: T.Group, m: Materials) {
  for (const side of [-1, 1]) {
    const center = side * 1.50;
    box(front, 'Recessed storefront rebate', [1.73, 2.70, .19], [center, 1.80, 1.984], m.wood, 0x5b3b30, .033);
    glassPane(front, m, 'Blue-grey shop display glass', 1.48, 2.54, [center, 1.81, 2.097]);
    box(front, 'Thick timber display sill', [1.77, .143, .35], [center, .471, 2.16], m.wood, 0xb67e53, .055);
    box(front, 'Upper display sash', [1.65, .127, .145], [center, 3.104, 2.153], m.wood, walnut, .032);
    for (const end of [-1, 1]) {
      box(front, 'Layered display sash stile', [.135, 2.73, .151], [center + end * .818, 1.785, 2.158], m.wood, walnut, .041);
      box(front, 'Rounded sash stop', [.037, 2.57, .042], [center + end * .743, 1.795, 2.202], m.wood, 0xba805d, .015);
    }
  }
  for (const [i, x] of [-2.105, -1.69, -1.285].entries()) {
    pastryTub(front, m, [x, .547, 2.258], [1, 1.04, .93][i], 826 + i);
  }
  for (const side of [-1, 1]) {
    box(front, 'Raised entry jamb', [.164, 2.95, .242], [side * .682, 1.676, 2.111], m.wood, walnut, .046);
    box(front, 'Entry stop bead', [.038, 2.82, .066], [side * .608, 1.678, 2.186], m.wood, 0xbc8461, .015);
    box(front, 'Molded door casing foot', [.216, .194, .292], [side * .682, .246, 2.141], m.wood, 0x8c5238, .037);
  }
  box(front, 'Recessed transom surround', [1.25, .625, .208], [0, 2.784, 2.037], m.wood, 0x694332, .040);
  glassPane(front, m, 'Single transom pane', 1.034, .408, [0, 2.781, 2.158]);
  for (const y of [2.493, 3.081]) {
    box(front, 'Door transom molding', [1.24, .101, .164], [0, y, 2.174], m.wood, 0xa76c4b, .027);
  }
}

function buildCafeDoor(door: T.Group, m: Materials) {
  for (const x of [.079, doorWidth - .079]) {
    box(door, 'Door stile', [.153, doorHeight, .111], [x, doorHeight / 2, 0], m.wood, 0x935739, .034);
  }
  for (const [y, h] of [[.078, .156], [.736, .163], [2.197, .164]]) {
    box(door, 'Door cross rail', [1.09, h, .112], [doorWidth / 2, y, 0], m.wood, 0x9f6242, .032);
  }
  box(door, 'Solid lower door insert', [.94, .59, .078], [.59, .394, -.007], m.wood, 0x75472f, .026);
  for (const x of [.365, .814]) {
    box(door, 'Raised lower field', [.416, .484, .081], [x, .393, .021], m.wood, 0xa06946, .036);
    box(door, 'Lower panel beveled inset', [.315, .367, .029], [x, .395, .071], m.wood, 0x945b3d, .014);
  }
  glassPane(door, m, 'Recessed door glass', .892, 1.33, [.59, 1.473, -.017]);
  for (const x of [.151, .59, 1.028]) {
    box(door, 'Door glazing muntin', [.045, 1.40, .049], [x, 1.471, .045], m.wood, 0xb47a54, .013);
  }
  for (const y of [.815, 1.252, 1.694, 2.128]) {
    box(door, 'Door glazing crossbar', [.908, .043, .049], [.59, y, .045], m.wood, 0xb47953, .013);
  }
  box(door, 'Dark iron handle plate', [.073, .208, .02], [1.105, .931, .063], m.iron, 0x333a32, .017);
  ellipsoid(door, 'Rounded door knob', [.049, .050, .054], [1.105, .984, .102], m.iron, 0x393b32);
  for (const y of [.36, 1.87]) cylinder(door, 'Hinge barrel', .027, .027, .118, [.013, y, -.053], m.iron, 0x675244, 12);
}

function buildWestWindow(west: T.Group, m: Materials) {
  west.rotation.y = -Math.PI / 2;
  const center = .28;
  const backing = new T.Shape();
  arch(backing, center, .47, .912, 3.02, .662);
  extruded(west, 'Shadowed arch back', backing, [0, 0, -.206], m.wood, 0x49382f, .037, .01);

  const amberGlass = m.glass.clone();
  amberGlass.name = 'Warm lit sash glass';
  amberGlass.emissive.setHex(0xffa139);
  amberGlass.emissiveIntensity = .47;
  const pane = new T.Shape();
  arch(pane, center, .570, .823, 3.00, .568);
  extruded(west, 'Inset amber glazing', pane, [0, 0, -.147], amberGlass, 0xe9ae66, .039, .019);
  for (const [row, y] of [1.01, 1.60, 2.19, 2.78].entries()) {
    for (const [side, x] of [center - .403, center + .403].entries()) {
      const tints = [0xdf9259, 0xeeb974, 0xf4c27e, 0xffde97];
      box(west, 'Separate amber sash pane', [.739, .49, .046], [x, y, -.093], amberGlass, tints[(row + side) % tints.length], .035);
    }
  }

  const frame = new T.Shape(), hole = new T.Path();
  arch(frame, center, .40, 1.029, 3.042, .751);
  arch(hole, center, .599, .772, 3.023, .522);
  frame.holes.push(hole);
  extruded(west, 'Rounded wooden arch frame', frame, [0, 0, -.070], m.wood, 0x79482f, .105, .034);
  const reveal = new T.Shape(), inner = new T.Path();
  arch(reveal, center, .54, .858, 3.031, .603);
  arch(inner, center, .621, .753, 3.025, .491);
  reveal.holes.push(inner);
  extruded(west, 'Honey-colored inner arch bead', reveal, [0, 0, -.019], m.wood, 0xb5774b, .079, .018);
  for (const y of [1.303, 1.89, 2.482, 3.053]) {
    box(west, 'Arched sash crossbar', [1.56, .078, .114], [center, y, -.005], m.wood, 0x955b39, .021);
  }
  box(west, 'Tall center mullion', [.102, 2.98, .112], [center, 2.064, -.002], m.wood, 0x955b39, .023);
  box(west, 'Thick window sill', [2.15, .145, .30], [center, .45, .077], m.wood, 0xae6f45, .045);
  box(west, 'Dark apron below the arch', [1.98, .15, .11], [center, .35, .024], m.wood, 0x633d29, .027);
}

function buildLamps(lamps: T.Group, m: Materials) {
  const glowing = m.glass.clone();
  glowing.name = 'Honey-colored lamp bulbs';
  glowing.emissive.setHex(0xffb44a);
  glowing.emissiveIntensity = 1.65;
  for (const [z, baseY, size] of [[-1.22, 3.69, 1], [-1.51, 2.05, 1.23]]) {
    const x = -wallX - .305 * size;
    const iron = 0x38413a;
    ellipsoid(lamps, 'Lamp mount backplate', [.049, .171, .089], [-wallX, baseY + .13, z], m.iron, iron);
    for (const y of [baseY + .048, baseY + .223]) ellipsoid(lamps, 'Bracket screw', [.026, .024, .019], [-2.696, y, z], m.iron, 0x6e7769);
    const arm = new T.CatmullRomCurve3([
      [-2.68, baseY + .13, z], [-2.78, baseY + .18, z], [x + .082, baseY + .14, z], [x, baseY + .051, z], [x, baseY - .044, z],
    ].map(coords => point(coords as XYZ)));
    mesh(lamps, 'Bent gooseneck lamp arm', new T.TubeGeometry(arm, 18, .031, 9, false), m.iron, [0, 0, 0], iron);
    const profile: [number, number][] = [[.072, -.16], [.113, -.148], [.114, -.125], [.092, -.111], [.078, -.061], [.057, -.015], [.043, .015], [.035, .026], [.022, .026]];
    lathe(lamps, 'Spun bell-shaped shade', profile.map(([r, y]) => [r * size, y * size]), [x, baseY, z], m.iron, iron);
    ellipsoid(lamps, 'Lit lamp globe', [.060 * size, .106 * size, .060 * size], [x, baseY - .193 * size, z], glowing, 0xffcd74);
    const spill = new T.PointLight(0xffb25a, 3.8 * size, 1.24, 2);
    spill.position.set(x - .036, baseY - .27 * size, z);
    lamps.add(spill);
  }
}

function buildVents(vents: T.Group, m: Materials) {
  for (const [x, z, height] of [[-1.56, .77, .52], [.44, -1.23, .60]]) {
    const y = 4.61;
    lathe(vents, 'Rolled vent pipe and collar', [[.174, 0], [.177, .049], [.132, .098], [.131, height - .123], [.163, height - .101], [.168, height - .076], [.132, height - .042], [.117, height - .024], [.110, height - .048], [.111, height - .145]], [x, y, z], m.iron, 0x677a7a);
    cylinder(vents, 'Recessed vent opening', .115, .115, .020, [x, y + height - .120, z], m.plain, 0x374447);
    const hood = ellipsoid(vents, 'Small oval vent cap', [.151, .058, .129], [x, y + height - .012, z - .020], m.iron, 0x7b8e8e);
    hood.rotation.x = .24;
    cylinder(vents, 'Offset cap stem', .055, .050, .098, [x, y + height - .067, z - .056], m.iron, 0x5f7375);
  }
}

function buildSign(sign: T.Group, m: Materials) {
  const plaque = new T.Shape();
  arch(plaque, 0, 4.975, 1.54, 5.23, .815);
  extruded(sign, 'Broad arched terracotta crest', plaque, [0, 0, 1.967], m.tile, 0x9d6146, .20, .055);
  const inset = new T.Shape();
  arch(inset, 0, 5.005, 1.41, 5.23, .695);
  extruded(sign, 'Shaped crest face', inset, [0, 0, 2.176], m.tile, 0xb2795c, .075, .035);
  cupOfCoffee(sign, m, [-.047, 5.55, 2.301], 1.42, .61);

  const caption = 'COFFEE SHOP';
  const glyphs = Object.fromEntries(Object.entries(signTypeface.glyphs)
    .filter(([letter]) => caption.includes(letter))
    .map(([letter, glyph]) => [letter, { ...glyph, ha: glyph.ha + 55 }]));
  const title = new TextGeometry(caption, {
    font: new FontLoader().parse({ ...signTypeface, glyphs }), size: .395, depth: .067, curveSegments: 7,
    bevelEnabled: true, bevelThickness: .018, bevelSize: .013, bevelSegments: 3,
  });
  title.computeBoundingBox();
  const bounds = title.boundingBox!;
  const width = bounds.max.x - bounds.min.x;
  title.translate(-(bounds.max.x + bounds.min.x) / 2, 0, 0);
  title.scale(4.46 / width, 1.03, 1);
  mesh(sign, 'Raised COFFEE SHOP lettering', title, m.plain, [0, 4.575, 2.284], 0xfcf0d9);
}

function buildAwning(awning: T.Group, m: Materials) {
  const stripes = 17;
  const width = 4.87 / stripes;
  const pitchScale = .82;
  const ledgerHeight = 4.244;
  const stripe = new T.Shape();
  // In the cross-section X is distance out from the facade and Y is height.
  stripe.moveTo(2.167, ledgerHeight);
  stripe.bezierCurveTo(2.43, 4.104, 2.93, 3.59, 3.144, 3.419);
  stripe.quadraticCurveTo(3.206, 3.365, 3.202, 3.272);
  stripe.lineTo(3.193, 3.193);
  stripe.quadraticCurveTo(3.192, 3.164, 3.163, 3.174);
  stripe.lineTo(3.097, 3.192);
  stripe.quadraticCurveTo(3.066, 3.205, 3.075, 3.289);
  stripe.quadraticCurveTo(3.079, 3.337, 3.045, 3.386);
  stripe.bezierCurveTo(2.832, 3.605, 2.394, 4.033, 2.155, 4.135);
  stripe.closePath();
  const colors = [0xd8c4a2, 0x9c6b51, 0xf1dcb9, 0xa77558, 0xe7d2aa, 0xa06c52];
  for (let i = 0; i < stripes; i++) {
    const x = -2.435 + (i + 1) * width;
    const band = extruded(awning, 'Beveled woven awning stripe', stripe, [x - .011, ledgerHeight * (1 - pitchScale) + (i % 3 - 1) * .006, 0], m.tile,
      colors[i % colors.length], width - .021, .013);
    band.rotation.y = -Math.PI / 2;
    band.scale.y = pitchScale;
  }
  box(awning, 'Slim rear awning ledger', [4.94, .114, .161], [0, 4.195, 2.146], m.wood, 0x774b3a, .027);
  const rail = cylinder(awning, 'Hem support rod', .043, .043, 4.82, [0, 3.506, 3.059], m.iron, 0x674b3b, 14);
  rail.rotation.z = Math.PI / 2;
  for (const x of [-2.24, 2.24]) {
    const brace = new T.LineCurve3(new T.Vector3(x, 3.68, 2.085), new T.Vector3(x, 3.506, 3.074));
    mesh(awning, 'Slender awning support', new T.TubeGeometry(brace, 1, .035, 10), m.iron, [0, 0, 0], 0x74533e);
  }
}

export function buildCafe(part: CafePart, m: Materials) {
  buildShell(part('cafe-shell', 'Cream plaster walls', 'Coffee shop', 'Rounded corner piers frame the storefront and the oval-headed west opening.', [0, 0, 0], .50), m);
  buildRoof(part('cafe-roof', 'The flat café roof', 'Coffee shop', 'A layered terracotta parapet encloses the recessed, blue-grey roof.', [0, 0, 0], 1.38), m);
  buildPaving(part('cafe-paving', 'The café sidewalk', 'Coffee shop', 'A low slab of cool grey pavers connects the café terrace to the street.', [0, 0, 0], 0), m);
  buildFront(part('cafe-front', 'The shopfront', 'Coffee shop', 'Cool blue display glazing, molded jambs, and three pastry cups on a deep timber sill.', [0, 0, 0], .88), m);
  const door = part('cafe-door', 'The café door', 'Coffee shop', 'A divided-light wood door with a dark knob and two lower panels. It opens inward on the left hinge.', [doorLeft, doorBottom, 2.18], 1.60);
  buildCafeDoor(door, m);
  buildWestWindow(part('cafe-west', 'Amber arched window', 'Coffee shop', 'Wooden mullions cross the tall round-headed sash, lit in shades of honey and amber.', [-wallX, 0, 0], 1.10), m);
  buildLamps(part('cafe-lamps', 'The wall lanterns', 'Coffee shop', 'Two small iron goosenecks hold warm bulbs beneath bell-shaped shades.', [0, 0, 0], 1.48), m);
  buildVents(part('cafe-vents', 'Twin rooftop vents', 'Coffee shop', 'Two rolled metal vents rise behind the parapet, with offset caps over their dark openings.', [0, 0, 0], 1.91), m);
  buildSign(part('cafe-sign', 'The cup crest and shop sign', 'Coffee shop', 'Raised cream letters and a sculpted cup and saucer sit on the warm brown fascia.', [0, 0, 0], 1.72), m);
  buildAwning(part('cafe-awning', 'Striped café awning', 'Coffee shop', 'Alternating cream and tan bands follow the same shallow pitch and fold over a rolled front edge.', [0, 0, 0], 1.62), m);
  buildSeating(part('cafe-seating', 'Sidewalk tables and chairs', 'Coffee shop', 'Slatted chairs, a little bistro table and a timber bench sit around the front and west side.', [0, 0, 0], .63), m);
  buildMenus(part('cafe-menu', 'The chalkboard and signpost', 'Coffee shop', 'An A-frame menu faces the street beside a walnut sign on a slender capped post.', [0, 0, 0], .60), m);
  buildCrates(part('cafe-crates', 'Crates and little planters', 'Coffee shop', 'Beveled wooden crates, baked goods and rounded ivory pots cluster by the display.', [0, 0, 0], .63), m);
  return door;
}
