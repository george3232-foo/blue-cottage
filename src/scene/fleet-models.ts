import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { batch, box, cylinder, ellipsoid, mesh, surfacePatch, type XYZ } from './geometry';
import { bar, fixture } from './neighbourhood-craft';
import { axleDisc, brightMetal, chrome, numberPlate, rubber, tireBlack, vehicleGlass, vehicleLamp as lamp, vehiclePaint } from './vehicle-parts';
import { emergency, fleet, referencePaint, type FleetStyle } from './vehicle-catalog';
import { coachwork } from './vehicle-coachwork';
import { buildFascia } from './vehicle-fascia';
import { fitLivery, fixedEnamel, vehicleMark } from './vehicle-liveries';

const tintedGlass = vehicleGlass.clone();
tintedGlass.name = 'Tinted laminated glass';
tintedGlass.transparent = true;
tintedGlass.opacity = .81;
tintedGlass.depthWrite = false;
tintedGlass.side = T.DoubleSide;
tintedGlass.forceSinglePass = true;
const roadsterGlass = tintedGlass.clone();
roadsterGlass.name = 'Clear roadster windshield';
roadsterGlass.opacity = .24;
const enamel = vehiclePaint.clone();
enamel.name = 'Secondary enamel';
const fabric = new T.MeshStandardMaterial({ name: 'Upholstery', vertexColors: true, roughness: .96 });
const plateMetal = 0x222b2f;
const interior = 0x50443a;
const safetyOrange = 0xe4b152;
type DistantWheel = { radius: number; width: number; bicycle?: boolean };
const farGlass = tintedGlass.clone();
farGlass.transparent = false;
farGlass.opacity = 1;
farGlass.depthWrite = true;
farGlass.color.setHex(0x8b969a);

function panel(parent: T.Group, name: string, points: readonly XYZ[], color: number, material = brightMetal) {
  const [a, b, c, d] = points;
  const geometry = surfacePatch(3, 2, (u, v) => [
    T.MathUtils.lerp(T.MathUtils.lerp(a[0], b[0], u), T.MathUtils.lerp(d[0], c[0], u), v),
    T.MathUtils.lerp(T.MathUtils.lerp(a[1], b[1], u), T.MathUtils.lerp(d[1], c[1], u), v),
    T.MathUtils.lerp(T.MathUtils.lerp(a[2], b[2], u), T.MathUtils.lerp(d[2], c[2], u), v),
  ]);
  const object = mesh(parent, name, geometry, material, [0, 0, 0], color);
  // Transparent glass stays separate from the opaque, vertex-tinted trim batch.
  if (material.transparent) {
    const rgb = new T.Color(color);
    geometry.setAttribute('color', new T.Float32BufferAttribute(Array.from({ length: 12 }, () => rgb.toArray()).flat(), 3));
  }
  return object;
}

function seat(parent: T.Group, x: number, y: number, z: number, size: number, color: number, detailed = false) {
  if (detailed) {
    const bolster = new T.Color(color).multiplyScalar(.66);
    const inset = new T.Color(color).multiplyScalar(1.15);
    const seatFrame = fixture(parent,'Contoured sport seat',[x,y,z]);
    const back = fixture(seatFrame,'Reclined backrest',[0,.052,-.152]);
    back.rotation.x = -.18;
    box(seatFrame,'Seat cushion',[size,.124,.383],[0,0,0],fabric,bolster,.048);
    box(seatFrame,'Patterned seat insert',[size*.66,.066,.328],[0,.045,.007],fabric,inset,.026);
    box(back,'Backrest cushion',[size*.97,.377,.144],[0,.163,0],fabric,inset,.046);
    for (const side of [-1,1]) {
      ellipsoid(seatFrame,'Raised thigh bolster',[size*.133,.071,.181],[side*size*.395,.037,.005],fabric,bolster);
      ellipsoid(back,'Torso side bolster',[size*.137,.178,.063],[side*size*.389,.155,.058],fabric,bolster);
      bar(back,'Headrest support post',[side*.048,.32,0],[side*.048,.438,0],.012,brightMetal,chrome);
    }
    box(back,'Padded head restraint',[size*.58,.105,.102],[0,.462,0],fabric,bolster,.037);
    for (let seam=0;seam<3;seam++)
      box(back,'Horizontal upholstery seam',[size*.65,.007,.021],[0,.087+seam*.064,.068],fabric,bolster,.003);
    return;
  }
  box(parent, 'Shaped seat cushion', [size, .11, .39], [x, y, z], fabric, color, .045);
  box(parent, 'Reclined seat back', [size, .38, .11], [x, y + .18, z - .16], fabric, color, .043).rotation.x = .16;
  box(parent, 'Adjustable headrest', [size * .55, .105, .10], [x, y + .40, z - .19], fabric, color, .034);
}

function wheel(parent: T.Group, radius: number, width: number, spokes: number, face: number, split = false) {
  // Real shoulder and sidewall profile; radial grooves are recessed into the tread.
  const points = [[.57,-.46],[.79,-.50],[.93,-.43],[.99,-.29],[1,-.19],[.982,-.16],[1,-.12],
    [1,.10],[.982,.14],[1,.18],[.99,.29],[.93,.43],[.79,.50],[.57,.46]];
  const tire = new T.LatheGeometry(points.map(([r, x]) => new T.Vector2(r * radius, x * width)), 32);
  mesh(parent, 'Grooved rubber tire', tire, rubber, [0, 0, 0], tireBlack).rotation.z = Math.PI / 2;
  axleDisc(parent, 'Ventilated brake disc', [face * width * .39, 0, 0], radius * .60, .017, 0x73797a);
  axleDisc(parent, 'Machined hub', [face * width * .53, 0, 0], radius * .23, .025, chrome);
  const rim = new T.TorusGeometry(radius * .66, radius * (split ? .027 : .049), 6, 24);
  mesh(parent, 'Rounded rim lip', rim, brightMetal, [face * width * .49, 0, 0], chrome).rotation.y = Math.PI / 2;
  for (let n = 0; n < spokes; n++) {
    const angle = n * Math.PI * 2 / spokes;
    const inner = split ? angle + (n%2 ? -.115 : .115) : angle + .24;
    bar(parent,'Cast alloy spoke',[face*width*.51,Math.cos(inner)*radius*.167,Math.sin(inner)*radius*.167],
      [face*width*.48,Math.cos(angle)*radius*.65,Math.sin(angle)*radius*.65],radius*(split ? .038 : .080),
      brightMetal,split ? 0xc1c6c7 : 0xa6adb0);
  }
  if (split) {
    axleDisc(parent,'Wheel centre medallion',[face*width*.584,0,0],radius*.092,.014,0x656e73);
    for (let bolt=0;bolt<5;bolt++) {
      const a = bolt*2*Math.PI/5;
      axleDisc(parent,'Recessed wheel bolt',[face*width*.585,Math.cos(a)*radius*.151,Math.sin(a)*radius*.151],
        radius*.031,.009,0x656a6a);
    }
  }
}

function registration(parent: T.Group, at: XYZ, rear: boolean, width: number) {
  numberPlate(fixture(parent, rear ? 'Rear registration' : 'Front registration', [0,0,0]), 'BC', at, rear, width);
}

function beacon(body: T.Group, x: number, y: number, z: number, width: number, amber: boolean) {
  box(body,'Warning lamp bar',[width,.088,.20],[x,y,z],enamel,plateMetal,.022);
  for (const side of [-1,1]) lamp(body,side < 0 ? 'Beacon left' : 'Beacon right',
    x+side*width*.28,y+.058,z,width*.36,.047,amber ? 0xa7580c : side < 0 ? 0x93282b : 0x0c3d7d);
}

function wheelAssembly(owner: T.Group, x: number, z: number, front: boolean, radius: number, width: number, spokes: number, caliper: number, split = false) {
  const hub = fixture(owner, front ? 'Steering knuckle' : 'Rear axle hub', [x, radius, z]);
  const rolling = fixture(hub, 'Spinning wheel', [0, 0, 0]);
  rolling.userData.distantWheel = { radius, width } satisfies DistantWheel;
  wheel(rolling, radius, width, spokes, x < 0 ? -1 : 1,split);
  if (x === 0) axleDisc(rolling, 'Opposite brake hub', [-width * .51, 0, 0], radius * .44, .017, chrome);
  box(hub, 'Fixed brake caliper', [.047, radius * .39, radius * .27], [Math.sign(x || 1) * width * .46, radius * .22, -radius * .43], enamel, caliper, .018);
}

function bikeGuard(owner: T.Group, name: string, wheelY: number, axle: number, rise: number,
  halfWidth: number, sweep: number, material = vehiclePaint, color = 0xffffff) {
  mesh(owner,name,surfacePatch(8,18,(u,v) => {
    const across = u*2-1;
    const angle = (.5-v)*sweep;
    const radius = rise - .036*across*across;
    return [across*halfWidth,wheelY+Math.cos(angle)*radius,axle+Math.sin(angle)*radius];
  }),material,[0,0,0],color);
}

