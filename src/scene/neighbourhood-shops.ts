import * as T from 'three';
import { box, cylinder, mesh, random, type XYZ } from './geometry';
import type { Materials } from './materials';
import { bar, bench, cream, fixture, flowerBox, iron, pebble, pot, sign, timber, tube } from './neighbourhood-craft';
import { chimney, cornice, entrance, greenTiles, panes, pitchedRoof, plumTiles, terracotta, upperFacade, wallLamp } from './neighbourhood-architecture';

type Trade = 'grocer' | 'toy' | 'books' | 'bakery' | 'restaurant' | 'flowers' | 'corner';
export type Shop = {
  id: Trade; name: string; tagline: string; story: string; at: XYZ; yaw?: number;
  w: number; d: number; h: number; wall: number; trim: number; fascia: string;
  canopy: number[]; roof: 'parapet' | 'gable' | 'hip' | 'stepped' | 'sawtooth';
};

const parkSideFacade = -14.52;

export const shops: Shop[] = [
  { id: 'grocer', name: 'Grocery', tagline: 'QUINCE & CO. · PROVISIONS', story: 'Deep green joinery frames the displays, with crates of pears, citrus and tomatoes on the sidewalk. The grocer puts the best fruit out before the first bus.', at: [29.6, 0, .53], w: 8.15, d: 6.4, h: 6.35, wall: 0x7aaf91, trim: 0x35634a, fascia: '#31593d', canopy: [0xbe6550, 0xf4d394, 0x729b6b], roof: 'hip' },
  { id: 'toy', name: 'Toys', tagline: 'THE SPINNING TOP', story: 'A huge wooden teddy sits above the raspberry shop. On the shelves are painted toy engines, blocks and tiny keepsakes.', at: [21.24, 0, .99], w: 6.5, d: 5.5, h: 4.95, wall: 0xc76678, trim: 0x8f3e52, fascia: '#a33b57', canopy: [0xde8142, 0xf5d394], roof: 'stepped' },
  { id: 'books', name: 'Foxglove Books', tagline: 'NEW · USED · MUCH LOVED', story: 'A narrow indigo bookshop with an attic, a book cart and shelves visible behind the glass. The rear door opens onto the delivery lane.', at: [-26.0, 0, 15.9], w: 5.7, d: 4.95, h: 5.84, wall: 0x798dab, trim: 0x44446e, fascia: '#484864', canopy: [0x625b81, 0xc3b1b8], roof: 'gable' },
  { id: 'bakery', name: 'Bakery', tagline: 'BUTTER & CRUMB · BREAD AT DAWN', story: 'Honey-colored plaster and a cherry-striped canopy frame scored loaves and iced buns. An oven flue rises behind the slate tiles.', at: [parkSideFacade - 5.75 / 2, 0, 26.0], yaw: Math.PI / 2, w: 6.65, d: 5.75, h: 4.4, wall: 0xe5a663, trim: 0x9c5736, fascia: '#a55232', canopy: [0xd06447, 0xf2d3a5], roof: 'gable' },
  { id: 'restaurant', name: 'Little Saffron', tagline: 'KITCHEN & TERRACE', story: 'An apricot kitchen with a paprika awning and tables tucked under umbrellas. A mauve door leads to the upstairs flat.', at: [-25.3, 0, 29.0], w: 7.8, d: 5.2, h: 5.7, wall: 0xd79062, trim: 0x743f4b, fascia: '#883e45', canopy: [0xb65648, 0xedb974], roof: 'parapet' },
  { id: 'flowers', name: 'Flower Shop', tagline: 'STEM & PETAL · CUT FLOWERS', story: 'The mint-green flower shop spills buckets of flowers onto the sidewalk. Its little sawtooth roof brings light onto the wrapping counter.', at: [parkSideFacade - 4.75 / 2, 0, 17.5], yaw: Math.PI / 2, w: 6.35, d: 4.75, h: 3.98, wall: 0x91b28b, trim: 0x426848, fascia: '#3f653e', canopy: [0x77a064, 0xf2d4ab], roof: 'sawtooth' },
  { id: 'corner', name: 'Juniper Pantry', tagline: 'OPEN EARLY · OPEN LATE', story: 'Milk, tins and the morning paper live side by side. The plum-painted shop has a little violet apartment above it and a vending machine by the door.', at: [-34.1, 0, 24.7], w: 6.4, d: 5.55, h: 5.68, wall: 0xc39ab3, trim: 0x645273, fascia: '#61516f', canopy: [0x697e86, 0xe4c28f], roof: 'parapet' },
];

