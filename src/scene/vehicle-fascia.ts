import * as T from 'three';
import { box, ellipsoid, mesh, surfacePatch, type XYZ } from './geometry';
import { fixture } from './neighbourhood-craft';
import type { FleetModel, FleetStyle } from './vehicle-catalog';
import type { coachwork } from './vehicle-coachwork';
import { brightMetal, chrome, numberPlate, rubber, tireBlack, vehicleGlass, vehicleLamp, vehiclePaint } from './vehicle-parts';

type Shell = ReturnType<typeof coachwork>;
type Surface = (x: number, y: number, offset: number) => XYZ;
type Opening = readonly [x: number, y: number, width: number, height: number];
type Fascia = {
  lens: Opening;
  grille?: Opening;
  air: Opening;
  trim: 'black' | 'chrome' | 'slots';
  inlet: 'odds' | 'round' | 'wide' | 'square';
};

const city: Fascia = { lens:[.717,.79,.44,.28], grille:[0,.72,.51,.17], air:[0,.35,1.13,.30], trim:'black', inlet:'round' };
const bubble: Fascia = { lens:[.72,.79,.33,.42], grille:[0,.57,.99,.19], air:[0,.25,1.11,.20], trim:'chrome', inlet:'round' };
const harbor: Fascia = { ...bubble, grille:undefined, air:[0,.37,1.02,.24], trim:'black' };
const touring: Fascia = { lens:[.708,.77,.47,.28], grille:[0,.74,.69,.29], air:[0,.32,1.06,.22], trim:'chrome', inlet:'odds' };
const saloon: Fascia = { lens:[.718,.77,.47,.29], grille:[0,.74,.82,.37], air:[0,.26,1.26,.23], trim:'chrome', inlet:'wide' };
const crossover: Fascia = { lens:[.723,.78,.43,.26], grille:[0,.74,.66,.29], air:[0,.35,1.13,.29], trim:'chrome', inlet:'round' };
const trail: Fascia = { lens:[.76,.80,.33,.38], grille:[0,.77,1.00,.41], air:[0,.31,1.36,.24], trim:'slots', inlet:'square' };
const patrol: Fascia = { lens:[.755,.77,.35,.33], grille:[0,.75,.93,.41], air:[0,.29,1.17,.24], trim:'chrome', inlet:'square' };
const pickup: Fascia = { lens:[.75,.78,.34,.43], grille:[0,.75,.90,.45], air:[0,.31,1.32,.22], trim:'chrome', inlet:'square' };
const sport: Fascia = { lens:[.75,.85,.45,.21], air:[0,.33,1.12,.48], trim:'black', inlet:'wide' };
const exotic: Fascia = { lens:[.75,.86,.46,.20], air:[0,.32,.74,.37], trim:'black', inlet:'wide' };
const muscle: Fascia = { lens:[.72,.79,.41,.37], grille:[0,.77,1.64,.37], air:[0,.32,1.22,.19], trim:'chrome', inlet:'square' };
const van: Fascia = { lens:[.70,.79,.51,.32], grille:[0,.76,.72,.23], air:[0,.41,1.11,.29], trim:'black', inlet:'square' };
const truck: Fascia = { lens:[.74,.47,.40,.27], grille:[0,.69,1.23,.46], air:[0,.23,1.33,.19], trim:'black', inlet:'square' };
const transit: Fascia = { lens:[.75,.60,.39,.23], air:[0,.32,.72,.19], trim:'black', inlet:'odds' };
const school: Fascia = { lens:[.76,.72,.34,.32], grille:[0,.70,1.01,.39], air:[0,.30,1.09,.20], trim:'chrome', inlet:'square' };
const fascia: Partial<Record<FleetStyle,Fascia>> = {
  compact:bubble, supermini:harbor, sedan:touring, executive:saloon, suv:crossover, offroad:trail, pickup,
  roadster:sport, supercar:exotic, muscle, van, taxi:bubble, minibus:van, bus:transit, schoolbus:school,
  coach:transit, lorry:truck, articulated:truck, tanker:truck, flatbed:truck, tipper:truck, police:touring,
  patrol, ambulance:van, fire:truck, tow:pickup, refuse:truck, works:van,
};

const ink = 0x161b20;
const lampChrome = 0xc9d2d6;
const lens = vehicleGlass.clone();
lens.name = 'Clear molded lamp lens';
lens.roughness = .21;

