import * as T from 'three';
import type { CityPlace } from './city-block';
import { batch, box, cylinder, random, type XYZ } from './geometry';
import type { ScenePart } from './cottage';
import type { Materials } from './materials';
import { bird, butterfly, cat, dog, rabbit } from './neighbourhood-animals';
import { lighthouse, waterfront, windmill } from './neighbourhood-coast';
import { bench, daisies, fixture, flowerBox, iron, pebble, pot, rail, sign, timber, tree, tube } from './neighbourhood-craft';
import { bicycle } from './neighbourhood-cycles';
import { buildFlats, buildHome, flats, homes, workshop } from './neighbourhood-homes';
import { gazebo, greens, makeFountain, market, parkGrounds, playground, type Motion } from './neighbourhood-park';
import { buildShop, shops } from './neighbourhood-shops';
import { buildStreets, cobbles, curbFittings, highStreetWalkBack, shelter, stopSign, streetLamp, wasteBin, westLoopWalkEdge } from './neighbourhood-streets';
import type { WalkWorld } from './walk-world';
import type { CarSpec, VehicleSpec } from './town-vehicles';
import type { PropSpec } from './world-objects';

function finishLot(group: T.Group, moving: T.Group[] = []) {
  group.updateWorldMatrix(true, true);
  const inverse = group.matrixWorld.clone().invert();
  const local = new T.Matrix4();
  const staticMeshes: T.Mesh[] = [];
  const branches: T.Group[] = [];
  function visit(branch: T.Object3D) {
    if (branch instanceof T.Group && moving.includes(branch)) return;
    if (branch instanceof T.Group && branch !== group) branches.push(branch);
    if (branch instanceof T.Mesh && branch.parent !== group) staticMeshes.push(branch);
    for (const child of branch.children) visit(child);
  }
  visit(group);
  // Work per lot so the camera and picker can cull collections independently.
  for (const item of staticMeshes) {
    local.multiplyMatrices(inverse, item.matrixWorld).decompose(item.position, item.quaternion, item.scale);
    group.add(item);
  }
  for (const branch of branches.reverse()) {
    if (!branch.children.length) branch.removeFromParent();
  }
  batch(group, true);
  for (const branch of moving) {
    branch.traverse(node => { if (node instanceof T.Mesh) node.castShadow = false; });
    branch.traverse(node => { if (node instanceof T.Group) batch(node, true); });
    branch.traverse(node => { if (node instanceof T.Mesh) node.castShadow = false; });
  }
}

function softGround(g: T.Group, m: Materials, x: number, z: number, w: number, d: number, grass: number) {
  box(g, 'Low pressed clay landscape bed', [w, .136, d], [x, -.087, z], m.leaves, grass, .058);
}

