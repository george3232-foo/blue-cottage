import * as T from 'three';
import { box, cylinder, mesh, random, type XYZ } from './geometry';
import type { Materials } from './materials';
import { arch, bar, fixture, flowerBox, iron, relief, timber } from './neighbourhood-craft';

export function panes(parent: T.Group, m: Materials, at: XYZ, w: number, h: number, trim: number, style: 'sash' | 'arch' | 'shutters' | 'picture', warm: boolean) {
  const [x, y, z] = at;
  const shadow = 0x594747;
  const glass = warm ? 0xa58364 : 0x426b74;
  if (style === 'arch') {
    relief(parent, 'Pressed arched surround', arch(w + .19, h + .10, h - w * .31), [x, y - h / 2 - .045, z], .09, .032, m.wood, trim);
    relief(parent, 'Recessed arched jamb', arch(w - .045, h - .067, h - w * .34), [x, y - h / 2 + .044, z + .10], .016, .014, m.wood, shadow);
    relief(parent, 'Arched glass inset', arch(w - .17, h - .15, h - w * .34), [x, y - h / 2 + .077, z + .13], .014, .006, m.dwelling, glass);
  } else {
    box(parent, 'Window outer casing', [w + .17, h + .15, .138], [x, y, z + .045], m.wood, trim, .028);
    box(parent, 'Recessed window lining', [w, h, .054], [x, y, z + .113], m.wood, shadow, .015);
    for (const side of [-1, 1]) {
      box(parent, 'Glazed sash light', [w * .436, h - .142, .022], [x + side * w * .236, y, z + .144], m.dwelling, side === -1 && warm ? 0xc99a6c : glass, .006);
    }
  }
  box(parent, 'Window center mullion', [.053, h * .91, .058], [x, y - .005, z + .167], m.wood, trim, .01);
  if (style !== 'picture') box(parent, 'Window divided sash', [w * .94, .066, .063], [x, y - .02, z + .17], m.wood, trim, .011);
  box(parent, 'Projecting sill with drip edge', [w + .25, .124, .30], [x, y - h / 2 - .048, z + .12], m.wood, trim, .028);
  if (style === 'shutters') {
    for (const side of [-1, 1]) {
      const shutter = fixture(parent, 'Louvered exterior shutter', [x + side * (w * .67 + .08), y, z + .058], side * .13);
      box(shutter, 'Solid shutter rails', [w * .275, h * .94, .072], [0, 0, 0], m.wood, trim, .024);
      for (let i = 0; i < 7; i++) {
        box(shutter, 'Shutter louver', [w * .22, .045, .056], [0, (i - 3) * h * .113, .048], m.wood, 0xbb946c, .009).rotation.x = -.25;
      }
    }
  }
}

export function entrance(parent: T.Group, m: Materials, x: number, z: number, color: number, trim: number, h = 2.25, w = 1.16, archTop = false) {
  if (archTop) relief(parent, 'Arched entry surround', arch(w + .30, h + .23), [x, .10, z], .13, .037, m.stone, trim);
  else box(parent, 'Beveled entry casing', [w + .29, h + .21, .19], [x, h / 2 + .11, z + .053], m.wood, trim, .036);
  box(parent, 'Shadowed door jamb', [w + .047, h, .106], [x, h / 2 + .10, z + .151], m.wood, timber, .021);
  box(parent, 'Molded door slab', [w - .085, h - .09, .069], [x, h / 2 + .11, z + .203], m.wood, color, .027);
  for (const side of [-1, 1]) {
    box(parent, 'Lower raised door panel', [(w - .18) * .41, .65, .046], [x + side * w * .226, .55, z + .25], m.wood, color, .022);
    box(parent, 'Inset upper door pane', [(w - .19) * .412, .68, .041], [x + side * w * .227, h * .73, z + .247], m.glass, 0x708087, .016);
  }
  box(parent, 'Brass mail slot', [.23, .063, .048], [x, 1.03, z + .258], m.iron, 0xc09451, .016);
  cylinder(parent, 'Round brass door knob', .056, .046, .101, [x + w * .33, 1.08, z + .29], m.iron, 0xd3a757, 12).rotation.x = Math.PI / 2;
  box(parent, 'Stone entry step', [w + .39, .152, .59], [x, .062, z + .26], m.stone, 0xa99580, .035);
}

export function wallLamp(parent: T.Group, m: Materials, at: XYZ) {
  const g = fixture(parent, 'Warm enamel wall lantern', at);
  g.userData.lantern = .025;
  box(g, 'Lantern bracket', [.15, .23, .07], [0, .065, 0], m.iron, iron, .021);
  bar(g, 'Lantern arm', [0, .15, .035], [0, .21, .235], .025, m.iron, iron);
  cylinder(g, 'Spun enamel shade', .151, .066, .103, [0, .125, .24], m.iron, iron, 13);
  cylinder(g, 'Amber lantern glass', .078, .10, .153, [0, .025, .24], m.lantern, 0xf2c36c, 12);
  cylinder(g, 'Lantern base', .077, .084, .045, [0, -.062, .24], m.iron, iron, 12);
}