function buildBike(root: T.Group, style: FleetStyle) {
  const spec = fleet[style];
  const body = fixture(root, 'Sprung body', [0, 0, 0]);
  const front = spec.wheelbase * .5, rear = -front, radius = spec.tire;
  const saddle = style === 'cruiser' ? .57 : style === 'adventure' ? .88 : style === 'cycle' ? .96 : .73;
  const bars = style === 'sportbike' ? .93 : style === 'adventure' ? 1.25 : spec.height * .91;
  const isCycle = style === 'cycle';
  const moped = style === 'moped';
  const isScooter = style === 'vesper' || moped;
  const cruiser = style === 'cruiser';
  const fork = fixture(body, 'Bike handlebars', [0, 0, front]);
  if (isCycle) {
    for (const [owner,z,name] of [[body,rear,'Rear axle hub'],[fork,0,'Front bicycle hub']] as const) {
      const hub = fixture(owner,name,[0,radius,z]);
      const rolling = fixture(hub,'Spinning wheel',[0,0,0]);
      rolling.userData.distantWheel = { radius, width: .032, bicycle: true } satisfies DistantWheel;
      mesh(rolling,'Skinny bicycle tire',new T.TorusGeometry(radius-.016,.016,7,36),rubber,[0,0,0],tireBlack).rotation.y = Math.PI/2;
      mesh(rolling,'Bright rolled bicycle rim',new T.TorusGeometry(radius-.031,.008,6,36),brightMetal,[0,0,0],chrome).rotation.y = Math.PI/2;
      axleDisc(rolling,'Bicycle hub and axle',[0,0,0],.023,.092,chrome);
      for (let i=0;i<24;i++) {
        const angle = i*Math.PI/12;
        bar(rolling,'Tensioned bicycle spoke',[i%2 ? -.038 : .038,0,0],
          [0,Math.sin(angle)*(radius-.031),Math.cos(angle)*(radius-.031)],.0026,brightMetal,chrome);
      }
    }
  } else {
    wheelAssembly(body,0,rear,false,radius,moped ? .085 : cruiser ? .155 : .127,cruiser ? 12 : 6,0x777d76);
    wheelAssembly(fork,0,0,true,radius,moped ? .078 : .111,cruiser ? 12 : 6,0x777d76);
  }
  const forkAngle = cruiser ? -.34 : -.23;
  for (const side of [-1, 1]) {
    bar(fork,isCycle ? 'Painted fork blade' : 'Telescoping fork tube',
      [side*.067,radius,0],[side*.061,bars-.06,forkAngle],isCycle ? .013 : .022,isCycle ? vehiclePaint : brightMetal,isCycle ? 0xffffff : chrome);
    bar(body,isCycle ? 'Rear chainstay' : 'Swingarm',[side*.079,radius,rear],[side*.093,isCycle ? .32 : .41,-.06],
      isCycle ? .012 : .026,isCycle ? vehiclePaint : enamel,isCycle ? 0xffffff : plateMetal);
    if (!isScooter) bar(body,'Frame tube',[side*.071,isCycle ? .32 : .42,0],[0,saddle-.08,-.28],.022,vehiclePaint,0xf3f3ef);
    if (isCycle) bar(body,'Rear seat stay',[side*.067,radius,rear],[0,saddle-.09,-.28],.013,vehiclePaint,0xffffff);
  }
  if (isCycle || cruiser) {
    const curve = new T.CatmullRomCurve3([
      new T.Vector3(-spec.width*.43,bars,-.25),new T.Vector3(-spec.width*.22,bars-.046,-.213),
      new T.Vector3(0,bars-.073,-.214),new T.Vector3(spec.width*.22,bars-.046,-.213),
      new T.Vector3(spec.width*.43,bars,-.25),
    ]);
    mesh(fork,'Swept chrome handlebar',new T.TubeGeometry(curve,16,.018,8,false),brightMetal,[0,0,0],chrome);
  } else {
    bar(fork,'Handlebar yoke',[-spec.width*.47,bars,-.25],[spec.width*.47,bars,-.25],.024,brightMetal,chrome);
  }
  for (const side of [-1, 1]) {
    bar(fork,'Handlebar grip',[side*spec.width*.33,bars,-.25],[side*spec.width*.49,bars,-.28],.028,
      rubber,isCycle ? 0xa0714b : tireBlack);
    fixture(fork, side < 0 ? 'Left grip' : 'Right grip', [side * spec.width * .42, bars, -.26]);
    if (!isCycle) {
      bar(fork, 'Mirror stalk', [side * spec.width * .32, bars, -.24], [side * spec.width * .46, bars + .17, -.24], .008, brightMetal, chrome);
      ellipsoid(fork, 'Mirror shell', [.053,.038,.019], [side * spec.width * .46, bars + .17, -.24], enamel, plateMetal);
    }
  }
  ellipsoid(body,'Contoured saddle',[isCycle ? .078 : .159,.052,moped ? .216 : isCycle ? .139 : .257],
    [0,saddle,-.23],fabric,isCycle ? 0xb77e4d : 0x25282a);
  if (!isScooter && !isCycle) bar(body,'Top frame rail',[0,saddle-.14,-.32],[0,bars-.14,front+forkAngle],.032,vehiclePaint,0xffffff);
  if (isCycle) {
    const step = new T.CatmullRomCurve3([new T.Vector3(0,saddle-.13,-.28),new T.Vector3(0,.45,-.18),
      new T.Vector3(0,.36,.01),new T.Vector3(0,.56,front-.25),new T.Vector3(0,bars-.15,front-.23)]);
    mesh(body,'Bent step-through bicycle frame',new T.TubeGeometry(step,24,.023,9,false),vehiclePaint);
    const brace = new T.CatmullRomCurve3([new T.Vector3(0,saddle-.24,-.296),new T.Vector3(0,.405,-.21),
      new T.Vector3(0,.307,.01),new T.Vector3(0,.471,front-.212),new T.Vector3(0,bars-.228,front-.224)]);
    mesh(body,'Lower bicycle frame brace',new T.TubeGeometry(brace,18,.019,8,false),vehiclePaint);
    bikeGuard(fork,'Bicycle front mudguard',radius,0,radius+.026,.027,2.86);
    bikeGuard(body,'Bicycle rear mudguard',radius,rear,radius+.027,.027,2.78);
    for (const side of [-1,1]) {
      bar(body,'Bicycle pannier rack rail',[side*.061,.647,rear-.235],[side*.061,.647,rear+.175],.012,vehiclePaint,0xffffff);
      bar(body,'Bicycle pannier rack stay',[side*.061,.646,rear-.187],[side*.062,radius,rear],.010,vehiclePaint,0xffffff);
    }
    for (let rung=0;rung<5;rung++)
      bar(body,'Bicycle rear rack crossbar',[-.064,.648,rear-.19+rung*.083],[.064,.648,rear-.19+rung*.083],.010,vehiclePaint,0xffffff);
    bar(body,'Seatpost',[0,saddle-.14,-.28],[0,saddle-.019,-.253],.015,brightMetal,chrome);
    axleDisc(body, 'Pedal chainring', [.07,.32,.03], .076,.013, chrome);
    for (const side of [-1,1]) {
      bar(body,'Bicycle crank',[side*.080,.32,.03],[side*.139,.32+side*.06,.03+side*.07],.011,brightMetal,chrome);
      box(body,'Pedal platform',[.073,.019,.07],[side*.153,.32+side*.06,.03+side*.07],rubber,tireBlack,.007);
    }
    bar(body,'Exposed return of the drive chain',[.085,.26,.045],[.085,radius-.027,rear],.006,rubber,tireBlack);
    bar(body,'Upper run of the drive chain',[.085,.387,.035],[.085,radius+.030,rear],.006,rubber,tireBlack);
    const basket = fixture(fork,'Front wicker bicycle basket',[0,bars-.215,.056]);
    box(basket,'Flat wicker basket bottom',[.222,.030,.191],[0,0,0],fabric,0x88582e,.021);
    for (let level=0;level<5;level++) {
      const growth = level*.006;
      for (const side of [-1,1]) {
        box(basket,'Horizontal basket weave',[.025,.022,.194+growth],[side*(.10+growth),level*.025,0],
          fabric,level%2 ? 0xa87442 : 0x946438,.010);
        box(basket,'Horizontal basket weave',[.188+growth*2,.022,.024],[0,level*.025,side*(.086+growth*.5)],
          fabric,level%2 ? 0xa87442 : 0x946438,.010);
      }
    }
    for (const x of [-.071,-.036,0,.036,.071]) box(basket,'Vertical wicker stake',[.012,.128,.019],[x,.061,.101],fabric,0xad7945,.005);
  } else if (isScooter) {
    const shieldWidth = moped ? .204 : .243;
    const shield = (u: number,v: number): XYZ => {
      const edge = u*2-1;
      const bulge = Math.sin(v*Math.PI);
      return [edge*shieldWidth*(.78+.43*bulge-.40*v**4),.30+v*(bars-.36)-.054*edge*edge*bulge,
        -.163+.083*bulge-.107*v-.099*edge*edge*bulge];
    };
    const frontEnamel = moped ? fixedEnamel : vehiclePaint;
    const frontColor = moped ? 0xe5cfaa : 0xffffff;
    mesh(fork,'Curved wraparound leg shield',surfacePatch(12,12,shield),frontEnamel,[0,0,0],frontColor);
    mesh(fork,'Back of the leg shield',surfacePatch(12,12,(u,v)=>{
      const [x,y,z] = shield(1-u,v);
      return [x,y,z-.018];
    }),vehiclePaint);
    box(body,'Step-through floorboard',[shieldWidth*1.7,.067,.58],[0,.294,.033],vehiclePaint,0xffffff,.034);
    for (const x of [-1,1]) box(body,'Rubber footboard insert',[.065,.015,.42],[x*shieldWidth*.49,.335,.037],rubber,tireBlack,.008);
    ellipsoid(body,'Rounded rear pressed frame',[shieldWidth*.84,.221,.405],[0,saddle-.223,-.42],vehiclePaint,0xffffff);
    if (!moped) for (const side of [-1,1])
      ellipsoid(body,'Removable rounded side cowl',[.116,.156,.333],[side*.14,saddle-.239,-.446],vehiclePaint,0xffffff);
    bikeGuard(fork,'Painted front mudguard',radius,0,radius+.052,moped ? .091 : .126,2.30,frontEnamel,frontColor);
    bikeGuard(body,'Painted rear mudguard',radius,rear,radius+.057,moped ? .088 : .135,2.75);
    bar(body,'Compact scooter silencer',[.131,.293,-.30],[.167,.256,rear-.13],.033,brightMetal,0x5d6465);
    for (const side of [-1,1]) {
      if (!moped) for (let i=0;i<3;i++)
        box(body,'Scooter cowl cooling slot',[.012,.009,.066-i*.006],
          [side*(.253-.003*i),saddle-.23+i*.029,rear-.025],rubber,0x354752,.003);
      const bead = new T.CatmullRomCurve3(Array.from({length:10},(_,n) => {
        const [x,y,z] = shield(side>0 ? 1 : 0,n/9);
        return new T.Vector3(x,y,z+.003);
      }));
      mesh(fork,'Contrast leg-shield edge bead',new T.TubeGeometry(bead,16,.009,6,false),
        fixedEnamel,[0,0,0],moped ? 0xd57d60 : 0xe6c994);
      box(body,'Scooter contrast floorboard trim',[.013,.032,.51],[side*shieldWidth*.849,.297,.033],
        fixedEnamel,0xe1c49b,.005);
    }
  } else {
    const sport = style === 'sportbike', adventure = style === 'adventure';
    ellipsoid(body,cruiser ? 'Low teardrop petrol tank' : 'Sculpted petrol tank',
      [cruiser ? .216 : .198,cruiser ? .135 : .166,cruiser ? .366 : .304],
      [0,cruiser ? .638 : saddle-.042,.079],vehiclePaint,0xffffff);
    const tankY = cruiser ? .638 : saddle-.042;
    cylinder(body,'Flush brushed tank cap',.038,.038,.012,[0,tankY+(cruiser ? .135 : .165),.114],brightMetal,chrome,16);
    if (adventure) for (const side of [-1,1])
      ellipsoid(body,'Orange adventure tank shoulder insert',[.033,.074,.107],[side*.163,tankY+.008,.200],
        fixedEnamel,0xd17429).rotation.x = .26;
    box(body,'Cast engine crankcase',[.294,.222,.313],[0,.363,-.074],brightMetal,0x626869,.048);
    if (cruiser || adventure) {
      for (const side of [-1,1]) {
        const cylinders = fixture(body,cruiser ? 'V-twin cylinder bank' : 'Exposed engine cylinder bank',
          [adventure ? side*.118 : 0,.428,cruiser ? side*.095 : .076]);
        cylinders.rotation.x = cruiser ? side*.40 : -.28;
        box(cylinders,'Alloy cylinder head',[.213,.198,.170],[0,.070,0],brightMetal,0x6c6d69,.022);
        for (let n=0;n<5;n++) box(cylinders,'Air cooling fin',[.244,.013,.194],[0,.023+n*.025,0],brightMetal,chrome,.004);
      }
    } else {
      for (let n=0;n<5;n++) box(body,'Cast engine cooling fin',[.249,.015,.211],[0,.39+n*.032,.034],brightMetal,0x838887,.005);
    }
    for (const side of [-1,1]) {
      bar(body,'Exhaust header',[side*.085,.484,.16],[side*.151,.28,.34],.021,brightMetal,0x9c8d7f);
      bar(body,'Low exhaust collector',[side*.151,.28,.34],[side*.17,.245,-.145],.029,brightMetal,0x9c8d7f);
    }
    bar(body,'Muffler and exhaust',[.17,.25,-.05],[.194,.29,rear-.15],cruiser ? .053 : .041,brightMetal,chrome);
    if (sport || adventure) {
      ellipsoid(fork,'Rounded front fairing',[sport ? .245 : .172,sport ? .168 : .135,.162],
        [0,bars-.204,-.103],vehiclePaint,0xffffff);
      const screen = adventure ? .255 : .126;
      panel(fork,'Shaped windscreen',[[ -.15,bars-.102,.047],[.15,bars-.102,.047],
        [.112,bars+screen,-.120],[-.112,bars+screen,-.120]],0x526c7d,tintedGlass);
    }
    if (style === 'sportbike') {
      for (const side of [-1,1]) {
        ellipsoid(body,'Wraparound radiator side fairing',[.102,.197,.35],[side*.159,.495,.23],vehiclePaint,0xffffff);
        box(body,'Fairing radiator outlet',[.020,.092,.226],[side*.239,.49,.20],rubber,plateMetal,.027).rotation.x = -.15;
      }
      ellipsoid(body,'Raised tail and pillion seat',[.171,.103,.283],[0,.694,-.57],vehiclePaint,0xffffff);
    }
    if (cruiser) {
      bar(body,'Polished parallel exhaust',[.17,.225,.14],[.22,.236,rear-.25],.043,brightMetal,chrome);
    }
    bikeGuard(fork,'Rolled front mudguard',radius,0,radius+.040,cruiser ? .084 : .095,cruiser ? 2.36 : 1.93);
    bikeGuard(body,'Rolled rear mudguard',radius,rear,radius+.042,cruiser ? .111 : .094,2.01);
    if (adventure) {
      for (const side of [-1,1]) {
        box(body,'Adventure rear side cover',[.091,.128,.262],[side*.179,.672,-.573],enamel,0x43413b,.035);
        bar(body,'Engine crash bar',[side*.198,.31,.255],[side*.213,.59,.18],.019,brightMetal,chrome);
      }
    }
  }
  const lampY = isScooter ? bars-.045 : bars-.232;
  const lampZ = isScooter ? -.144 : -.065;
  if (!isCycle) {
    const square = style === 'sportbike' || style === 'adventure';
    const light = square
      ? box(fork,'Pressed headlamp housing',[.201,.105,.120],[0,lampY,lampZ],enamel,plateMetal,.026)
      : ellipsoid(fork,'Round chromed headlamp housing',[.098,.084,.075],[0,lampY,lampZ],brightMetal,chrome);
    if (square) {
      for (const side of [-1,1]) {
        const cell = ellipsoid(fork,'Twin headlamp reflector',[.043,.032,.018],
          [side*.049,lampY,light.position.z+.065],vehicleGlass,0xd6dad3);
        if (style === 'sportbike') cell.rotation.z = side*.36;
        lamp(fork,'Headlamp',side*.049,lampY,lampZ+.083,.062,.041,0xd6dad3,true);
      }
    } else {
      ellipsoid(fork,'Round headlamp glass',[.082,.066,.017],[0,lampY,light.position.z+.065],vehicleGlass,0xd6dad3);
      lamp(fork,'Headlamp',0,lampY,lampZ+.082,.132,.055,0xd6dad3,true);
    }
  } else {
    lamp(fork,'Headlamp',0,bars-.15,-.173,.044,.045,0xc5cdc0);
  }
  const tailZ = isCycle ? -.389 : rear - (isScooter ? .151 : .035);
  const tailY = isCycle ? saddle-.085 : saddle-.13;
  if (isCycle) {
    bar(body,'Rear reflector clamp',[0,saddle-.083,-.276],[0,tailY,tailZ+.01],.010,brightMetal,chrome);
  } else {
    bar(body,'Rear lamp and registration carrier',[0,saddle-.17,-.36],[0,tailY,tailZ],.047,rubber,plateMetal);
    box(body,'Rear combination light housing',[.204,.087,.103],[0,tailY,tailZ+.040],enamel,plateMetal,.027);
    for (const side of [-1,1]) {
      const label = side < 0 ? 'Left indicator' : 'Right indicator';
      bar(fork,'Front indicator stalk',[side*.073,lampY-.054,lampZ],[side*.169,lampY-.054,lampZ+.012],.012,rubber,plateMetal);
      box(fork,'Front indicator housing',[.068,.047,.055],[side*.172,lampY-.054,lampZ+.011],enamel,plateMetal,.017);
      lamp(fork,label,side*.172,lampY-.054,lampZ+.041,.047,.030,0x975219);
      bar(body,'Rear indicator stalk',[side*.071,tailY,tailZ+.032],[side*.155,tailY,tailZ+.022],.012,rubber,plateMetal);
      box(body,'Rear indicator housing',[.064,.042,.057],[side*.153,tailY,tailZ+.023],enamel,plateMetal,.017);
      lamp(body,label,side*.153,tailY,tailZ-.010,.044,.028,0x975219);
    }
    bar(body,'Licence plate hanger',[0,tailY-.018,tailZ+.002],[0,tailY-.11,tailZ-.016],.020,rubber,plateMetal);
    registration(body,[0,tailY-.105,tailZ-.022],true,.14);
  }
  lamp(body,'Tail lamp',0,tailY,tailZ-.019,isCycle ? .032 : .133,.038,0x841708);
  if (!isCycle) lamp(body,'Brake lamp',0,tailY+.019,tailZ-.021,.103,.028,0x631308,true);
  fixture(body, 'Rider saddle', [0,saddle,-.23]);
  return body;
}

