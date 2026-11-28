import { MathUtils } from 'three';
import type { XYZ } from './geometry';
import type { FleetModel, FleetStyle } from './vehicle-catalog';

type Profile = {
  // The samples run from the nose through the cowl and wheel arches to the tail.
  widths: readonly number[];
  heights: readonly number[];
  cabin: readonly [cowl: number, header: number, rearHeader: number, tailWindow: number];
  roofWidth: number;
};

const stations = [1, .91, .72, .47, .18, -.21, -.53, -.77, -.92, -1];
const compact: Profile = {
  widths: [.73,.92,.99,1,1,.97,.99,.97,.88,.77],
  heights: [.38,.43,.49,.55,.57,.58,.58,.57,.54,.51],
  cabin: [.51,.16,-.62,-.88], roofWidth: .73,
};
const hatch: Profile = {
  widths: [.76,.91,.99,1,.99,.98,1,.97,.91,.80],
  heights: [.38,.41,.47,.52,.55,.58,.59,.57,.54,.52],
  cabin: [.47,.10,-.62,-.88], roofWidth: .72,
};
const taxi: Profile = { ...hatch, cabin:[.48,.17,-.66,-.92], roofWidth:.77 };
const saloon: Profile = {
  widths: [.80,.94,1,1,.98,.98,1,.98,.93,.81],
  heights: [.42,.45,.48,.53,.56,.58,.60,.55,.52,.48],
  cabin: [.43,.09,-.40,-.67], roofWidth: .70,
};
const exec: Profile = {
  widths: [.80,.96,1,1,.98,.97,1,.99,.93,.83],
  heights: [.45,.49,.52,.55,.57,.58,.60,.57,.55,.51],
  cabin: [.40,.09,-.37,-.66], roofWidth: .71,
};
const crossover: Profile = {
  widths: [.80,.94,1,1,.98,.98,1,.98,.94,.82],
  heights: [.45,.50,.53,.55,.57,.58,.59,.60,.57,.55],
  cabin: [.48,.20,-.63,-.87], roofWidth: .79,
};
const trail: Profile = {
  widths: [.90,.91,.91,.91,.91,.91,.91,.91,.88,.87],
  heights: [.54,.58,.60,.61,.61,.61,.61,.61,.60,.59],
  cabin: [.35,.23,-.76,-.91], roofWidth: .83,
};
const pickup: Profile = {
  widths: [.86,.94,1,1,.99,.97,.98,1,.99,.89],
  heights: [.54,.56,.58,.59,.59,.60,.58,.57,.56,.55],
  cabin: [.45,.18,-.32,-.41], roofWidth: .81,
};
const roadster: Profile = {
  widths: [.73,.88,.98,1,.96,.94,1,1,.94,.82],
  heights: [.41,.46,.565,.60,.63,.65,.70,.69,.62,.57],
  cabin: [.29,-.13,-.38,-.43], roofWidth: .74,
};
const wedge: Profile = {
  widths: [.83,.94,1,1,.95,.95,1,1,.95,.87],
  heights: [.35,.40,.49,.58,.63,.67,.70,.67,.61,.58],
  cabin: [.37,-.12,-.43,-.72], roofWidth: .67,
};
const muscle: Profile = {
  widths: [.86,.95,.99,1,.98,.97,1,1,.92,.86],
  heights: [.49,.51,.52,.54,.57,.60,.63,.61,.59,.53],
  cabin: [.28,-.03,-.50,-.76], roofWidth: .72,
};
const van: Profile = {
  widths: [.79,.91,.97,1,1,1,1,1,.98,.91],
  heights: [.39,.45,.48,.49,.50,.50,.50,.50,.48,.47],
  cabin: [.76,.46,-.88,-.96], roofWidth: .88,
};
const minibus: Profile = { ...van, cabin: [.75,.50,-.86,-.95], roofWidth: .83 };
const cityBus: Profile = {
  widths: [.87,.96,1,1,1,1,1,1,.98,.90],
  heights: [.52,.53,.55,.55,.55,.55,.55,.55,.55,.53],
  cabin: [.94,.80,-.89,-.96], roofWidth: .91,
};
const coach: Profile = { ...cityBus, cabin: [.96,.72,-.86,-.96], roofWidth: .86 };
const school: Profile = {
  widths: [.78,.86,.96,1,1,1,1,1,.96,.89],
  heights: [.44,.48,.53,.55,.55,.55,.55,.55,.54,.52],
  cabin: [.57,.45,-.88,-.96], roofWidth: .88,
};
const lorry: Profile = {
  widths: [.87,.97,1,1,1,.96,.90,.92,.92,.89],
  heights: [.45,.50,.53,.54,.55,.54,.51,.51,.51,.49],
  cabin: [.88,.74,.31,.25], roofWidth: .86,
};
const tractor: Profile = { ...lorry, heights: [.47,.54,.58,.59,.61,.61,.56,.55,.55,.53], cabin: [.95,.84,.20,.15] };
const tow: Profile = { ...pickup, cabin: [.51,.27,.03,-.09] };

