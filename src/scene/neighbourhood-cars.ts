import * as T from 'three';
import { box, ellipsoid, mesh, surfacePatch, type XYZ } from './geometry';
import { bar, fixture } from './neighbourhood-craft';
import { brightMetal, chrome, numberPlate, roadWheel, rubber, tireBlack, vehicleGlass, vehiclePaint } from './vehicle-parts';

export type CarStyle = 'runabout' | 'hatchback' | 'wagon' | 'delivery';

type BodyStation = [z: number, halfWidth: number, sill: number, shoulder: number, crown: number];
type CabinSection = { y: number; width: number; front: number; rear: number; corner: number };
type Profile = (z: number) => XYZ[];

const front = 1.57;
const tireRadius = .296;
const wheelOpening = .337;
const frontAxle = .96;
const fasciaBlack = 0x303439;
const { lerp } = T.MathUtils;
const cabinGlass = vehicleGlass.clone();
cabinGlass.name = 'tinted automotive glass';
cabinGlass.clearcoat = .16;
cabinGlass.roughness = .43;
cabinGlass.specularIntensity = .34;

function bodyProfile(rear: number, rearAxle: number, long: boolean): Profile {
  const stations: BodyStation[] = [
    [rear, .627, .414, .730, .807], [rear + .09, .741, .326, .801, .864],
    [rearAxle, .807, .286, .825, long ? .912 : .898],
    [-.63, .791, .282, .804, .903], [.27, .785, .282, .814, .922],
    [.66, .787, .289, .813, .927], [frontAxle, .812, .292, .781, .884],
    [1.28, .791, .310, .740, .801], [1.47, .732, .348, .670, .732],
    [front, .616, .422, .626, .684],
  ];
  const curve = new T.CubicInterpolant(
    Float32Array.from(stations, station => station[0]),
    Float32Array.from(stations.flatMap(([, ...values]) => values)), 4,
  );
  return z => {
    const [width, sill, shoulder, crown] = curve.evaluate(z);
    const axleDistance = Math.min(Math.abs(z - rearAxle), Math.abs(z - frontAxle));
    const arch = Math.sqrt(Math.max(0, wheelOpening ** 2 - axleDistance ** 2));
    const bottom = Math.max(sill, tireRadius + arch - .010);
    const half: XYZ[] = [
      [width * (.914 + .035 * arch / wheelOpening), bottom, z],
      [width * .969, lerp(bottom, shoulder, .20), z],
      [width, lerp(bottom, shoulder, .61), z],
      [width * .977, shoulder, z],
      [width * .855, lerp(shoulder, crown, .71), z],
      [width * .52, crown - .010, z],
    ];
    return [...half, [0, crown, z], ...half.slice().reverse().map(([x, y, z]): XYZ => [-x, y, z]), [0, bottom + .013, z]];
  };
}

function skin(parent: T.Group, section: Profile, rear: number, color: number) {
  const rings = Array.from({ length: 129 }, (_, i) => section(lerp(rear, front, i / 128)));
  const sides = rings[0].length;
  const shell = surfacePatch(sides, rings.length - 1, (u, v) =>
    rings[Math.round(v * (rings.length - 1))][Math.round(u * sides) % sides]);
  const shellNormals = shell.getAttribute('normal');
  mesh(parent, 'Formed body shell with open wheel arches', shell, vehiclePaint, [0, 0, 0], color);

  for (const z of [rear, front]) {
    const leading = z === front;
    const outward = leading ? 1 : -1;
    const ring = section(z), faceY = (ring[0][1] + ring[6][1]) / 2;
    const cap = surfacePatch(sides, 4, (u, v) => {
      const [x, y] = ring[Math.round((leading ? u : 1 - u) * sides) % sides];
      return [x * (1 - v), lerp(y, faceY, v), z + outward * .014 * Math.sin(v * Math.PI / 2)];
    });
    const capNormals = cap.getAttribute('normal');
    const row = leading ? (rings.length - 1) * (sides + 1) : 0;
    const normal = new T.Vector3(), flat = new T.Vector3(0, 0, outward);
    for (let i = 0; i <= sides; i++) {
      const edge = row + (leading ? i : sides - i);
      normal.fromBufferAttribute(shellNormals, edge).lerp(flat, .40).normalize();
      shellNormals.setXYZ(edge, normal.x, normal.y, normal.z);
      capNormals.setXYZ(i, normal.x, normal.y, normal.z);
    }
    mesh(parent, 'Pressed end panel', cap, vehiclePaint, [0, 0, 0], color);
  }
}