function buildMachinery(root: T.Group, style: 'roller' | 'excavator' | 'dozer') {
  const { width, length, height, tire, wheelbase } = fleet[style];
  const body = fixture(root,'Sprung body',[0,0,0]);
  const roller = style === 'roller', excavator = style === 'excavator';
  const base = wheelbase*.5, edge = length*.5, inner = width*.5;
  const deck = roller ? .86 : .82;
  const cabX = excavator ? -.39 : 0;
  const cabZ = excavator ? -.34 : roller ? -.55 : -.46;
  const platform = fixture(body,'Equipment upper platform',[0,0,0]);

  box(body,'Ribbed lower transmission frame',[width*.69,.32,roller ? length*.49 : wheelbase*1.24],
    [0,.48,roller ? -.48 : -.11],enamel,0x56554d,.074);
  if (roller) {
    const steering = fixture(body,'Steering knuckle',[0,0,base]);
    const drum = fixture(steering,'Spinning wheel',[0,.49,0]);
    cylinder(drum,'Polished compactor drum',.49,.49,width*.87,[0,0,0],brightMetal,0x969c91,32).rotation.z = Math.PI/2;
    mesh(body,'Rolled steel drum canopy',surfacePatch(12,12,(u,v) => {
      const theta = (.5-v)*1.63;
      return [(u-.5)*width*.95,.49+Math.cos(theta)*.546,base+Math.sin(theta)*.546];
    }),vehiclePaint);
    for (const side of [-1,1]) {
      axleDisc(drum,'Drum bearing end cover',[side*width*.435,0,0],.28,.045,0x565951);
      bar(steering,'Heavy oscillating drum yoke',[side*width*.455,.48,.01],[side*width*.455,.76,-.73],.077,vehiclePaint,0xffffff);
      wheelAssembly(root,side*inner*.74,-base,false,tire,tire*.90,5,0x746249);
    }
  } else if (excavator) {
    for (const side of [-1,1]) for (const sign of [-1,1]) {
      wheelAssembly(root,side*inner*.76,sign*base,sign > 0,tire,tire*.64,6,0x746249);
      box(body,'Moulded equipment mudguard',[.42,.115,.85],[side*inner*.76,.79,sign*base],vehiclePaint,0xffffff,.045);
    }
    cylinder(body,'Slew ring under the turntable',.65,.60,.18,[0,.82,-.28],brightMetal,0x646252,28);
  } else {
    for (const side of [-1,1]) {
      const x = side*inner*.75;
      const track = fixture(body,'Continuous caterpillar track',[x,0,0]);
      box(track,'Forged track belt',[.43,.64,2.93],[0,.32,-.23],rubber,0x36322b,.26);
      for (let i=0;i<12;i++) for (const y of [.044,.617]) {
        box(track,'Raised track shoe',[.47,.049,.11],[0,y,-1.45+i*.225],brightMetal,0x736e62,.013);
      }
      for (const z of [-1.32,-.77,-.22,.33,.88]) {
        const roll = fixture(track,'Spinning wheel',[side*.232,.31,z]);
        axleDisc(roll,'Track road wheel',[0,0,0],.225,.040,0x927441);
        axleDisc(roll,'Track hub',[side*.029,0,0],.089,.039,0x494438);
      }
    }
  }

  box(platform,'Solid counterweighted deck',[width*.92,.29,roller ? 2.21 : 2.56],[0,deck,-.41],vehiclePaint,0xffffff,.094);
  box(platform,'Removable engine cover',[width*(excavator ? .86 : .57),.57,roller ? .93 : .85],
    [excavator ? .09 : 0,deck+.36,roller ? -1.49 : -1.48],vehiclePaint,0xe6e3c7,.12);
  for (let i=0;i<5;i++) box(platform,'Pressed engine cooling vent',[width*.36,.034,.057],[0,deck+.655,-1.78+i*.105],rubber,plateMetal,.007);
  const cabHalf = excavator ? .39 : .52;
  const cabLow = deck + .54, roof = height - .065;
  const cabFront = cabZ + .49, cabBack = cabZ - .54;
  const cab = fixture(platform,'Equipment cab',[0,0,0]);
  box(cab,'Reinforced rollover canopy',[cabHalf*2+.12,.105,1.17],[cabX,roof,cabZ],vehiclePaint,0xffffff,.047);
  box(cab,'Moulded lower operator enclosure',[cabHalf*2+.03,cabLow-deck-.18,cabFront-cabBack-.014],
    [cabX,(cabLow+deck+.18)/2,cabZ],vehiclePaint,0xffffff,.043);
  seat(cab,cabX,deck+.25,cabZ,.43,0x484038);
  const operator = fixture(body, 'Driver seat mount', [cabX,deck+.32,cabZ]);
  operator.userData.scale = Math.min(.94, (roof - operator.position.y - .07) / .94);
  fixture(body, 'Operator grips', [cabX,cabLow+.02,cabFront-.25]).userData.rimRadius = .25;
  for (const side of [-1,1]) {
    const x = cabX + cabHalf*side;
    for (const z of [cabFront,cabBack]) bar(cab,'Wide rollover post',[x,deck+.10,z],[x,roof,z],.038,enamel,plateMetal);
    const window: XYZ[] = [[x,cabLow,cabFront],[x,cabLow,cabBack],[x,roof,cabBack],[x,roof,cabFront]];
    panel(cab,'Cab side glazing',side > 0 ? window : window.reverse(),0x8babb8,tintedGlass);
    box(cab,'Industrial access step',[.19,.09,.31],[x+side*.12,deck-.07,cabFront-.34],brightMetal,0x857d64,.023);
    bar(cab,'Operator joystick',[cabX+side*.27,cabLow-.16,cabFront-.27],[cabX+side*.25,cabLow+.02,cabFront-.25],.022,rubber,plateMetal);
  }
  panel(cab,'Wraparound equipment windshield',[[cabX-cabHalf,cabLow,cabFront],[cabX+cabHalf,cabLow,cabFront],
    [cabX+cabHalf,roof,cabFront],[cabX-cabHalf,roof,cabFront]],0x9bb9be,tintedGlass);
  beacon(cab,cabX,roof+.13,cabZ,.48,true);
  for (const side of [-1,1]) {
    lamp(platform,'Headlamp',side*width*.35,deck+.16,roller ? .68 : 1.02,.16,.064,0xe5daab);
    lamp(platform,'Tail lamp',side*width*.36,deck,-1.73,.14,.069,0xa83224);
  }

  if (excavator) {
    const boom = fixture(platform,'Excavator boom',[.47,deck+.22,.41]);
    const elbow: XYZ = [0,1.44,.52], wrist: XYZ = [0,1.59,1.30], tooth: XYZ = [0,-.67,edge-.84];
    const arm = new T.Shape();
    arm.moveTo(-.085,-.08);
    arm.bezierCurveTo(.125,.49,.210,1.33,.421,1.51);
    arm.quadraticCurveTo(.54,1.65,1.35,1.68);
    arm.lineTo(1.46,1.50);
    arm.quadraticCurveTo(.77,1.40,.59,1.26);
    arm.bezierCurveTo(.43,1.10,.23,.45,.104,-.10);
    arm.closePath();
    const boomSkin = new T.ExtrudeGeometry(arm,{ depth:.22,bevelEnabled:true,bevelSize:.026,bevelThickness:.019,bevelSegments:2,curveSegments:14 });
    boomSkin.rotateY(-Math.PI/2).translate(.11,0,0);
    mesh(boom,'Pressed box-section excavator boom',boomSkin,vehiclePaint);
    const stickLength = Math.hypot(wrist[1]-tooth[1],wrist[2]-tooth[2]);
    const dipper = box(boom,'Tapered digging stick',[.181,stickLength,.213],
      [0,(wrist[1]+tooth[1])/2,(wrist[2]+tooth[2])/2],vehiclePaint,0xffffff,.044);
    dipper.rotation.x = Math.atan2(wrist[2]-tooth[2],wrist[1]-tooth[1]);
    for (const [x,y,z] of [elbow,wrist,tooth]) axleDisc(boom,'Recessed pivot pin',[x+.099,y,z],.076,.054,0x66625d);
    for (const side of [-1,1]) {
      bar(boom,'Hydraulic lift cylinder',[side*.13,.08,.11],[side*.13,.71,.46],.052,enamel,0x58514a);
      bar(boom,'Chrome piston rod',[side*.13,.68,.46],[0,1.07,.56],.027,brightMetal,chrome);
      bar(boom,'Bundled hydraulic line',[side*.067,1.15,.52],[side*.064,.96,1.26],.014,rubber,tireBlack);
    }
    const bucket = fixture(boom,'Digging bucket',[0,tooth[1]-.013,tooth[2]]);
    const bucketSteel = brightMetal.clone();
    bucketSteel.side = T.DoubleSide;
    const scoop = (v: number): [number,number] => {
      const a = Math.PI*(.91+v*.62);
      return [.132+Math.cos(a)*.354,.15+Math.sin(a)*.349];
    };
    mesh(bucket,'Curved open bucket skin',surfacePatch(2,18,(u,v) => {
      const [z,y] = scoop(v);
      return [(u-.5)*.635,y,z];
    }),bucketSteel,[0,0,0],0x5b5650);
    for (const side of [-1,1]) mesh(bucket,'Bucket side plate',surfacePatch(9,2,(u,v) => {
      const [z,y] = scoop(u);
      return [side*.317,T.MathUtils.lerp(y,.18,v),T.MathUtils.lerp(z,.141,v)];
    }),bucketSteel,[0,0,0],0x63594f);
    const [edgeZ,edgeY] = scoop(1);
    for (let i=0;i<5;i++) box(bucket,'Hardened bucket tooth',[.078,.060,.122],
      [(i-2)*.112,edgeY,edgeZ+.053],brightMetal,0x7f7770,.017);
  } else if (!roller) {
    for (const side of [-1,1]) {
      const x = side*width*.35;
      bar(body,'Push arm for the blade',[x,.47,-.19],[x,.41,edge-.24],.08,vehiclePaint,0xffffff);
      bar(body,'Blade lift ram',[x,.95,.48],[x,.47,edge-.24],.042,brightMetal,chrome);
    }
    box(platform,'Long enclosed bulldozer engine hood',[width*.54,.64,1.26],[0,deck+.32,.55],vehiclePaint,0xffffff,.069);
    for (let i=0;i<7;i++) box(platform,'Horizontal radiator guard slot',[width*.39,.031,.035],[0,deck+.14+i*.054,1.19],rubber,plateMetal,.006);
    const blade = (u: number,v: number): XYZ => [
      (u-.5)*width*.98,T.MathUtils.lerp(.13,.87,v),edge-.079-.207*Math.sin(Math.PI*v)+.095*(u*2-1)**4,
    ];
    mesh(body,'Concave blade moldboard',surfacePatch(20,12,blade),vehiclePaint);
    mesh(body,'Rear of curved blade',surfacePatch(20,12,(u,v) => {
      const [x,y,z] = blade(1-u,v);
      return [x,y,z-.058];
    }),vehiclePaint,[0,0,0],0xe4dfc3);
    box(body,'Hardened blade cutting edge',[width*.979,.087,.13],[0,.151,edge-.04],brightMetal,0x796e59,.023);
  }
}