const displayGlass = new T.MeshPhysicalMaterial({ color: 0xc0ede1, roughness: .25, metalness: .12, transparent: true, opacity: .115, depthWrite: false });
const productTints = [0xbd5e46, 0x779e60, 0xe6af4b, 0x4a8489, 0xa87b92, 0xe1bc83];

function goods(parent: T.Group, m: Materials, trade: Trade, at: XYZ, row: number) {
  const [x, y, z] = at;
  const color = productTints[(row * 7 + Math.round(x * 9 + 32)) % productTints.length];
  if (trade === 'books') {
    const book = box(parent, 'Clothbound book', [.109, .31 + (row % 3) * .06, .19], [x, y + .177, z], m.wood, color, .014);
    book.rotation.z = row % 2 ? -.072 : .03;
    box(parent, 'Gold book-spine rule', [.087, .023, .019], [x, y + .258, z + .094], m.plain, cream, 0);
  } else if (trade === 'bakery' || trade === 'restaurant') {
    for (const side of [-1, 1]) {
      pebble(parent, trade === 'bakery' ? 'Baked bun' : 'Sugared pastry', [.092, .062, .14], [x + side * .043, y + .066, z + side * .094], m.tile, row % 2 ? 0xd68d49 : 0xc37a43).rotation.y = side * .33;
      box(parent, 'Scored top of loaf', [.080, .019, .028], [x + side * .043, y + .125, z + side * .094], m.tile, 0xeeb570, .008).rotation.y = -.56;
    }
  } else if (trade === 'toy') {
    box(parent, row % 2 ? 'Painted toy car body' : 'Box of wooden blocks', [.22, .16, .205], [x, y + .13, z], m.wood, color, .029);
    for (const side of [-1, 1]) cylinder(parent, 'Little charcoal wheel', .054, .054, .03, [x + side * .072, y + .055, z + .107], m.plain, iron, 9).rotation.x = Math.PI / 2;
  } else if (trade === 'grocer') {
    box(parent, 'Shallow produce tray', [.255, .093, .33], [x, y + .046, z], m.wood, timber, .017);
    for (let i = 0; i < 3; i++) pebble(parent, 'Round fruit', [.054, .058, .052], [x + .058 * (i % 2 - .5), y + .112, z + (i - 1) * .085], m.tile, color);
  } else {
    cylinder(parent, trade === 'flowers' ? 'Packet of seeds in a ceramic jar' : 'Stacked grocery tin', .081, .079, .231, [x, y + .12, z], m.tile, color, 9);
    cylinder(parent, 'Tin or jar lid', .083, .084, .028, [x, y + .245, z], m.iron, 0xc6ad81, 9);
  }
}