function plantedMargins(parent: T.Group, m: Materials) {
  const rng = random(29166);
  const plots = [
    [-28.0, -14.68, 20.2, 10.36, 0x8c9b56], [-6.45, -15.3, 20.45, 12.45, 0x96a051], [24.02, -15.29, 29.65, 13.82, 0x889f51],
    [-23.0, -.01, 30.27, 8.7, 0xa19f5d], [3.795, -5.31, 14.11, 3.65, 0x8e9b4f], [23.8, -.51, 25.9, 7.1, 0x939f56],
    [-25.32, 23.73, 23.98, 17.48, 0x969b60], [34.67, 23.97, 5.89, 15.97, 0x8da05b],
    [-24.08, 40.52, 23.9, 1.36, 0x849851], [6.13, 40.64, 20.9, 1.3, 0x8e9b50], [26.55, 40.58, 11.5, 1.38, 0x829a50],
  ];
  for (const [x, z, w, d, tint] of plots) softGround(parent, m, x, z, w, d, tint);
  const sites = [
    [-36.7, 1.46, 5.87], [-33.1, 4.45, 3.99], [-23.88, .67, 5.94], [-20.38, -3.80, 5.39], [-19.43, 4.22, 4.2], [-7.32, -.54, 4.55],
    [-30.65, -15.62, 4.36], [-18.05, -13.33, 3.55], [-14.82, -18.01, 5.78], [-8.81, -13.1, 4.79], [-4.82, -7.51, 6.13], [2.92, -8.32, 5.43], [5.49, -14.93, 4.6], [15.4, -10.6, 5.75],
    [13.13, -16.8, 5.71], [22.04, -16.0, 5.52], [25.62, -10.32, 4.38], [34.5, -9.03, 4.03], [37.75, -6.35, 4.29], [36.56, .75, 5.71],
    [16.94, .55, 3.62], [25.50, 4.59, 3.35], [35.16, 4.04, 4.09],
    [-36.4, 17.8, 4.72], [-32.1, 17.35, 4.1], [-21.4, 15.54, 3.58], [-18.9, 21.77, 3.51], [-20.35, 30.99, 4.12], [-36.31, 30.12, 3.73], [-30.50, 31.6, 3.33],
    [36.39, 17.64, 3.77], [33.0, 25.31, 3.94], [36.51, 29.70, 4.36], [-28.87, 40.6, 4.25], [-35.46, 40.87, 4.73], [26.30, 40.5, 4.05], [36.55, 41.0, 4.6],
  ];
  for (const [i, [x, z, h]] of sites.entries()) {
    const warm = i % 4 === 0;
    tree(parent, m, [x, -.03, z], h, warm ? [0x9eae42, 0x879c3b, 0x8fa344, 0x728c41] : greens, 982 + i * 73, i % 5 === 0);
    for (let j = 0; j < 3; j++) {
      pebble(parent, 'Layered planting around the tree', [.38 + rng() * .34, .245 + rng() * .16, .39 + rng() * .24], [x + (rng() - .5) * 1.77, .13, z + (rng() - .5) * 1.74], m.leaves, greens[(i + j) % greens.length]);
    }
    if (i % 3 === 0) daisies(parent, m, [x + .63, .022, z + .41], [1.25, .32, .7], 10, [0xe6bc6a, 0xe8c0bd, 0xb779a3, 0xc67053], i * 17);
  }
}

function allotments(parent: T.Group, m: Materials) {
  softGround(parent, m, 0, 0, 9.3, 6.75, 0x829150);
  cobbles(parent, m, 0, .10, 1.22, 6.31, .58, 59);
  const rng = random(84);
  for (let j = 0; j < 3; j++) {
    for (const side of [-1, 1]) {
      const g = fixture(parent, 'Raised timber allotment bed', [side * 2.60, .012, (j - 1) * 1.84]);
      box(g, 'Compost bed in allotment frame', [2.67, .139, 1.06], [0, .113, 0], m.stone, 0x6f5038, .031);
      for (const z of [-.56, .56]) box(g, 'Raised vegetable bed timber', [2.87, .218, .113], [0, .12, z], m.wood, 0xa16f47, .025);
      for (const x of [-1.38, 1.38]) box(g, 'Short vegetable bed timber', [.113, .218, 1.0], [x, .122, 0], m.wood, 0xa98157, .021);
      for (let i = 0; i < 15; i++) {
        const x = (i % 5 - 2) * .48, z = (Math.floor(i / 5) - 1) * .29;
        for (let leaf = 0; leaf < 3; leaf++) {
          const a = leaf * 2 + i;
          pebble(g, j % 2 ? 'Broad lettuce leaf' : 'Cabbage outer leaf', [.093, .046, .136], [x + Math.cos(a) * .061, .224 + rng() * .054, z + Math.sin(a) * .061], m.leaves, greens[(j + i + leaf) % greens.length]).rotation.set(.25, a, .35);
        }
      }
    }
  }
  rail(fixture(parent, 'Painted allotment back fence', [0, .012, -3.30]), m, 9.14, .68, 0x947154, true);
  sign(parent, m, 'GROW TOGETHER', 'SEED LIBRARY', [-2.48, .86, 2.94], 1.43, .54, '#617447');
  bench(parent, m, [2.66, .015, 3.03], .08);
}

