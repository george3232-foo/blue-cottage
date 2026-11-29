import * as T from 'three';
import { box, cylinder, mesh, point, random, type XYZ } from './geometry';
import type { Materials } from './materials';
import { bar, bench, cream, daisies, fixture, iron, pebble, pot, rail, sign, timber, tree, tube } from './neighbourhood-craft';
import { crate, umbrella } from './neighbourhood-shops';
import { streetLamp, wasteBin } from './neighbourhood-streets';
import type { PropSpec } from './world-objects';

export type Motion = { at: T.Vector3; update: (time: number, activity?: number) => void };
export const greens = [0x86a640, 0x6b913c, 0x9eac40, 0x597b39, 0x7a9b44];
const petals = [0xda7a89, 0xede0b6, 0xe9b650, 0x9d82b2, 0xe48d73];

function path(parent: T.Group, m: Materials, points: XYZ[], width: number) {
  const curve = new T.CatmullRomCurve3(points.map(point));
  const n = Math.ceil(curve.getLength() / .37);
  const geometry = new T.BufferGeometry();
  const verts: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, p = curve.getPointAt(t), v = curve.getTangentAt(t);
    const half = width * (.5 + .025 * Math.sin(t * 24));
    verts.push(p.x - v.z * half, p.y, p.z + v.x * half, p.x + v.z * half, p.y, p.z - v.x * half);
    uvs.push(0, t * 6, 1, t * 6);
    if (i < n) indices.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    if (i % 2 === 0) {
      for (const side of [-1, 1]) pebble(parent, 'Low hand-set path edging', [.142, .057, .100], [p.x + side * v.z * half, p.y + .014, p.z - side * v.x * half], m.stone, i % 4 ? 0xbaa17c : 0xc4a880).rotation.y = Math.atan2(-v.z, v.x);
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  mesh(parent, 'Winding ochre gravel walk', geometry, m.stone, [0, 0, 0], 0xd4b489);
}

function gardenBed(parent: T.Group, m: Materials, x: number, z: number, rx: number, rz: number, seed: number) {
  const rng = random(seed);
  pebble(parent, 'Mounded flower bed', [rx, .129, rz], [x, .042, z], m.leaves, 0x5c713e);
  const base = Math.round(rx * 4 + rz * 3);
  for (let i = 0; i < base; i++) {
    const a = rng() * 6.28, f = .44 + rng() * .38;
    const tx = x + Math.sin(a) * f * rx, tz = z + Math.cos(a) * f * rz;
    pebble(parent, 'Small mounded perennial', [.22 + rng() * .21, .16 + rng() * .15, .20 + rng() * .19], [tx, .19, tz], m.leaves, greens[i % greens.length]);
    daisies(parent, m, [tx, .185, tz], [.26, .38, .26], 2, [petals[(seed + i) % petals.length], petals[(seed + i + 2) % petals.length]], seed + i);
  }
}

function ring(parent: T.Group, m: Materials, name: string, r: number, y: number, count: number, width: number, height: number, colors: number[]) {
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2;
    box(parent, name, [2 * Math.PI * r / count * .98, height, width], [Math.sin(a) * r, y, Math.cos(a) * r], m.stone, colors[i % colors.length], .044).rotation.y = a;
  }
}