function display(parent: T.Group, m: Materials, trade: Trade, x: number, z: number, w: number, trim: number) {
  const bay = fixture(parent, 'Recessed shop window and its stock', [x, 0, z]);
  const schedule = trade === 'bakery' || trade === 'corner' ? 0 : trade === 'restaurant' ? 2 : 1;
  box(bay, 'Shop display lighting', [w * .82, .07, .24], [0, 2.83, -.26], m.shopGlass[schedule], 0xe4c3a1, .02);
  box(bay, 'Warm interior back panel', [w * .89, 1.92, .028], [0, 1.68, -.93], m.shopGlass[schedule], 0x786156, .01);
  const pane = new T.Mesh(new T.PlaneGeometry(w - .10, 2.14), displayGlass);
  pane.name = 'Clear display glazing';
  pane.position.set(0, 1.79, .058);
  bay.add(pane);
  for (const xx of [-w / 2, 0, w / 2]) box(bay, 'Solid display mullion', [.084, 2.32, .181], [xx, 1.77, .072], m.wood, trim, .023);
  for (const y of [2.42, 2.91]) box(bay, 'Shopfront sash rail', [w + .13, .096, .22], [0, y, .08], m.wood, trim, .019);
  box(bay, 'Deep display window ledge', [w + .13, .146, .32], [0, .66, .115], m.wood, trim, .025);
  box(bay, 'Panelled bulkhead below glass', [w + .08, .60, .16], [0, .332, -.01], m.wood, trim, .029);
  for (const side of [-1, 1]) box(bay, 'Raised stallriser panel', [w * .41, .356, .055], [side * w * .235, .34, .093], m.wood, trim, .028);
  const rackZ = trade === 'restaurant' ? -.74 : -.52;
  for (const [row, y] of (trade === 'restaurant' ? [.81, 1.56] : [.82, 1.49, 2.10]).entries()) {
    box(bay, 'Display shelf', [w - .19, .079, .54], [0, y - .04, rackZ], m.wood, 0xac774f, .017);
    const amount = Math.floor(w / (trade === 'books' ? .165 : .33));
    for (let i = 0; i < amount; i++) goods(bay, m, trade, [(i - (amount - 1) / 2) * (w - .37) / amount, y, rackZ + .175], i + row * 3);
  }
  for (const side of [-1, 1]) box(bay, 'Shelf support', [.07, 1.67, .37], [side * (w - .30) / 2, 1.52, rackZ - .05], m.wood, timber, .018);
}

function awning(parent: T.Group, m: Materials, cfg: Shop, z: number) {
  const { w, canopy } = cfg;
  const split = cfg.id === 'books' || cfg.id === 'toy';
  const span = split ? (w - 1.75) / 2 : w - .37;
  for (const center of split ? [-w * .285, w * .285] : [0]) {
    const count = Math.round(span / .29);
    const depth = cfg.id === 'restaurant' ? 1.14 : .77;
    const angle = cfg.id === 'flowers' ? .36 : .49;
    const awningY = 3.09;
    for (let i = 0; i < count; i++) {
      const x = center + (i + .5 - count / 2) * span / count;
      const shade = canopy[i % canopy.length];
      box(parent, 'Soft canvas awning stripe', [span / count - .004, .055, depth / Math.cos(angle)], [x, awningY + .02, z + depth / 2], m.tile, shade, .017).rotation.x = angle;
      box(parent, 'Stitched awning valance', [span / count - .008, .185 + (i % 2) * .027, .054], [x, awningY - Math.tan(angle) * depth / 2 - .065, z + depth], m.tile, shade, .025);
    }
    for (const x of [center - span * .43, center + span * .43]) {
      bar(parent, 'Diagonal awning stay', [x, 2.56, z + .015], [x, awningY - Math.tan(angle) * depth / 2, z + depth], .024, m.iron, iron);
    }
  }
}

