import * as T from 'three';
import { box, cylinder, ellipsoid, mesh, random, sweptBranch, type XYZ } from './geometry';
import type { Materials } from './materials';

function foliage(group: T.Group, name: string, at: XYZ, radii: XYZ, m: Materials, color: number, seed: number, crinkle = .028) {
  const geometry = new T.SphereGeometry(1, 48, 32);
  const dots = geometry.attributes.position;
  const vertexColors: number[] = [];
  for (let i = 0; i < dots.count; i++) {
    const x = dots.getX(i), y = dots.getY(i), z = dots.getZ(i);
    const waves = Math.sin(x * 8 + y * 5 + seed) * Math.sin(z * 6 - y * 8 + seed * 1.31);
    const smallWaves = Math.sin(z * 36 + x * 32) * Math.sin(y * 25 - x * 24);
    const irregularity = 1 + waves * crinkle + smallWaves * crinkle * .22 + Math.cos(x * 4 - z * 4 + seed) * crinkle;
    const tone = .53 + (y + 1) * .205 - x * .10 + waves * .026 + smallWaves * .013;
    dots.setXYZ(i, x * irregularity, y * irregularity, z * irregularity);
    vertexColors.push(tone, tone, tone * (1.04 - .07 * y));
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(vertexColors, 3));
  geometry.computeVertexNormals();
  const crown = mesh(group, name, geometry, m.leaves, at, color);
  crown.scale.set(...radii);
  return crown;
}

const rightCanopy: [XYZ, XYZ, number][] = [
  [[.07, 2.76, -.11], [1.76, 1.02, 1.16], 0x6d7934],
  [[-.82, 2.33, .50], [.86, .72, .79], 0x737b30],
  [[.61, 2.30, .50], [.86, .71, .78], 0x526833],
  [[1.25, 2.40, .22], [.65, .65, .77], 0x4c6235],
  [[-1.57, 2.04, .27], [.36, .44, .38], 0x6f7935],
  [[-1.67, 1.79, .47], [.23, .26, .32], 0x525f31],
  [[.35, 2.44, -.81], [1.15, .81, .74], 0x676e38],
];
const leftCanopy: [XYZ, XYZ, number][] = [
  [[.10, 2.73, -.05], [1.38, 1.12, 1.04], 0x998f33],
  [[-.65, 2.24, .55], [.99, .57, .79], 0x968f31],
  [[.45, 2.25, .46], [.66, .67, .67], 0x79843b],
  [[.84, 2.50, -.37], [.60, .64, .61], 0x8d9144],
  [[1.36, 1.98, .14], [.57, .27, .39], 0x6a7630],
  [[-.24, 2.49, -.82], [1.02, .70, .65], 0x878d41],
];

export function buildTree(trunk: T.Group, crown: T.Group, m: Materials, east: boolean) {
  const bark = east ? 0x64503a : 0x786447;
  const fork = east ? .13 : -.085;
  sweptBranch(trunk, 'Root flare and twisted trunk', [
    [0, -.06, 0], [.035, .24, -.01], [.044, .68, .024], [fork, 1.14, .016], [fork + .075, 1.58, -.025], [.015, 2.35, -.16],
  ], [.28, .169, .136, .109, .087, .035], m.bark, bark);
  const arms: XYZ[][] = [
    [[fork, 1.22, .016], [-.37, 1.47, .01], [-.78, 1.51, .052], [-1.02, 1.69, .10], [-1.22, 2.06, .195]],
    [[fork + .008, 1.31, -.016], [.42, 1.54, .01], [.74, 1.53, .03], [1.01, 1.73, .029], [1.37, 2.31, .15]],
    [[fork, 1.47, -.012], [-.31, 1.78, -.32], [-.45, 2.19, -.54], [-.64, 2.50, -.54]],
    [[fork, 1.55, .006], [.22, 1.84, .22], [.45, 2.12, .43], [.39, 2.34, .60]],
    [[-.82, 1.54, .05], [-1.14, 1.56, -.14], [-1.37, 1.72, -.20], [-1.48, 2.08, -.22]],
    [[.73, 1.55, .04], [.92, 1.71, -.20], [.98, 1.95, -.48], [1.12, 2.32, -.54]],
  ];
  for (const [i, points] of arms.entries()) {
    sweptBranch(trunk, 'Tapered canopy fork', points, i < 2 ? [.108, .073, .045, .012] : [.070, .049, .011], m.bark, bark);
  }
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + .11;
    sweptBranch(trunk, 'Embedded root', [[0, .32, 0], [.16 * Math.cos(a), .108, .16 * Math.sin(a)], [.39 * Math.cos(a), .017, .42 * Math.sin(a)]], [.074, .088, .008], m.bark, bark);
  }
  for (const [i, [position, size, tint]] of (east ? rightCanopy : leftCanopy).entries()) {
    const lobe = foliage(crown, 'Sculpted olive-green lobe', position, size, m, tint, i + (east ? 97 : 13));
    lobe.rotation.z = [0.16, -.19, .21, .26, -.25, .12, -.13][i];
  }
}

