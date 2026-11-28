import { MathUtils } from 'three';
import { hubKey, keyOf, type ChunkPlan, type ParkingSpace } from './city-layout';
import { angleDelta } from './vehicle-physics';

export type Point = { x: number; z: number };
export type RoadPose = Point & { yaw: number };
export type RoadNode = Point & {
  id: string; plan: ChunkPlan; gx: number; gz: number; signal: boolean; offset: number; outgoing: Lane[];
};
export type Lane = {
  id: string; from: RoadNode; to: RoadNode; start: Point; end: Point; length: number;
  dx: number; dz: number; yaw: number; limit: number; horizontal: boolean; bays: ParkingSpace[];
};

export const laneOffset = 1.53;
const junctionReach = 5.1;

export function roadGraph(plans: ReadonlyMap<string, ChunkPlan>) {
  const nodes = new Map<string, RoadNode>();
  const lanes = new Map<string, Lane>();
  const bays = new Map<string, ParkingSpace>();
  for (const plan of plans.values()) {
    for (const bay of plan.parking) bays.set(bay.id, bay);
    for (const [ix, x] of plan.avenues.entries()) {
      for (const [iz, z] of plan.streets.entries()) {
        const gx = plan.col*2+ix, gz = plan.row*2+iz, id = keyOf(gx,gz);
        nodes.set(id, { id, gx, gz, x: plan.x+x, z: plan.z+z, plan, outgoing: [],
          signal: plan.key === hubKey || (plan.seed + ix*11 + iz*7) % 5 < 3,
          offset: MathUtils.euclideanModulo(gx*2.4 + gz*3.5, 29) });
      }
    }
  }
  for (const from of nodes.values()) {
    for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const to = nodes.get(keyOf(from.gx+dx,from.gz+dz));
      if (!to) continue;
      // The north harbor approaches are narrow scenic roads, with a separate alignment.
      if ((dx === 0 && Math.abs(to.x-from.x) > .05) || (dz === 0 && Math.abs(to.z-from.z) > .05)) continue;
      const length = Math.hypot(to.x-from.x,to.z-from.z) - junctionReach*2;
      if (length < 4) continue;
      const id = `${from.id}>${to.id}`;
      const horizontal = dx !== 0, sameTile = from.plan.key === to.plan.key;
      const start = { x: from.x + dx*junctionReach + dz*laneOffset, z: from.z + dz*junctionReach - dx*laneOffset };
      const end = { x: to.x - dx*junctionReach + dz*laneOffset, z: to.z - dz*junctionReach - dx*laneOffset };
      const lane = { id, from, to, start, end, length, dx, dz, yaw: Math.atan2(dx,dz),
        limit: (horizontal || !sameTile) ? 10.8 : 8.2, horizontal,
        bays: horizontal && sameTile ? from.plan.parking.filter(bay =>
          bay.curb?.direction === dx && Math.abs(bay.z+dx*4.4-from.z) < .05) : [] };
      lanes.set(id,lane);
      from.outgoing.push(lane);
    }
  }
  return { nodes, lanes, bays };
}

export function signalColors(node: RoadNode, seconds: number) {
  const t = (seconds + node.offset) % 29;
  const east = t < 12 ? 2 : t < 13.5 ? 1 : 0;
  const north = t >= 14.5 && t < 26.5 ? 2 : t >= 26.5 && t < 28 ? 1 : 0;
  return [east, north];
}

export function lanePose(lane: Lane, s: number, sideways = 0): RoadPose {
  return { x: lane.start.x + lane.dx*s + lane.dz*sideways, z: lane.start.z + lane.dz*s - lane.dx*sideways, yaw: lane.yaw };
}

export function projection(lane: Lane, p: Point) {
  return (p.x-lane.start.x)*lane.dx + (p.z-lane.start.z)*lane.dz;
}

export type RoadCurve = { length: number; at: (s: number) => RoadPose };

// Sample and cache arc length so turns don't suddenly speed up at their middle.
export function roadCurve(from: RoadPose, to: RoadPose, tangent: number): RoadCurve {
  const ax = Math.sin(from.yaw)*tangent, az = Math.cos(from.yaw)*tangent;
  const bx = Math.sin(to.yaw)*tangent, bz = Math.cos(to.yaw)*tangent;
  const points: (RoadPose & { d: number })[] = [{ ...from, d: 0 }];
  for (let i=1;i<=20;i++) {
    const t=i/20, q=1-t;
    const p = { x: q**3*from.x+3*q*q*t*(from.x+ax)+3*q*t*t*(to.x-bx)+t**3*to.x,
      z: q**3*from.z+3*q*q*t*(from.z+az)+3*q*t*t*(to.z-bz)+t**3*to.z };
    const previous = points[i-1];
    const tx = 3*q*q*ax + 6*q*t*(to.x-bx-from.x-ax) + 3*t*t*bx;
    const tz = 3*q*q*az + 6*q*t*(to.z-bz-from.z-az) + 3*t*t*bz;
    points.push({ ...p, yaw: Math.atan2(tx,tz), d: previous.d + Math.hypot(p.x-previous.x,p.z-previous.z) });
  }
  return {
    length: points[20].d,
    at(s) {
      let i=1;
      while (i<20 && points[i].d<s) i++;
      const a=points[i-1], b=points[i], t=MathUtils.clamp((s-a.d)/Math.max(.001,b.d-a.d),0,1);
      return { x: MathUtils.lerp(a.x,b.x,t), z: MathUtils.lerp(a.z,b.z,t), yaw: a.yaw + angleDelta(a.yaw,b.yaw)*t };
    },
  };
}