export function umbrella(parent: T.Group, m: Materials, at: XYZ, tint: number, alternate: number, yaw: number) {
  const g = fixture(parent, 'Segmented parasol', at, yaw);
  cylinder(g, 'Umbrella foot', .20, .16, .11, [0, .055, 0], m.iron, iron, 12);
  cylinder(g, 'Umbrella pole', .034, .032, 2.27, [0, 1.17, 0], m.wood, timber, 10);
  const r = 1.02;
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2, b = a + Math.PI / 4;
    const canopy = new T.BufferGeometry();
    const tip = (angle: number, radius: number, y: number) => [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
    canopy.setAttribute('position', new T.Float32BufferAttribute([[0, 2.32, 0], tip(a, r * .57, 2.20), tip(b, r * .57, 2.20), tip(a, r, 1.98), tip(b, r, 1.98)].flat(), 3));
    canopy.setAttribute('uv', new T.Float32BufferAttribute([.5, 0, 0, .55, 1, .55, 0, 1, 1, 1], 2));
    canopy.setIndex([0, 2, 1, 1, 2, 3, 3, 2, 4]);
    canopy.computeVertexNormals();
    mesh(g, 'Individual cloth gore', canopy, m.tile, [0, 0, 0], i % 2 ? tint : alternate);
    const [x, , z] = tip(a, r, 1.98);
    tube(g, 'Umbrella rib piping', [[0, 2.325, 0], [x * .57, 2.21, z * .57], [x, 1.976, z]], .018, m.wood, cream);
  }
  pebble(g, 'Wooden parasol tip', [.059, .067, .059], [0, 2.347, 0], m.wood, timber);
}

function terraceTable(parent: T.Group, m: Materials, at: XYZ, yaw: number) {
  const table = fixture(parent, 'Set sidewalk table', at, yaw);
  cylinder(table, 'Pedestal table base', .26, .18, .11, [0, .055, 0], m.iron, iron, 12);
  cylinder(table, 'Pedestal table leg', .067, .062, .73, [0, .41, 0], m.iron, iron, 12);
  cylinder(table, 'Round beaded tabletop', .47, .465, .079, [0, .793, 0], m.wood, 0x99624b, 20);
  for (const side of [-1, 1]) {
    cylinder(table, 'Ceramic bread plate', .103, .127, .024, [side * .235, .846, .03], m.tile, 0xe7cbaa, 14);
    pebble(table, 'Small bread roll', [.057, .044, .072], [side * .235, .888, .044], m.tile, 0xb97946);
    const chair = fixture(table, 'Bistro chair', [side * .71, 0, .13], side * Math.PI / 2);
    box(chair, 'Chair seat', [.37, .075, .369], [0, .416, 0], m.wood, 0x8b5751, .035);
    for (const x of [-.15, .15]) {
      bar(chair, 'Chair front stay', [x, .015, .172], [x, .43, .134], .026, m.iron, iron);
      bar(chair, 'Single-piece rear leg and back', [x, .015, -.16], [x, .85, -.16], .024, m.iron, iron);
    }
    box(chair, 'Shaped chair back', [.35, .145, .05], [0, .775, -.172], m.wood, 0x8b5751, .025);
  }
}

export function crate(parent: T.Group, m: Materials, at: XYZ, w: number, tint: number, seed: number) {
  const g = fixture(parent, 'Slatted produce crate', at, (seed % 5 - 2) * .085);
  box(g, 'Crate bottom', [w, .068, w * .71], [0, .035, 0], m.wood, 0x987351, .019);
  for (const y of [.092, .186]) {
    for (const side of [-1, 1]) {
      box(g, 'Crate end slat', [.052, .071, w * .73], [side * w * .47, y, 0], m.wood, 0xb38a5a, .013);
      box(g, 'Crate side slat', [w, .073, .048], [0, y, side * w * .34], m.wood, 0x9c724e, .012);
    }
  }
  const rng = random(seed);
  for (let i = 0; i < 8; i++) {
    const a = w * (.065 + .018 * rng());
    pebble(g, 'Piece of market fruit', [a, a * (1.04 + rng() * .23), a], [(i % 4 - 1.5) * w * .201, .204 + rng() * .035, (Math.floor(i / 4) - .5) * w * .285], m.tile, tint);
  }
  return g;
}