function buildRoadVehicle(root: T.Group, style: FleetStyle) {
  const spec = fleet[style];
  const { width, length, height, tire, wheelbase, shape } = spec;
  const body = fixture(root, 'Sprung body', [0, 0, 0]);
  const half = width / 2, end = length / 2;
  const commercial = shape === 'bus' || shape === 'van' || shape === 'truck';
  const tall = shape === 'suv' || shape === 'pickup';
  const performance = shape === 'coupe' || shape === 'exotic';
  const school = style === 'schoolbus', coach = style === 'coach', roadster = style === 'roadster';
  const executive = style === 'executive';
  const creamCabin = style === 'minibus' || style === 'police' || style === 'patrol';
  const cabinEnamel = creamCabin ? fixedEnamel : vehiclePaint;
  const cabinColor = creamCabin ? 0xe5ded2 : 0xffffff;
  const trailer = style === 'articulated' || style === 'tanker' || style === 'flatbed'
    ? fixture(body, 'Trailer articulation', [0,0,-.50]) : undefined;
  const frontAxle = wheelbase / 2 + (trailer ? .48 : 0);
  const rearAxle = -wheelbase / 2 + (trailer ? -.56 : 0);
  const shell = coachwork(style,spec,frontAxle,rearAxle);
  const { cowl:bonnet, header:roofFront, rearHeader:roofBack, tailWindow:glassBack, flank, roofHalf } = shell;
  const floor = shell.sill, nose = shell.shoulder(.48);
  const cabinBase = shell.shoulder(bonnet)+.020;
  const roofY = shell.windshield(1,1)[1];
  const windowSill = (z: number) => shell.shoulder(z)+.012;
  const bays = shape === 'bus' ? Math.ceil(length / (school ? .88 : coach ? 1.43 : 1.08))
    : shape === 'van' ? 3 : shape === 'truck' && style !== 'fire' ? 1 : performance ? 1 : 2;
  const doorEnd = T.MathUtils.lerp(bonnet,glassBack,1/bays);
  const skin = fixture(body,'Pressed coachwork',[0,0,0]);
  for (const side of [-1,1]) {
    const spans = shape === 'bus' && side > 0 ? [[1,bonnet],[doorEnd,shell.tail]] : [[1,shell.tail]];
    for (const [from,to] of spans)
      mesh(skin,'Sculpted side with recessed wheel arches',surfacePatch(Math.ceil((from-to)*34),7,(u,v) =>
        shell.side(side,T.MathUtils.lerp(from,to,side>0 ? u : 1-u),v)),vehiclePaint);
    mesh(skin,'Rolled cabin belt shoulder',surfacePatch(6,30,(u,v) => {
      const z = T.MathUtils.lerp(bonnet,glassBack,v);
      const margin = Math.min(.97,flank / Math.abs(shell.side(1,z,1)[0]));
      const x = side*T.MathUtils.lerp(margin,1,side>0 ? u : 1-u);
      const [px,y,pz] = shell.top(x,z);
      return [px,T.MathUtils.lerp(shell.shoulder(z)+.015,y,(Math.abs(x)-margin)/(1-margin)),pz];
    }),vehiclePaint);
  }
  for (const [name,from,to] of [['Crowned bonnet',1,bonnet],['Rear deck stamping',glassBack,shell.tail]] as const) {
    if (shape === 'pickup' && name === 'Rear deck stamping') continue;
    mesh(skin,name,surfacePatch(16,22,(u,v) => shell.top(u*2-1,T.MathUtils.lerp(from,to,v))),vehiclePaint);
  }
  for (const z of [1,shell.tail]) {
    const front = z === 1;
    mesh(skin,'Rolled end panel',surfacePatch(22,12,(u,v) => shell.face((front ? u : 1-u)*2-1,z,v)),vehiclePaint);
  }
  box(body, 'Sill and chassis crossmember', [width * (shape === 'truck' ? .62 : roadster ? .66 : .77),.156,length * (trailer ? .55 : roadster ? .79 : .89)],
    [0,floor+.062,trailer ? length*.16 : 0], enamel, plateMetal,.057);
  if (trailer) {
    box(trailer,'Separate semi-trailer ladder frame',[width*.78,.21,end*.89],[0,.55,-end*.42],enamel,plateMetal,.058);
    box(trailer,'Trailer side underrun rail',[width*.94,.17,end*.85],[0,.68,-end*.46],enamel,0x6d726c,.035);
    cylinder(trailer,'Fifth-wheel coupling',.26,.28,.095,[0,.69,.02],brightMetal,0x4e514d,20);
  }

  if (!roadster) mesh(body,'Crowned roof pressing',surfacePatch(16,18,(u,v) =>
    shell.canopy(u*2-1,T.MathUtils.lerp(roofFront,roofBack,v))),cabinEnamel,[0,0,0],cabinColor);
  const windowTint = roadster ? 0x6d8c9b : commercial ? 0x183747 : 0x284a5e;
  const sideTint = coach ? 0x132e3e : commercial ? 0x244656 : 0x294553;
  const glazing = fixture(body, 'Cabin glazing', [0,0,0]);
  const windshield = surfacePatch(16,8,(u,v) => shell.windshield(u*2-1,v));
  const wind = mesh(glazing,'Curved laminated windshield',windshield,roadster ? roadsterGlass : tintedGlass);
  const rgb = new T.Color(windowTint);
  windshield.setAttribute('color',new T.Float32BufferAttribute(
    Array.from({ length: windshield.attributes.position.count },() => rgb.toArray()).flat(),3));
  wind.renderOrder = 1;
  if (!roadster) panel(glazing, 'Rear window', [[flank,windowSill(glassBack),glassBack*end],[-flank,windowSill(glassBack),glassBack*end],
    [-roofHalf,roofY,roofBack*end],[roofHalf,roofY,roofBack*end]], shape === 'van' ? 0xffffff : sideTint,
    shape === 'van' ? vehiclePaint : tintedGlass);
  for (const side of [-1,1]) {
    const ox = flank*side, tx = roofHalf*side;
    for (let i = 0; i < bays; i++) {
      const start = i / bays, finish = (i+1) / bays;
      const z = (portion: number) => T.MathUtils.lerp(bonnet,glassBack,portion);
      const top = (portion: number) => T.MathUtils.lerp(roofFront,roofBack,portion)*end;
      const opaque = shape === 'van' && i > 0;
      const doors = shape === 'bus' && side === 1 && i === 0;
      const face = doors ? fixture(body,'Passenger door',[ox,windowSill(z(start)),z(start)*end]) : opaque ? body : glazing;
      const fx = doors ? ox - face.position.x + .023 : ox;
      const fy = doors ? face.position.y : 0;
      const fz = doors ? face.position.z : 0;
      const points: XYZ[] = [[fx,windowSill(z(start))-fy,z(start)*end-fz], [fx,windowSill(z(finish))-fy,z(finish)*end-fz],
        [tx-(doors ? ox : 0),roofY-fy,top(finish)-fz], [tx-(doors ? ox : 0),roofY-fy,top(start)-fz]];
      if (side < 0) points.reverse();
      if (!roadster) panel(face, opaque ? 'Painted rear pillar and privacy panel' : 'Curved side glazing',
        points, opaque ? 0xffffff : sideTint, opaque ? vehiclePaint : tintedGlass);
      if (doors) {
        mesh(face,'Lower folding door panel',surfacePatch(10,7,(u,v) => {
          const [x,y,pz] = shell.side(side,T.MathUtils.lerp(bonnet,doorEnd,u),v);
          return [x-ox,y-fy,pz-fz];
        }),enamel,[0,0,0],coach ? 0x3f5458 : plateMetal);
        box(body,'Recessed boarding step',[width*.32,.084,(bonnet-doorEnd)*end*.87],
          [half*.57,floor+.063,(bonnet+doorEnd)*end*.5],rubber,plateMetal,.023);
        bar(face,'Folding leaf meeting rail',[.035,-nose*.56,(z(finish)*end-fz)*.52],
          [tx-ox,roofY-cabinBase,(top(finish)+top(start))*.5-fz],.021,enamel,plateMetal);
      }
      if (!roadster) bar(body,'Painted windshield / roof frame',
        [ox,windowSill(z(start)),z(start)*end],[tx,roofY,top(start)],commercial ? .044 : .033,cabinEnamel,cabinColor);
      bar(body,'Window weather strip',[ox,windowSill(z(start)),z(start)*end],
        [ox,windowSill(z(finish)),z(finish)*end],commercial ? .020 : .014,rubber,plateMetal);
      const doorZ = z(finish)*end + .057;
      if (!roadster && (!trailer || i === 0)) {
        bar(body, 'Recessed door seam', [side*half*.975,nose*.92,doorZ], [side*half*.963,floor+.12,doorZ], .008, rubber, 0x393b37);
        box(body, 'Door release', [.041,.031,.143], [side*half*.979,nose*.90,doorZ+.16], brightMetal, chrome,.013);
      }
    }
    if (!roadster) bar(body,'Cast rear pillar',[ox,windowSill(glassBack),glassBack*end],[tx,roofY,roofBack*end],.047,cabinEnamel,cabinColor);
    if (!roadster) bar(body,'Roof rail edge',[tx,roofY,roofFront*end],[tx,roofY,roofBack*end],.027,cabinEnamel,cabinColor);
    if (executive) {
      bar(body,'Bright saloon window surround',[ox,windowSill(bonnet)+.025,bonnet*end+.009],[tx,roofY-.013,roofFront*end+.008],
        .013,brightMetal,0xc9cac3);
      bar(body,'Bright side-window header',[tx+side*.011,roofY-.019,roofFront*end],[tx+side*.011,roofY-.019,roofBack*end],
        .012,brightMetal,0xc9cac3);
      bar(body,'Bright rear side-window trim',[ox,windowSill(glassBack)+.021,glassBack*end],[tx,roofY-.020,roofBack*end],
        .012,brightMetal,0xc9cac3);
    }
    const mirrorZ = (bonnet - .074)*end;
    const mirrorY = windowSill(bonnet) + (commercial ? .23 : roadster ? .066 : .11);
    bar(body, 'Wing mirror pedestal', [side*flank*.98,mirrorY-.039,mirrorZ-.018],
      [side*(half+.055),mirrorY,mirrorZ], commercial ? .026 : .016, rubber, plateMetal);
    ellipsoid(body, 'Aerodynamic mirror', commercial ? [.09,.13,.061] : [.092,.046,.058],
      [side*(half+.059),mirrorY,mirrorZ], vehiclePaint, 0xffffff);
    ellipsoid(body,'Wing mirror glass',commercial ? [.071,.103,.012] : [.070,.032,.011],
      [side*(half+.063),mirrorY,mirrorZ-(commercial ? .053 : .048)],brightMetal,0x87999f);
    if (roadster || style === 'supercar') {
      const overSkin = (z: number,v: number,d: number): XYZ => {
        const [x,y,pz] = shell.side(side,z,v);
        return [x+side*d,y,pz];
      };
      const doorOutline: [number,number][] = [[.31,.96],[.34,.78],[.31,.43],[.20,.17],
        [-.12,.13],[-.39,.17],[-.51,.35],[-.49,.65],[-.47,.95]];
      const curve = new T.CatmullRomCurve3(doorOutline.map(([z,v]) => new T.Vector3(...overSkin(z,v,.006))));
      mesh(body,'Pressed sports-door shut line',new T.TubeGeometry(curve,24,.005,5,false),rubber,[0,0,0],0x543335);
      box(body,'Flush sports door pull',[.021,.030,.119],overSkin(-.36,.86,.011),brightMetal,0xb9b8ad,.012);
      mesh(body,'Crescent rear-quarter air inlet',surfacePatch(8,16,(u,v) => {
        const taper = Math.sin(Math.PI*v)**.6;
        const lateral = (side > 0 ? 1-u : u)-.5;
        return overSkin(-.495-.037*Math.cos(Math.PI*v)+lateral*.123*taper,.24+.69*v,.009);
      }),rubber,[0,0,0],0x232426);
    }
    if (executive) {
      const waist = (u: number,v: number) => {
        const [x,y,z] = shell.side(side,T.MathUtils.lerp(.52,-.59,side > 0 ? u : 1-u),.89+v*.031);
        return [x+side*.009,y,z] as XYZ;
      };
      mesh(body,'Satin bright saloon belt moulding',surfacePatch(18,2,waist),brightMetal,[0,0,0],0xb4b2af);
    }
    for (const [z, front] of [[frontAxle,true], [rearAxle,false]] as const) {
      const owner = !front && trailer ? trailer : root;
      wheelAssembly(owner, side*(half - tire*.24), z + (!front && trailer ? .50 : 0), front, tire, tire*(tall || performance ? .70 : .57),
        executive || roadster || style === 'supercar' ? 10 : performance ? 7 : 5,
        performance ? 0xb43b2e : 0x74766e,executive || roadster);
      if (trailer && !front) wheelAssembly(trailer, side*(half - tire*.24), z-.35, false, tire,tire*.58,5,0x77786d);
      if (style === 'tipper' && !front) wheelAssembly(root,side*(half-tire*.24),z+.83,false,tire,tire*.67,5,0x77786d);
      if (!commercial) {
        const cladding = style === 'offroad' || style === 'patrol' || style === 'suv';
        mesh(body,'Raised wheel-arch lip',surfacePatch(22,4,(u,v) => {
          const dz = Math.cos(Math.PI*(side > 0 ? u : 1-u))*tire*(tall ? 1.144 : 1.068);
          const [x,y,pz] = shell.side(side,(z+dz)/end,v*(cladding ? .228 : .137));
          return [x+side*(.012+.015*Math.sin(Math.PI*v)),y+.002,pz];
        }),cladding ? rubber : vehiclePaint,[0,0,0],cladding ? 0x454848 : 0xffffff);
      }
    }
    if (trailer) wheelAssembly(root,side*(half-tire*.24),.39,false,tire,tire*.59,5,0x77786d);
    if (tall) {
      if (shape !== 'pickup') {
        const railY = roofY+(style === 'offroad' ? .129 : .096);
        for (const z of [roofFront*end-.083,roofBack*end+.091])
          bar(body,'Roof rail mounting foot',[tx,roofY-.013,z],[tx,railY,z],.032,rubber,plateMetal);
        bar(body,'Raised black roof rack rail',[tx,railY,roofFront*end-.083],[tx,railY,roofBack*end+.091],.029,rubber,plateMetal);
      }
      box(body, 'Textured side step', [.14,.109,length*.53], [side*half*.93,floor+.015,-.11], rubber, tireBlack,.039);
    }
  }
  box(body, 'Moulded dashboard', [flank*1.91,.18,.31], [0,cabinBase-.05,bonnet*end-.23], rubber, plateMetal,.06);
  const cabin = fixture(body, 'Upholstered cabin', [0,0,0]);
  if (roadster) {
    box(cabin,'Closed dark cockpit tub',[flank*1.97,.104,end*.77],[0,floor+.174,-.10],rubber,0x292624,.046);
    box(cabin,'Upholstered rear cockpit bulkhead',[flank*1.79,.29,.076],[0,nose-.142,-end*.375],fabric,0x32302c,.018);
  }
  const hip = Math.max(floor + (roadster ? .416 : .385), cabinBase + (roofY - cabinBase)*.46 - .62);
  const driverZ = (bonnet-.31)*end;
  const driver = fixture(body, 'Driver seat mount', [-width*.223,hip,driverZ]);
  const headroom = (roadster ? height + .14 : roofY - .028) - hip;
  driver.userData.scale = T.MathUtils.clamp(headroom / .94, .5, .96);
  for (const side of [-1,1]) {
    seat(cabin,side*width*.223,hip-.065,driverZ,width*.299,
      roadster ? 0x9d6e50 : executive ? 0x645c51 : interior,roadster || executive);
    if (!performance && shape !== 'truck') seat(cabin, side*width*.222, floor+.32, glassBack*end+.44, width*.29, interior);
    if (shape === 'bus') for (let n = 1; n < bays-1; n++) {
      seat(cabin, side*width*.275,floor+.35,T.MathUtils.lerp(bonnet,glassBack,n/bays)*end,.33,0x4e6261);
    }
  }
  const wheelZ = Math.min(bonnet*end-.43, driverZ+.52);
  const steeringWheel = fixture(body, 'Interior steering wheel', [-width*.23,cabinBase+.075,wheelZ]);
  steeringWheel.userData.rimRadius = width*.083;
  mesh(steeringWheel, 'Steering wheel rim', new T.TorusGeometry(width*.083,.019,6,16), rubber, [0,0,0], tireBlack);
  box(steeringWheel, 'Steering wheel spoke', [width*.144,.033,.019], [0,0,0], rubber, tireBlack,.012);
  if (roadster || executive) {
    steeringWheel.rotation.x = -.22;
    ellipsoid(steeringWheel,'Leather steering hub',[.061,.052,.024],[0,0,-.005],rubber,plateMetal);
    const dialZ = bonnet*end-.396;
    ellipsoid(cabin,'Curved binnacle hood',[.174,.091,.103],[-width*.23,cabinBase+.068,dialZ],rubber,plateMetal);
    for (const side of [-1,1]) {
      const x = -width*.23+side*.059;
      const dial = mesh(cabin,'Recessed instrument dial',new T.CircleGeometry(.046,24),brightMetal,
        [x,cabinBase+.058,dialZ-.095],0x8b928f);
      dial.rotation.y = Math.PI;
      bar(cabin,'Instrument needle',[x-.007,cabinBase+.052,dialZ-.100],[x+.018,cabinBase+.072,dialZ-.100],.003,fabric,0xbd4a3d);
    }
    box(cabin,'Brushed centre console',[.211,.134,.624],[0,floor+.374,bonnet*end-.69],brightMetal,0x746b62,.035);
    bar(cabin,'Gear selector',[0,floor+.424,bonnet*end-.64],[0,floor+.526,bonnet*end-.67],.017,brightMetal,chrome);
    ellipsoid(cabin,'Leather gear knob',[.032,.043,.033],[0,floor+.533,bonnet*end-.67],rubber,plateMetal);
    for (const side of [-1,1]) box(cabin,'Padded door armrest',[.066,.096,.430],[side*flank*.88,cabinBase-.119,bonnet*end-.53],
      fabric,roadster ? 0x695041 : 0x4c4743,.027);
  }
  bar(body, 'Wiper arm', [-flank*.84,cabinBase+.052,bonnet*end-.037], [-flank*.05,cabinBase+.127,bonnet*end-.12], .012, rubber, tireBlack);
  bar(body, 'Wiper blade', [.07,cabinBase+.06,bonnet*end-.047], [flank*.73,cabinBase+.12,bonnet*end-.105], .010, rubber, tireBlack);
  if (roadster) {
    const windscreenFrame = [
      ...Array.from({length:7}, (_, index) => shell.windshield(-1,index/6)),
      ...Array.from({length:9}, (_, index) => shell.windshield((index+1)/4.5-1,1)),
      ...Array.from({length:6}, (_, index) => shell.windshield(1,1-(index+1)/6)),
    ];
    mesh(body,'Wraparound windscreen frame',new T.TubeGeometry(new T.CatmullRomCurve3(
      windscreenFrame.map(point => new T.Vector3(...point)),false,'catmullrom',.10),32,.026,8,false),
    rubber,[0,0,0],plateMetal);
    mesh(body,'Crescent cockpit surround',surfacePatch(18,8,(u,v) => {
      const side = u*2-1;
      const start = glassBack + .11*side*side;
      const [x,y,z] = shell.top(side*.87,T.MathUtils.lerp(start,glassBack-.12,v));
      return [x,y+.012,z];
    }),rubber,[0,0,0],plateMetal);
    for (const side of [-1,1]) {
      const x = side*width*.227, z = -.21;
      bar(body,'Rollover hoop upright',[x-side*.15,nose,z],[x-side*.15,nose+.267,z],.032,brightMetal,chrome);
      bar(body,'Rollover hoop upright',[x+side*.15,nose,z],[x+side*.15,nose+.267,z],.032,brightMetal,chrome);
      bar(body,'Rollover hoop crown',[x-side*.15,nose+.267,z],[x+side*.15,nose+.267,z],.033,brightMetal,chrome);
    }
  }

  buildFascia(body,trailer,style,spec,shell);
  if (performance) {
    if (shape === 'exotic') {
      box(body,'Moulded low rear spoiler',[width*.78,.073,.21],[0,nose+.026,-end+.21],vehiclePaint,0xffffff,.031);
    }
    if (shape === 'exotic') for(let n=0;n<5;n++) box(body,'Engine cooling louvre',[width*.54,.047,.064],[0,nose+.033,-end*.55-n*.105],rubber,plateMetal,.013);
  }
  if (style === 'muscle') {
    const [,intakeY,intakeZ] = shell.top(0,.661);
    box(body,'Rectangular raised bonnet scoop',[width*.43,.114,.343],[0,intakeY+.033,intakeZ],vehiclePaint,0xffffff,.030);
    box(body,'Dark forward scoop opening',[width*.35,.051,.018],[0,intakeY+.047,intakeZ+.172],rubber,plateMetal,.012);
  }
  if (style === 'offroad') {
    // Center the externally mounted spare over its rear-door carrier.
    const spare = fixture(body,'Spare wheel carrier',[0,nose*.90,-end-.034],Math.PI/2);
    wheel(spare,tire*.83,tire*.48,5,-1);
    const bumper = body.getObjectByName('Front bumper mount') as T.Group;
    for (const side of [-1,1]) {
      bar(bumper,'Tubular brush guard upright',[side*half*.71,-.12,.043],[side*half*.65,.32,.071],.030,rubber,plateMetal);
      bar(body,'Roof rack crossmember support',[side*roofHalf,roofY,.39],[side*roofHalf,roofY+.104,.39],.025,rubber,plateMetal);
    }
    bar(bumper,'Tubular brush guard crossmember',[-half*.65,.32,.071],[half*.65,.32,.071],.028,rubber,plateMetal);
    bar(body,'Roof spotlight rack',[-roofHalf,roofY+.104,.39],[roofHalf,roofY+.104,.39],.029,rubber,plateMetal);
    for (const x of [-.39,-.13,.13,.39]) {
      ellipsoid(body,'Round roof spotlight housing',[.105,.095,.073],[x,roofY+.104,.403],rubber,plateMetal);
      ellipsoid(body,'Round roof spotlight reflector',[.082,.078,.019],[x,roofY+.104,.466],brightMetal,chrome);
    }
    for (let i=0;i<5;i++) {
      const z = T.MathUtils.lerp(roofFront*end-.09,roofBack*end+.095,i/4);
      bar(body,'Trail rack roof crossbar',[-roofHalf,roofY+.127,z],[roofHalf,roofY+.127,z],.021,rubber,plateMetal);
    }
  }
  if (['compact','supermini','suv','offroad','patrol','minibus','bus'].includes(style)) {
    const rearGlassZ = glassBack*end;
    const wiperBase = new T.Vector3(0,windowSill(glassBack)+.039,rearGlassZ-.029);
    const wiperTip = wiperBase.clone().add(new T.Vector3(width*.20,Math.max(.117,(roofY-wiperBase.y)*.29),
      (roofBack*end-rearGlassZ)*.272));
    bar(body,'Rear window wiper',wiperBase.toArray(),wiperTip.toArray(),.012,rubber,tireBlack);
  }
  if (shape === 'pickup') {
    const bedLength = end*(1+glassBack);
    const bedZ = -end+bedLength*.5;
    for (const side of [-1,1]) {
      box(body,'Inner cargo bed wall',[.136,.263,bedLength*.94],[side*half*.87,nose-.039,bedZ],vehiclePaint,0xffffff,.048);
      box(body,'Black bed rail cap',[.106,.025,bedLength*.96],[side*half*.89,nose+.103,bedZ],rubber,plateMetal,.011);
    }
    box(body,'Lined cargo floor',[width*.79,.064,bedLength*.95],[0,nose-.136,bedZ],rubber,plateMetal,.022);
    for (let i=-4;i<=4;i++)
      box(body,'Stamped pickup bed rib',[.037,.025,bedLength*.84],[i*width*.083,nose-.094,bedZ],rubber,0x3a3e40,.009);
    box(body,'Tailgate inner stamping',[width*.87,.251,.102],[0,nose-.025,-end+.15],vehiclePaint,0xffffff,.036);
  }
  if (spec.job || shape === 'truck') fitEquipment(body,trailer,style,shell);
  fitLivery(body,style,spec,shell);
  return body;
}