// Eight joined panels: windscreen, windows and rear glass with rounded corner pillars.
function cabinOutline(section: CabinSection, face: number, u: number): XYZ {
  const { y, width: w, front: f, rear: r, corner: c } = section;
  const corners: [number, number][] = [
    [-w + c, f], [w - c, f], [w, f - c], [w, r + c],
    [w - c, r], [-w + c, r], [-w, r + c], [-w, f - c],
  ];
  const [ax, az] = corners[face], [bx, bz] = corners[(face + 1) % 8];
  if (face % 2) {
    const [x, z] = [[w, f], [w, r], [-w, r], [-w, f]][(face - 1) / 2];
    const a = 1 - u;
    return [a * a * ax + 2 * a * u * x + u * u * bx, y, a * a * az + 2 * a * u * z + u * u * bz];
  }
  const bow = 4 * u * (1 - u);
  return [lerp(ax, bx, u) + (face === 2 ? .024 : face === 6 ? -.024 : 0) * bow,
    y, lerp(az, bz, u) + (face === 0 ? .038 : face === 4 ? -.024 : 0) * bow];
}

function cabin(parent: T.Group, lower: CabinSection, upper: CabinSection, color: number, style: CarStyle) {
  const middle = (upper.front + upper.rear) / 2;
  const roof = surfacePatch(64, 8, (u, v) => {
    const edge = u * 8, face = Math.min(7, Math.floor(edge));
    const [x, y, z] = cabinOutline(upper, face, edge - face);
    return [x * (1 - v), y + .098 * Math.sqrt(v * (2 - v)), lerp(z, middle, v)];
  });
  mesh(parent, 'Crowned pressed steel roof', roof, vehiclePaint, [0, 0, 0], color);

  function facePoint(face: number, u: number, v: number): XYZ {
    const [ax, ay, az] = cabinOutline(lower, face, u);
    const [bx, by, bz] = cabinOutline(upper, face, u);
    return [lerp(ax, bx, v), lerp(ay, by, v), lerp(az, bz, v)];
  }

  for (let face = 0; face < 8; face++) {
    function panel(name: string, material: T.MeshStandardMaterial, tint: number, left: number, right: number, floor = 0, ceiling = 1) {
      const geometry = surfacePatch(8, 1, (u, v) => facePoint(face, lerp(left, right, u), lerp(floor, ceiling, v)));
      mesh(parent, name, geometry, material, [0, 0, 0], tint);
    }
    if (face % 2 || (face === 4 && style === 'delivery')) {
      panel('Painted cabin pillar or back panel', vehiclePaint, color, 0, 1);
      continue;
    }

    const side = face === 2 || face === 6;
    const windows = side ? [[.026, .475], [.527, .974]] : [[.021, .979]];
    let end = 0;
    for (const [left, right] of windows) {
      const covered = style === 'delivery' && (face === 2 && left > .5 || face === 6 && right < .5);
      const gasket = covered ? vehiclePaint : rubber;
      const border = covered ? color : fasciaBlack;
      const glass = covered ? vehiclePaint : cabinGlass;
      const shade = covered ? color : face === 0 ? 0x405660 : face === 4 ? 0x495d68 : 0x2d414a;
      const label = face === 0 ? 'Curved windshield' : face === 4 ? 'Rear hatch glass' : covered ? 'Pressed cargo panel' : 'Side window';
      panel('Painted window pillar', vehiclePaint, color, end, left);
      panel('Painted window sill', vehiclePaint, color, left, right, 0, .10);
      panel('Roof gutter and window header', vehiclePaint, color, left, right, .93, 1);
      panel('Window rubber seal', gasket, border, left, right, .10, .124);
      panel('Window rubber seal', gasket, border, left, right, .905, .93);
      panel('Window rubber seal', gasket, border, left, left + .014, .124, .905);
      panel('Window rubber seal', gasket, border, right - .014, right, .124, .905);
      panel(label, glass, shade, left + .014, right - .014, .124, .905);
      end = right;
    }
    panel('Painted window pillar', vehiclePaint, color, end, 1);
  }

  for (const u of [.22, .58]) {
    const wiper = (t: number, height: number): XYZ => {
      const [x, y, z] = facePoint(0, u + t, height);
      return [x, y, z + .013];
    };
    bar(parent, 'Windshield wiper arm', wiper(-.045, .135), wiper(.113, .27), .009, rubber, tireBlack);
    bar(parent, 'Windshield wiper blade', wiper(.035, .23), wiper(.254, .285), .011, rubber, tireBlack);
  }
}

