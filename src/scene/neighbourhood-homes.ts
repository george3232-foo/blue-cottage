import * as T from 'three';
import { box, cylinder, random, type XYZ } from './geometry';
import type { Materials } from './materials';
import { arch, bar, bench, cream, daisies, fixture, flowerBox, iron, pebble, pot, rail, relief, sign, timber, tree, tube } from './neighbourhood-craft';
import { balcony, brickCourses, chimney, cornice, entrance, greenTiles, panes, pitchedRoof, plumTiles, terracotta, upperFacade, wallLamp, type RoofPalette } from './neighbourhood-architecture';

type Home = {
  id: string; name: string; story: string; at: XYZ; yaw: number; w: number; d: number; h: number;
  wall: number; trim: number; door: number; form: 'duplex' | 'front gable' | 'hip' | 'saltbox' | 'villa'; tiles: RoofPalette;
};

const roseTiles: RoofPalette = [0xb24e5a, 0xc65c68, 0xa74756, 0xce7180];
export const homes: Home[] = [
  { id: 'lilac', name: 'Lilac House', story: 'A lavender gable, painted shutters and a tiny reading seat. A stone path passes a front garden of purple and peach flowers.', at: [10, 0, -11.9], yaw: -.12, w: 6.05, d: 5.50, h: 4.85, wall: 0xa298bb, trim: 0x625b88, door: 0x4b6278, form: 'front gable', tiles: plumTiles },
  { id: 'rose', name: 'Rose Gable', story: 'A raspberry clay roof and a raised timber porch look out over the lane. At the side, a chimney serves the big family kitchen.', at: [21.06, 0, -9.83], yaw: .12, w: 7.55, d: 6.15, h: 6.1, wall: 0xcf8d63, trim: 0x8a5147, door: 0x965367, form: 'villa', tiles: roseTiles },
  { id: 'fern', name: 'Fern House', story: 'Green tiles, cream shutters and a low square veranda. The corner garden has a bench under the fruit tree.', at: [29.65, 0, -12.15], yaw: -.18, w: 6.65, d: 5.25, h: 5.11, wall: 0x94b49a, trim: 0x506d59, door: 0x5d6559, form: 'hip', tiles: greenTiles },
  { id: 'pear', name: 'Pear Tree Duplex', story: 'The sage and apricot neighbors share a roof ridge. They have separate doors, gardens, mailboxes and opinions on whose pears are best.', at: [-1.55, 0, -18.05], yaw: .1, w: 9.3, d: 5.83, h: 5.1, wall: 0xd7a468, trim: 0x785a4c, door: 0xa96052, form: 'duplex', tiles: terracotta },
  { id: 'tideline', name: 'Tideline Cottage', story: 'An asymmetric roof shelters the back room from the sea breeze. Painted teal boards and glazed amber sashes face the garden lane.', at: [-23.15, 0, -13.5], yaw: .22, w: 6.65, d: 5.55, h: 4.48, wall: 0x649b99, trim: 0xd8b484, door: 0x546f75, form: 'saltbox', tiles: terracotta },
];

const gardenLeaves = [0x88a648, 0x668d43, 0x749445, 0xa2ad4c];

function frontGarden(parent: T.Group, m: Materials, w: number, z: number, twoDoors: boolean, seed: number) {
  const width = w + .66;
  const rng = random(seed);
  box(parent, 'Rounded front garden lawn', [width, .122, 2.43], [0, -.032, z + 1.21], m.leaves, 0x8da056, .06);
  for (const x of twoDoors ? [-w * .25, w * .25] : [0]) {
    for (let i = 0; i < 5; i++) {
      box(parent, 'Crooked individual garden step', [.85 + rng() * .1, .066, .36], [x, .041, z + .48 + i * .41], m.stone, i % 2 ? 0xcaaf8a : 0xb59e7f, .027).rotation.y = (rng() - .5) * .17;
    }
    const mx = x + .75, mz = z + 2.18;
    box(parent, 'Letter box post', [.094, .99, .09], [mx, .49, mz], m.wood, timber, .016);
    box(parent, 'Household letter box', [.32, .23, .27], [mx, .996, mz], m.iron, twoDoors ? 0x798f73 : 0xae6448, .041);
    box(parent, 'Dark letter slot', [.19, .036, .024], [mx, 1.011, mz + .142], m.plain, iron, .008);
  }
  for (const side of [-1, 1]) {
    const run = twoDoors ? .97 : (width - 1.44) / 2;
    rail(fixture(parent, 'Painted garden pickets', [side * (width / 2 - run * .5), .017, z + 2.34]), m, run, .59, seed % 2 ? 0xd9bd97 : 0x886b54, true);
    const bed = fixture(parent, 'Low garden flower bed', [side * w * .36, .039, z + 1.48], side * .29);
    pebble(bed, 'Soft edge of garden soil', [.76, .10, .54], [0, 0, 0], m.stone, 0x73573e);
    daisies(bed, m, [0, .083, 0], [1.15, .37, .62], 11, [0xe39ba8, 0xce7566, 0xe5af59, 0xb496c6], seed + side);
    if (side < 0) pot(parent, m, [-w * .38, .023, z + .42], .255, 0x9e6a4b, seed);
  }
}

