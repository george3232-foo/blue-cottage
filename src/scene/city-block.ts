import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { batch, box, cylinder, random } from './geometry';
import type { Materials } from './materials';
import { fixture, sign } from './neighbourhood-craft';
import { townGround } from './neighbourhood-streets';
import { chunkWidth, chunkDepth, roadHalf, type ChunkPlan, type Plot } from './city-layout';
import type { ContactMaterial, VehicleFootprint } from './vehicle-physics';
import type { PropSpec } from './world-objects';

export type CityObstacle = VehicleFootprint & { material: ContactMaterial; moving?: boolean };
export type CityPlace = {
  id: string; label: string; x: number; z: number; open: boolean;
  door?: { hinge: T.Group; doorway: VehicleFootprint; updateCollider: () => void };
  water?: T.Object3D;
};
export type CityPath = { x: number; z: number; length: number; yaw: number; animal?: boolean };

const cube = new T.BoxGeometry();
const softCube = new RoundedBoxGeometry(1, 1, 1, 1, .06);
const canopy = new T.IcosahedronGeometry(1, 1);
const smallRound = new T.IcosahedronGeometry(1, 0);
const post = new T.CylinderGeometry(.74, 1, 1, 9);
const roof = new T.BufferGeometry();
const roofShape = [
  -.5, 0, -.5, -.5, 0, .5, 0, 1, .5,    -.5, 0, -.5, 0, 1, .5, 0, 1, -.5,
  .5, 0, .5, .5, 0, -.5, 0, 1, -.5,      .5, 0, .5, 0, 1, -.5, 0, 1, .5,
  -.5, 0, .5, .5, 0, .5, 0, 1, .5,      .5, 0, -.5, -.5, 0, -.5, 0, 1, -.5,
];
roof.setAttribute('position', new T.Float32BufferAttribute(roofShape, 3));
roof.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, .5, 1, 0, 0, 1, 0, .5, 1], 2));
roof.computeVertexNormals();
for (const geometry of [cube, softCube, canopy, smallRound, post, roof]) {
  // Match the vertex-colored diorama materials; per-instance tint supplies the paint.
  geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3));
}

const wallColors = [0xd2965c, 0x669a9b, 0x9c747e, 0xd5b889, 0xb96954, 0x849664, 0xa491ac, 0x6f8eae, 0xb0a671];
const roofColors = [0xbd6245, 0xb7694e, 0x677a75, 0x79697e, 0xa54f46];
const leafColors = [0x789447, 0x98a154, 0x64804e, 0xa3a85a, 0x8a9958];
const flowerColors = [0xdb836b, 0xd9ba65, 0xad779c, 0xf2d5a6];
const pavingColors = [0xbaaa91, 0xc6b69d, 0xd2c0a6, 0xb3a591, 0xa69a8b];
const shopNames = [
  ['Tern Books', 'BOOKS & PRINTS', '#3d6968'], ['Juniper Bakery', 'BREAD & PASTRY', '#895548'],
  ['Bluebell Café', 'COFFEE & CAKES', '#736180'], ['The Potting Shed', 'PLANTS & SEEDS', '#5c704f'],
  ['Harbour Grocer', 'LOCAL PRODUCE', '#526c85'], ['Sparrow Studio', 'POTS & PAINT', '#976442'],
  ['Chalk & Clay', 'WORKSHOP', '#72596c'], ['The Corner Pantry', 'FRUIT & PRESERVES', '#61754a'],
];

