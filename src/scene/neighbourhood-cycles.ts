import * as T from 'three';
import { batch, box, cylinder, ellipsoid, mesh, surfacePatch, type XYZ } from './geometry';
import type { Materials } from './materials';
import { bar, fixture, tube } from './neighbourhood-craft';
import { axleDisc, brightMetal, chrome, numberPlate, roadWheel, rubber, tireBlack, vehicleGlass, vehicleLamp, vehiclePaint } from './vehicle-parts';

function mudguard(parent: T.Group, name: string, y: number, z: number, radius: number, width: number, start: number, end: number, tint: number) {
  const shell = surfacePatch(8, 20, (u, v) => {
    const edge = 2 * u - 1;
    const a = T.MathUtils.lerp(start, end, v);
    const arch = radius - edge ** 2 * width * .16;
    return [edge * width * (.79 + .21 * Math.sin(Math.PI * v)) / 2, y + Math.cos(a) * arch, z - Math.sin(a) * arch];
  });
  mesh(parent, name, shell, vehiclePaint, [0, 0, 0], tint);
}

const bikeRadius = .342;

function cycleWheel(parent: T.Group, y: number, z: number) {
  const tire = new T.TorusGeometry(bikeRadius - .022, .022, 9, 36);
  mesh(parent, 'Pneumatic bicycle tire', tire, rubber, [0, y, z], tireBlack).rotation.y = Math.PI / 2;
  const rim = new T.TorusGeometry(bikeRadius - .034, .012, 7, 36);
  mesh(parent, 'Polished bicycle wheel rim', rim, brightMetal, [0, y, z], chrome).rotation.y = Math.PI / 2;
  axleDisc(parent, 'Bicycle wheel hub', [0, y, z], .043, .086, chrome);
  for (let i = 0; i < 20; i++) {
    const angle = i * Math.PI / 10, side = i % 2 ? -1 : 1;
    const flange = angle + side * .67;
    bar(parent, 'Tangential bicycle spoke', [side * .037, y + Math.cos(flange) * .032, z + Math.sin(flange) * .032],
      [0, y + Math.cos(angle) * .303, z + Math.sin(angle) * .303], .0037, brightMetal, 0xa7afb2);
  }
}

function basket(parent: T.Group, m: Materials) {
  const baseY = 1.006, topY = 1.237, z = .656;
  box(parent, 'Wicker basket floor', [.319, .041, .246], [0, baseY, z], m.wood, 0xb18b54, .022);
  function corner(x: number, d: number, t: number): XYZ {
    return [x * T.MathUtils.lerp(.152, .205, t), T.MathUtils.lerp(baseY, topY, t), z + d * T.MathUtils.lerp(.118, .156, t)];
  }
  for (let row = 0; row <= 7; row++) {
    const t = row / 7;
    const radius = row === 7 ? .015 : .009;
    for (const side of [-1, 1]) {
      bar(parent, 'Horizontal wicker strand', corner(-1, side, t), corner(1, side, t), radius, m.wood, 0xb98c52);
      bar(parent, 'Horizontal wicker strand', corner(side, -1, t), corner(side, 1, t), radius, m.wood, 0xb98c52);
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const a = i / 4 - 1;
      bar(parent, 'Wicker basket upright', corner(a, side, 0), corner(a, side, 1), .009, m.wood, 0xa87949);
      bar(parent, 'Wicker basket upright', corner(side, a, 0), corner(side, a, 1), .009, m.wood, 0xa87949);
    }
  }
  for (const side of [-1, 1]) bar(parent, 'Basket support', [side * .108, baseY - .025, .697], [side * .037, .797, .402], .011, brightMetal, chrome);
}