function shape(surface: Surface, [cx,cy,width,height]: Opening, roundness: number, rake: number, offset: number) {
  return surfacePatch(14,4,(u,v) => {
    const side = u*2-1;
    const envelope = Math.sqrt(Math.max(.004,1-side*side));
    const y = cy + (v*2-1) * height*.5 * T.MathUtils.lerp(1,envelope,roundness) + side*rake;
    return surface(cx+side*width*.5,y,offset);
  });
}

function litShape(parent: T.Group,name: string,geometry: T.BufferGeometry,color: number) {
  vehicleLamp(parent,name,0,0,0,1,1,color,true,geometry);
}

function metalPanel(parent: T.Group,name: string,surface: Surface,opening: Opening,roundness: number,
  color: number, material: T.MeshStandardMaterial, offset: number, rake = 0) {
  return mesh(parent,name,shape(surface,opening,roundness,rake,offset),material,[0,0,0],color);
}

function fitHeadlamps(body: T.Group, style: FleetStyle, front: Surface, shell: Shell, design: Fascia) {
  for (const side of [-1,1]) {
    const sculpted = style === 'roadster' || style === 'supercar';
    // The sports cars' light units sit in the bonnet skin. Other vehicles place them in the fascia.
    const surface: Surface = sculpted ? (x,z,d) => {
      const [px,y,pz] = shell.top(x,z);
      return [px,y+d,pz];
    } : front;
    const [x,y,w,h] = style === 'roadster' ? [.692,.863,.43,.145]
      : sculpted ? [.72,.835,.51,.133] : design.lens;
    const taper = sculpted ? (style === 'roadster' ? .96 : .75)
      : design === bubble || design === harbor || style === 'offroad' ? .96 : .25;
    const rake = sculpted ? side*(style === 'roadster' ? -.025 : -.059) : side*.024;
    const aimingSurface: Surface = sculpted ? (x,z,offset)=>surface(x,2*y-z,offset) : surface;
    if (style === 'muscle') {
      for (const dx of [-.127,.127]) {
        const optic: Opening = [side*.61+dx,.774,.194,.302];
        metalPanel(body,'Individual muscle car headlamp seal',front,optic,1,0x505352,rubber,.023);
        const reflector: Opening = [optic[0],optic[1],optic[2]*.84,optic[3]*.88];
        metalPanel(body,'Round muscle car reflector',front,reflector,1,0xe6dabb,lens,.027);
        litShape(body,'Headlamp',shape(front,reflector,1,0,.031),0xe6dabb);
      }
      const signal: Opening = [side*.80,.46,.119,.11];
      metalPanel(body,'Amber front marker',front,signal,.39,0xc58934,lens,.024);
      litShape(body,side<0?'Left indicator':'Right indicator',shape(front,signal,.39,0,.029),0xe5a141);
      continue;
    }
    metalPanel(body,'Headlamp perimeter gasket',aimingSurface,[side*x,y,w,h],taper,ink,rubber,.009,rake);
    metalPanel(body,'Clear swept reflector glass',aimingSurface,[side*x,y,w*.91,h*.79],taper,
      0xb0bfc7,lens,.014,rake);

    const diodes = style === 'executive' || style === 'patrol' || style === 'pickup';
    const count = diodes ? 2 : 1;
    for (let n=0;n<count;n++) {
      const dx = n-(count-1)/2;
      const offset = dx*w*.39;
      const optic: Opening = [side*x+offset,y+rake*(offset/w)*2,w*(count === 2 ? .29 : .43),h*.53];
      metalPanel(body,'Projector reflector surround',aimingSurface,optic,1,lampChrome,brightMetal,.019);
      metalPanel(body,'Darkened projector optic',aimingSurface,[optic[0],optic[1],optic[2]*.54,optic[3]*.57],1,
         0x687885,lens,.023);
      if (style === 'roadster' || style === 'executive')
        metalPanel(body,'Inner reflector glint',aimingSurface,[optic[0]-.025,optic[1]+.014,optic[2]*.27,optic[3]*.25],
          1,0xb3c5ca,lens,.025);
      litShape(body,'Headlamp',shape(aimingSurface,optic,1,0,.026),0xd6e4e5);
    }
    const signalX = side*(x+w*.25);
    const signal: Opening = [signalX,y+rake*(signalX-side*x)*2/w+(sculpted ? 0 : -.043),w*.16,h*.25];
    metalPanel(body,'Amber indicator prism',aimingSurface,signal,.35,sculpted ? 0xc6bcab : 0xb47c37,lens,.020);
    litShape(body,side<0?'Left indicator':'Right indicator',shape(aimingSurface,signal,.35,0,.027),0xbc7a34);
  }
}