export function createCityBlocks(m: Materials) {
  const signs = new Map<number, T.Group>();
  function addSign(parent: T.Group, index: number, x: number, y: number, z: number, yaw: number, width = 3.6) {
    let template = signs.get(index);
    if (!template) {
      const [name, tag, color] = shopNames[index];
      template = new T.Group();
      sign(template, m, name.toUpperCase(), tag, [0, 0, 0], 3.6, .73, color);
      batch(template, true);
      signs.set(index, template);
    }
    const copy = template.clone();
    copy.position.set(x, y, z);
    copy.rotation.y = yaw;
    copy.scale.x = width / 3.6;
    parent.add(copy);
  }

  function* build(plan: ChunkPlan, saved: ReadonlySet<string>) {
    const root = new T.Group();
    root.name = `Neighbourhood block ${plan.key}`;
    type Batch = { geometry: T.BufferGeometry; material: T.Material; instances: { matrix: T.Matrix4; color: number }[]; shadow: boolean };
    const batches = new Map<string, Batch>();
    const obstacles: CityObstacle[] = [];
    const places: CityPlace[] = [];
    const paths: CityPath[] = [];
    const props: { group: T.Group; id: string; spec: PropSpec }[] = [];
    const lanterns: T.Vector3[] = [];
    const shelters: { x: number; z: number }[] = [];
    const owned = new Set<T.BufferGeometry>();
    const rng = random(plan.seed);
    const transform = new T.Object3D();
    const tint = new T.Color();
    const pick = (colors: readonly number[]) => colors[Math.floor(rng() * colors.length)];
    const shade = (color: number, value: number) => tint.setHex(color).multiplyScalar(value).getHex();

    function piece(geometry: T.BufferGeometry, material: T.Material, color: number, x: number, y: number, z: number,
      width: number, height: number, depth: number, yaw = 0, roll = 0, shadow = true) {
      if (width <= 0 || height <= 0 || depth <= 0) return;
      const key = `${geometry.id}:${material.uuid}:${shadow}`;
      let batch = batches.get(key);
      if (!batch) {
        batch = { geometry, material, shadow, instances: [] };
        batches.set(key, batch);
      }
      transform.position.set(x, y, z);
      transform.rotation.set(0, yaw, roll, 'YXZ');
      transform.scale.set(width, height, depth);
      transform.updateMatrix();
      batch.instances.push({ matrix: transform.matrix.clone(), color });
    }

    function slab(x: number, z: number, width: number, depth: number, y: number, color: number, material = m.stone) {
      piece(cube, material, color, x, y - .08, z, width, .16, depth, 0, 0, false);
    }

    function barrier(x: number, z: number, width: number, depth: number, top: number, yaw = 0, material: ContactMaterial = 'stone', bottom = townGround) {
      const obstacle: CityObstacle = { x: plan.x + x, z: plan.z + z, halfWidth: width / 2, halfLength: depth / 2, bottom, top, yaw, material };
      obstacles.push(obstacle);
      return obstacle;
    }

    function prop(name: string, x: number, z: number, spec: PropSpec, y = -.094) {
      const group = fixture(root, name, [x, y, z]);
      props.push({ group, id: `${plan.key}:prop:${props.length}`, spec });
      return group;
    }

    function plant(x: number, z: number, height: number) {
      piece(post, m.bark, 0x805c40, x, height * .24, z, height * .048, height * .63, height * .05);
      const color = pick(leafColors);
      for (let i = 0; i < 4; i++) {
        const angle = i * 2.36;
        const radius = height * (.23 + rng() * .08);
        piece(canopy, m.leaves, shade(color, .85 + rng() * .29), x + Math.cos(angle) * radius * .53,
          height * (.58 + i * .103), z + Math.sin(angle) * radius * .55, radius, radius * 1.17, radius * .90, angle);
      }
      barrier(x, z, height * .08, height * .08, height * .56, 0, 'wood');
    }

    function flowerBed(x: number, z: number, w: number, d: number) {
      piece(softCube, m.stone, 0xa99372, x, .025, z, w, .23, d);
      piece(softCube, m.leaves, 0x6d844a, x, .152, z, w * .91, .11, d * .84);
      barrier(x, z, w, d, .19);
      for (let i = 0; i < w * d * 4; i++) {
        piece(smallRound, m.blossom, pick(flowerColors), x + (rng() - .5) * w * .88, .24 + rng() * .11, z + (rng() - .5) * d * .8,
          .085, .056, .084, 0, 0, false);
      }
    }

    function lamp(x: number, z: number) {
      piece(post, m.iron, 0x425556, x, 1.33, z, .065, 2.83, .065);
      piece(post, m.iron, 0x3e4a48, x, .21, z, .135, .67, .135);
      piece(post, m.lantern, 0xe5bf7d, x, 2.83, z, .169, .35, .169);
      piece(post, m.iron, 0x41534d, x, 3.05, z, .191, .112, .191);
      lanterns.push(new T.Vector3(plan.x + x, 2.69, plan.z + z));
      for (let i = 0; i < 5; i++) {
        const angle = i * 2.4;
        piece(smallRound, m.festive, i % 2 ? 0xe86c53 : 0xffcc65, x + Math.sin(angle) * .084, 2.47 - i * .09,
          z + Math.cos(angle) * .084, .042, .048, .042, 0, 0, false);
      }
      barrier(x, z, .22, .22, 3.15, 0, 'metal');
    }

    function bench(x: number, z: number, yaw = 0) {
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      for (const y of [.4, .67, .89]) {
        const back = y > .4 ? -.23 : 0;
        piece(softCube, m.wood, 0x996e49, x + sin * back, y, z + cos * back, 1.7, .085, y === .4 ? .54 : .12, yaw);
      }
      for (const side of [-.63, .63]) piece(post, m.iron, 0x485950, x + cos * side, .2, z - sin * side, .061, .49, .061);
      barrier(x, z, 1.7, .55, .94, yaw, 'wood');
    }

    function building(plot: Plot, x: number, z: number, width: number, depth: number, yaw: number, index: number) {
      const shop = plot.kind === 'shops';
      const flats = plot.kind === 'flats';
      const floors = flats ? 3 + Number(rng() > .58) : shop || rng() > .37 ? 2 : 1;
      const height = floors * (flats ? 2.30 : 2.48) + .10;
      const color = pick(wallColors);
      const roofTint = pick(roofColors);
      const doorway = shop ? 1.55 : 1.04;
      const trim = rng() > .83 ? 0x7b6656 : 0xe5cc9d;
      const run = depth / 2;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const front = (a: number, b: number) => [x + a * cos + b * sin, z - a * sin + b * cos] as const;
      function add(geometry: T.BufferGeometry, material: T.Material, tint: number,
        a: number, y: number, b: number, w: number, h: number, d: number, turn = 0, roll = 0) {
        const [px, pz] = front(a, b);
        piece(geometry, material, tint, px, y, pz, w, h, d, yaw + turn, roll);
      }
      function wall(a: number, b: number, w: number, d: number, h = height) {
        add(cube, m.wood, color, a, h / 2, b, w, h, d);
        const [px, pz] = front(a, b);
        barrier(px, pz, w, d, h, yaw);
      }

      if (shop) {
        const shopIndex = (plan.seed + index) % shopNames.length;
        const glazing = m.shopGlass[shopIndex % m.shopGlass.length];
        wall(0, -run + .19, width, .38);
        for (const side of [-1, 1]) {
          wall(side * (width / 2 - .19), 0, .38, depth);
          wall(side * (width + doorway) / 4, run - .19, (width - doorway) / 2, .38, 2.18);
        }
        add(cube, m.wood, color, 0, (height + 2.18) / 2, 0, width, height - 2.18, depth);
        add(cube, m.stone, 0xbfac8e, 0, townGround - .035, 0, width, .10, depth);
        add(softCube, m.wood, 0x9e6f4b, .75, .52, -run + 1.10, width * .62, 1.17, .79);
        const [counterX, counterZ] = front(.75, -run + 1.10);
        barrier(counterX, counterZ, width * .62, .79, 1.11, yaw, 'wood');
        const [awningX, awningZ] = front(0, run + .33);
        barrier(awningX, awningZ, width, .80, 2.32, yaw, 'wood', 2.09);
        const [sx, sz] = front(width * .27, run + .50);
        shelters.push({ x: sx, z: sz });
        for (let i = 0; i < 7; i++) add(smallRound, m.tile, pick(flowerColors), (i - 3) * width * .08 + .75, 1.14, -run + 1.08, .13, .10, .14);
        add(softCube, m.wood, 0x856549, 0, 1.52, -run + .31, width * .71, .13, .40);
        add(softCube, glazing, 0xe9c686, 0, 2.12, .12, .57, .13, .46);
        for (const side of [-1, 1]) {
          const w = (width - doorway) * .38;
          add(softCube, m.wood, trim, side * (width + doorway) / 4, 1.22, run + .025, w + .14, 1.28, .11);
          add(cube, glazing, 0x6c8584, side * (width + doorway) / 4, 1.23, run + .088, w, 1.10, .03);
          for (const mul of [-.25, .25]) add(cube, m.wood, trim, side * (width + doorway) / 4 + w * mul, 1.24, run + .11, .042, 1.19, .054);
        }
        const [lx, lz] = front(0, run);
        addSign(root, shopIndex, lx, 2.61, lz, yaw, width * .91);
        const stripeCount = Math.ceil(width / .37);
        for (let i = 0; i < stripeCount; i++) {
          const stripe = i % 2 ? trim : shade(color, .69);
          const stripeWidth = width / stripeCount;
          add(softCube, m.tile, stripe, (i + .5) * stripeWidth - width / 2, 2.24, run + .33, stripeWidth + .008, .14, .80);
          add(softCube, m.tile, stripe, (i + .5) * stripeWidth - width / 2, 2.17, run + .73, stripeWidth, .19, .095);
        }
        const [px, pz] = front(-doorway / 2, run);
        const hinge = fixture(root, 'Shop door', [px, 0, pz], yaw);
        const door = fixture(hinge, 'Door hinge', [0, 0, 0]);
        box(door, 'Glazed entrance', [doorway, 2.18, .11], [doorway / 2, 1.04, 0], m.wood, shade(color, .58), .027);
        box(door, 'Door glass', [doorway - .27, 1.14, .045], [doorway / 2, 1.38, .063], glazing, 0x627c81, .023);
        box(door, 'Brass door pull', [.050, .23, .087], [doorway - .18, 1.05, .087], m.iron, 0xcba971);
        batch(door, true);
        door.traverse(node => { if (node instanceof T.Mesh) owned.add(node.geometry); });
        const id = `${plan.key}:shop:${index}`;
        const [ax, az] = front(0, run + .66);
        const entry = barrier(lx, lz, doorway, .21, 2.13, yaw, 'glass');
        const doorwayBounds = { ...entry };
        entry.moving = true;
        function updateCollider() {
          entry.yaw = yaw + door.rotation.y;
          entry.x = plan.x + px + Math.cos(entry.yaw) * doorway / 2;
          entry.z = plan.z + pz - Math.sin(entry.yaw) * doorway / 2;
        }
        const place = {
          id, label: shopNames[shopIndex][0], x: plan.x + ax, z: plan.z + az,
          open: saved.has(id), door: { hinge: door, doorway: doorwayBounds, updateCollider },
        };
        door.rotation.y = place.open ? 1.92 : 0;
        updateCollider();
        places.push(place);
      } else {
        wall(0, 0, width, depth);
        add(softCube, m.wood, trim, 0, 1.02, run + .045, doorway + .19, 2.18, .15);
        add(softCube, m.wood, shade(color, .53), 0, 1.01, run + .132, doorway, 2.04, .065);
        add(cube, m.dwelling, 0x748982, 0, 1.45, run + .175, doorway * .74, .64, .030);
        add(softCube, m.stone, 0xb3a087, 0, -.045, run + .28, doorway + .31, .20, .58);
      }

      if (!shop) add(softCube, m.stone, shade(trim, .78), 0, .13, 0, width + .13, .26, depth + .12);
      for (let floor = 0; floor < floors; floor++) {
        if (floor) add(softCube, m.stone, shade(color, .77), 0, floor * height / floors + .06, 0, width + .12, .12, depth + .12);
        const y = floor * (height / floors) + 1.52;
        for (let face = 0; face < 4; face++) {
          if (floor === 0 && face === 0 && shop) continue;
          const angle = face * Math.PI / 2;
          const span = face % 2 ? depth : width;
          const exterior = (face % 2 ? width : depth) / 2;
          const cols = Math.max(2, Math.floor(span / 1.9));
          for (let i = 0; i < cols; i++) {
            const a = (i + .5) * span / cols - span / 2;
            if (!floor && !face && Math.abs(a) < doorway / 2 + .50) continue;
            const paneWidth = Math.min(1.06, span / cols * .68);
            const paneHeight = flats ? 1.26 : .98;
            const center = (offset: number, depth: number) =>
              [Math.cos(angle) * (a + offset) + Math.sin(angle) * (exterior + depth),
                -Math.sin(angle) * (a + offset) + Math.cos(angle) * (exterior + depth)] as const;
            const [wx, wz] = center(0, .055);
            add(softCube, m.wood, trim, wx, y, wz, paneWidth + .16, paneHeight + .14, .13, angle);
            const [gx, gz] = center(0, .134);
            add(cube, m.dwelling, rng() > .83 ? 0xb68e65 : 0x54757b, gx, y, gz, paneWidth, paneHeight, .056, angle);
            const [fx, fz] = center(0, .174);
            add(cube, m.wood, trim, fx, y, fz, .043, paneHeight + .06, .044, angle);
            add(cube, m.wood, trim, fx, y + .04, fz, paneWidth, .045, .045, angle);
            add(softCube, m.stone, trim, fx, y - paneHeight * .54, fz, paneWidth + .26, .11, .27, angle);
            if (!face && rng() > .63) {
              add(softCube, m.wood, 0xa27752, fx, y - paneHeight * .62, fz + .11, paneWidth, .19, .23);
              for (let j = 0; j < 4; j++) add(smallRound, m.leaves, pick(leafColors), fx + (j - 1.5) * paneWidth / 4, y - paneHeight * .54, fz + .13, .12, .105, .12);
            }
          }
        }
      }
      add(softCube, m.stone, flats ? trim : shade(roofTint, .70), 0, height, 0, width + .40, .20, depth + .38);
      if (flats && rng() > .27) {
        add(softCube, m.tile, roofTint, 0, height + .15, 0, width + .42, .22, depth + .43);
        add(softCube, m.wood, shade(color, .68), -width * .24, height + .50, -depth * .17, 1.20, .64, 1.22);
      } else {
        const rise = (shop ? .19 : .33) * width;
        const roofWidth = width + .55;
        add(roof, m.tile, roofTint, 0, height, 0, roofWidth, rise, depth + .52);
        const angle = Math.atan2(rise, roofWidth / 2);
        for (const side of [-1, 1]) {
          for (let i = 0; i < 6; i++) {
            const a = (i + .35) * roofWidth / 12;
            add(softCube, m.tile, shade(roofTint, .87 + rng() * .20), side * a, height + rise * (1 - a * 2 / roofWidth) + .021, 0,
              .083, .085, depth + .55, 0, -angle * side);
          }
        }
        add(post, m.tile, shade(roofTint, 1.17), 0, height + rise + .032, 0, .11, depth + .56, .11, Math.PI / 2, Math.PI / 2);
        add(softCube, m.stone, 0x98684e, width * .26, height + rise * .58, -depth * .24, .52, 1.22, .52);
        add(softCube, m.tile, 0xb27555, width * .26, height + rise * .58 + .66, -depth * .24, .67, .16, .66);
      }
    }

    function square(plot: Plot, index: number) {
      const { x, z, width, depth, kind } = plot;
      const market = kind === 'market';
      const park = kind === 'park';
      const widthInside = width - 2.3, depthInside = depth - 2.3;
      slab(x, z, widthInside, depthInside, -.115, market ? 0xbea88d : 0x8d9e59, market ? m.stone : m.leaves);
      if (width < 8 || depth < 8) return;
      slab(x, z, 1.85, depthInside, -.104, 0xc7b392);
      slab(x, z + .2, widthInside, 1.85, -.103, 0xc7b392);
      for (const side of [-1, 1]) {
        plant(x + side * width * .35, z - depth * .29, 3.2 + rng() * 2.4);
        plant(x + side * width * .32, z + depth * .30, 3.7 + rng() * 2.3);
        bench(x + side * width * .19, z + 1.68, side < 0 ? Math.PI : 0);
        flowerBed(x + side * width * .27, z - 1.8, 2.4, 1.23);
      }
      const bin = prop('Park litter bin', x + width * .23, z + 2.38,
        { width: .48, height: .71, depth: .48, mass: 14, release: 29, material: 'metal', pushable: true });
      cylinder(bin, 'Enamel basket', .21, .24, .64, [0, .33, 0], m.iron, 0x547069, 12);
      cylinder(bin, 'Basket opening', .205, .215, .065, [0, .668, 0], m.iron, 0x333f39, 12);
      if (market) {
        for (let i = 0; i < 3; i++) {
          const px = x + (i - 1) * width * .22, pz = z - Math.min(depth * .24, 4);
          const color = pick(wallColors);
          piece(softCube, m.wood, 0xa57251, px, .45, pz, 2.22, 1.14, 1.26);
          for (let stripe = 0; stripe < 8; stripe++) {
            piece(softCube, m.tile, stripe % 2 ? 0xe5cd9c : color, px + (stripe - 3.5) * .31, 2.25, pz, .312, .13, 1.77);
          }
          for (const side of [-1, 1]) {
            piece(post, m.wood, 0x8c684b, px + side * 1.03, 1.54, pz - .47, .052, 1.49, .052);
            for (let j = 0; j < 4; j++) piece(smallRound, m.tile, pick(flowerColors), px + side * (.23 + j * .12), 1.03, pz + .26, .11, .087, .10);
          }
          barrier(px, pz, 2.23, 1.33, 1.02, 0, 'wood');
          barrier(px, pz, 2.50, 1.77, 2.32, 0, 'wood', 2.18);
          shelters.push({ x: px, z: pz + .81 });
          for (const side of [-1, 1]) barrier(px + side * 1.03, pz - .47, .11, .11, 2.26, 0, 'wood');
          if (i === 2) {
            const crate = prop('Loose timber produce crate', px - .70, pz + 1.25,
              { width: .64, height: .43, depth: .48, mass: 9, release: 18, material: 'wood', pushable: true });
            box(crate, 'Crate base', [.64, .08, .48], [0, .04, 0], m.wood, 0x92704e, .027);
            for (const y of [.14, .26, .38]) {
              for (const side of [-1, 1]) {
                box(crate, 'Long timber slat', [.64, .066, .055], [0, y, side * .212], m.wood, 0xb98c5f, .014);
                box(crate, 'Short timber slat', [.056, .066, .43], [side * .286, y, 0], m.wood, 0xc59a6d, .014);
              }
            }
          }
        }
      } else if (park && width > 15 && depth > 15) {
        for (const side of [-1, 1]) for (let panel = 0; panel < 2; panel++) {
          const fence = prop('Breakaway park fence panel', x + side * (1.95 + 1.68 * panel), z + depth / 2 - 1.30,
            { width: 1.64, height: .68, depth: .135, mass: 22, release: 1370, material: 'wood' });
          for (const y of [.21, .49]) box(fence, 'Cross rail', [1.64, .085, .068], [0, y, 0], m.wood, 0xa88761, .02);
          for (let i = 0; i < 6; i++) box(fence, 'Picket', [.135, .68, .067], [(i - 2.5) * .26, .34, .04], m.wood, 0xb5946d, .02);
        }
        const fx = x + width * .21, fz = z - depth * .23;
        piece(post, m.stone, 0xc4b28f, fx, .11, fz, 2.03, .48, 2.03);
        piece(post, m.glass, 0x4e97aa, fx, .37, fz, 1.84, .05, 1.84);
        piece(post, m.stone, 0xcab99a, fx, .63, fz, .40, 1.14, .40);
        piece(post, m.stone, 0xd0bd9d, fx, 1.12, fz, .79, .23, .79);
        barrier(fx, fz, 3.68, 3.68, 1.18);
        const id = `${plan.key}:fountain:${index}`;
        const water = new T.InstancedMesh(smallRound, m.glass, 10);
        for (let i = 0; i < water.count; i++) {
          const angle = i / water.count * Math.PI * 2;
          transform.position.set(Math.cos(angle) * .88, 1.5, Math.sin(angle) * .88);
          transform.rotation.set(0, 0, 0);
          transform.scale.set(.048, .14, .045);
          transform.updateMatrix();
          water.setMatrixAt(i, transform.matrix);
          water.setColorAt(i, tint.setHex(0x6bc3d5));
        }
        water.frustumCulled = false;
        water.position.set(fx, 0, fz);
        root.add(water);
        const place = { id, label: 'Park fountain', x: plan.x + fx, z: plan.z + fz + 2.3, open: !saved.has(id), water };
        water.visible = place.open;
        places.push(place);
      } else {
        for (const side of [-1, 1]) {
          const px = x + side * width * .30;
          flowerBed(px, z + depth * .18, 2.4, 1.58);
          flowerBed(px, z - depth * .19, 2.6, 1.55);
        }
      }
      paths.push({ x, z: z + .18, length: widthInside * .79, yaw: Math.PI / 2, animal: !market });
    }

    // Leave the two authored sailboats in the harbor. New roads bridge the
    // inlet, then continue on the same axes into the surrounding blocks.
    const westHarbor = plan.key === '-1,0';
    const northHarbor = plan.key === '0,-1';
    const harborCorner = plan.key === '-1,-1';
    const hasHarbor = westHarbor || northHarbor || harborCorner;
    const shoreX = chunkWidth - 10.5;
    const shoreZ = chunkDepth - 8.3;
    function land(x0: number, z0: number, x1: number, z1: number) {
      slab((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, townGround, 0x9ba367, m.leaves);
    }
    function seawall(x: number, z: number, w: number, d: number) {
      piece(cube, m.stone, 0x949489, x, -.87, z, w, 1.46, d, 0, 0, false);
    }
    function canal(x0: number, z0: number, x1: number, z1: number) {
      if (x0 >= x1 || z0 >= z1) return;
      barrier((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, -.1, 0, 'water');
    }
    function bridge(x: number, z: number, length: number, yaw: number) {
      const width = roadHalf * 2;
      piece(cube, m.stone, 0xaba394, x, -.42, z, length, .50, width, yaw, 0, false);
      for (const side of [-1, 1]) {
        const px = x + Math.sin(yaw) * side * (roadHalf - .06);
        const pz = z + Math.cos(yaw) * side * (roadHalf - .06);
        piece(softCube, m.iron, 0x647d6c, px, .52, pz, length, .11, .11, yaw);
        for (let p = -length / 2 + .24; p < length / 2; p += 1.24) {
          piece(post, m.iron, 0x647d6c, px + Math.cos(yaw) * p, .20, pz - Math.sin(yaw) * p, .068, .67, .068);
        }
        barrier(px, pz, length, .12, .59, yaw, 'metal');
      }
    }
    if (!hasHarbor) land(0, 0, chunkWidth, chunkDepth);
    else {
      land(0, 0, westHarbor || harborCorner ? shoreX : chunkWidth, westHarbor ? chunkDepth : shoreZ);
      if (harborCorner) {
        land(0, shoreZ, shoreX, chunkDepth);
        land(shoreX, 0, chunkWidth, shoreZ);
        canal(shoreX, shoreZ, chunkWidth, chunkDepth);
        seawall(shoreX - .18, (shoreZ + chunkDepth) / 2, .36, chunkDepth - shoreZ);
        seawall((shoreX + chunkWidth) / 2, shoreZ - .18, chunkWidth - shoreX, .36);
      } else if (westHarbor) {
        let start = 0;
        for (const street of plan.streets) {
          canal(shoreX, start, chunkWidth, street - roadHalf);
          bridge((shoreX + chunkWidth) / 2, street, chunkWidth - shoreX, 0);
          start = street + roadHalf;
        }
        canal(shoreX, start, chunkWidth, chunkDepth);
        seawall(shoreX - .18, chunkDepth / 2, .36, chunkDepth);
      } else {
        let start = 0;
        for (const avenue of plan.avenues) {
          canal(start, shoreZ, avenue - roadHalf, chunkDepth);
          bridge(avenue, (shoreZ + chunkDepth) / 2, chunkDepth - shoreZ, Math.PI / 2);
          start = avenue + roadHalf;
        }
        canal(start, shoreZ, chunkWidth, chunkDepth);
        seawall(chunkWidth / 2, shoreZ - .18, chunkWidth, .36);
      }
    }
    for (const x of plan.avenues) {
      slab(x, chunkDepth / 2, roadHalf * 2, chunkDepth, -.132, 0x696768, m.road);
      for (let z = 1.75; z < chunkDepth - .85; z += 3.8) {
        if (plan.streets.every(street => Math.abs(street - z) > 5)) slab(x, z, .116, 1.42, -.120, 0xe8d9b7);
      }
    }
    for (const z of plan.streets) {
      slab(chunkWidth / 2, z, chunkWidth, roadHalf * 2, -.130, 0x696768, m.road);
      for (let x = 1.75; x < chunkWidth - .85; x += 3.8) {
        if (plan.avenues.every(avenue => Math.abs(avenue - x) > 5.5)) slab(x, z, 1.42, .116, -.119, 0xe8d9b7);
      }
      for (const x of plan.avenues) {
        for (let stripe = 0; stripe < 7; stripe++) {
          slab(x + 4.14, z + (stripe - 3) * .82, 1.26, .43, -.116, 0xe6d4b3);
          slab(x + (stripe - 3) * .82, z - 4.14, .43, 1.26, -.116, 0xe6d4b3);
        }
      }
    }
    let buildingIndex = 0;
    yield;
    for (const [index, source] of plan.plots.entries()) {
      const plot = { ...source };
      if (hasHarbor) {
        const x0 = plot.x - plot.width / 2, z0 = plot.z - plot.depth / 2;
        const x1 = plot.x + plot.width / 2, z1 = plot.z + plot.depth / 2;
        const trimX = westHarbor || (harborCorner && z1 > shoreZ);
        const trimZ = northHarbor;
        plot.width = Math.min(x1, trimX ? shoreX - .48 : chunkWidth) - x0;
        plot.depth = Math.min(z1, trimZ ? shoreZ - .48 : chunkDepth) - z0;
        if (plot.width < 1.8 || plot.depth < 1.8) continue;
        plot.x = x0 + plot.width / 2;
        plot.z = z0 + plot.depth / 2;
        if (Math.min(plot.width, plot.depth) < 9) plot.kind = 'garden';
      }
      const { x, z, width, depth, kind } = plot;
      for (const side of [-1, 1]) {
        const row = z + side * (depth / 2 - .53);
        if (depth > 4) {
          slab(x, row, width - .08, 1.04, -.096, 0xb5a48f);
          for (let p = -width / 2 + .53; p < width / 2 - .50; p += 1.52)
            slab(x + p, row, 1.43, .99, -.094, pick(pavingColors));
        }
        const edge = x + side * (width / 2 - .51);
        slab(edge, z, 1.0, depth - .09, -.096, 0xb7a793);
        if (width > 9 && depth > 9) lamp(edge + side * -.42, z + side * Math.min(depth * .27, 5.7));
      }
      if (kind === 'garden' || kind === 'market' || kind === 'park') {
        square(plot, index);
        yield;
        continue;
      }
      if (kind === 'parking') {
        slab(x, z, width - 1.12, depth - 1.05, -.088, 0x827e74);
        const bays = plan.parking.filter(bay => bay.court);
        const { direction, aisle, driveway, street } = bays[0].court!;
        const outlet = plan.streets[street] - direction*3.03;
        for (let i = 0; i <= 5; i++) slab(x + (i - 2.5)*2.55, bays[0].z-plan.z, .075, 5.30, -.076, 0xf3dfb8);
        slab(driveway-plan.x, (outlet+aisle-plan.z)/2, 4.18, Math.abs(aisle-plan.z-outlet), -.084, 0x827e74);
        slab(x,aisle-plan.z,width*.78,.079,-.077,0xe0c99b);
        for (const side of [-1, 1]) {
          lamp(x + (width/2-.9)*side,z-depth*.32);
          plant(x + (width/2-1.3)*side,z+depth*.33,3.2);
        }
        const cone = prop('Parking court traffic cone', x - width / 2 + 1.75, z + depth / 2 - 1.9,
          { width: .33, height: .46, depth: .33, mass: 3.5, release: 9, material: 'rubber', pushable: true });
        box(cone, 'Weighted cone base', [.33, .045, .33], [0, .025, 0], m.iron, 0x47494b, .025);
        cylinder(cone, 'Traffic cone', .022, .138, .42, [0, .246, 0], m.tile, 0xd96841, 12);
        cylinder(cone, 'Reflector band', .070, .095, .077, [0, .255, 0], m.tile, 0xf4dfc6, 12);
        yield;
        continue;
      }
      const floors = kind === 'flats';
      const rows = depth > 21 ? 2 : 1;
      const cols = Math.max(1, Math.floor((width - 1.9) / (floors ? 9.2 : 6.2)));
      const space = (width - 2.26) / cols;
      for (let row = 0; row < rows; row++) {
        const side = rows === 1 ? (rng() > .42 ? 1 : -1) : row === 0 ? -1 : 1;
        for (let col = 0; col < cols; col++) {
          const w = space * (.67 + rng() * .23);
          const d = Math.min(depth / rows - 3.25, 4.0 + rng() * 2.55 + (floors ? 1.35 : 0));
          const px = x + (col - (cols - 1) / 2) * space;
          const pz = z + side * (depth / 2 - d / 2 - 2.10 - rng() * .62);
          building(plot, px, pz, w, d, side < 0 ? Math.PI : 0, buildingIndex++);
          if (kind === 'homes' && space > 5.1 && col % 2 === 0) flowerBed(px - w * .31, pz + side * (d / 2 + .68), 1.80, .49);
          yield;
        }
      }
      const side = depth > 11 ? 1 : -1;
      paths.push({ x, z: z + side * (depth / 2 - .60), length: width - 3.0, yaw: Math.PI / 2 });
      if (depth > 24) plant(x + (rng() - .5) * width * .45, z, 4 + rng() * 3);
      yield;
    }

    for (const bay of plan.parking) {
      if (!bay.curb) continue;
      const x = bay.x - plan.x, z = bay.z - plan.z;
      slab(x,z,9.40,2.35,-.086,0x777472);
      for (const side of [-1,1]) slab(x+side*4.62,z,.088,2.22,-.075,bay.stop ? 0xecb64e : 0xe8d8b6);
      if (bay.stop) {
        const edge = z - bay.curb.direction*1.60;
        const stop = prop('Harbor Loop bus stop sign', x + 3.9, edge,
          { width: .14, height: 1.97, depth: .14, mass: 15, release: 710, material: 'metal' });
        cylinder(stop, 'Transit pole', .028, .05, 1.82, [0, .91, 0], m.iron, 0x58716f, 12);
        box(stop, 'Route marker', [.35, .34, .085], [0, 1.78, 0], m.tile, 0x42999c, .03);
        box(stop, 'Route lettering', [.22, .11, .016], [0, 1.78, .045], m.plain, 0xe6ddbd, .01);
        for (let n=-2;n<=2;n++) slab(x+n*1.67,z-.97,.82,.077,-.075,0xecb64e);
      }
    }
    for (const { geometry, material, instances, shadow } of batches.values()) {
      const mesh = new T.InstancedMesh(geometry, material, instances.length);
      instances.forEach(({ matrix, color }, i) => {
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint.setHex(color));
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      root.add(mesh);
      yield;
    }
    for (const { group } of props) {
      batch(group, true);
      group.traverse(node => { if (node instanceof T.Mesh) owned.add(node.geometry); });
    }
    return {
      root, obstacles, places, paths, props, lanterns, shelters,
      dispose() {
        root.removeFromParent();
        root.traverse(node => { if (node instanceof T.InstancedMesh) node.dispose(); });
        for (const geometry of owned) geometry.dispose();
      },
    };
  }
  return { build };
}