export function buildGarden(group: T.Group, m: Materials) {
  const patches: [XYZ, XYZ, number][] = [
    [[-4.58, .195, 4.05], [.32, .58, .34], 0x75813b],
    [[-4.52, .212, 4.45], [.30, .30, .29], 0x526632],
    [[-4.13, .16, 4.7], [.33, .23, .25], 0x677636],
    [[-3.34, .17, 4.83], [.33, .25, .23], 0xa94b30],
    [[-3.08, .115, 4.51], [.30, .16, .23], 0x914b31],
    [[-1.73, .21, 4.77], [.39, .32, .28], 0x687734],
    [[-.59, .64, 4.97], [.30, .86, .35], 0x8e9a39],
    [[2.72, .66, 4.87], [.37, .83, .37], 0x84963b],
    [[3.30, .21, 4.49], [.37, .33, .31], 0x863a2f],
    [[3.85, .23, 4.55], [.41, .33, .30], 0x3e5938],
    [[4.20, .32, 3.91], [.33, .49, .39], 0x31553a],
    [[4.68, .38, 3.99], [.28, .62, .27], 0x4f6938],
  ];
  for (const [i, [at, size, color]] of patches.entries()) {
    const shrub = foliage(group, 'Garden shrub', at, size, m, color, 631 + i, .105);
    shrub.rotation.z = (i % 4 - 1.5) * .11;
  }
  const rng = random(2667);
  for (let i = 0; i < 49; i++) {
    const x = -3.38 + (rng() - .5) * .53;
    const y = .14 + rng() * .24;
    const z = 4.64 + rng() * .39;
    const size = .023 + rng() * .056;
    ellipsoid(group, 'Rust-red shrub tips', [size, size * 1.35, size], [x, y, z], m.leaves, [0xc25b37, 0xad4c32, 0xb85435, 0xc56b3d][i % 4]);
  }
}

function grass(group: T.Group, m: Materials, patches: [number, number, number, number, number][]) {
  const rng = random(6202);
  const vertices: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const shades = [0x7e8c41, 0x6f813e, 0x9a9b50, 0x798a4e, 0xaa9d4d].map(c => new T.Color(c));
  for (const [x, z, rx, rz, count] of patches) {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng());
      const cx = x + Math.cos(a) * rx * r;
      const cz = z + Math.sin(a) * rz * r;
      const h = .027 + rng() ** 1.7 * .105;
      const w = .009 + rng() * .014;
      const sx = Math.cos(a * 2.1) * w, sz = Math.sin(a * 2.1) * w;
      vertices.push(cx - sx, -.023, cz - sz, cx + sx, -.023, cz + sz, cx + sx * 2, h, cz + sz * 2);
      normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
      uvs.push(0, 0, 1, 0, .5, 1);
      const tone = shades[i % shades.length];
      colors.push(tone.r * .59, tone.g * .63, tone.b * .58, tone.r * .71, tone.g * .73, tone.b * .70, tone.r, tone.g, tone.b);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const grassMaterial = m.plain.clone();
  grassMaterial.side = T.DoubleSide;
  grassMaterial.name = 'tufted grass';
  mesh(group, 'Grass blades', geometry, grassMaterial).userData.walkThrough = true;
}