export function bicycle(parent: T.Group, m: Materials, tint: number, hasBasket: boolean) {
  const rear: XYZ = [0, bikeRadius, -.567], front: XYZ = [0, bikeRadius, .590];
  const crank: XYZ = [0, .327, -.108], seat: XYZ = [0, .860, -.300];
  const headBottom: XYZ = [0, .757, .427], headTop: XYZ = [0, .944, .365];
  for (const [, y, z] of [rear, front]) cycleWheel(parent, y, z);
  bar(parent, 'Bicycle seat tube', crank, seat, .026, vehiclePaint, tint);
  bar(parent, 'Bicycle down tube', crank, headBottom, .035, vehiclePaint, tint);
  bar(parent, 'Bicycle top tube', seat, headTop, .025, vehiclePaint, tint);
  bar(parent, 'Bicycle head tube', headBottom, headTop, .036, vehiclePaint, tint);
  for (const side of [-1, 1]) {
    const axle: XYZ = [side * .050, rear[1], rear[2]];
    bar(parent, 'Rear seat stay', [side * .022, seat[1] - .060, seat[2] + .020], axle, .013, vehiclePaint, tint);
    bar(parent, 'Rear chain stay', [side * .068, crank[1], crank[2]], axle, .017, vehiclePaint, tint);
    tube(parent, 'Raked front fork blade', [[side * .053, .736, .442], [side * .056, .501, .519], [side * .050, front[1], front[2]]], .016, vehiclePaint, tint);
    bar(parent, 'Rear mudguard stay', axle, [side * .028, .403, -.917], .006, brightMetal, chrome);
  }
  bar(parent, 'Fork crown', [-.063, .738, .442], [.063, .738, .442], .026, brightMetal, chrome);
  bar(parent, 'Front mudguard mounting tab', [0, .736, .457], [0, .683, .471], .011, brightMetal, chrome);
  mudguard(parent, 'Front bicycle mudguard', front[1], front[2], .362, .065, -.91, 1.37, tint);
  mudguard(parent, 'Rear bicycle mudguard', rear[1], rear[2], .359, .065, -1.17, 1.57, tint);

  bar(parent, 'Saddle post', seat, [0, 1.001, -.350], .020, brightMetal, chrome);
  ellipsoid(parent, 'Leather bicycle saddle', [.112, .039, .146], [0, 1.028, -.355], rubber, 0x584034);
  bar(parent, 'Handlebar stem', headTop, [0, 1.114, .359], .023, brightMetal, chrome);
  tube(parent, 'Swept bicycle handlebar', [[-.264, 1.114, .294], [-.138, 1.167, .386], [0, 1.114, .359], [.138, 1.167, .386], [.264, 1.114, .294]], .017, brightMetal, chrome);
  for (const side of [-1, 1]) {
    bar(parent, 'Bicycle handlebar grip', [side * .178, 1.158, .366], [side * .268, 1.112, .291], .025, rubber, 0x473d36);
    bar(parent, 'Brake lever', [side * .140, 1.163, .383], [side * .228, 1.147, .426], .010, brightMetal, chrome);
  }
  tube(parent, 'Front brake cable', [[.146, 1.155, .391], [.074, 1.050, .536], [0, .893, .532], [0, .750, .450]], .0055, rubber, tireBlack);
  axleDisc(parent, 'Steel chainring', [.087, crank[1], crank[2]], .096, .012, chrome);
  axleDisc(parent, 'Rear sprocket', [.085, rear[1], rear[2]], .044, .015, 0x707476);
  tube(parent, 'Drive chain', [[.098, .416, -.113], [.098, .388, -.567], [.098, .343, -.611], [.098, .298, -.573],
    [.098, .235, -.107], [.098, .326, -.012], [.098, .416, -.113]], .0085, rubber, 0x383536);
  for (const side of [-1, 1]) {
    const pedal: XYZ = [side * .141, crank[1] + side * .069, crank[2] + side * .105];
    bar(parent, 'Bicycle crank arm', [side * .096, crank[1], crank[2]], [side * .106, pedal[1], pedal[2]], .017, brightMetal, chrome);
    box(parent, 'Rubber platform pedal', [.091, .024, .076], pedal, rubber, tireBlack, .009);
  }
  ellipsoid(parent, 'Rear bicycle reflector', [.030, .028, .017], [0, .449, -.920], vehicleGlass, 0xbc2927);
  if (hasBasket) basket(parent, m);
}

