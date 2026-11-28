import * as T from 'three';
import { batch, box, ellipsoid, mesh, surfacePatch, type XYZ } from './geometry';
import { bar, fixture } from './neighbourhood-craft';
import { vehicleMark } from './vehicle-liveries';
import { brightMetal, chrome, numberPlate, roadWheel, rubber, tireBlack, vehicleGlass, vehicleLamp, vehiclePaint } from './vehicle-parts';

export type CarStyle = 'runabout' | 'towncar' | 'hatchback' | 'wagon' | 'delivery' | 'service';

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

const cabinProfiles: Record<CarStyle, { baseFront: number; front: number; rearSlope: number; width: number; height: number; radius: number }> = {
  runabout: { baseFront:.66,front:.272,rearSlope:.395,width:.541,height:1.197,radius:.158 },
  towncar:  { baseFront:.79,front:.451,rearSlope:.152,width:.613,height:1.493,radius:.103 },
  hatchback:{ baseFront:.80,front:.320,rearSlope:.337,width:.547,height:1.379,radius:.173 },
  wagon:    { baseFront:.63,front:.325,rearSlope:.179,width:.594,height:1.416,radius:.107 },
  delivery: { baseFront:.83,front:.503,rearSlope:.079,width:.621,height:1.587,radius:.102 },
  service:  { baseFront:.70,front:.382,rearSlope:.108,width:.608,height:1.442,radius:.108 },
};