function pavingRow(group: T.Group, m: Materials, z: number, depth: number, width: number, start: number, end: number, seed: number, curb = false) {
  const rng = random(seed);
  const tints = [0xc6bba6, 0xbab09c, 0xcfc4ac, 0xbbb19f, 0xc9bda9, 0xb8ad97];
  for (let x = start; x < end; x += width) {
    const w = Math.min(width, end - x) - .023 - rng() * .012;
    const slab = box(group, curb ? 'Rounded curb section' : 'Beveled paving slab', [w, curb ? .17 : .078, depth], [x + w / 2, curb ? -.021 : -.062 + rng() * .016, z], m.stone, tints[Math.floor(rng() * tints.length)], curb ? .032 : .019);
    slab.rotation.y = (rng() - .5) * .015;
  }
}

export function buildStreetscape(group: T.Group, m: Materials) {
  const backdrop = new T.Group();
  backdrop.name = 'Reference-view ground and asphalt';
  group.add(backdrop);
  const lawn = new T.MeshStandardMaterial({ color: 0xb2ae9e, roughness: .98, map: m.stone.map, bumpMap: m.stone.bumpMap, bumpScale: .006, transparent: true, depthWrite: false });
  lawn.onBeforeCompile = shader => {
    shader.vertexShader = `varying vec3 groundPoint;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\ngroundPoint = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = `varying vec3 groundPoint;\n${shader.fragmentShader}`.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
      float groundDepth = mix(8.2, 11.6, smoothstep(8.2, 14.8, groundPoint.x));
      diffuseColor.a *= 1.0 - smoothstep(.66, 1.0, length(vec2(groundPoint.x / 34.0, (groundPoint.z + .6) / groundDepth)));`);
  };
  const ground = new T.Mesh(new T.PlaneGeometry(70, 26), lawn);
  ground.name = 'Soft edged studio ground';
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.12;
  ground.renderOrder = -1;
  ground.receiveShadow = true;
  ground.raycast = () => {};
  backdrop.add(ground);

  const padTints = [0x77873f, 0x8f9553, 0x87924d, 0x929552];
  const pads: [number, number, number, number, number][] = [
    [-5.89, 1.66, 1.59, .84, 220], [6.18, 1.94, 1.84, 1.05, 230],
    [-3.04, 4.34, 2.25, 1.21, 600], [3.62, 4.09, 1.57, 1.36, 420],
    [-6.0, 4.54, 1.52, .53, 130], [6.50, 4.22, 1.76, .54, 185],
    [-.04, 1.01, 5.24, 3.03, 240], [0, -3.12, 5.28, 1.78, 200],
    [-3.10, 5.31, 2.15, .155, 190], [4.13, 5.41, 1.64, .17, 225],
  ];
  for (const [i, [x, z, w, d]] of pads.entries()) {
    ellipsoid(group, 'Rounded lawn edge', [w, .068, d], [x, -.066, z], m.leaves, padTints[i % padTints.length]);
  }
  pavingRow(group, m, 5.93, 1.05, 1.85, -14, 20, 242);
  pavingRow(group, m, 6.57, .246, 2.0, -16, 22, 177, true);
  pavingRow(group, m, 2.59, .51, 1.23, -14, -4.7, 82);
  pavingRow(group, m, 2.55, .52, 1.19, 4.50, 8.83, 97);
  pavingRow(group, m, 3.61, .68, 1.03, -12, -4.84, 179);
  pavingRow(group, m, 3.42, .72, 1.18, 4.72, 8.83, 386);
  pavingRow(group, m, -4.36, .91, 1.48, -4.5, 4.5, 848);
  box(backdrop, 'Street asphalt', [45, .10, 78], [1, -.19, 45.63], m.stone, 0x666a69, .014);
  box(backdrop, 'Dark curb gutter', [38, .041, .202], [2, -.108, 6.685], m.stone, 0x78706b, .014);
  grass(group, m, pads);
  return backdrop;
}