export const scooterDimensions = { tireRadius: .229, rearAxle: -.574, frontAxle: .656, rear: -.91, front: .91 };

export function scooter(root: T.Group, plate: string) {
  const parent = fixture(root, 'Scooter body', [0, 0, 0]);
  const steering = fixture(parent, 'Scooter steering', [0, 0, .44]);
  const fork = fixture(steering, 'Front fork assembly', [0, 0, -.44]);
  const blue = 0x278fcb, darkBlue = 0x236fa5;
  const { tireRadius: wheelY, rearAxle: rear, frontAxle: front } = scooterDimensions;
  const wheels = [fixture(parent, 'Rear scooter wheel', [0, wheelY, rear]), fixture(fork, 'Front scooter wheel', [0, wheelY, front])];
  for (const wheel of wheels) roadWheel(wheel, [0, 0, 0], wheelY, .138, [-1, 1], 5);
  ellipsoid(parent, 'Pressed central rear frame', [.239, .266, .480], [0, .500, -.410], vehiclePaint, darkBlue);
  for (const side of [-1, 1]) {
    ellipsoid(parent, 'Rounded removable side cowl', [.146, .204, .367], [side * .143, .488, -.465], vehiclePaint, blue);
    for (let i = 0; i < 3; i++) {
      box(parent, 'Side cowl cooling louver', [.014, .016, .153 - i * .016], [side * (.317 - i * .004), .512 + i * .035, -.400], rubber, 0x24516b, .006);
    }
    tube(parent, 'Floorboard edge trim', [[side * .142, .300, -.329], [side * .231, .313, -.132], [side * .233, .319, .172], [side * .207, .339, .345]], .013, brightMetal, chrome);
    bar(fork, 'Trailing front suspension link', [side * .086, .415, .518], [side * .083, wheelY, front], .023, brightMetal, 0x8b969b);
  }
  box(parent, 'Step-through scooter floorboard', [.476, .087, .758], [0, .312, .027], vehiclePaint, blue, .061);
  for (const x of [-.145, -.087, .087, .145]) box(parent, 'Raised rubber floor runner', [.019, .013, .491], [x, .362, .030], rubber, tireBlack, .005);

  function shield(u: number, v: number): XYZ {
    const edge = 2 * u - 1;
    const width = .205 + .140 * Math.sin(Math.PI * v) - .083 * v ** 5;
    return [edge * width, .323 + v * (.760 - .053 * edge ** 2),
      .446 - .121 * v + .080 * Math.sin(Math.PI * v) - .122 * edge ** 2 + .024 * v ** 4];
  }
  mesh(parent, 'Curved stamped leg shield', surfacePatch(14, 15, shield), vehiclePaint, [0, 0, 0], blue);
  mesh(parent, 'Painted back of leg shield', surfacePatch(14, 15, (u, v) => {
    const [x, y, z] = shield(1 - u, v);
    return [x, y, z - .019];
  }), vehiclePaint, [0, 0, 0], darkBlue);
  for (const side of [0, 1]) {
    tube(parent, 'Bright leg-shield edge bead', Array.from({ length: 10 }, (_, i) => shield(side, i / 9)), .013, brightMetal, chrome);
  }
  bar(fork, 'Front wheel steering fork', [0, .416, .521], [0, 1.186, .365], .041, vehiclePaint, darkBlue);
  mudguard(fork, 'Pressed front scooter fender', wheelY, front, .283, .263, -1.26, 1.38, blue);
  ellipsoid(parent, 'Central horn cover molding', [.086, .186, .043], [0, .830, .449], vehiclePaint, blue).rotation.x = -.19;
  box(parent, 'Chrome front horn grille', [.091, .140, .025], [0, .805, .490], brightMetal, chrome, .031).rotation.x = -.19;
  for (let i = 0; i < 3; i++) box(parent, 'Recessed horn slot', [.047, .010, .012], [0, .776 + i * .026, .508 - i * .005], rubber, tireBlack, .004);

  ellipsoid(parent, 'Saddle base lip', [.216, .052, .363], [0, .779, -.428], rubber, tireBlack);
  ellipsoid(parent, 'Contoured black scooter saddle', [.214, .070, .357], [0, .817, -.432], rubber, 0x28272a);
  fixture(parent, 'Rider saddle', [0,.86,-.38]);
  box(parent,'Luggage box support',[.37,.071,.27],[0,.786,-.74],rubber,tireBlack,.027);
  box(parent,'Rounded rear luggage box',[.349,.182,.288],[0,.900,-.75],rubber,0x343435,.063);
  ellipsoid(parent, 'Rear lamp casting', [.088, .068, .048], [0, .625, -.855], brightMetal, chrome);
  ellipsoid(parent, 'Red scooter tail light', [.071, .049, .031], [0, .630, -.891], vehicleGlass, 0xbd2726);
  vehicleLamp(parent,'Tail lamp',0,.621,-.919,.094,.037,0xbd2726,true);
  vehicleLamp(parent,'Brake lamp',0,.645,-.920,.096,.025,0xbd2726,true);
  numberPlate(parent, plate, [0, .517, -.890], true, .170);

  tube(fork, 'Cast scooter handlebar', [[-.351, 1.162, .339], [-.224, 1.182, .348], [0, 1.192, .363], [.224, 1.182, .348], [.351, 1.162, .339]], .031, vehiclePaint, blue);
  cylinder(fork, 'Enamel headlamp nacelle', .101, .126, .164, [0, 1.184, .391], vehiclePaint, blue, 24).rotation.x = Math.PI / 2;
  ellipsoid(fork, 'Round headlamp bezel', [.123, .117, .035], [0, 1.187, .466], brightMetal, chrome);
  ellipsoid(fork, 'Scooter headlamp lens', [.102, .098, .032], [0, 1.188, .490], vehicleGlass, 0xf2e4c4);
  vehicleLamp(fork,'Headlamp',0,1.188,.524,.135,.055,0xf2e4c4,true);
  ellipsoid(fork, 'Speedometer bezel', [.063, .023, .050], [0, 1.289, .356], brightMetal, chrome);
  ellipsoid(fork, 'Speedometer glass', [.050, .017, .038], [0, 1.301, .356], vehicleGlass, 0x3e4c52);
  const grips = [-1, 1].map(side => fixture(fork, 'Rider hand grip', [side * .306, 1.17, .342]));
  for (const side of [-1, 1]) {
    bar(fork, 'Rubber scooter grip', [side * .246, 1.178, .345], [side * .363, 1.160, .338], .033, rubber, tireBlack);
    bar(fork, 'Scooter brake lever', [side * .220, 1.174, .380], [side * .352, 1.155, .421], .010, brightMetal, chrome);
    bar(fork, 'Scooter mirror stalk', [side * .208, 1.177, .350], [side * .294, 1.421, .376], .011, brightMetal, chrome);
    ellipsoid(fork, 'Scooter mirror housing', [.073, .052, .024], [side * .306, 1.429, .374], brightMetal, chrome);
    ellipsoid(fork, 'Scooter mirror glass', [.061, .041, .012], [side * .306, 1.429, .351], vehicleGlass, 0x90a9b5);
  }
  const stand = fixture(parent, 'Scooter kickstand', [0, 0, 0]);
  tube(stand, 'Extended scooter kickstand', [[.162, .290, -.188], [.262, .128, -.236], [.361, .027, -.258], [.401, .030, -.286]], .017, brightMetal, 0x646a69);
  parent.traverse(node => { if (node instanceof T.Group) batch(node, true); });
  parent.traverse(node => { if (node instanceof T.Mesh) node.castShadow = false; });
  return { body: parent, steering: [steering], wheels, stand, grips };
}