export function buildHome(parent: T.Group, m: Materials, cfg: Home) {
  const { w, d, h, wall, trim, door, form, tiles } = cfg;
  const z = d / 2;
  const seed = cfg.id.charCodeAt(0) * 128;
  const duplex = form === 'duplex';
  const siding = form === 'saltbox' || form === 'front gable';
  if (duplex) {
    box(parent, 'Apricot half of the duplex', [w / 2, h, d], [-w / 4, h / 2, 0], m.tile, wall, .046);
    box(parent, 'Sage half of the duplex', [w / 2, h, d], [w / 4, h / 2, 0], m.tile, 0x8ca884, .046);
  } else {
    box(parent, 'Plastered and timber house shell', [w, h, d], [0, h / 2, 0], siding ? m.wood : m.tile, wall, .076);
  }
  box(parent, 'Plinth under skirt bricks', [w + .11, .43, d + .11], [0, .22, 0], m.stone, 0x9e8268, .041);
  brickCourses(parent, m, w + .10, d + .10, .13, 2, [0xb08d71, 0xa58062, 0xbc9878]);
  if (siding) {
    const rng = random(seed);
    for (let row = 0; row < Math.floor((h - .42) / .235); row++) {
      const tint = new T.Color(wall).multiplyScalar(.86 + rng() * .23);
      for (const side of [-1, 1]) {
        box(parent, 'Individual lap siding course', [w, .213, .061], [0, .52 + row * .235, side * (z + .01)], m.wood, tint, .022);
        box(parent, 'Side lap siding course', [.061, .213, d], [side * (w / 2 + .01), .52 + row * .235, 0], m.wood, tint, .022);
      }
    }
  }
  for (const x of [-w / 2 + .044, w / 2 - .044]) {
    for (const face of [-1, 1]) box(parent, 'Painted corner board', [.19, h - .20, .14], [x, h / 2, face * z], m.wood, trim, .021);
  }
  for (const x of duplex ? [-w * .25, w * .25] : [0]) {
    entrance(parent, m, x, z + .048, duplex && x > 0 ? 0x557d64 : door, trim, 2.20, 1.17, form === 'villa');
    wallLamp(parent, m, [x - .86, 2.04, z + .065]);
  }
  for (const side of [-1, 1]) {
    const xs = duplex ? [side * w * .38, side * w * .095] : [side * w * .276];
    for (const x of xs) {
      panes(parent, m, [x, 1.48, z + .055], 1.07, 1.48, trim, form === 'hip' ? 'shutters' : 'sash', side > 0);
      if (form !== 'villa') flowerBox(parent, m, [x, .51, z + .239], 1.12, trim, seed + side);
      const y = h - 1.08;
      panes(parent, m, [x, y, z + .055], 1.04, 1.43, trim, form === 'front gable' ? 'shutters' : form === 'villa' ? 'arch' : 'sash', side < 0);
    }
  }
  upperFacade(parent, m, w, d, h - 1.37, trim, seed, siding ? 'shutters' : 'sash');
  if (form === 'villa') {
    balcony(parent, m, 0, h - 2.24, z, w * .70, 0x6a5148, true);
    panes(parent, m, [0, h - 1.14, z + .084], 1.11, 1.87, trim, 'arch', true);
    for (const side of [-1, 1]) bar(parent, 'Square-base porch support', [side * w * .31, .08, z + .84], [side * w * .31, h - 2.35, z + .84], .095, m.wood, trim);
  }
  cornice(parent, m, w, d, h, trim);
  const turned = form === 'front gable' || form === 'villa';
  const roof = pitchedRoof(parent, m, (turned ? d : w) + .51, (turned ? w : d) + .62, h + .13, form === 'villa' ? 2.95 : form === 'saltbox' ? 1.88 : 2.17,
    form === 'hip' ? 1.69 : 0, tiles, seed, turned ? Math.PI / 2 : 0, form === 'saltbox' ? .85 : 0);
  if (turned) panes(parent, m, [0, h + .93, z + .178], .71, .93, trim, 'arch', false);
  else if (form === 'hip') {
    box(roof, 'Small eyebrow dormer', [1.5, .85, 1.12], [.69, .96, .94], m.wood, wall, .041);
    panes(roof, m, [.69, .91, 1.52], .78, .71, trim, 'picture', false);
    const cap = box(roof, 'Copper dormer eyebrow', [1.68, .142, 1.45], [.69, 1.43, .89], m.copper, 0x627d70, .041);
    cap.rotation.x = .22;
  }
  chimney(parent, m, [w * .29, h + .44, -d * .17], 1.65, 0xb46752, form === 'villa');
  frontGarden(parent, m, w, z, duplex, seed);
  if (form === 'hip' || form === 'saltbox') bench(parent, m, [-w / 2 - .62, .018, z * .55], -Math.PI / 2, 0x99714d);
  tree(parent, m, [-w / 2 - .94, -.04, -d * .31], form === 'villa' ? 5.0 : 3.8, gardenLeaves, seed, form === 'front gable');
}