function sideFittings(parent: T.Group, section: Profile, side: number, color: number, long: boolean) {
  function onBody(z: number, y: number): XYZ {
    const ring = section(z);
    for (let i = 1; i <= 6; i++) {
      const [x, top] = ring[i];
      const [previous, bottom] = ring[i - 1];
      if (y <= top) return [side * (lerp(previous, x, T.MathUtils.clamp((y - bottom) / (top - bottom), 0, 1)) + .005), y, z];
    }
    return [0, ring[6][1], z];
  }
  const seam = new T.Color(color).multiplyScalar(.42);
  function shutLine(points: [z: number, y: number][]) {
    const path = new T.SplineCurve(points.map(([z, y]) => new T.Vector2(z, y)));
    const strip = surfacePatch(1, 48, (u, v) => {
      const { x: z, y } = path.getPoint(v);
      const tangent = path.getTangent(v);
      const offset = (u - .5) * side * .011;
      return onBody(z - tangent.y * offset, y + tangent.x * offset);
    });
    const line = mesh(parent, 'Stamped door shut line', strip, rubber, [0, 0, 0], seam);
    line.castShadow = false;
  }
  const rearEdge = long ? -.94 : -.84;
  const divider = long ? -.39 : -.25;
  shutLine([[rearEdge, .853], [rearEdge + .022, .721], [rearEdge + .177, .579], [rearEdge + .241, .442],
    [rearEdge + .303, .417], [.381, .418], [.486, .449], [.536, .605], [.535, .856]]);
  shutLine([[divider, .865], [divider + .014, .710], [divider + .029, .553], [divider + .047, .418]]);
  for (const z of [rearEdge + .135, divider + .134]) {
    const handle = onBody(z, .754);
    box(parent, 'Recessed door handle surround', [.024, .037, .113], handle, rubber, fasciaBlack, .011);
    box(parent, 'Door pull', [.028, .019, .092], [handle[0] + side * .012, handle[1] + .005, handle[2]], brightMetal, chrome, .008);
  }
  bar(parent, 'Mirror pedestal', [side * .662, .980, .508], [side * .819, .967, .495], .025, rubber, fasciaBlack);
  ellipsoid(parent, 'Enamel mirror housing', [.109, .060, .068], [side * .847, .972, .491], vehiclePaint, color).rotation.y = side * .22;
  ellipsoid(parent, 'Side mirror reflective face', [.083, .044, .012], [side * .856, .974, .438], brightMetal, 0x9eacb4).rotation.y = side * .22;
}