export function buildHydrant(group: T.Group, m: Materials) {
  const x = 2.18, z = 4.15;
  const gold = 0xb97926, garnet = 0x9d4532;
  cylinder(group, 'Ochre hydrant skirt', .184, .162, .098, [x, .176, z], m.iron, gold);
  cylinder(group, 'Cast iron hydrant barrel', .132, .121, .542, [x, .439, z], m.iron, gold);
  cylinder(group, 'Hydrant shoulder flange', .163, .168, .071, [x, .707, z], m.iron, 0xc78a3e);
  ellipsoid(group, 'Red-brown bonnet', [.157, .114, .149], [x, .765, z], m.iron, garnet);
  cylinder(group, 'Top nut', .045, .044, .072, [x, .859, z], m.iron, 0xa45434, 6);
  const nozzle = cylinder(group, 'Front hose coupling', .100, .096, .132, [x + .033, .59, z + .137], m.iron, garnet, 12);
  nozzle.rotation.x = Math.PI / 2;
  const flank = cylinder(group, 'Side hose coupling', .085, .081, .146, [x - .14, .582, z], m.iron, garnet, 10);
  flank.rotation.z = Math.PI / 2;
  const bolt = cylinder(group, 'Cap wrench fitting', .042, .046, .03, [x + .033, .59, z + .218], m.iron, 0xc46b48, 6);
  bolt.rotation.x = Math.PI / 2;
}

export function buildBollard(group: T.Group, m: Materials) {
  const bx = 2.32, bz = 5.49;
  cylinder(group, 'Concrete bollard', .120, .113, .616, [bx, .311, bz], m.stone, 0x9a8b84, 20);
  cylinder(group, 'Beveled bollard cap', .129, .108, .048, [bx, .625, bz], m.stone, 0xbeb1a1, 20);
  cylinder(group, 'Bollard base', .137, .128, .043, [bx, .022, bz], m.stone, 0x877d73, 20);
}

export function buildDog(group: T.Group, m: Materials) {
  const white = 0xece3d2, cream = 0xdbc7a9, ears = 0xe7c1ad;
  const body = ellipsoid(group, 'Cream puppy body', [.186, .183, .31], [.048, .079, -.205], m.fur, cream);
  body.rotation.y = -.28;
  ellipsoid(group, 'Chest ruff', [.191, .200, .169], [0, .035, -.05], m.fur, white);
  const head = ellipsoid(group, 'Round puppy head', [.217, .197, .182], [-.043, .248, .053], m.fur, white);
  head.rotation.z = -.24;
  for (const side of [-1, 1]) {
    const ear = ellipsoid(group, 'Soft pointed ear', [.066, .119, .050], [-.043 + side * .148, .389 + (side === 1 ? .043 : 0), -.019], m.fur, cream);
    ear.rotation.z = side * -.43;
    const inside = ellipsoid(group, 'Pink inner ear', [.043, .075, .032], [-.043 + side * .154, .401 + (side === 1 ? .04 : 0), .013], m.fur, ears);
    inside.rotation.z = side * -.39;
    ellipsoid(group, 'Dark eye', [.029, .035, .022], [-.043 + side * .091, .247 + side * .012, .207], m.glass, 0x3b312b);
    ellipsoid(group, 'Eye catchlight', [.007, .010, .005], [-.054 + side * .091, .256 + side * .012, .226], m.plain, 0xece9dc);
    const foot = ellipsoid(group, 'Front puppy paw', [.072, .143, .075], [side * .078 - .04, -.107 + (side === 1 ? .057 : 0), .057], m.fur, side === 1 ? cream : white);
    foot.rotation.x = -.18;
  }
  ellipsoid(group, 'Short muzzle', [.108, .078, .077], [-.057, .177, .207], m.fur, 0xf0e5d2);
  ellipsoid(group, 'Black puppy nose', [.052, .031, .028], [-.060, .198, .262], m.glass, 0x3c302a);
  ellipsoid(group, 'Mouth crease', [.034, .012, .017], [-.065, .146, .248], m.plain, 0x8d665c);
  sweptBranch(group, 'Upright swept tail', [[.125, .12, -.415], [.224, .19, -.462], [.301, .294, -.438], [.334, .391, -.360]], [.062, .061, .044, .012], m.fur, white);
}