function bodyProfile(rear: number, rearAxle: number, style: CarStyle): Profile {
  const long = rear < -1.8;
  const bluff = style === 'towncar' || long;
  const ovalNose = style === 'hatchback' || style === 'runabout';
  const stations: BodyStation[] = [
    [rear, .627, .414, .730, .807], [rear + .09, .741, .326, .801, .864],
    [rearAxle, .807, .286, .825, long ? .912 : .898],
    [-.63, .791, .282, .804, .903], [.27, .785, .282, .814, .922],
    [.66, .787, .289, .813, .927], [frontAxle, .812, .292, .781, .884],
    [1.28,.791,.310,bluff ? .778 : .740,bluff ? .834 : .801],
    [1.47,bluff ? .768 : .710,.348,bluff ? .737 : .670,bluff ? .781 : .732],
    [front,bluff ? .681 : .592,.422,bluff ? .712 : .608,bluff ? .753 : ovalNose ? .670 : .684],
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
    const cockpit = style === 'runabout' ? T.MathUtils.smoothstep(z,-1.03,-.87)*(1-T.MathUtils.smoothstep(z,.48,.64)) : 0;
    return [...half, [0,crown-.341*cockpit,z], ...half.slice().reverse().map(([x,y,pz]): XYZ => [-x,y,pz]), [0,bottom+.013,z]];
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
  function facePoint(face: number, u: number, v: number): XYZ {
    const [ax, ay, az] = cabinOutline(lower, face, u);
    const [bx, by, bz] = cabinOutline(upper, face, u);
    return [lerp(ax, bx, v), lerp(ay, by, v), lerp(az, bz, v)];
  }

  if (style === 'runabout') {
    const glass = cabinGlass.clone();
    glass.transparent = true;
    glass.opacity = .32;
    glass.depthWrite = false;
    glass.vertexColors = false;
    glass.color.setHex(0x536f78);
    mesh(parent,'Open-top runabout windshield',surfacePatch(16,8,(u,v) => facePoint(0,u,v)),glass);
    for (const u of [0,1]) bar(parent,'Dark windshield pillar',facePoint(0,u,0),facePoint(0,u,1),.023,rubber,fasciaBlack);
    for (let n=0;n<6;n++)
      bar(parent,'Windshield top frame',facePoint(0,n/6,1),facePoint(0,(n+1)/6,1),.017,rubber,fasciaBlack);
    box(parent,'Dark runabout cabin floor',[.710,.075,1.24],[0,.674,-.140],rubber,0x333035,.045);
    box(parent,'Runabout dashboard',[.921,.132,.291],[0,.884,.444],rubber,fasciaBlack,.037);
    const steering = fixture(parent,'Interior steering wheel',[-.259,.932,.268]);
    steering.userData.rimRadius = .121;
    fixture(parent, 'Driver seat mount', [-.258,.79,-.230]).userData.scale = .56;
    const steeringRing = new T.TorusGeometry(.121,.017,7,22).rotateX(-.21);
    mesh(steering,'Runabout steering rim',steeringRing,rubber,[0,0,0],tireBlack);
    box(steering,'Runabout steering hub',[.081,.059,.027],[0,0,0],rubber,fasciaBlack,.017);
    for (const side of [-1,1]) {
      const x = side*.258;
      box(parent,'Leather runabout cushion',[.329,.095,.387],[x,.736,-.230],rubber,0x402d25,.041);
      box(parent,'Runabout seat back',[.327,.279,.141],[x,.858,-.413],rubber,0x3e2d27,.045).rotation.x = -.12;
      ellipsoid(parent,'Padded runabout headrest',[.102,.083,.066],[x,1.077,-.455],rubber,0x3e2d27);
    }
    return;
  }

  const middle = (upper.front + upper.rear) / 2;
  const seatY = .707;
  fixture(parent, 'Driver seat mount', [-.28,seatY,.02]).userData.scale = (upper.y - seatY - .05) / .94;
  const steering = fixture(parent,'Interior steering wheel',[-.28,.986,lower.front-.29]);
  steering.rotation.x = -.22;
  steering.userData.rimRadius = .13;
  mesh(steering,'Steering wheel rim',new T.TorusGeometry(.13,.017,7,16),rubber,[0,0,0],tireBlack);
  box(steering,'Steering wheel hub',[.123,.036,.024],[0,0,0],rubber,tireBlack,.01);
  const roof = surfacePatch(64, 8, (u, v) => {
    const edge = u * 8, face = Math.min(7, Math.floor(edge));
    const [x, y, z] = cabinOutline(upper, face, edge - face);
    return [x * (1 - v), y + .098 * Math.sqrt(v * (2 - v)), lerp(z, middle, v)];
  });
  mesh(parent, 'Crowned pressed steel roof', roof, vehiclePaint, [0, 0, 0], color);

  for (let face = 0; face < 8; face++) {
    function panel(name: string, material: T.MeshStandardMaterial, tint: number, left: number, right: number, floor = 0, ceiling = 1) {
      const geometry = surfacePatch(8, 1, (u, v) => facePoint(face, lerp(left, right, u), lerp(floor, ceiling, v)));
      mesh(parent, name, geometry, material, [0, 0, 0], tint);
    }
    if (face % 2 || face === 4 && (style === 'delivery' || style === 'service')) {
      panel('Painted cabin pillar or back panel', vehiclePaint, color, 0, 1);
      continue;
    }

    const side = face === 2 || face === 6;
    const windows = side ? [[.026, .475], [.527, .974]] : [[.021, .979]];
    let end = 0;
    for (const [left, right] of windows) {
      const covered = (style === 'delivery' || style === 'service') && (face === 2 && left > .5 || face === 6 && right < .5);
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

  if (style === 'delivery' || style === 'service') {
    const material = vehicleMark(style === 'delivery' ? 'parcel' : 'tools');
    for (const side of [-1, 1]) {
      const face = side > 0 ? 2 : 6;
      const stamp = surfacePatch(14, 6, (u, v) => {
        const [x, y, z] = facePoint(face, (side > 0 ? .53 : .02) + u * .45, .18 + v * .63);
        return [x + side * .005, y, z];
      });
      mesh(parent, 'Cargo panel badge', stamp, material);
    }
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
  const lensWide = style === 'hatchback' ? .152 : style === 'runabout' ? .159 : .142;
  const noseHeight = style === 'runabout' ? .690 : style === 'hatchback' ? .687 : .744;
  const tailHeight = style === 'delivery' || style === 'towncar' ? .741 : .692;
  for (const side of [-1, 1]) {
    const lamp = fixture(parent,'Headlamp assembly',[side*.525,noseHeight,round ? 1.493 : 1.540],side*(round ? .42 : .25));
    lamp.rotation.x = round ? -.51 : -.12;
    const rise = round ? .061 : .073;
    if (round) {
      ellipsoid(lamp,'Swept chromed headlamp bezel',[lensWide,rise,.029],[0,0,0],brightMetal,0xa9b4b7);
      ellipsoid(lamp,'Silver reflector behind clear lens',[lensWide*.88,rise*.77,.024],[0,.003,.016],vehicleGlass,0xcddce0);
    } else {
      box(lamp,'Rectangular headlight gasket',[lensWide*2,rise*2,.053],[0,0,0],rubber,fasciaBlack,.036);
      box(lamp,'Glass rectangular headlight lens',[lensWide*1.83,rise*1.68,.035],[0,0,.028],vehicleGlass,0xd1d9dc,.028);
    }
    for (const cell of [-1,1]) ellipsoid(lamp,'Moulded lens reflector cell',[.042,.032,.010],[cell*.047,.003,.042],
      brightMetal,cell === side ? 0xbcb59c : 0x89989e);
    vehicleLamp(lamp,'Headlamp',0,0,.052,.172,.051,0xd9e7e9,true);
    const indicator = side < 0 ? 'Left indicator' : 'Right indicator';
    vehicleLamp(lamp,indicator,side*.088,-.034,.047,.047,.023,0xe9a341,true);

    const tail = fixture(parent,'Rear combination lamp',[side*.574,tailHeight,rear+.011],Math.PI-side*.23);
    box(tail, 'Dark tail lamp gasket', [.176, .208, .063], [0, 0, 0], rubber, fasciaBlack, .035);
    box(tail, 'Red tail and brake light', [.153, .129, .065], [0, .034, .021], vehicleGlass, 0xaa2429, .025);
    box(tail, 'Amber turn reflector', [.078, .053, .066], [side*.037, -.057, .019], vehicleGlass, 0xde9a3a, .019);
    box(tail, 'Clear reverse reflector', [.071, .053, .066], [-side*.036, -.057, .020], vehicleGlass, 0xc9cbbe, .019);
    vehicleLamp(tail,'Tail lamp',0,.025,.059,.105,.054,0xaa2429,true);
    vehicleLamp(tail,'Brake lamp',0,.060,.061,.115,.037,0xaa2429,true);
    vehicleLamp(tail,'Reverse lamp',-side*.036,-.056,.058,.053,.025,0xfff0d2,true);
    vehicleLamp(tail,indicator,side*.037,-.056,.058,.056,.025,0xe9a341,true);
  }
  for (const z of [rear, front]) {
    const sign = Math.sign(z);
    const bumper = fixture(parent, sign > 0 ? 'Front bumper mount' : 'Rear bumper mount', [0,.426,z-sign*.054]);
    box(bumper, 'Wraparound color-matched bumper', [1.22, .124, .155], [0, 0, 0], vehiclePaint, color, .052);
    box(bumper, 'Inset black bumper rubbing strip', [1.13, .042, .065], [0, .020, sign * .061], rubber, fasciaBlack, .019);
    for (const side of [-1, 1]) box(bumper, 'Bumper position marker', [.102, .038, .023], [side * .491, .017, sign * .092], vehicleGlass, sign > 0 ? 0xe6a145 : 0x94292e, .012);
  }
  const grilleWidth = style === 'runabout' ? .420 : style === 'hatchback' ? .535 : style === 'towncar' ? .489 : .655;
  const grilleY = round ? .584 : .625;
  box(parent,'Polished grille surround',[grilleWidth,.130,.046],[0,grilleY,front+.003],brightMetal,chrome,.026);
  box(parent,'Recessed radiator opening',[grilleWidth*.93,.098,.030],[0,grilleY,front+.024],rubber,0x25282c,.023);
  for (let i=0;i<3;i++)
    box(parent,'Grille horizontal slat',[grilleWidth*.87,.010,.016],[0,grilleY+(i-1)*.028,front+.045],brightMetal,0x9da5a6,.004);
  ellipsoid(parent, 'Small bonnet emblem', [.038, .024, .009], [0, .648, front + .005], brightMetal, chrome);
  box(parent, 'Tailgate release handle', [.172, .037, .031], [0, .686, rear - .016], brightMetal, chrome, .011);
  numberPlate(parent, plate, [0, .443, front + .045]);
  numberPlate(parent, plate, [0, .569, rear - .018], true);
}

export function carDimensions(style: CarStyle) {
  const long = style === 'wagon' || style === 'delivery' || style === 'service';
  return { rear: long ? -1.91 : style === 'runabout' ? -1.53 : -1.60, rearAxle: long ? -1.17 : -.949, front, frontAxle, tireRadius };
}

export function car(parent: T.Group, color: number, style: CarStyle, plate: string) {
  const { rear, rearAxle } = carDimensions(style);
  const long = rear < -1.8;
  const body = fixture(parent, 'Sprung body', [0, 0, 0]);
  const profile = cabinProfiles[style];
  const lower: CabinSection = { y:.853,width:.672,front:profile.baseFront,rear:rear+(long ? .16 : .175),corner:.125 };
  const upper: CabinSection = { y:profile.height,width:profile.width,front:profile.front,rear:lower.rear+profile.rearSlope,corner:profile.radius };
  const section = bodyProfile(rear,rearAxle,style);
  skin(body, section, rear, color);
  cabin(body, lower, upper, color, style);
  if (style === 'service') {
    box(body,'Service roof pod',[.65,.158,.67],[0,upper.y+.11,-.16],vehiclePaint,color,.072);
    box(body,'Inset service pod marker',[.207,.026,.072],[0,upper.y+.14,.142],vehicleGlass,0xd5ac6d,.012);
  }
  if (style === 'wagon') for (const side of [-1,1])
    bar(body,'Low black roof rail',[side*upper.width*.86,upper.y+.070,upper.front-.17],
      [side*upper.width*.86,upper.y+.070,upper.rear+.18],.018,rubber,fasciaBlack);
  box(body, 'Dark steel undertray', [1.06, .142, front - rear - .31], [0, .296, (front + rear) / 2], rubber, fasciaBlack, .051);
  for (const side of [-1, 1]) {
    sideFittings(body, section, side, color, long);
    for (const z of [rearAxle, frontAxle]) {
      const steering = fixture(parent, z === frontAxle ? 'Steering knuckle' : 'Rear axle hub', [side * .662, tireRadius, z]);
      const wheel = fixture(steering, 'Spinning wheel', [0, 0, 0]);
      roadWheel(wheel, [0, 0, 0], tireRadius, .194, [side], long ? 6 : 5);
    }
  }
  endFittings(body, rear, color, plate, style);
  parent.traverse(node => { if (node instanceof T.Group) batch(node, true); });
  parent.traverse(node => { if (node instanceof T.Mesh) node.castShadow = false; });
}