export function makeFountain(parent: T.Group, m: Materials, animations: Motion[], at: XYZ) {
  const stone = 0xb9a58d, pale = 0xc3b29b;
  const water = new T.MeshPhysicalMaterial({ color: 0x34a6bb, roughness: .23, metalness: .15, clearcoat: .88, clearcoatRoughness: .19 });
  const jet = new T.MeshPhysicalMaterial({ color: 0x9bdee5, roughness: .29, transparent: true, opacity: .75, metalness: .04, depthWrite: false, side: T.DoubleSide });
  const r = 2.13;
  cylinder(parent, 'Two-tier fountain footing', r + .24, r + .22, .179, [0, .104, 0], m.stone, 0xaa9580, 44);
  cylinder(parent, 'Shallow round stone basin', r + .08, r + .054, .31, [0, .264, 0], m.stone, stone, 44);
  ring(parent, m, 'Segment of radial stone basin wall', r, .337, 39, .242, .285, [0xb29a82, stone, 0xad917b, 0xbe9f87]);
  ring(parent, m, 'Fountain’s rolled limestone coping', r, .492, 39, .287, .105, [stone, pale, 0xcbb89e]);
  const pond = new T.Mesh(new T.CircleGeometry(r - .095, 48), water);
  pond.position.y = .428;
  pond.rotation.x = -Math.PI / 2;
  pond.receiveShadow = true;
  parent.add(pond);
  for (const [radius, y, color] of [[.55, .58, 0xa79580], [.40, .74, stone], [.245, 1.08, pale], [.345, 1.28, stone], [.162, 1.69, pale], [.214, 1.98, stone]]) {
    cylinder(parent, 'Turned central fountain pedestal', radius, radius * .83, .31, [0, y, 0], m.stone, color, 22);
  }
  for (const [radius, y] of [[.85, 1.30], [.486, 1.93]]) {
    cylinder(parent, 'Sculpted upper water bowl', radius * .57, radius, .17, [0, y, 0], m.stone, pale, 32);
    cylinder(parent, 'Metal inner overflow lip', radius, radius * .976, .046, [0, y + .09, 0], m.iron, 0x6f9da2, 32);
    const disk = new T.Mesh(new T.CylinderGeometry(radius * .96, radius * .96, .018, 34), water);
    disk.position.y = y + .118;
    parent.add(disk);
  }
  const sprays = fixture(parent, 'Flowing water and revolving ripples', [0, 0, 0]);
  for (const [rStart, height, rEnd, yEnd, quantity] of [[.136, 2.20, .45, 2.05, 3], [.42, 2.04, .76, 1.42, 5], [.80, 1.42, 1.43, .454, 9]]) {
    for (let i = 0; i < quantity; i++) {
      const a = i * 2 * Math.PI / quantity;
      const coords = (r: number, y: number) => new T.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
      const curve = new T.QuadraticBezierCurve3(coords(rStart, height), coords(rEnd * .99, height + .13), coords(rEnd, yEnd));
      const stream = new T.Mesh(new T.TubeGeometry(curve, 9, .027 + .008 * (i % 3), 6), jet);
      sprays.add(stream);
    }
  }
  const spout = new T.Mesh(new T.CapsuleGeometry(.059, .46, 5, 10), jet);
  spout.position.y = 2.26;
  sprays.add(spout);
  const ripples = [1.20, 1.48, 1.75, 1.90].map((r, i) => {
    const item = new T.Mesh(new T.TorusGeometry(r, .014 + i * .001, 5, 54, Math.PI * (1.25 + i * .15)), jet);
    item.position.y = .446 + i * .002;
    item.rotation.x = -Math.PI / 2;
    item.rotation.z = i * 2.9;
    sprays.add(item);
    return item;
  });
  animations.push({ at: point(at), update(time) {
    sprays.rotation.y = time * .31;
    ripples.forEach((ripple, i) => ripple.scale.setScalar(1 + .029 * Math.sin(time * 1.95 + i * 2)));
  } });
  return sprays;
}