export type Flats = { id: string; name: string; story: string; at: XYZ; yaw: number; w: number; d: number; floors: number; ochre: boolean };
export const flats: Flats[] = [
  { id: 'sunloft', name: 'Sunloft Apartments', story: 'Four floors of honey-colored masonry, two balcony stacks, a laundry line, a rooftop tank and a garden tended by the top-floor residents.', at: [-12.55, 0, -1.5], yaw: .07, w: 9.7, d: 7.85, floors: 4, ochre: true },
  { id: 'harbor-flats', name: 'Harbor Court', story: 'Three salmon and teal floors with broad terraces, a stair bulkhead, solar panels and an herb garden overlooking the sea.', at: [-30.4, 0, -4.2], yaw: -.15, w: 9.6, d: 7.2, floors: 3, ochre: false },
];

function washing(parent: T.Group, m: Materials) {
  tube(parent, 'Slightly sagging laundry cord', [[-.92, 1.22, .76], [0, 1.11, .76], [.95, 1.21, .76]], .016, m.wood, cream);
  const cloth = [0xe5ad52, 0xe3c7a0, 0xb77492, 0x72978b];
  for (let i = 0; i < cloth.length; i++) {
    const width = i % 2 ? .32 : .43;
    const height = .42 + (i % 3) * .105;
    const x = (i - 1.5) * .43;
    box(parent, 'Draped colored laundry', [width, height, .044], [x, 1.14 - height / 2, .78], m.tile, cloth[i], .02).rotation.z = (i - 1.65) * .052;
    for (const side of [-1, 1]) box(parent, 'Wooden clothes peg', [.035, .072, .045], [x + side * width * .34, 1.148, .815], m.wood, 0xb39068, .008);
  }
}

function tank(parent: T.Group, m: Materials, at: XYZ) {
  const g = fixture(parent, 'Riveted rooftop water cistern', at);
  for (const x of [-.47, .47]) {
    for (const z of [-.44, .44]) {
      bar(g, 'Water tank stanchion', [x * 1.28, 0, z * 1.21], [x, 1.23, z], .046, m.iron, iron);
      bar(g, 'Water tank cross bracing', [x, .18, z], [-x, 1.05, z], .029, m.iron, iron);
    }
  }
  cylinder(g, 'Tall tank barrel', .64, .62, 1.07, [0, 1.70, 0], m.iron, 0x6d6660, 22);
  cylinder(g, 'Tank covering lid', .68, .15, .23, [0, 2.35, 0], m.iron, 0x67554c, 22);
  for (const y of [1.24, 1.52, 1.86, 2.18]) cylinder(g, 'Raised tank band', .657, .655, .052, [0, y, 0], m.iron, 0x9a8976, 22);
  tube(g, 'Cistern overflow pipe', [[.10, 1.20, .31], [.13, .26, .32], [.45, .10, .62]], .045, m.copper, 0x627868);
}

function solar(parent: T.Group, m: Materials, at: XYZ) {
  const g = fixture(parent, 'Rooftop solar rack', at, .14);
  for (const x of [-.72, 0, .72]) {
    box(g, 'Tilted solar module frame', [.67, .089, 1.12], [x, .365, 0], m.iron, 0x718384, .02).rotation.x = .34;
    for (let j = 0; j < 6; j++) box(g, 'Separate blue solar cell', [.595, .023, .151], [x, .431 + (2.5 - j) * .059, (j - 2.5) * .17], m.glass, j % 3 ? 0x34576d : 0x426a7c, .004).rotation.x = .34;
    bar(g, 'Solar truss', [x, .04, -.36], [x, .51, -.36], .032, m.iron, iron);
  }
}