function fitGrille(body: T.Group, style: FleetStyle, front: Surface, design: Fascia) {
  const opening = design.grille;
  if (opening) {
    const [x,y,w,h] = opening;
    if (design.trim === 'chrome') {
      metalPanel(body,'Polished grille surround',front,opening,.26,chrome,brightMetal,.013);
      metalPanel(body,'Recessed radiator grille',front,[x,y,w*.93,h*.85],.27,ink,rubber,.018);
    } else if (design.trim === 'black') {
      metalPanel(body,'Recessed radiator grille',front,opening,.30,ink,rubber,.013);
    }
    if (design.trim === 'slots') {
      for (let i=-3;i<=3;i++) {
        metalPanel(body,'Seven-slot stamped grille',front,[i*w*.146,y,w*.098,h*.91],.42,ink,rubber,.018);
      }
    } else if (style === 'executive') {
      for (let blade=-5;blade<=5;blade++)
        metalPanel(body,'Vertical polished grille blade',front,[blade*w*.076,y,w*.031,h*.77],.14,0xbdc4c8,brightMetal,.022);
    } else {
      const bars = style === 'articulated' || style === 'flatbed' ? 4 : 3;
      for (let i=0;i<bars;i++) {
        const shift = (i-(bars-1)/2)*h/(bars+1);
        metalPanel(body,'Radiator slat',front,[0,y+shift,w*.87,h*.026],.10,
          design.trim === 'chrome' ? 0xb2b9bd : 0x494e50,brightMetal,.021);
      }
    }
    metalPanel(body,'Small enamel nose badge',front,[0,y + (style === 'executive' ? h*.60 : 0),.072,.086],
      1,0xb9c0bd,brightMetal,.027);
  }
  metalPanel(body,'Dark recessed lower intake',front,design.air,style === 'roadster' ? .17 : .31,ink,rubber,.014);
  for (const side of [-1,1]) {
    const y = design.air[1], round = design.inlet === 'round';
    const w = style === 'roadster' ? .31 : design.inlet === 'wide' ? .46 : design.inlet === 'odds' ? .26 : .27;
    metalPanel(body,'Separate bumper brake duct',front,[side*.745,y,w,design.air[3]*.82],
      design.inlet === 'square' ? .25 : .62,0x26292b,rubber,.017,side*.033);
    if (round || design.inlet === 'square') {
      metalPanel(body,'Fog light lens',front,[side*.78,y,.126,.119],round ? 1 : .35,0xaeb6b6,lens,.022);
    }
  }
  if (style === 'roadster') {
    const [,y,w,h] = design.air;
    for (const scale of [-.21,0,.21])
      metalPanel(body,'Recessed black intake crossbar',front,[0,y+h*scale,w*.86,h*.043],.20,0x383a3c,rubber,.018);
    metalPanel(body,'Inset roadster bonnet badge',front,[0,.94,.079,.069],.74,0xc8b397,brightMetal,.018);
  }
}