export function gazebo(parent: T.Group, m: Materials) {
  cylinder(parent, 'Octagon of cream foundation stone', 2.68, 2.62, .29, [0, .14, 0], m.stone, 0xc3a786, 8).userData.walkStep = true;
  cylinder(parent, 'Raised octagonal plank floor', 2.40, 2.39, .13, [0, .342, 0], m.wood, 0x9a6449, 8).userData.walkStep = true;
  const radians = (i: number) => (i + .5) * Math.PI / 4;
  const loc = (i: number, radius: number, y: number): XYZ => [Math.sin(radians(i)) * radius, y, Math.cos(radians(i)) * radius];
  for (let i = 0; i < 8; i++) {
    const pos = loc(i, 2.095, 0);
    const g = fixture(parent, 'Octagonal pavilion post and square collar', pos, radians(i));
    box(g, 'Gazebo post shoe', [.26, .23, .26], [0, .47, 0], m.stone, 0xb1896c, .027);
    box(g, 'Gazebo tapered-looking cedar post', [.157, 2.79, .157], [0, 1.90, 0], m.wood, 0x9b5836, .029);
    box(g, 'Carved post capital', [.24, .16, .245], [0, 3.16, 0], m.wood, 0xb77448, .028);
    const next = loc(i + 1, 2.095, 0);
    const mid: XYZ = [(pos[0] + next[0]) * .5, .41, (pos[2] + next[2]) * .5];
    if (i !== 7 && i !== 3) rail(fixture(parent, 'Gazebo rail panel', mid, (i + 1) * Math.PI / 4), m, 1.58, .91, 0x9b623f);
    const brace = (index: number, to: XYZ) => bar(parent, 'Diagonal timber knee brace', loc(index, 2.095, 2.64), [to[0], 3.20, to[2]], .069, m.wood, 0xa46740);
    brace(i, [T.MathUtils.lerp(pos[0], next[0], .29), 0, T.MathUtils.lerp(pos[2], next[2], .29)]);
    brace(i + 1, [T.MathUtils.lerp(next[0], pos[0], .29), 0, T.MathUtils.lerp(next[2], pos[2], .29)]);
    bar(parent, 'Eave beam between posts', loc(i, 2.16, 3.29), loc(i + 1, 2.16, 3.29), .122, m.wood, timber);
  }
  for (const side of [-1, 1]) box(parent, 'Rounded entrance stair', [1.59, .151, .52], [0, .08, side * 2.43], m.stone, 0xbd9f81, .044).userData.walkStep = true;
  const tint = [0xcb7545, 0xbd613b, 0xd3844f, 0xa85533];
  const rng = random(108);
  cylinder(parent, 'Shaped octagonal gazebo roof underlay', 2.87, .16, 1.31, [0, 3.99, 0], m.tile, 0xa45638, 8);
  for (let facet = 0; facet < 8; facet++) {
    const a = 2 * Math.PI * facet / 8;
    const side = fixture(parent, 'Gazebo roof tile field', [0, 0, 0], a);
    for (let row = 0; row < 7; row++) {
      const t = (row + .43) / 7;
      const z = 2.66 * (1 - t) + .09;
      const y = 3.33 + 1.30 * t;
      const width = Math.max(.16, 2.19 * (1 - t));
      const cols = Math.max(1, Math.round(width / .33));
      for (let col = 0; col < cols; col++) {
        box(side, 'Separate terra-cotta gazebo tile', [width / cols - .015, .102, .46], [(col + .5 - cols / 2) * width / cols, y + .071, z], m.tile, tint[Math.floor(rng() * 4)], .028).rotation.x = .36;
      }
    }
    tube(parent, 'Gazebo corner cap', [loc(facet, 2.82, 3.36), loc(facet, 1.42, 4.08), loc(facet, .11, 4.68)], .066, m.tile, 0xb8643b);
  }
  cylinder(parent, 'Turned clay roof finial', .24, .084, .31, [0, 4.76, 0], m.tile, 0xad5938, 12);
  pebble(parent, 'Glazed roof finial bead', [.114, .145, .11], [0, 4.979, 0], m.tile, 0xd59a55);
}