function fitEquipment(body: T.Group,trailer: T.Group | undefined,style: FleetStyle,shell: ReturnType<typeof coachwork>) {
  const spec = fleet[style];
  const { width,length,height } = spec;
  const end = length/2, half = width/2;
  const equipment = trailer ?? body;
  const center = -end*.42 + (trailer ? .50 : 0);
  if (style === 'tanker') {
    cylinder(equipment,'Cylindrical fuel tank',width*.432,width*.432,length*.54,[0,height*.64,center],brightMetal,0xaeb0a3,26).rotation.x = Math.PI/2;
    for (const side of [-1,1]) {
      ellipsoid(equipment,'Dished tank end',[width*.433,width*.433,.24],[0,height*.64,center+side*length*.27],brightMetal,0xaeb0a3);
    }
    for (const n of [-1,0,1]) cylinder(equipment,'Tank retaining band',width*.438,width*.438,.072,[0,height*.64,center+n*length*.185],enamel,0x626c66,26).rotation.x = Math.PI/2;
    for (const n of [-1,1]) box(equipment,'Tank filler hatch',[.25,.075,.37],[0,height*.64+width*.43,center+n*.95],brightMetal,0x777d80,.03);
    for (const side of [-1,1]) {
      bar(equipment,'Tanker top catwalk rail',[side*.255,height*.64+width*.45,center-length*.25],
        [side*.255,height*.64+width*.45,center+length*.25],.025,brightMetal,chrome);
      box(equipment,'Lower hose storage tube',[.171,.19,length*.45],
        [side*half*.88,.86,center],enamel,0x474e51,.047);
      mesh(equipment,'Red fuel tanker belt',surfacePatch(24,3,(u,v) => {
        const a = T.MathUtils.lerp(-.008,.098,v), radius = width*.439;
        return [side*radius*Math.cos(a),height*.64+radius*Math.sin(a),center+side*(.5-u)*length*.521];
      }),fixedEnamel,[0,0,0],0xc73c34);
      const fuel = mesh(equipment,'Fuel droplet mark',new T.PlaneGeometry(1.38,.57),vehicleMark('fuel'),
        [side*width*.442,height*.64+.17,center-.39]);
      fuel.rotation.y = side*Math.PI/2;
    }
    for (let i=0;i<7;i++) bar(equipment,'Tanker service ladder rung',[-.16,.67+i*.27,center-length*.271-.21],
      [.16,.67+i*.27,center-length*.271-.21],.021,brightMetal,chrome);
  } else if (spec.shape === 'truck') {
    const openBed = style === 'tipper' || style === 'flatbed' || style === 'tow';
    const depth = length*(trailer ? .565 : .49);
    const base = trailer ? .82 : style === 'tipper' || style === 'tow' ? .98 : .94;
    const h = style === 'tipper' ? height*.45 : openBed ? .24 : height-base+.03;
    const cargoColor = style === 'fire' ? 0xb7352c : style === 'refuse' ? 0x4f833e
      : style === 'tipper' ? referencePaint.tipper : openBed ? 0x9c8063 : 0xd1d0c9;
    box(equipment,openBed ? 'Pressed cargo bed floor' : 'Rounded commercial cargo body',
      [width*.94,openBed ? .112 : h,depth],[0,base+(openBed ? .04 : h*.46),center],enamel,cargoColor,style === 'refuse' ? .22 : .085);
    for (const side of [-1,1]) {
      box(equipment,'Steel load bed sill',[.12,.143,depth*.94],[side*half*.84,base-.065,center],enamel,plateMetal,.026);
      box(equipment,'Inset chassis rail',[.121,.225,depth*.92],[side*half*.58,.59,center],enamel,plateMetal,.023);
      if (!trailer) {
        box(body,'Checker plate cab access step',[.176,.073,.42],[side*half*.95,.413,end*.30],brightMetal,0x7f8180,.021);
        box(body,'Commercial wheel splash guard',[.14,.193,.06],[side*half*.92,.63,-spec.wheelbase*.5-spec.tire-.039],
          rubber,plateMetal,.014);
      }
      if (style === 'tipper' || style === 'flatbed') {
        box(equipment,'Open cargo bed side wall',[.113,h*.88,depth*.989],
          [side*half*.88,base+h*.46,center],enamel,cargoColor,.044);
        box(equipment,'Reinforced cargo bed rim',[.149,h*.145,depth],
          [side*half*.89,base+h*.91,center],enamel,cargoColor,.021);
      }
      if (style === 'tipper' || style === 'refuse') for (let n=0;n<5;n++) {
        const rib = box(equipment,'Folded cargo panel brace',[.073,h*.86,.086],
          [side*half*.912,base+h*.45,center+(n-2)*depth/5.6],enamel,cargoColor,.012);
        rib.rotation.x = style === 'tipper' ? -.17 : .09;
      }
      if (style === 'lorry' || style === 'articulated') {
        for (let rib=0;rib<8;rib++)
          box(equipment,'Fine cargo wall pressing',[.015,.019,depth*.947],
            [side*half*.945,base+h*(.10+rib*.104),center],enamel,0xc4c5c0,.005);
      }
      if (style === 'refuse') {
        const mark = mesh(equipment,'Refuse recycling mark',new T.PlaneGeometry(1.5,.70),vehicleMark('recycle'),
          [side*half*.953,base+h*.64,center-.19]);
        mark.rotation.y = side*Math.PI/2;
      }
      if (style === 'fire') {
        box(equipment,'Reflective strip below shutters',[.021,.063,depth*.94],
          [side*half*.944,height*.355,center],fixedEnamel,0xe8c89a,.006);
        for (const panelZ of [center-depth*.24,center+depth*.22]) {
          box(equipment,'Roll-up equipment locker',[.068,.75,depth*.36],[side*half*.94,base+.66,panelZ],enamel,0x8f9392,.032);
          for (let slat=0;slat<7;slat++)
            box(equipment,'Rib of aluminum shutter',[.024,.021,depth*.34],[side*half*.985,base+.40+slat*.085,panelZ],brightMetal,chrome,.006);
        }
      }
    }
    if (style === 'tipper') for (const sign of [-1,1])
      box(equipment,'Hinged tipper end gate',[width*.92,h*.86,.102],[0,base+h*.47,center+sign*depth*.476],enamel,cargoColor,.044);
    if (style === 'tow') {
      for (const side of [-1,1]) {
        bar(equipment,'Painted recovery boom beam',[side*.29,base+.22,center+.31],[0,height-.08,-end+.49],.077,vehiclePaint,0xffffff);
        bar(equipment,'Tow boom hydraulic ram',[side*.19,base+.10,center-.44],[side*.10,height-.46,-end+.84],.041,brightMetal,chrome);
        box(equipment,'Recovery gear locker',[.245,.31,depth*.45],[side*half*.79,base+.12,center],enamel,0x444347,.026);
      }
      bar(equipment,'Tow cable',[0,height-.08,-end+.49],[0,base+.35,-end+.39],.016,rubber,tireBlack);
      axleDisc(equipment,'Winch drum',[0,base+.24,center+.24],.15,.24,0x6f766a);
    }
    if (style === 'fire') {
      for (const side of [-1,1]) bar(equipment,'Fire ladder upright',[side*.247,height+.025,center-depth*.46],[side*.247,height+.025,center+depth*.46],.039,brightMetal,chrome);
      for(let n=0;n<8;n++) bar(equipment,'Fire ladder rung',[-.25,height+.026,center+(n-3.5)*depth*.111],[.25,height+.026,center+(n-3.5)*depth*.111],.022,brightMetal,chrome);
    }
    if (style === 'refuse') {
      box(equipment,'Rear refuse lifting hopper',[width*.79,.78,.22],[0,base+.33,-end+.038],enamel,0x4d6757,.053);
      for (const side of [-1,1])
        bar(equipment,'Hopper lifter hydraulic arm',[side*half*.75,base+.90,-end+.36],
          [side*half*.66,base+.033,-end-.016],.046,brightMetal,chrome);
    }
  }
  if (spec.job === 'taxi') {
    box(body,'Illuminated taxi roof sign',[.52,.185,.236],[0,height+.05,0],enamel,0xe8b938,.043);
  }
  if (spec.job === 'transit') {
    const school = style === 'schoolbus';
    if (!school) {
      box(body,'Rounded rooftop ventilation unit',[width*.58,.16,length*.26],[0,height+.047,-end*.19],fixedEnamel,0x4b9abf,.058);
      for (let i=0;i<7;i++) box(body,'Raised ventilation grille vane',[width*.46,.019,.027],
        [0,height+.136,-end*.19+(i-3)*.083],rubber,0x424b4d,.005);
    } else for (const side of [-1,1]) {
      const [x,y,z] = shell.windshield(side*.79,.89);
      lamp(body,side < 0 ? 'Left indicator' : 'Right indicator',x,y,z+.022,.13,.08,0x933421);
    }
  }
  if (emergency(spec) || style === 'works' || style === 'tow') {
    const [,y,z] = shell.canopy(0,T.MathUtils.lerp(shell.header,shell.rearHeader,.21));
    beacon(body,0,y+.058,z,width*.62,style === 'works' || style === 'tow');
  }
}