function shopProps(parent: T.Group, m: Materials, cfg: Shop, z: number) {
  switch (cfg.id) {
    case 'grocer':
      crate(parent, m, [-2.45, .03, z + 1.03], .83, 0x91a64f, 3);
      crate(parent, m, [-1.67, .03, z + 1.17], .69, 0xdb8c4b, 6);
      crate(parent, m, [-2.14, .282, z + 1.045], .65, 0xbc6047, 12);
      crate(parent, m, [2.52, .04, z + 1.08], .70, 0xd8b254, 19);
      break;
    case 'toy': {
      const bear = fixture(parent, 'Oversized carved teddy sign', [0, cfg.h + .43, z - .18], .09);
      pebble(bear, 'Round teddy belly', [.61, .74, .42], [0, .60, 0], m.fur, 0xb5773d);
      pebble(bear, 'Round teddy head', [.57, .53, .43], [.035, 1.41, .04], m.fur, 0xc4894c);
      pebble(bear, 'Teddy muzzle', [.269, .188, .19], [.04, 1.28, .395], m.fur, 0xe9b778);
      pebble(bear, 'Dark button nose', [.121, .081, .067], [.04, 1.35, .557], m.plain, 0x4c3230);
      for (const side of [-1, 1]) {
        pebble(bear, 'Round teddy ear', [.202, .215, .115], [side * .42 + .035, 1.79, .03], m.fur, 0xbb8248);
        pebble(bear, 'Ear lining', [.111, .122, .045], [side * .42 + .035, 1.79, .132], m.fur, 0xe3a566);
        pebble(bear, 'Button eye', [.062, .072, .037], [side * .209 + .04, 1.48, .427], m.glass, 0x3a2b28);
        pebble(bear, 'Teddy arm', [.20, .45, .208], [side * .54, .70, .09], m.fur, 0xc48a4e).rotation.z = side * .36;
        pebble(bear, 'Seated teddy paw', [.27, .267, .34], [side * .352, .267, .32], m.fur, 0xc68b4d);
      }
      bar(bear, 'Teddy neck ribbon', [-.31, 1.05, .30], [.31, 1.05, .30], .059, m.tile, 0xb34f53);
      sign(parent, m, 'TOYS', '', [0, cfg.h + .20, z + .245], 3.59, .66, '#ac3e56', { ink: '#ffe58b' });
      break;
    }
    case 'books': {
      const cart = fixture(parent, 'Booksellers’ pavement cart', [-1.76, .04, z + 1.45], .15);
      box(cart, 'Cart body', [1.01, .38, .53], [0, .52, 0], m.wood, cfg.trim, .037);
      for (let i = 0; i < 7; i++) goods(cart, m, 'books', [(i - 3) * .126, .61, .035], i);
      for (const x of [-.34, .34]) cylinder(cart, 'Book cart wheel', .143, .143, .07, [x, .158, .28], m.iron, iron, 13).rotation.x = Math.PI / 2;
      break;
    }
    case 'bakery': {
      const board = fixture(parent, 'Fresh bread A-board', [1.78, .033, z + 1.58], -.20);
      sign(board, m, 'HOT BUNS', 'FROM THE OVEN', [0, .56, .05], .65, .78, '#3f5652');
      for (const x of [-.27, .27]) bar(board, 'Trailing A-board leg', [x, .02, -.24], [x, .90, .04], .032, m.wood, timber);
      pot(parent, m, [-2.43, .02, z + 1.35], .25, 0xa2694b, 32);
      const crest = fixture(parent, 'Carved golden cupcake shop crest', [0, 4.38, z + .16]);
      cylinder(crest, 'Ribbed cupcake paper', .29, .42, .45, [0, .10, .05], m.tile, 0xc48241, 16);
      for (let i = 0; i < 3; i++) pebble(crest, 'Swirl of icing', [.46 - i * .094, .20, .25 - i * .043], [.025 * i, .34 + .17 * i, .062], m.tile, 0xf0bf79);
      pebble(crest, 'Candied cherry', [.093, .104, .097], [.06, .81, .09], m.tile, 0xb34b46);
      break;
    }
    case 'restaurant':
      for (const [i, x] of [-2.52, 2.53].entries()) {
        terraceTable(parent, m, [x, .03, z + 2.36], i ? -.28 : .19);
        umbrella(parent, m, [x + .41, .035, z + 2.05], i ? 0xbc6957 : 0xbd584f, 0xe4bc80, i * .45);
      }
      pot(parent, m, [3.76, .03, z + 1.93], .32, 0x70835d, 69);
      break;
    case 'flowers':
      for (let i = 0; i < 6; i++) pot(parent, m, [-2.29 + (i % 3) * .64 + (i > 2 ? 3.16 : 0), .03, z + 1.06 + (i % 2) * .36], .24 + (i % 3) * .036, [0xb97355, 0x658f83, 0x9f7892][i % 3], 40 + i);
      break;
    case 'corner': {
      const machine = fixture(parent, 'Juniper fizz vending machine', [-2.45, .018, z + .62], .16);
      box(machine, 'Pressed vending case', [.68, 1.75, .42], [0, .89, 0], m.iron, 0x527e85, .068);
      box(machine, 'Bottle display glass', [.49, .91, .043], [0, 1.119, .226], m.glass, 0x596e76, .020);
      for (let i = 0; i < 9; i++) box(machine, 'Retro soda selection', [.079, .15, .035], [(i % 3 - 1) * .144, .83 + Math.floor(i / 3) * .238, .258], m.tile, productTints[i % productTints.length], .017);
      box(machine, 'Dark collection hatch', [.40, .214, .034], [0, .40, .234], m.wood, iron, .025);
      sign(machine, m, 'FIZZ', '', [0, 1.65, .207], .51, .15, '#83556e');
      bench(parent, m, [2.38, .03, z + .81], 0, 0x996c89);
      break;
    }
  }
}