export function playground(parent: T.Group, m: Materials) {
  const blue = 0x4289a7, red = 0xb94e48, yellow = 0xe9b637;
  pebble(parent, 'Rounded play area of rubber crumbs', [3.75, .12, 2.49], [0, .019, 0], m.stone, 0xcba574);
  const swing = fixture(parent, 'Two-bay children’s swing', [-1.65, .10, -.14], -.19);
  for (const x of [-1.20, 1.20]) {
    for (const z of [-.77, .77]) bar(swing, 'Sloping swing A-frame', [x, 0, z], [x, 2.33, 0], .071, m.iron, blue);
    bar(swing, 'Side frame stay', [x, 1.15, -.37], [x, 1.15, .37], .042, m.iron, yellow);
  }
  bar(swing, 'Long top swing beam', [-1.39, 2.33, 0], [1.39, 2.33, 0], .078, m.iron, red);
  for (const x of [-.58, .62]) {
    for (const side of [-1, 1]) bar(swing, 'Small swing suspension chain', [x + side * .183, 2.30, 0], [x + side * .172, .54, .044], .017, m.iron, 0x827364);
    box(swing, 'Curved swing seat', [.43, .071, .313], [x, .54, .045], m.wood, x > 0 ? 0xe0a34e : 0x93654b, .027);
  }
  const slide = fixture(parent, 'Blue climbing frame and curved yellow slide', [1.70, .11, -.45], -.21);
  for (const x of [-.52, .52]) {
    for (const z of [-.43, .25]) bar(slide, 'Round playground platform post', [x, 0, z], [x, 2.25, z], .078, m.iron, blue);
    bar(slide, 'Sloping playground ladder stile', [x * .73, .015, -1.25], [x * .73, 1.78, -.415], .048, m.iron, red);
    tube(slide, 'Yellow raised slide edge', [[x * .74, 1.65, .21], [x * .74, 1.38, .60], [x * .74, .32, 1.65], [x * .74, .155, 2.27]], .063, m.iron, yellow);
  }
  box(slide, 'Play platform deck', [1.03, .127, .89], [0, 1.66, -.035], m.wood, 0x9c6447, .026);
  for (let i = 0; i < 6; i++) bar(slide, 'Climbing ladder rung', [-.39, .26 + i * .264, -1.14 + i * .124], [.39, .26 + i * .264, -1.14 + i * .124], .034, m.iron, yellow);
  const slidePath = new T.CatmullRomCurve3([[0, 1.65, .21], [0, 1.38, .60], [0, .32, 1.65], [0, .155, 2.27]].map(p => new T.Vector3(...p)));
  for (let i = 0; i < 18; i++) {
    const p = slidePath.getPointAt((i + .5) / 18), v = slidePath.getTangentAt((i + .5) / 18);
    box(slide, 'Seamless molded slide tread', [.76, .069, .157], p.toArray(), m.tile, yellow, .023).rotation.x = Math.atan2(-v.y, v.z);
  }
  const seesaw = fixture(parent, 'Red-and-blue seesaw', [-.12, .135, 1.59], .44);
  box(seesaw, 'Seesaw base', [.46, .24, .45], [0, .13, 0], m.iron, blue, .04);
  box(seesaw, 'Counterbalanced see-saw board', [2.14, .117, .25], [0, .33, 0], m.wood, red, .027).rotation.z = .14;
  for (const side of [-1, 1]) tube(seesaw, 'Rounded seesaw handgrip', [[side * .78, .33 + side * .105, -.12], [side * .78, .54 + side * .105, 0], [side * .78, .33 + side * .105, .12]], .027, m.iron, yellow);
}