export function cornice(parent: T.Group, m: Materials, w: number, d: number, y: number, color: number) {
  for (const [over, height, offset] of [[.04, .13, -.112], [.35, .16, 0], [.55, .112, .12]]) {
    box(parent, 'Layer of projecting cornice', [w + over, height, d + over], [0, y + offset, 0], m.stone, color, .031);
  }
}

export function brickCourses(parent: T.Group, m: Materials, w: number, d: number, bottom: number, rows: number, palette: number[]) {
  const rng = random(palette[0]);
  for (let i = 0; i < rows; i++) {
    const y = bottom + i * .176;
    for (const [x, z, angle, span] of [[0, d / 2, 0, w], [0, -d / 2, Math.PI, w], [w / 2, 0, Math.PI / 2, d], [-w / 2, 0, -Math.PI / 2, d]]) {
      const run = fixture(parent, 'Staggered skirt masonry', [x, 0, z], angle);
      for (let l = -span / 2 + .041; l < span / 2 - .08;) {
        const size = Math.min(span / 2 - l - .025, l < -span / 2 + .07 && i % 2 ? .24 : .46);
        if (size < .07) break;
        box(run, 'Individual masonry brick', [size - .012, .153, .093], [l + size / 2, y, .026], m.stone, palette[Math.floor(rng() * palette.length)], .025);
        l += size;
      }
    }
  }
}

export function chimney(parent: T.Group, m: Materials, at: XYZ, height: number, tint: number, double = false) {
  const g = fixture(parent, 'Masonry chimney and pots', at);
  const w = double ? .83 : .53;
  box(g, 'Chimney mortar core', [w, height, .50], [0, height / 2, 0], m.stone, 0x856453, .04);
  brickCourses(g, m, w, .50, .085, Math.floor(height / .176), [tint, 0x9c5945, 0xb37354]);
  box(g, 'Corbelled chimney slab', [w + .16, .105, .67], [0, height + .035, 0], m.stone, tint, .025);
  for (const x of double ? [-.19, .19] : [0]) {
    cylinder(g, 'Clay chimney pot', .119, .126, .265, [x, height + .217, 0], m.tile, 0x9a5038, 12);
    cylinder(g, 'Dark chimney opening', .089, .089, .024, [x, height + .355, 0], m.plain, 0x4c3b33, 12);
  }
}

export type RoofPalette = [number, number, number, number];
export const terracotta: RoofPalette = [0xbd5b3b, 0xcf7147, 0xb6583b, 0xd28754];
export const plumTiles: RoofPalette = [0x766275, 0x896b7a, 0x695c72, 0x936e7d];
export const greenTiles: RoofPalette = [0x457571, 0x548a7b, 0x426f65, 0x699584];

export function pitchedRoof(parent: T.Group, m: Materials, w: number, d: number, base: number, rise: number, hip: number, palette: RoofPalette, seed: number, yaw = 0, skew = 0) {
  const roof = fixture(parent, hip ? 'Four shingled roof slopes' : 'Tiled gable roof', [0, base, 0], yaw);
  const corners: XYZ[] = [[-w / 2, 0, -d / 2], [-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w / 2, 0, -d / 2]];
  const west: XYZ = [-w / 2 + hip, rise, skew], east: XYZ = [w / 2 - hip, rise, skew];
  const facets = [[corners[1], corners[2], west, east], [corners[3], corners[0], east, west]];
  if (hip > 0) facets.push([corners[0], corners[1], west, west], [corners[2], corners[3], east, east]);
  const rng = random(seed);
  for (const [a, b, c, dRidge] of facets) {
    const p = new T.Vector3(...a), edge = new T.Vector3(...b).sub(p);
    const q = new T.Vector3(...c), top = new T.Vector3(...dRidge).sub(q);
    const right = edge.clone().normalize();
    const normal = right.clone().cross(q.clone().sub(p)).normalize();
    const upslope = normal.clone().cross(right);
    const rotation = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right, normal, upslope.clone().negate()));
    const length = q.clone().sub(p).dot(upslope);
    const boarding = new T.BufferGeometry();
    boarding.setAttribute('position', new T.Float32BufferAttribute([a, b, c, dRidge].flat(), 3));
    boarding.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    boarding.setIndex(top.lengthSq() ? [0, 1, 2, 1, 3, 2] : [0, 1, 2]);
    boarding.computeVertexNormals();
    mesh(roof, 'Continuous roof underlay', boarding, m.wood, [0, 0, 0], palette[2]);
    const rows = Math.ceil(length / .39);
    for (let row = 0; row < rows; row++) {
      const t = (row + .5) / rows;
      const start = p.clone().lerp(q, t);
      const span = T.MathUtils.lerp(edge.length(), top.length(), t);
      const cols = Math.max(1, Math.round(span / .57));
      let x = 0;
      for (let col = 0; col <= cols && x < span - .025; col++) {
        const width = Math.min(span - x, span / cols * (col === 0 && row % 2 ? .51 : 1));
        const center = start.clone().addScaledVector(right, x + width / 2).addScaledVector(normal, .057);
        const tile = box(roof, 'Overlapping soft-edged roof tile', [width - .018, .101, length / rows + .071], center.toArray(), m.tile, palette[Math.floor(rng() * 4)], .030);
        tile.quaternion.copy(rotation);
        tile.rotateY((rng() - .5) * .026);
        // Lift the downslope lip so it laps over the course below with clearance.
        tile.rotateX(-.10);
        x += width;
      }
    }
    bar(roof, 'Baked roof drip edge', a, b, .102, m.tile, palette[0]);
    if (hip > 0) bar(roof, 'Clay hip ridge', a, c, .097, m.tile, palette[1]);
  }
  if (hip === 0) {
    for (const x of [-w / 2 + .15, w / 2 - .15]) {
      const triangle = new T.Shape();
      triangle.moveTo(-d / 2 + .11, -.11);
      triangle.lineTo(d / 2 - .11, -.11);
      triangle.lineTo(-skew, rise - .11);
      triangle.closePath();
      relief(roof, 'Plastered roof gable', triangle, [x - .079, 0, 0], .17, .018, m.wood, palette[2]).rotation.y = Math.PI / 2;
      for (const z of [-d / 2, d / 2]) bar(roof, 'Deep rake molding', [x, .02, z], [x, rise + .05, skew], .091, m.wood, palette[0]);
    }
  }
  const ridgeCount = Math.ceil((east[0] - west[0]) / .44);
  for (let i = 0; i < ridgeCount; i++) {
    const size = (east[0] - west[0]) / ridgeCount;
    cylinder(roof, 'Individual ridge cap', .122, .104, size + .032, [west[0] + size * (i + .5), rise + .086, skew], m.tile, palette[i % 4], 11).rotation.z = Math.PI / 2;
  }
  return roof;
}