function streetCorner(parent: T.Group, m: Materials) {
  for (const [i, [x, z]] of [[-35.0, 5.69], [-25.06, 5.58], [-16.12, 5.68], [-7.77, 5.82], [8.4, 5.88], [17.53, 5.84], [25.44, 5.8], [35.59, 5.68], [-13.64, 15.85], [-13.49, 30.27], [32.4, 19.46], [30.9, 33.82], [-7.12, 32.76], [17.43, 32.88]].entries()) {
    streetLamp(parent, m, [x, .025, z], 2.83 + i % 3 * .19, i === 2 || i === 7);
  }
  for (const [x, z, yaw] of [[-29.68, 5.14, 0], [-20.65, 5.12, 0], [8.01, 4.8, .08], [34.94, 6.03, 0], [14.89, 32.86, Math.PI], [-23.35, 32.89, 0]]) curbFittings(parent, m, [x, .012, z], yaw);
  for (const [x, z, yaw] of [[-12.88, 14.01, .86], [-7.07, 33.30, .10], [24.20, 32.84, -.13], [31.98, 14.05, .33]]) stopSign(parent, m, [x, .017, z], yaw);
  const hydrant = fixture(parent, 'Red curbside fire hydrant', [21.36, .008, 33.08], .08);
  const red = 0xac4f3b;
  cylinder(hydrant, 'Cast hydrant foot', .19, .162, .105, [0, .05, 0], m.iron, red, 18);
  cylinder(hydrant, 'Hydrant barrel', .127, .118, .54, [0, .35, 0], m.iron, red, 18);
  cylinder(hydrant, 'Raised bonnet rim', .161, .169, .079, [0, .60, 0], m.iron, 0xc86449, 18);
  pebble(hydrant, 'Rounded hydrant bonnet', [.16, .105, .16], [0, .65, 0], m.iron, red);
  cylinder(hydrant, 'Hydrant top hex nut', .046, .044, .078, [0, .773, 0], m.iron, iron, 6);
  for (const x of [-1, 1]) cylinder(hydrant, 'Hydrant hose union', .079, .091, .147, [x * .147, .341, 0], m.iron, red, 10).rotation.z = Math.PI / 2;
  cylinder(hydrant, 'Large street-facing hydrant coupling', .092, .094, .154, [0, .36, .138], m.iron, 0xad4632, 12).rotation.x = Math.PI / 2;
  for (const [x, z, yaw] of [[-21.9, .45, .55], [-31.2, -10.30, .3], [18.7, -4.20, .42], [33.32, 22.75, -.35]]) {
    const bins = fixture(parent, 'Side street rubbish collection', [x, -.016, z], yaw);
    wasteBin(bins, m, [-.31, 0, 0], 0x6e7868);
    wasteBin(bins, m, [.31, 0, .102], 0x638382);
  }
  for (const x of [-21.5, -8.65]) {
    const g = fixture(parent, 'Garden Lane utility pole', [x, 0, -9.8]);
    cylinder(g, 'Tapered weathered telephone post', .10, .068, 4.75, [0, 2.37, 0], m.wood, 0x89654b, 11);
    box(g, 'Wire crossarm', [1.03, .121, .122], [0, 4.53, 0], m.wood, timber, .017);
    for (const z of [-.14, .14]) pebble(g, 'Ceramic insulator', [.071, .106, .066], [0, 4.64, z], m.tile, 0xc0a589);
  }
  for (const side of [-1, 1]) tube(parent, 'Sagging overhead telephone wire', [[-21.5, 4.675, -9.8 + side * .14], [-17.19, 4.37, -9.8 + side * .15], [-12.94, 4.37, -9.8 + side * .15], [-8.65, 4.675, -9.8 + side * .14]], .014, m.iron, iron);
  const rack = fixture(parent, 'Covered newspaper stand', [-18.10, .026, 31.98], .35);
  sign(rack, m, 'THE GAZETTE', 'LOCAL EDITION', [0, .89, .03], .71, .33, '#616e78');
  box(rack, 'Painted newspaper rack', [.67, .66, .42], [0, .375, .021], m.wood, 0x748188, .041);
  for (let i = 0; i < 5; i++) box(rack, 'Folded stack of newspaper', [.54, .043, .24], [0, .72 + i * .026, .191], m.tile, i % 2 ? 0xd1c4a5 : 0xc0b195, .008);
}