export function parkGrounds(parent: T.Group, m: Materials) {
  box(parent, 'Beveled green of Fountain Square', [28.55, .132, 18.01], [0, -.035, 0], m.leaves, 0x8d9c4b, .063);
  cylinder(parent, 'Dressed gravel cycle around the fountain', 3.57, 3.53, .031, [1.12, .057, .89], m.stone, 0xc9ab84, 42);
  path(parent, m, [[-14.11, .059, -.26], [-10.52, .059, .35], [-6.02, .059, .74], [1.12, .081, .89], [6.79, .059, 1.5], [10.92, .059, .79], [14.16, .059, .72]], 1.62);
  path(parent, m, [[1.03, .06, 8.91], [1.81, .06, 5.61], [1.12, .078, 1.43], [2.48, .059, -3.53], [3.91, .06, -8.80]], 1.52);
  path(parent, m, [[-9.4, .061, .93], [-8.11, .061, -2.07], [-6.71, .061, -4.18], [-4.43, .060, -5.31], [2.95, .061, -5.04]], 1.11);
  path(parent, m, [[2.27, .062, 4.69], [5.28, .062, 4.92], [8.76, .062, 3.22], [10.84, .062, .88]], 1.13);
  const fence = (x: number, z: number, length: number, yaw: number, color: number) => {
    const g = fixture(parent, 'Garden fence run', [x, .039, z], yaw);
    const count = Math.ceil((length - .16) / 2.0), width = (length - .16) / count;
    for (let i = 0; i < count; i++) {
      const panel = fixture(g, 'Breakaway garden fence panel', [(i - (count - 1) / 2) * width, 0, 0]);
      panel.userData.physicsProp = { width, depth: .14, height: .69, mass: 25, release: 1500, material: 'wood' } satisfies PropSpec;
      rail(panel, m, width, .69, color, true);
    }
    for (const side of [-1, 1]) {
      box(g, 'Clay-brick fence pier', [.317, .87, .333], [side * length / 2, .44, .025], m.stone, 0xa26a51, .041);
      for (const y of [.22, .41, .60]) box(g, 'Park pier mortar course', [.322, .025, .336], [side * length / 2, y, .025], m.stone, 0xb9906d, .008);
      box(g, 'Stone fence-pier cap', [.375, .094, .39], [side * length / 2, .89, .025], m.stone, 0xc4a582, .022);
    }
  };
  for (const [x, z, width, yaw, tint] of [[-6.75, 8.47, 13.88, 0, cream], [7.9, 8.47, 10.9, 0, 0xa17753], [-6.48, -8.48, 14.12, Math.PI, 0xa17753], [9.16, -8.48, 8.7, Math.PI, cream], [-13.70, 4.60, 7.32, -Math.PI / 2, 0xa17753], [-13.70, -4.98, 6.53, -Math.PI / 2, 0xa17753], [13.70, 4.82, 6.87, Math.PI / 2, 0xa17753], [13.70, -4.49, 7.72, Math.PI / 2, 0xa17753]]) fence(x, z, width, yaw, tint);
  for (const [i, [x, z, h, r]] of [[-11.22, 5.62, 3.38, 1.97], [-11.51, -5.68, 3.69, 2.26], [-3.36, -6.63, 3.8, 2.05], [6.82, 6.50, 3.56, 1.83], [11.55, 6.57, 3.76, 2.04], [11.99, -5.81, 3.68, 2.19], [-5.72, 6.59, 3.54, 2.11]].entries()) {
    tree(parent, m, [x, .021, z], h, greens, 617 + i * 17);
    gardenBed(parent, m, x + .50, z + .29, r, 1.23, 43 + i);
  }
  for (const [i, [x, z, rx, rz]] of [[-9.35, 7.23, 1.89, .66], [-1.61, 7.67, 1.23, .63], [3.69, 7.05, 1.46, .85], [10.46, 7.27, 1.56, .72], [12.18, 3.29, .79, 1.44], [-11.89, 2.13, 1.29, .71], [-9.91, -3.66, .86, 1.53], [-1.33, -3.35, 1.44, .84], [6.41, -.70, 1.14, .79], [10.44, -3.39, 1.15, .84], [4.88, -6.89, 1.58, .92]].entries()) gardenBed(parent, m, x, z, rx, rz, 650 + i);
  for (const [x, z, yaw] of [[-8.46, 3.48, -.54], [-2.49, 5.25, .71], [4.61, 5.73, -.56], [9.72, .02, -1.66], [-1.1, -6.0, .39], [11.56, -3.64, -1.04]]) bench(parent, m, [x, .035, z], yaw);
  for (const [x, z] of [[-12.78, 7.81], [12.89, 7.80], [-12.91, -7.47], [12.67, -7.37], [-3.65, 1.92], [4.70, -2.95]]) streetLamp(parent, m, [x, .014, z], 2.85, x > 0 && x < 8);
  for (const [x, z] of [[-9.57, 3.10], [4.77, 6.41], [11.10, -3.08]]) wasteBin(parent, m, [x, .034, z], 0x668360);
  const picnic = fixture(parent, 'Picnic corner', [8.64, .03, 3.45], -.08);
  umbrella(picnic, m, [.02, 0, 0], 0xbc744d, 0xe7c298, .43);
  cylinder(picnic, 'Circular wooden picnic tabletop', .65, .65, .10, [0, .764, 0], m.wood, 0x9c6648, 22);
  for (const side of [-1, 1]) bench(picnic, m, [0, -.008, side * .89], side > 0 ? Math.PI : 0, 0xaa744c).scale.setScalar(.70);
  const notice = fixture(parent, 'Local community notice board', [2.61, .054, 7.34], -.12);
  for (const x of [-.69, .69]) bar(notice, 'Timbered noticeboard leg', [x, 0, 0], [x, 1.82, 0], .063, m.wood, timber);
  sign(notice, m, 'FOUNTAIN SQUARE', 'SATURDAY SEED SWAP', [0, 1.32, .053], 1.63, .76, '#51706a');
  const cap = box(notice, 'Noticeboard weather cap', [1.83, .15, .43], [0, 1.816, .02], m.copper, 0x648675, .029);
  cap.rotation.x = -.18;
}