export function buildFleetModel(root: T.Group, style: FleetStyle) {
  if (style === 'excavator' || style === 'roller' || style === 'dozer') buildMachinery(root,style);
  else if (fleet[style].shape === 'bike') buildBike(root, style);
  else buildRoadVehicle(root, style);
  root.traverse(node => { if (node instanceof T.Group) batch(node, true); });
  root.traverse(node => { if (node instanceof T.Mesh) node.castShadow = false; });
}

// Bake the same silhouette and service equipment into a handful of draws for distant traffic.
export function buildDistantFleetModel(detail: T.Group) {
  detail.updateMatrixWorld(true);
  const group = new T.Group();
  group.name = 'Distant vehicle';
  const buckets = new Map<T.Material, T.BufferGeometry[]>();
  function append(geometry: T.BufferGeometry, material: T.Material, matrix: T.Matrix4, tint = 0xffffff) {
    geometry.applyMatrix4(matrix);
    if (!geometry.index) {
      const length = geometry.attributes.position.count;
      geometry.setIndex(Array.from({ length }, (_, i) => i));
    }
    if (!geometry.getAttribute('color')) {
      const color = new Float32Array(geometry.attributes.position.count * 3);
      const shade = new T.Color(tint);
      for (let i = 0; i < color.length; i += 3) shade.toArray(color, i);
      geometry.setAttribute('color',new T.BufferAttribute(color,3));
    }
    const bucket = buckets.get(material) ?? [];
    bucket.push(geometry);
    buckets.set(material,bucket);
  }
  function collect(node: T.Object3D) {
    if (node.name === 'Upholstered cabin' || node.name === 'Interior steering wheel') return;
    const wheel = node.userData.distantWheel as DistantWheel | undefined;
    if (wheel) {
      const { radius, width, bicycle } = wheel;
      if (bicycle) {
        const tire = new T.TorusGeometry(radius-.016,.016,4,16).rotateY(Math.PI/2);
        const rim = new T.TorusGeometry(radius-.031,.008,4,16).rotateY(Math.PI/2);
        append(tire,rubber,node.matrixWorld,tireBlack);
        append(rim,brightMetal,node.matrixWorld,chrome);
      } else {
        const section = [[.66,-.48],[.91,-.48],[1,-.28],[1,.28],[.91,.48],[.66,.48]];
        const tire = new T.LatheGeometry(section.map(([r,x])=>new T.Vector2(r*radius,x*width)),16).rotateZ(Math.PI/2);
        const hub = new T.CylinderGeometry(radius*.671,radius*.671,width*1.02,16).rotateZ(Math.PI/2);
        append(tire,rubber,node.matrixWorld,tireBlack);
        append(hub,brightMetal,node.matrixWorld,0x929a9d);
      }
      return;
    }
    if (node instanceof T.Mesh && node.material instanceof T.MeshStandardMaterial && !node.material.map) {
      const material = node.material === tintedGlass || node.material === roadsterGlass ? farGlass : node.material;
      append(node.geometry.clone(),material,node.matrixWorld);
    }
    for (const child of node.children) collect(child);
  }
  collect(detail);
  for (const [material, fragments] of buckets) {
    const geometry = mergeGeometries(fragments);
    if (geometry) group.add(new T.Mesh(geometry, material));
    for (const fragment of fragments) fragment.dispose();
  }
  return group;
}