export function balcony(parent: T.Group, m: Materials, x: number, y: number, z: number, w: number, tint: number, pots: boolean) {
  const g = fixture(parent, 'Cantilevered balcony with wrought railing', [x, y, z]);
  box(g, 'Balcony floor slab', [w + .22, .17, 1.03], [0, 0, .46], m.stone, 0xb79d80, .045);
  for (const side of [-1, 1]) {
    box(g, 'Balcony corbel', [.18, .31, .56], [side * w * .37, -.17, .294], m.stone, 0x987b67, .028).rotation.x = .19;
    bar(g, 'Balcony side rail', [side * w / 2, .87, .09], [side * w / 2, .87, .94], .033, m.iron, tint);
  }
  for (const yBar of [.22, .87]) bar(g, 'Curved iron balustrade rail', [-w / 2, yBar, .93], [w / 2, yBar, .93], .039, m.iron, tint);
  const count = Math.max(6, Math.ceil(w * 5));
  for (let i = 0; i <= count; i++) {
    const bx = w * (i / count - .5);
    bar(g, 'Slender balcony baluster', [bx, .13, .93], [bx, .88, .93], .024, m.iron, tint);
    if (i % 2 === 0) bar(g, 'Small diagonal ironwork motif', [bx, .35, .938], [bx + .09, .61, .938], .021, m.iron, tint);
  }
  if (pots) flowerBox(g, m, [-w * .24, .435, .79], w * .37, 0xa66a4c, Math.round(x * 121 + y * 92));
  return g;
}

export function upperFacade(parent: T.Group, m: Materials, w: number, d: number, y: number, trim: number, seed: number, style: 'sash' | 'arch' | 'shutters' | 'picture') {
  for (const side of [-1, 1]) {
    const rear = fixture(parent, 'Rear elevation', [0, 0, -d / 2], Math.PI);
    panes(rear, m, [side * w * .24, y, .024], w * .19, 1.16, trim, 'sash', side > 0);
    const flank = fixture(parent, 'Side elevation', [side * w / 2, 0, 0], side * Math.PI / 2);
    panes(flank, m, [-d * .23, y, .03], Math.min(1, d * .19), 1.29, trim, style, seed % 2 === 0);
    panes(flank, m, [d * .25, y - .12, .03], Math.min(.85, d * .16), 1.08, trim, 'sash', seed % 2 !== 0);
  }
}

export function shutterDoor(parent: T.Group, m: Materials, x: number, z: number, y: number, w: number, h: number, tint: number) {
  box(parent, 'Recess for service shutter', [w + .21, h + .20, .12], [x, y, z + .035], m.wood, tint, .024);
  box(parent, 'Dark shutter backing', [w, h, .056], [x, y, z + .123], m.wood, iron, .012);
  const slats = Math.ceil(h / .12);
  for (let i = 0; i < slats; i++) {
    box(parent, 'Rolled shutter slat', [w - .08, h / slats * .79, .034], [x, y + h * ((i + .5) / slats - .5), z + .153], m.iron, tint, .011);
  }
}