export function market(parent: T.Group, m: Materials) {
  const colors = [[0xbc625b, 0xe8c98d], [0x637a9c, 0xe5c79d], [0x798851, 0xf1d9a2]];
  for (let i = 0; i < 3; i++) {
    const g = fixture(parent, 'Canvas-roofed market stall', [(i - 1) * 2.39, .021, i === 1 ? -.86 : -.25], (i - 1) * -.16);
    for (const side of [-1, 1]) {
      for (const z of [-.59, .51]) bar(g, 'Timber stall upright', [side * .95, 0, z], [side * .95, 2.10, z], .047, m.wood, timber);
    }
    for (let j = 0; j < 8; j++) {
      const x = (j - 3.5) * .264;
      const color = colors[i][j % 2];
      box(g, 'Alternating market canopy canvas', [.262, .06, 1.45], [x, 2.13, -.026], m.tile, color, .019).rotation.x = .22;
      box(g, 'Rounded bottom of market valance', [.256, .214, .051], [x, 1.89, .680], m.tile, color, .025);
    }
    box(g, 'Plank market table with rounded lip', [1.91, .105, .88], [0, .80, .025], m.wood, 0xb68557, .024);
    box(g, 'Painted folded skirt across stall', [1.83, .572, .053], [0, .49, .447], m.wood, colors[i][0], .027);
    if (i === 2) {
      for (const x of [-.65, 0, .65]) pot(g, m, [x, .871, .07], .203, 0xae754b, 94 + x * 40);
    } else {
      for (const [n, x] of [-.61, 0, .61].entries()) crate(g, m, [x, .868, .10], .55, i < 1 ? [0xd9a350, 0x94a65b, 0xc8664f][n] : [0xbe855b, 0xc29769, 0xd9aa72][n], 89 + n + i * 3);
    }
    sign(g, m, ['ORCHARD', 'HONEY', 'SEEDS'][i], '', [0, .52, .462], .81, .244, ['#865742', '#4d667b', '#647349'][i]);
  }
  const toast = fixture(parent, 'Notice for neighboring market stalls', [-2.88, .024, 1.43], .30);
  sign(toast, m, 'SATURDAY MARKET', '8 AM TO NOON', [0, .69, .033], 1.21, .60, '#6a5844');
  for (const x of [-.45, .45]) bar(toast, 'Market board kickstand', [x, .01, -.23], [x, 1.06, .025], .044, m.wood, timber);
}