const profiles: Partial<Record<FleetStyle, Profile>> = {
  compact, supermini:hatch, sedan:saloon, executive:exec, suv:crossover, offroad:trail, pickup, roadster,
  supercar:wedge, muscle, van, taxi, minibus, bus:cityBus, schoolbus:school, coach,
  lorry, articulated:tractor, tanker:lorry, flatbed:tractor, tipper:lorry, police:saloon, patrol:trail,
  ambulance:van, fire:lorry, tow, refuse:lorry, works:van,
};

function sample(values: readonly number[], z: number) {
  for (let i=1;i<stations.length;i++) {
    if (z < stations[i]) continue;
    const weight = (stations[i-1]-z)/(stations[i-1]-stations[i]);
    return MathUtils.lerp(values[i-1],values[i],weight*weight*(3-2*weight));
  }
  return values[values.length-1];
}

export function coachwork(style: FleetStyle, spec: FleetModel, frontAxle: number, rearAxle: number) {
  const profile = profiles[style] ?? compact;
  const { width, length, height, tire, shape } = spec;
  const half = width/2, end = length/2;
  const truck = shape === 'truck';
  const tall = shape === 'suv' || shape === 'pickup';
  const commercial = truck || shape === 'bus' || shape === 'van';
  const [cowl,header,rearHeader,tailWindow] = profile.cabin;
  const tail = truck ? tailWindow-.10 : -1;
  const sill = tire * (tall ? .82 : truck ? .75 : .54);
  const shoulder = (z: number) => sample(profile.heights,z)*height;
  const breadth = (z: number) => sample(profile.widths,z)*half;
  const rounding = style === 'roadster' ? .52 : style === 'supercar' ? .40 : commercial ? .22 : .31;
  const wrap = (x: number,z: number,v = 1) => {
    const tip = Math.max(0,(Math.abs(z)-.72)/.28);
    const rolledEdge = (commercial ? .046 : .094) * (1 - Math.sin(Math.PI*v*.92)) * (1-v);
    return z*end - Math.sign(z) * tip * (x*x*rounding*.34 + rolledEdge);
  };
  const arch = (z: number) => {
    const d = Math.min(Math.abs(z-frontAxle),Math.abs(z-rearAxle));
    const r = tire*(tall ? 1.16 : 1.08);
    return d < r ? Math.max(sill,tire+Math.sqrt(r*r-d*d)) : sill;
  };
  const top = (x: number,z: number): XYZ => {
    const crown = commercial ? .041 : style === 'roadster' ? .077 : .066;
    const bonnet = MathUtils.smoothstep(z,cowl,1);
    const pressing = z > cowl && (style === 'roadster' || style === 'executive')
      ? (style === 'roadster' ? .021 : .015) * Math.sin(Math.PI*bonnet)
        * Math.exp(-Math.pow((Math.abs(x)-MathUtils.lerp(.68,.48,bonnet))/.09,2))
      : 0;
    return [breadth(z)*x, shoulder(z)+crown*Math.pow(1-x*x,1.15)+pressing,wrap(x,z)];
  };
  const lower = (x: number,z: number,v: number,cap: boolean): XYZ => {
    const edge = top(x,z)[1];
    const bottom = cap ? sill-.015 : Math.min(edge-.036,arch(z*end));
    const recess = tall ? .095 : commercial ? .055 : .115;
    const bulge = 1 - recess*(1-v)**2 + (commercial ? .031 : .068)*Math.sin(Math.PI*v);
    return [x*breadth(z)*bulge, MathUtils.lerp(bottom,edge,v),wrap(x,z,v)];
  };
  const side = (sign: number,z: number,v: number): XYZ => lower(sign,z,v,false);
  const face = (x: number,z: number,v: number): XYZ => lower(x,z,v,true);
  const roof = height-(commercial ? .105 : .087);
  const flank = half*(commercial ? .956 : tall ? .88 : .83);
  const roofHalf = half*profile.roofWidth;
  const windshield = (x: number,v: number): XYZ => {
    const baseY = shoulder(cowl)+.020;
    const roofY = style === 'roadster' ? height*.91 : roof;
    const z = MathUtils.lerp(cowl,header,v)*end;
    return [x * MathUtils.lerp(flank,roofHalf,v),
      MathUtils.lerp(baseY,roofY,v)+.035*(1-x*x),
      z+.078*(1-x*x)+(commercial ? .026 : .046)*Math.sin(Math.PI*v)];
  };
  const canopy = (x: number,z: number): XYZ => {
    const toRear = (header-z)/(header-rearHeader);
    const crown = (1-x*x)*Math.sin(Math.PI*(.16+.68*toRear));
    return [x*roofHalf, roof+(height-roof)*crown, z*end + .078*Math.max(0,1-toRear)*(1-x*x)];
  };
  return { side, face, top, canopy, windshield, cowl, header, rearHeader, tailWindow, tail, sill, shoulder, roof, flank, roofHalf };
}