export function buildShop(parent: T.Group, m: Materials, cfg: Shop) {
  const { w, d, h, wall, trim, id } = cfg;
  const z = d / 2;
  const seed = Math.round(cfg.at[0] * -417);
  const sideWall = .24, rearWall = .26;
  const insideWidth = w - 2 * sideWall;
  box(parent, 'Fitted timber shop floor', [insideWidth, .17, d - rearWall], [0, .04, rearWall / 2], m.wood, 0xad825f, .025);
  box(parent, 'Full rear plaster wall', [insideWidth, h, rearWall], [0, h / 2, -z + rearWall / 2], m.tile, wall, .047);
  for (const side of [-1, 1]) {
    box(parent, 'Side plaster wall', [sideWall, h, d], [side * (w - sideWall) / 2, h / 2, 0], m.tile, side > 0 ? wall : new T.Color(wall).multiplyScalar(.88), .044);
    for (const x of [side * (w / 2 - .14), side * .69]) {
      box(parent, 'Shopfront capital and pilaster', [.252, 3.05, .34], [x, 1.53, z -.06], m.wood, trim, .045);
      box(parent, 'Pilaster plinth', [.32, .195, .36], [x, .158, z + .006], m.wood, trim, .024);
    }
    const bay = (w / 2 - .88) * side;
    display(parent, m, id, bay / 2 + side * .39, z, Math.abs(bay) - .12, trim);
    wallLamp(parent, m, [side * (w / 2 - .16), 2.77, z + .10]);
  }
  entrance(parent, m, 0, z - .106, trim, trim, 2.83, 1.13);
  box(parent, 'Solid upper plaster block between the walls', [insideWidth, h - 3.08, d - rearWall], [0, (h + 3.08) / 2, rearWall / 2], m.tile, wall, .060);
  box(parent, 'Raised shop fascia', [w + .112, .77, .225], [0, 3.58, z + .07], m.wood, trim, .036);
  sign(parent, m, cfg.name.toUpperCase(), cfg.tagline, [0, 3.58, z + .199], w - .72, .681, cfg.fascia, { fascia: true, ink: '#fff6dc' });
  awning(parent, m, cfg, z + .033);
  const rear = fixture(parent, 'Rear shop service entrance', [0, 0, -z], Math.PI);
  entrance(rear, m, -.70, 0, trim, 0xb28c72, 2.01, .94);
  wallLamp(rear, m, [-1.31, 2.34, 0]);
  for (let i = 0; i < 4; i++) box(parent, 'Floorboards visible behind the display', [w - .33, .013, .042], [0, .128, z - .16 - i * .20], m.wood, 0x86664b, 0);
  if (h > 5.6) {
    const style = id === 'books' || id === 'restaurant' ? 'arch' : id === 'corner' ? 'shutters' : 'sash';
    const columns = id === 'toy' ? [-.255, .255] : [-.29, 0, .29];
    for (const [i, scale] of columns.entries()) {
      const x = scale * w, y = h - 1.25;
      panes(parent, m, [x, y, z + .016], id === 'books' ? .83 : 1.0, 1.40, trim, style, i !== 1);
      if (i !== 1 || id === 'toy') flowerBox(parent, m, [x, y - .91, z + .21], .95, trim, seed + i);
    }
    upperFacade(parent, m, w, d, h - 1.25, trim, seed, 'sash');
  }
  if (cfg.roof === 'gable' || cfg.roof === 'hip') {
    const yaw = id === 'books' ? Math.PI / 2 : 0;
    const span = yaw ? d : w, depth = yaw ? w : d;
    box(parent, 'Deep painted eave band', [w + .21, .16, d + .22], [0, h, 0], m.wood, trim, .033);
    pitchedRoof(parent, m, span + .44, depth + .55, h + .065, id === 'bakery' ? 1.64 : 1.85, cfg.roof === 'hip' ? 1.38 : 0,
      id === 'books' || id === 'bakery' ? plumTiles : id === 'grocer' ? greenTiles : terracotta, seed, yaw);
    chimney(parent, m, [w * .27, h + .20, -d * .17], id === 'bakery' ? 2.09 : 1.42, 0xab654d, id === 'bakery');
  } else {
    cornice(parent, m, w, d, h - .04, id === 'toy' ? 0xa35d69 : trim);
    box(parent, 'Recessed standing roof deck', [w - .31, .09, d - .32], [0, h + .087, 0], m.stone, 0x5e6d69, .021);
    const endDepth = .19, endZ = z + .035;
    for (const side of [-1, 1]) {
      box(parent, 'Roof side coping', [.195, .30, 2 * endZ - endDepth], [side * w / 2, h + .23, 0], m.tile, wall, .033);
      box(parent, 'Roof end coping', [w + .195, .30, endDepth], [0, h + .23, side * endZ], m.tile, wall, .033);
    }
    if (cfg.roof === 'stepped') {
      box(parent, 'Raised base of the stepped parapet', [w, .12, .23], [0, h + .39, endZ], m.tile, wall, .037);
      box(parent, 'Upper step of the parapet', [w - 1.14, .12, .19], [0, h + .49, endZ], m.tile, 0xbc727e, .037);
    }
    if (cfg.roof === 'sawtooth') {
      for (const x of [-1.23, 1.23]) {
        box(parent, 'Garden shop glazed clerestory', [1.45, .68, .12], [x, h + .45, -.91], m.glass, 0x6a8e87, .033);
        for (const dx of [-.68, 0, .68]) box(parent, 'Clerestory frame', [.068, .76, .15], [x + dx, h + .48, -.86], m.wood, trim, .014);
        box(parent, 'Asymmetric clerestory roof', [1.59, .116, 1.40], [x, h + .54, -.25], m.copper, 0x66887c, .029).rotation.x = -.44;
      }
    } else {
      chimney(parent, m, [-w * .29, h + .09, -d * .28], .59, 0xab694e);
      box(parent, 'Roof hatch and trim', [1.14, .18, .79], [w * .26, h + .22, -d * .22], m.iron, 0x75877e, .03);
      box(parent, 'Roof hatch pull', [.24, .056, .045], [w * .26, h + .336, -d * .16], m.iron, iron, .012);
    }
  }
  shopProps(parent, m, cfg, z);
}