export function createNeighbourhood(m: Materials, walkWorld: WalkWorld) {
  const root = new T.Group();
  root.name = 'Fountain Square neighbourhood';
  const parts: ScenePart[] = [];
  const motions: Motion[] = [];
  const props: { group: T.Object3D; id: string; spec: PropSpec }[] = [];
  function place(id: string, label: string, category: string, description: string, at: XYZ, build: (group: T.Group) => void | T.Group[], yaw = 0, lean = 0) {
    const group = fixture(root, label, at, yaw);
    group.rotation.z = lean;
    const part = { id, label, category, description, group, rest: group.position.clone(), offset: new T.Vector3() };
    group.userData.part = part;
    parts.push(part);
    const moving = build(group) ?? [];
    group.traverse(node => {
      const spec = node.userData.physicsProp as PropSpec | undefined;
      if (!spec || !(node instanceof T.Group)) return;
      props.push({ group: node, id: `hub:${id}:${props.length}`, spec });
      moving.push(node);
    });
    walkWorld.add(group, false, moving);
    finishLot(group, moving);
    return group;
  }
  place('town-streets', 'The neighborhood streets', 'Public realm', 'Raised granite curbs edge a two-way street and the square’s loop. Zebra crossings connect the shops, bus shelter and public garden.', [0, 0, 0], g => buildStreets(g, m));
  place('market-greenery', 'Street gardens and trees', 'Landscape', 'Pressed-clay lawns, rounded street trees, and little perennial beds soften the spaces between buildings.', [0, 0, 0], g => plantedMargins(g, m));
  place('harbor', 'The waterfront', 'Waterfront', 'Two sailboats ride along the rocky shore just beyond the garden lanes.', [0, 0, 0], g => waterfront(g, m));
  for (const cfg of shops) place(cfg.id, cfg.name, 'Independent shop', cfg.story, cfg.at, g => {
    const front = cfg.d / 2;
    let extra = 2.24;
    if (cfg.id === 'bakery' || cfg.id === 'flowers') extra = westLoopWalkEdge - (cfg.at[0] + front);
    if (cfg.id === 'toy' || cfg.id === 'grocer') extra = highStreetWalkBack - (cfg.at[2] + front);
    if (cfg.id === 'books') extra = 1.54; // Meet the paving in Market Court.
    cobbles(g, m, 0, front + extra / 2, cfg.w + .42, extra, .57, cfg.name.length * 103, .010);
    buildShop(g, m, cfg);
  }, cfg.yaw);
  for (const cfg of homes) place(cfg.id, cfg.name, 'Garden Lane', cfg.story, cfg.at, g => buildHome(g, m, cfg), cfg.yaw);
  for (const cfg of flats) place(cfg.id, cfg.name, 'Apartment district', cfg.story, cfg.at, g => {
    cobbles(g, m, 0, cfg.d / 2 + .79, cfg.w + .36, 1.61, .65, cfg.floors * 75);
    buildFlats(g, m, cfg);
  }, cfg.yaw);
  place('fountain-square', 'Fountain Square', 'Community park', 'White pickets and brick piers border a public garden with meandering gravel walks, picnic seating and a noticeboard for the Saturday seed swap.', [9.02, 0, 23.38], g => parkGrounds(g, m));
  const fountainAt: XYZ = [10.14, .068, 24.27];
  const fountain: CityPlace = { id: 'fountain-square-jets', label: 'Fountain Square fountain', x: fountainAt[0], z: fountainAt[2] + 2.65, open: true };
  place('fountain', 'The two-tier fountain', 'Fountain Square', 'Limestone coping circles bright blue water. Thin streams spill from two turned bowls into the lower basin.', fountainAt, g => {
    const jets = makeFountain(g, m, motions, fountainAt);
    fountain.water = jets;
    return [jets];
  });
  place('gazebo', 'Terracotta gazebo', 'Fountain Square', 'An octagonal cedar pavilion with individually laid clay tiles, braced columns and a turned finial.', [2.72, .042, 19.91], g => gazebo(g, m));
  place('playground', 'The playground', 'Fountain Square', 'A yellow slide, blue climbing frame, two swings and a seesaw sit on a rounded rubber play surface.', [16.66, .021, 19.08], g => playground(g, m));
  place('saturday-market', 'Saturday Market', 'Market Court', 'Three striped stalls sell orchard fruit, honey and seed pots beside the bookstore.', [-27.15, 0, 21.96], g => {
    cobbles(g, m, 0, .19, 9.35, 4.19, .66, 375, .014);
    market(g, m);
  }, .03);
  place('allotments', 'Garden Lane allotments', 'Community gardens', 'Raised beds and the seed library share a sunny patch behind the houses.', [-13.45, 0, -13.75], g => allotments(g, m));
  place('repair-shop', 'The Shed', 'Side street', 'A small green workshop for bikes, toys and other things that need another go.', [35.40, 0, 21.6], g => {
    workshop(g, m);
    bicycle(fixture(g, 'Bicycle waiting by the workshop door', [1.49, .03, 2.93], 1.11), m, 0x547f74, false);
    flowerBox(g, m, [-.89, .142, 3.20], .9, 0xa27255, 508);
  }, -.25);
  place('lighthouse', 'Harbor lighthouse', 'Waterfront landmark', 'Red and ivory bands taper toward a glass lantern room, with an iron gallery and red cap.', [-38.1, .18, -22.8], g => lighthouse(g, m), .32);
  const windmillAt: XYZ = [37.10, .04, -18.96];
  place('windmill', 'Windmill above the shore', 'Waterfront landmark', 'Four lattice sails turn over a tapered timber tower, with bracing and a little maintenance platform.', windmillAt, g => [windmill(g, m, motions, windmillAt)], .15);
  place('bus-stop', 'Fountain Square bus stop', 'Transit', 'The blue enamel shelter serves route 03, the Harbor Loop. Timetables and a windscreen sit behind the slatted bench.', [34.60, 0, 14.86], g => shelter(g, m), -.06);
  place('street-fittings', 'Street furniture', 'Public realm', 'Cast lanterns, iron stop signs, a red hydrant and small street fittings mark the corners.', [0, 0, 0], g => streetCorner(g, m));
  const carLots: [label: string, at: XYZ, yaw: number, color: number, style: CarSpec['style'], plate: string][] = [
    ['Cherry runabout', [-10.44, -.132, 27.41], -.38, 0xd62c29, 'runabout', 'BC 14'],
    ['Blue town car', [-1.88, -.132, 11.20], 1.28, 0x5a8bb8, 'towncar', 'BC 03'],
    ['Yellow hatchback', [28.33, -.132, 11.13], 1.28, 0xf0b81d, 'hatchback', 'BC 17'],
    ['Green delivery wagon', [-29.87, -.132, 7.56], -1.57, 0x668d52, 'delivery', 'BC 08'],
    ['Apricot station wagon', [18.8, -.132, 38.11], 1.60, 0xe87f4c, 'wagon', 'BC 51'],
    ['Cream service car', [-36.5, -.132, -9.6], Math.PI / 2, 0xe8d8b5, 'service', 'BC 26'],
  ];
  const vehicles: VehicleSpec[] = carLots.map(([label, [x, , z], yaw, color, style, plate], i): CarSpec =>
    ({ id: `street-car-${i}`, label, x, z, yaw, color, style, plate }));
  // The model's reference placements stay intact; in Walk the running lanes are kept clear.
  const walkParking = [
    { x: -16.36, z: 40.14, yaw: Math.PI / 2 },
    { x: -1.88, z: 13.13, yaw: -Math.PI / 2 },
    { x: 37.37, z: 4.93, yaw: Math.PI / 2 },
    { x: -29.87, z: 6.62, yaw: -Math.PI / 2 },
    { x: 18.8, z: 40.14, yaw: Math.PI / 2 },
  ];
  for (const [i, pose] of walkParking.entries()) (vehicles[i] as CarSpec).walkParking = pose;
  vehicles.push({ id: 'blue-scooter', label: 'Blue scooter', x: 25.82, z: 29.9, yaw: .05, style: 'scooter', plate: 'BC 52' });
  place('cafe-bicycle', 'The café bicycle', 'Street transport', 'A delivery bicycle with a wicker basket, a diamond frame and fine spokes.', [17.17, .006, 4.65], g => bicycle(g, m, 0x9f6458, true), -.40, .092);
  place('garden-bicycle', 'The garden bicycle', 'Street transport', 'A sage bicycle left by the allotment for the afternoon.', [-10.3, .012, -10.51], g => bicycle(g, m, 0x718b64, false), 1.20);

  for (const [i, row] of ([['Bakery rooftop cat', [-14.19, 4.30, 27.88], 1.20, false, 0xcb8d55], ['Sleeping shop cat', [32.82, .030, 4.96], -.26, true, 0xac8a77], ['Park tabby', [3.79, .045, 31.42], .265, false, 0xd19b64]] as [string, XYZ, number, boolean, number][]).entries()) {
    const [name, at, turn, asleep, tint] = row;
    place(`tabby-${i}`, name, 'Neighborhood animals', asleep ? 'This shop cat has found a quiet spot to sleep in the sun.' : 'A small ginger tabby watches the street go by, tail curled beside its paws.', at, g => [cat(g, m, motions, at, asleep, tint)], turn);
  }
  for (const [i, at] of ([[9.04, .075, 28.41], [22.4, .025, 26.39]] as XYZ[]).entries()) place(`corgi-${i}`, i ? 'Park path corgi' : 'Biscuit the corgi', 'Neighborhood animals', 'A short-legged, cream-chested dog wearing a blue collar and brass tag.', at, g => [dog(g, m, motions, at)], i ? -.34 : .98);
  place('allotment-rabbit', 'Garden rabbit', 'Neighborhood animals', 'A gray rabbit peers around the allotment fence, hoping the lettuce has been left unattended.', [-16.28, .025, -10.52], g => rabbit(g, m), .18);
  place('birds', 'Perching birds', 'Neighborhood animals', 'A few little birds have claimed the telephone wire, gazebo and shop roofs.', [0, 0, 0], g => {
    const birds: XYZ[] = [[-17.11, 4.39, -9.65], [-14.28, 4.42, -9.94], [21.96, 5.36, 3.69], [2.69, 5.03, 19.91], [28.28, 6.46, 1.23]];
    for (const [i, at] of birds.entries()) bird(fixture(g, 'Perched robin or sparrow', at, .48 * i - 1), m, i % 2 ? 0xb27a53 : 0xc2784b, i % 2 ? 0x786e66 : 0x6b6e66);
  });
  for (const [i, at] of ([[1.12, .70, 29.36], [14.37, .61, 30.88], [20.06, .67, 21.9], [-14.51, .65, 17.27], [13.44, .60, -7.09]] as XYZ[]).entries()) {
    const actor = fixture(root, 'Butterfly over the garden', at, .06 * i);
    finishLot(actor, butterfly(actor, m, motions, at, i * 3, i % 2 ? 0xa87bb5 : 0xdb9662));
  }
  root.updateWorldMatrix(true, true);
  const bounds = new Map(parts.map(part => [part.group, new T.Box3().setFromObject(part.group)]));
  return { root, parts, motions, bounds, vehicles, fountain, props };
}