function endFittings(parent: T.Group, rear: number, color: number, plate: string, style: CarStyle) {
  const round = style === 'runabout' || style === 'hatchback';
  for (const side of [-1, 1]) {
    const lamp = fixture(parent, 'Headlamp assembly', [side * .52, .680, 1.479], side * .36);
    lamp.rotation.x = -.45;
    ellipsoid(lamp, 'Chromed headlamp bezel', [round ? .133 : .148, .099, .051], [0, 0, 0], brightMetal, chrome);
    ellipsoid(lamp, 'Silver reflector behind clear lens', [round ? .112 : .127, .083, .032], [0, 0, .038], vehicleGlass, 0xd9e7e9);

    const tail = fixture(parent, 'Rear combination lamp', [side * .571, .687, rear + .017], Math.PI - side * .23);
    box(tail, 'Dark tail lamp gasket', [.176, .208, .063], [0, 0, 0], rubber, fasciaBlack, .035);
    box(tail, 'Red tail and brake light', [.153, .129, .065], [0, .034, .021], vehicleGlass, 0xaa2429, .025);
    box(tail, 'Amber turn and reverse light', [.152, .053, .066], [0, -.057, .019], vehicleGlass, 0xeb9a33, .019);
  }
  for (const z of [rear, front]) {
    const sign = Math.sign(z);
    box(parent, 'Wraparound color-matched bumper', [1.22, .124, .155], [0, .426, z - sign * .054], vehiclePaint, color, .052);
    box(parent, 'Inset black bumper rubbing strip', [1.13, .042, .065], [0, .446, z + sign * .007], rubber, fasciaBlack, .019);
    for (const side of [-1, 1]) box(parent, 'Bumper position marker', [.102, .038, .023], [side * .491, .443, z + sign * .038], vehicleGlass, sign > 0 ? 0xe6a145 : 0x94292e, .012);
  }
  box(parent, 'Polished grille surround', [round ? .522 : .598, .130, .061], [0, .584, front + .003], brightMetal, chrome, .032);
  box(parent, 'Recessed radiator opening', [round ? .481 : .553, .098, .035], [0, .582, front + .027], rubber, 0x25282c, .023);
  for (let i = 0; i < 3; i++) box(parent, 'Grille horizontal slat', [.449, .010, .016], [0, .554 + i * .029, front + .047], brightMetal, 0x9da5a6, .004);
  ellipsoid(parent, 'Small bonnet emblem', [.038, .024, .009], [0, .648, front + .005], brightMetal, chrome);
  box(parent, 'Tailgate release handle', [.172, .037, .031], [0, .686, rear - .016], brightMetal, chrome, .011);
  numberPlate(parent, plate, [0, .443, front + .045]);
  numberPlate(parent, plate, [0, .569, rear - .018], true);
}

export function car(parent: T.Group, color: number, style: CarStyle, plate: string) {
  const long = style === 'wagon' || style === 'delivery';
  const round = style === 'runabout';
  const rear = long ? -1.91 : round ? -1.53 : -1.60;
  const rearAxle = long ? -1.17 : -.949;
  const lower: CabinSection = { y: .853, width: .672, front: round ? .70 : .67, rear: rear + (long ? .16 : .175), corner: .125 };
  const upper: CabinSection = { y: long ? 1.407 : round ? 1.369 : 1.393, width: round ? .555 : .578, front: round ? .229 : .300, rear: lower.rear + (round ? .365 : long ? .149 : .258), corner: .147 };
  const section = bodyProfile(rear, rearAxle, long);
  skin(parent, section, rear, color);
  cabin(parent, lower, upper, color, style);
  box(parent, 'Dark steel undertray', [1.06, .142, front - rear - .31], [0, .296, (front + rear) / 2], rubber, fasciaBlack, .051);
  for (const side of [-1, 1]) {
    sideFittings(parent, section, side, color, long);
    for (const z of [rearAxle, frontAxle]) {
      roadWheel(parent, [side * .662, tireRadius, z], tireRadius, .194, [side], long ? 6 : 5);
    }
  }
  endFittings(parent, rear, color, plate, style);
}