function fitTail(body: T.Group, style: FleetStyle, rear: Surface) {
  const tall = ['compact','supermini','executive','sedan','taxi','suv','offroad','pickup','patrol','van','ambulance','minibus','works','bus','schoolbus'].includes(style);
  const exposed = ['roadster','supercar','muscle','executive','suv'].includes(style);
  for (const side of [-1,1]) {
    if (style === 'roadster') {
      for (const offset of [-.106,.112]) {
        const marker: Opening = [side*(.679+offset),.74,.202,.279];
        metalPanel(body,'Round roadster rear gasket',rear,marker,1,ink,rubber,.013);
        const cell: Opening = [marker[0],marker[1],.165,.221];
        metalPanel(body,'Round roadster rear reflector',rear,cell,1,offset > 0 ? 0xc96324 : 0xb4201f,lens,.018);
        litShape(body,offset < 0 ? 'Tail lamp' : side < 0 ? 'Right indicator' : 'Left indicator',shape(rear,cell,1,0,.024),0xed4024);
        if (offset < 0) litShape(body,'Brake lamp',shape(rear,[cell[0],cell[1],.110,.146],1,0,.028),0xf6241d);
      }
      const reverse: Opening = [side*.615,.313,.15,.067];
      metalPanel(body,'Pale bumper reverse lens',rear,reverse,.57,0xc3c1ad,lens,.021);
      litShape(body,'Reverse lamp',shape(rear,reverse,.57,0,.026),0xffffe1);
      continue;
    }
    const x = side*(tall ? .81 : .717), y = tall ? .71 : .78;
    const w = tall ? .24 : exposed ? .52 : .36;
    const h = tall ? .46 : .21;
    const taper = tall ? .22 : .69;
    metalPanel(body,'Rear lens seal',rear,[x,y,w,h],taper,ink,rubber,.012);
    metalPanel(body,'Moulded ruby tail lens',rear,[x,y,w*.91,h*.79],taper,0xa82224,lens,.018);
    const tail: Opening = [x,y+h*.12,w*.74,h*.17];
    metalPanel(body,'Reflector inside red lens',rear,tail,.60,0xe53b31,lens,.023);
    litShape(body,'Tail lamp',shape(rear,tail,.52,0,.026),0xf62320);
    litShape(body,'Brake lamp',shape(rear,[x,y+h*.225,w*.69,h*.14],.52,0,.026),0xf6241d);
    const turn: Opening = [x+side*w*.16,y-h*.16,w*.38,h*.15];
    metalPanel(body,'Amber rear turn reflector',rear,turn,.45,0xb96427,lens,.024);
    litShape(body,side<0?'Right indicator':'Left indicator',shape(rear,turn,.45,0,.029),0xf39b1f);
    const reverse: Opening = [x-side*w*.23,y-h*.16,w*.27,h*.14];
    metalPanel(body,'White reverse strip',rear,reverse,.40,0xa2a3a1,lens,.024);
    litShape(body,'Reverse lamp',shape(rear,reverse,.40,0,.029),0xffffe1);
  }
  metalPanel(body,'Rear diffuser insert',rear,[0,.18,exposed ? 1.56 : 1.08,.20],.54,ink,rubber,.017);
  if (exposed) for (const side of [-1,1]) {
    const outlet = rear(side*(style === 'supercar' ? .108 : .58),.17,.026);
    ellipsoid(body,'Black exhaust bore',[.048,.035,.013],outlet,rubber,tireBlack);
    mesh(body,'Rolled stainless exhaust tip',new T.TorusGeometry(.044,.009,6,18).scale(1,.82,1),brightMetal,outlet,chrome);
  }
}

export function buildFascia(body: T.Group,trailer: T.Group | undefined,style: FleetStyle,spec: FleetModel,shell: Shell) {
  const design = fascia[style] ?? city;
  const half = spec.width/2, end = spec.length/2;
  const truck = spec.shape === 'truck';
  const face = (sign: number): Surface => (x,v,d) => {
    const [px,y,z] = shell.face(x,sign,v);
    return [px,y,z+sign*d];
  };
  const front = face(1);
  fitGrille(body,style,front,design);
  fitHeadlamps(body,style,front,shell,design);
  const tail = trailer ?? body;
  const rear: Surface = truck ? (x,y,d) => [x*half*.92,.26+y*.43,-end+(trailer ? .50 : 0)-d] : face(-1);
  if (truck) box(tail,'Heavy-duty rear crossmember',[spec.width*.93,.43,.133],
    rear(0,.51,-.066),rubber,0x272b2e,.04);
  fitTail(tail,style,(x,y,d)=>rear(-x,y,d));

  for (const back of [false,true]) {
    const sign = back ? -1 : 1;
    const surface = back ? rear : front;
    const [x,y,z] = surface(0,back ? .39 : .49,.025);
    const owner = back ? tail : body;
    const bumper = fixture(owner,back?'Rear bumper mount':'Front bumper mount',[x,y,z-sign*.031]);
    const utility = style === 'offroad' || style === 'patrol' || style === 'pickup' || truck;
    const anchor = bumper.position;
    const localized: Surface = (px,py,d) => {
      const [cx,cy,cz] = surface(back ? -px : px,py,d);
      return [cx-anchor.x,cy-anchor.y,cz-anchor.z];
    };
    metalPanel(bumper,'Body-contoured bumper lower edge',localized,[0,.105,utility ? 1.66 : 1.45,.143],.60,
      utility ? 0x2a2e32 : 0xffffff,utility ? rubber : vehiclePaint,.021);
    const plate = fixture(bumper,back?'Rear registration':'Front registration',[0,0,0]);
    numberPlate(plate,'BC',[0,0,sign*.036],back,
      Math.min(style === 'roadster' && !back ? .20 : .35,spec.width*.21));
  }
}
