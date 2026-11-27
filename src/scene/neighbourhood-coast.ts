import * as T from 'three';
import { box, cylinder, mesh, random, surfacePatch, type XYZ } from './geometry';
import type { Materials } from './materials';
import { bar, cream, fixture, iron, pebble, rail, timber, tree, tube } from './neighbourhood-craft';
import { greens, type Motion } from './neighbourhood-park';

export function waterfront(parent: T.Group, m: Materials) {
  const sea = new T.Mesh(new T.PlaneGeometry(340, 250), new T.ShaderMaterial({
    uniforms: { shallow: { value: new T.Color(0x459395) }, deep: { value: new T.Color(0x398bbb) } },
    vertexShader: `varying vec3 world; void main() { world = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.); }`,
    fragmentShader: `uniform vec3 shallow, deep; varying vec3 world;
      void main() {
        float distanceFromShore = max(-world.z - 27., -world.x - 43.);
        float ripple = sin(world.z * 7. + world.x * 1.2 + sin(world.x * 2.4)) * sin(world.x * 3.1 - world.z * .9);
        float foam = smoothstep(.86, 1., ripple) * (1. - smoothstep(0., 38., distanceFromShore));
        vec3 col = mix(shallow, deep, smoothstep(-2., 27., distanceFromShore)) + foam * .08;
        gl_FragColor = vec4(col, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, -1.72, -62);
  sea.name = 'Blue harbor water and subtle wavelets';
  parent.add(sea);
  const rng = random(66081);
  for (let i = 0; i < 42; i++) {
    const x = -42.25 + rng() * 85.2;
    const z = -25.05 + (rng() - .5) * 2.1;
    const r = .53 + rng() * 1.07;
    const rock = pebble(parent, 'Wave-rounded shore rock', [r, .52 + rng() * .45, r * .68], [x, -.70 - rng() * .51, z], m.stone, [0x9d998c, 0xaaa08e, 0x8f8a80, 0xafa493][i % 4]);
    rock.rotation.set(rng() * .47, rng() * 6, rng() * .27);
  }
  for (const [i, [x, z, r]] of [[-37.7, -22.0, 5.15], [-17.8, -22.4, 4.82], [-8.2, -22.4, 3.5], [5.4, -22.2, 4.3], [15.5, -21.6, 5.1], [32.5, -22.65, 5.4], [38.6, -16.6, 3.4]].entries()) {
    pebble(parent, 'Scalloped coastal grass bank', [r, 1.02, 3.3], [x, -.68, z], m.leaves, 0x849848);
    for (let j = 0; j < 2; j++) tree(parent, m, [x + (j ? r * .48 : -r * .41), .025, z + (j ? -.76 : .27)], 2.7 + rng() * 1.54, greens, 613 + i * 32 + j, j === 1);
  }
  sailboat(fixture(parent, 'Cream-sailed harbor boat', [-44.5, -1.71, -15.7], .27), m, 0xaa664a, 2.35);
  sailboat(fixture(parent, 'Red-sailed boat off the headland', [-47.7, -1.71, -30.6], -.48), m, 0x49667d, 1.92);
  for (let i = 0; i < 12; i++) {
    const x = -46.9 + rng() * 5.2, z = -26.5 + (rng() - .5) * 4.19;
    pebble(parent, 'Light coastal skerry', [.48 + rng() * .68, .32 + rng() * .40, .56 + rng() * .67], [x, -1.43, z], m.stone, i % 2 ? 0x929083 : 0xb0a18c);
  }
}

const sailcloth = new T.MeshStandardMaterial({ name: 'sailcloth', vertexColors: true, roughness: .89, side: T.DoubleSide });
const hullSections = [
  // Longitudinal position, half-beam, gunwale height, keel height.
  [-1.04, .225, .291, .035], [-.84, .316, .260, -.093], [-.43, .366, .250, -.150],
  [.05, .379, .253, -.156], [.48, .314, .275, -.111], [.86, .168, .310, -.025], [1.09, .018, .365, .145],
];
const hullStations = new T.CubicInterpolant(
  Float32Array.from(hullSections, section => section[0]),
  Float32Array.from(hullSections.flatMap(([, ...values]) => values)), 3,
);

function sailboat(parent: T.Group, m: Materials, hull: number, scale: number) {
  parent.scale.setScalar(scale);
  const stern = -1.04, bow = 1.09;
  const { lerp } = T.MathUtils;
  const along = (v: number) => lerp(stern, bow, v);
  function plank(u: number, x: number, inner = false): XYZ {
    const [beam, sheer, keel] = hullStations.evaluate(x);
    const angle = (u - .5) * Math.PI;
    return [x, lerp(sheer, keel + (inner ? .068 : 0), Math.cos(angle)), -beam * Math.sin(angle) * (inner ? .76 : 1)];
  }
  mesh(parent, 'Flared timber hull with raked bow', surfacePatch(24, 28, (u, v) => plank(u, along(v))), m.wood, [0, 0, 0], hull);
  mesh(parent, 'Interior cockpit lining', surfacePatch(24, 28, (u, v) => plank(1 - u, along(v), true)), m.wood, [0, 0, 0], 0x8b6147);
  for (const x of [stern, bow]) {
    const sheer = hullStations.evaluate(x)[1];
    const transom = surfacePatch(20, 1, (u, v) => {
      const [, y, z] = plank(x === stern ? 1 - u : u, x);
      return [x, lerp(y, sheer, v), z];
    });
    mesh(parent, x === stern ? 'Closed timber transom' : 'Stem face', transom, m.wood, [0, 0, 0], hull);
  }

  for (const side of [-1, 1]) {
    function railPoint(t: number, inset = 0): XYZ {
      const [x, y, z] = plank(side > 0 ? 0 : 1, along(t));
      return [x, y, z * (1 - inset)];
    }
    const rim = surfacePatch(4, 28, (u, v) => railPoint(v, .24 * (side > 0 ? 1 - u : u)));
    mesh(parent, 'Varnished gunwale ledge', rim, m.wood, [0, 0, 0], 0x9d6944);
    tube(parent, 'Cream gunwale cap', Array.from({ length: 16 }, (_, i) => railPoint(i / 15)), .018, m.wood, cream);
    tube(parent, 'Painted sheer strake', Array.from({ length: 16 }, (_, i) => plank(side > 0 ? .062 : .938, along(i / 15))), .009, m.wood, 0xc49a6c);
  }
  for (const z of [-.13, 0, .13]) box(parent, 'Recessed cockpit floorboard', [1.20, .027, .121], [-.10, .095, z], m.wood, 0x9b6c4e, .011);
  for (const x of [-.636, .155]) box(parent, 'Varnished crosswise dinghy seat', [.208, .041, .550], [x, .224, 0], m.wood, 0xbc9160, .015);
  bar(parent, 'Transom tiller', [-1.037, .231, 0], [-.731, .332, 0], .019, m.wood, timber);

  const masthead: XYZ = [.147, 2.015, 0];
  bar(parent, 'Slender varnished mast', [.147, .121, 0], masthead, .025, m.wood, timber);
  bar(parent, 'Mainsail boom', [.154, .415, 0], [-.888, .438, .019], .015, m.wood, timber);
  bar(parent, 'Forestay', masthead, [.993, .358, 0], .0055, m.iron, 0x8c8679);
  for (const side of [-1, 1]) bar(parent, 'Mast shroud', [.147, 1.740, 0], [-.142, .262, side * .343], .005, m.iron, 0x8e887a);

  function sail(name: string, a: XYZ, b: XYZ, tip: XYZ, tint: number) {
    const billow = (u: number, v: number): XYZ => [
      lerp(lerp(a[0], b[0], u), tip[0], v), lerp(lerp(a[1], b[1], u), tip[1], v),
      lerp(lerp(a[2], b[2], u), tip[2], v) + .147 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * (1 - v),
    ];
    mesh(parent, name, surfacePatch(14, 20, billow), sailcloth, [0, 0, 0], tint);
    const seam = new T.Color(tint).multiplyScalar(.79);
    for (const v of [.28, .60]) {
      tube(parent, 'Sailcloth panel seam', Array.from({ length: 7 }, (_, i) => billow(i / 6, v)), .0035, sailcloth, seam);
    }
  }
  sail('Billowing mainsail', [.147, .422, .008], [-.864, .451, .023], [.147, 1.971, .008], 0xf2dfb7);
  sail('Triangular foresail', [.963, .418, .005], [.296, .534, .011], [.224, 1.864, .005], hull === 0xaa664a ? 0xeee1c4 : 0xbd6854);
}

export function lighthouse(parent: T.Group, m: Materials) {
  parent.scale.set(1.24, 1.54, 1.24);
  const red = 0xb75945, white = 0xddc6a3;
  cylinder(parent, 'Lighthouse circular stone platform', 1.58, 1.55, .29, [0, .10, 0], m.stone, 0xb8a28b, 28);
  for (let i = 0; i < 5; i++) {
    const r = 1.00 - i * .082;
    cylinder(parent, 'Alternating tapering lighthouse band', r, r - .081, .967, [0, .32 + (i + .5) * .957, 0], m.tile, i % 2 ? red : white, 28);
    cylinder(parent, 'Raised painted band seam', r + .009, r - .002, .059, [0, .324 + i * .957, 0], m.stone, i % 2 ? red : 0xc9ad8e, 28);
  }
  box(parent, 'Lighthouse door and jamb', [.61, 1.15, .24], [0, .82, .892], m.wood, 0x667b72, .067);
  for (const y of [2.38, 4.31]) box(parent, 'Dark light tower slit', [.238, .414, .155], [0, y, 1.00 - y * .085], m.glass, 0x657b84, .026);
  cylinder(parent, 'Corbelled lighthouse gallery', .69, .99, .275, [0, 5.29, 0], m.stone, 0xb77b64, 28);
  cylinder(parent, 'Outer tower gallery slab', 1.028, 1.028, .09, [0, 5.465, 0], m.stone, red, 28);
  cylinder(parent, 'Amber lighthouse lantern lens', .43, .43, .70, [0, 5.86, 0], m.glass, 0xe2ab58, 20);
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI * 2 / 14;
    const x = Math.sin(a), z = Math.cos(a);
    bar(parent, 'Exterior cast iron gallery guard', [x * .97, 5.49, z * .97], [x * .97, 5.94, z * .97], .026, m.iron, iron);
    if (i % 2 === 0) bar(parent, 'Lantern room mullion', [x * .465, 5.47, z * .465], [x * .465, 6.23, z * .465], .039, m.iron, iron);
  }
  mesh(parent, 'Continuous brass handrail', new T.TorusGeometry(.973, .027, 7, 32), m.iron, [0, 5.943, 0], iron).rotation.x = Math.PI / 2;
  cylinder(parent, 'Red lighthouse dome lip', .683, .637, .126, [0, 6.238, 0], m.tile, red, 24);
  cylinder(parent, 'Tapering red lighthouse cap', .654, .105, .42, [0, 6.489, 0], m.tile, red, 24);
  pebble(parent, 'Round lighthouse finial', [.093, .129, .093], [0, 6.778, 0], m.iron, 0xab6650);
}

export function windmill(parent: T.Group, m: Materials, motions: Motion[], at: XYZ) {
  const posts = [[-1.35, -.96], [1.35, -.96], [1.35, .96], [-1.35, .96]];
  for (let i = 0; i < posts.length; i++) {
    const [x, z] = posts[i], [nx, nz] = posts[(i + 1) % posts.length];
    box(parent, 'Square windmill anchor', [.47, .29, .48], [x, .14, z], m.stone, 0x9f8a72, .044);
    bar(parent, 'Tapered timber windmill tower leg', [x, .25, z], [x * .29, 7.15, z * .38], .117, m.wood, 0xa8754c);
    for (let row = 0; row < 4; row++) {
      const y = .31 + row * 1.69, top = y + 1.61;
      const spread = 1 - row * .176;
      bar(parent, 'Horizontal wind tower frame', [x * spread, y, z * spread], [nx * spread, y, nz * spread], .067, m.wood, timber);
      bar(parent, 'Diagonal wind tower cross brace', [x * spread, y, z * spread], [nx * (spread - .17), top, nz * (spread - .17)], .052, m.wood, 0x91654c);
      bar(parent, 'Opposing tower cross brace', [nx * spread, y, nz * spread], [x * (spread - .17), top, z * (spread - .17)], .048, m.wood, 0xb07c50);
    }
  }
  rail(fixture(parent, 'Wind tower top guardrail', [0, 6.17, .48]), m, 1.39, .52, timber);
  box(parent, 'Mill machinery nacelle', [1.04, .84, 1.33], [0, 7.19, 0], m.wood, 0x9f7959, .066);
  cylinder(parent, 'Nacelle roof cap', .76, .14, .33, [0, 7.77, 0], m.copper, 0x638171, 8);
  const fan = fixture(parent, 'Turning timber windmill sails', [0, 7.26, .83]);
  fan.rotation.z = .34;
  for (let i = 0; i < 4; i++) {
    const sail = fixture(fan, 'Tapered lattice sail', [0, 0, 0]);
    sail.rotation.z = i * Math.PI / 2;
    bar(sail, 'Long wooden sail spine', [0, -.19, -.021], [0, 2.48, -.021], .059, m.wood, timber);
    for (let j = 0; j < 9; j++) {
      const width = .45 + j * .057;
      box(sail, 'Individual timber sail slat', [width, .13, .066], [width * .42, .79 + j * .188, -.04], m.wood, j % 3 ? 0xaa7850 : 0xc09160, .017).rotation.y = -.13;
    }
    bar(sail, 'Lattice wing outer edge', [.40, .77, -.045], [.822, 2.36, -.094], .037, m.wood, timber);
  }
  cylinder(parent, 'Front mill axle hub', .205, .196, .20, [0, 7.26, .948], m.iron, 0x796b60, 14).rotation.x = Math.PI / 2;
  pebble(parent, 'Iron axle head', [.093, .092, .121], [0, 7.26, 1.055], m.iron, 0xa9694e);
  motions.push({ at: new T.Vector3(...at), update(time) { fan.rotation.z = time * .265 + .34; } });
  return fan;
}