export function buildFlats(parent: T.Group, m: Materials, cfg: Flats) {
  const { w, d, floors, ochre } = cfg;
  const step = 2.73, height = floors * step;
  const trim = ochre ? 0xbb8160 : 0x426e72;
  const wall = ochre ? 0xe2b67e : 0xc48877;
  const z = d / 2;
  box(parent, 'Main apartment shell', [w, height, d], [0, height / 2, 0], m.tile, wall, .092);
  for (const x of ochre ? [-w * .35, w * .34] : [w * .24]) {
    box(parent, 'Apartment tower bay', [w * .28, height - .105, .58], [x, height / 2, z + .15], m.tile, ochre ? 0xc88760 : 0x6f9b96, .047);
  }
  for (let floor = 0; floor < floors; floor++) {
    const y = floor * step;
    box(parent, 'Continuous stone stringcourse', [w + .18, .14, d + .16], [0, y + .28, 0], m.stone, trim, .03);
    for (const [i, x] of [-w * .35, -w * .12, w * .11, w * .34].entries()) {
      if (!floor && i === 1) continue;
      const bay = ochre ? i === 0 || i === 3 : i >= 2;
      panes(parent, m, [x, y + 1.54, z + (bay ? .463 : .045)], bay ? 1.18 : .94, bay ? 1.70 : 1.56, ochre ? 0x8f624d : 0x476a69, floor === 0 ? 'arch' : 'sash', (floor + i) % 3 !== 1);
      if (!floor || !bay) continue;
      const terrace = balcony(parent, m, x, y + .60, z + .43, ochre ? 2.13 : 1.90, iron, (i + floor) % 2 === 0);
      if ((i + floor) % 3 === 1) washing(terrace, m);
    }
    upperFacade(parent, m, w, d, y + 1.44, trim, floor, ochre ? 'sash' : 'arch');
  }
  entrance(parent, m, -w * .12, z, ochre ? 0x527e73 : 0x744c5d, trim, 2.24, 1.26, true);
  wallLamp(parent, m, [-w * .12 + .86, 2.29, z + .055]);
  sign(parent, m, cfg.name.toUpperCase(), 'RESIDENCES', [-w * .11, 2.62, z + .14], 2.24, .29, ochre ? '#675746' : '#3c6666');
  cornice(parent, m, w, d, height, ochre ? 0xc69a67 : 0x60938a);
  box(parent, 'Flat roof walking deck', [w + .04, .11, d], [0, height + .16, 0], m.stone, 0x998979, .022);
  for (const side of [-1, 1]) {
    rail(fixture(parent, 'Roof garden balustrade', [0, height + .22, side * (z - .13)], side > 0 ? 0 : Math.PI), m, w - .28, .67, ochre ? 0x8f6b4b : 0x426c65);
    rail(fixture(parent, 'Side roof perimeter rail', [side * (w / 2 - .12), height + .22, 0], side * Math.PI / 2), m, d - .32, .67, trim);
  }
  box(parent, 'Rooftop stair enclosure', [1.75, 1.49, 1.68], [-1.9, height + .90, -.91], m.tile, wall, .048);
  box(parent, 'Bounded stairhouse cap', [2.01, .15, 1.98], [-1.9, height + 1.67, -.91], m.tile, trim, .038);
  box(parent, 'Painted stairhouse door', [.64, 1.24, .077], [-1.90, height + .83, -.035], m.wood, 0x536b68, .018);
  if (ochre) tank(parent, m, [.98, height + .21, -.90]);
  else solar(parent, m, [1.44, height + .22, -.69]);
  for (const x of [-w * .28, w * .29]) flowerBox(parent, m, [x, height + .39, z - .70], 1.47, 0x926653, Math.round(x * 74));
  bench(parent, m, [1.16, height + .22, z - .80], Math.PI, 0xa17951);
  pot(parent, m, [w * .48 - .42, .013, z + .95], .34, 0xb47452, floors * 73);
}

export function workshop(parent: T.Group, m: Materials) {
  box(parent, 'Small green workshop walls', [4.75, 3.58, 4.45], [0, 1.79, 0], m.tile, 0x8fa997, .074);
  pitchedRoof(parent, m, 5.17, 4.97, 3.63, 1.45, 0, terracotta, 81, Math.PI / 2);
  entrance(parent, m, -.95, 2.22, 0xaa6455, 0xe1bd90, 1.95, .91);
  panes(parent, m, [1.06, 1.57, 2.24], 1.33, 1.08, 0xe5c493, 'picture', true);
  sign(parent, m, 'THE SHED', 'REPAIRS & TINKERING', [0, 3.045, 2.27], 2.53, .424, '#526e64');
  chimney(parent, m, [-1.42, 3.69, -.85], 1.17, 0xb7835c);
  const gable = arch(.42, .56);
  relief(parent, 'Dark attic vent', gable, [0, 3.85, 2.51], .039, .021, m.wood, timber);
}
