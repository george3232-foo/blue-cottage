import { MathUtils } from 'three';
import { atChunk, keyOf, type ChunkPlan, type ParkingSpace } from './city-layout';
import { random } from './geometry';
import { angleDelta, type Handling, type VehicleState } from './vehicle-physics';
import { emergency, fleet, referencePaint, trafficVehicle, type FleetStyle } from './vehicle-catalog';
import { roadTraction, type EnvironmentState } from './environment-state';
import { laneOffset, lanePose, projection, roadCurve, roadGraph, signalColors, type Lane, type Point, type RoadCurve, type RoadPose } from './traffic-roads';
import { nearestNode, shortestLanes } from './city-navigation';

export type FleetSpec = RoadPose & { id: string; style: FleetStyle; color: number; plate: string; label: string };
export type VehicleSignals = { brake: boolean; indicator: number; priority: boolean; horn: number; boarding: boolean };

export type TrafficActor = {
  state: VehicleState;
  handling: Handling;
  halfWidth: number;
  halfLength: number;
  signals: VehicleSignals;
};

type Adapter<T extends TrafficActor> = {
  spawn: (spec: FleetSpec) => T | undefined;
  retire: (actor: T) => void;
  blocked: (actor: T, pose: RoadPose) => boolean;
  collided?: (actor: T, pose: RoadPose) => boolean;
  nearby: (x: number, z: number, range: number) => Iterable<T>;
  moved?: (actor: T) => void;
};
type Trip = {
  lane: Lane; distance: number; curve: RoadCurve; parkedAt?: ParkingSpace; junction?: string;
  reverse?: boolean; courtExit?: RoadCurve;
};
type Driver = {
  style: FleetStyle;
  lane?: Lane;
  next?: Lane;
  rejected?: string;
  s: number;
  trip?: Trip;
  parking?: ParkingSpace;
  leaveAt: number;
  cruise: number;
  waiting: number;
  blocked: number;
  turn: number;
  offset: number;
  passing: number;
  past: string[];
  goal: Point;
  pursuit?: true;
  race?: { lanes: readonly string[]; index: number; starts: number };
};

export const trafficHour = (seconds: number) => (8 + seconds / 75) % 24;
const rangeSquared = (p: Point, q: Point) => (p.x-q.x)**2 + (p.z-q.z)**2;
const turnOf = (a: Lane, b: Lane) => Math.sign(angleDelta(a.yaw,b.yaw));

export function createCityTraffic<T extends TrafficActor>(api: Adapter<T>, mobile: boolean) {
  let environment: EnvironmentState | undefined;
  let pace = 1;
  let headway = .25;
  const rand = random(67739);
  let graph = roadGraph(new Map());
  let plans: ReadonlyMap<string, ChunkPlan> = new Map();
  const drivers = new Map<T,Driver>();
  const junctions = new Map<string,T>();
  const reservedBays = new Map<string,T>();
  const curves = new Map<string,RoadCurve>();
  const idleBays = new Map<string,number>();
  let serial = 0;
  let seconds = 0;
  let elapsed = 0;
  let spawnDelay = 0;
  let crossings: readonly Point[] = [];
  let boarding: ((bay: ParkingSpace, actor: T) => void) | undefined;
  const step = 1 / 40;

  function forget(actor: T) {
    const driver = drivers.get(actor);
    if (!driver) return;
    if (driver.lane && junctions.get(driver.lane.to.id) === actor) junctions.delete(driver.lane.to.id);
    if (driver.trip?.junction && junctions.get(driver.trip.junction) === actor) junctions.delete(driver.trip.junction);
    if (driver.parking && reservedBays.get(driver.parking.id) === actor) reservedBays.delete(driver.parking.id);
    drivers.delete(actor);
    actor.signals.priority = false;
    actor.signals.boarding = false;
    actor.signals.indicator = 0;
  }

  function remove(actor: T) {
    forget(actor);
    api.retire(actor);
  }

  function setPlans(active: ReadonlyMap<string,ChunkPlan>) {
    plans = active;
    graph = roadGraph(plans);
    curves.clear();
    for (const id of idleBays.keys()) if (!graph.bays.has(id)) idleBays.delete(id);
  }

  function findLane(bay: ParkingSpace) {
    const access = bay.curb ?? bay.court;
    if (!access) return undefined;
    const { col,row } = atChunk(bay.x,bay.z);
    const x = col*2 + (access.direction === 1 ? 0 : 1), z = row*2+access.street;
    return graph.lanes.get(`${keyOf(x,z)}>${keyOf(x + access.direction,z)}`);
  }

  function add(actor: T, spec: FleetSpec, lane: Lane | undefined, s: number, parking?: ParkingSpace) {
    const model = fleet[spec.style];
    const turn = rand()*2-1;
    const driver: Driver = { style: spec.style, lane, s, parking, leaveAt: seconds+(parking?.court ? 31 : 8)+rand()*35,
      cruise: .76+rand()*.35, waiting: 0, blocked: 0, turn, offset: 0, passing: 0, past: [], goal: newGoal(actor.state) };
    drivers.set(actor,driver);
    if (parking) {
      reservedBays.set(parking.id,actor);
      idleBays.set(parking.id,seconds+48+rand()*35);
    }
    actor.signals.priority = !parking && emergency(model) && rand() < .75;
    actor.state.speed = parking ? 0 : lane ? Math.min(lane.limit*driver.cruise*.67,model.handling.topSpeed*.78) : 0;
  }

  function newGoal(p: Point) {
    const a = rand()*Math.PI*2, r = 52+rand()*105;
    return { x:p.x+Math.sin(a)*r,z:p.z+Math.cos(a)*r };
  }

  function freeAhead(actor: T, lane: Lane, at: number, distance: number) {
    const p = lanePose(lane,at+distance*.45);
    for (const other of api.nearby(p.x,p.z,distance+5)) {
      if (other === actor) continue;
      const d = projection(lane,other.state)-at;
      if (d < -other.halfLength || d > distance+other.halfLength) continue;
      const sideways = (other.state.x-p.x)*lane.dz - (other.state.z-p.z)*lane.dx;
      if (Math.abs(sideways) < other.halfWidth+actor.halfWidth+.37) return false;
    }
    return true;
  }

  function spawnTraffic(player: Point, forward: Point, quality: number) {
    let rolling = 0, parked = 0, local = 0;
    for (const [actor,driver] of drivers) {
      if (driver.lane || driver.trip) {
        rolling++;
        if (rangeSquared(actor.state,player) < 65**2) local++;
      }
      else parked++;
    }
    const hour = environment?.hour ?? trafficHour(seconds);
    const rush = (hour >= 7 && hour < 10.5) || (hour >= 16 && hour < 19);
    const night = hour > 21 || hour < 6;
    const { col,row } = atChunk(player.x,player.z);
    const district = plans.get(keyOf(col,row))?.district ?? 0;
    const density = Math.min(1,graph.lanes.size/66);
    const target = Math.round((mobile ? 20 : 35) * quality * density * (rush ? 1 : night ? district === 1 ? .67 : .47 : .84)
      * (district === 1 ? 1.09 : 1) * (.72 + .28 * (environment?.activity ?? 1)));
    const parkingTarget = Math.round((mobile ? 10 : 17)*quality);
    const inRange = (p: Point, min: number, max: number) => rangeSquared(p,player) >= min*min && rangeSquared(p,player) <= max*max;
    if (rolling < target) {
      const concentrate = local < (mobile ? 5 : 9);
      const lanes = [...graph.lanes.values()].filter(lane => lane.length > 11 &&
        inRange(lanePose(lane,lane.length*.5),13,concentrate ? 79 : 153));
      for (let tries=0;tries<24 && lanes.length;tries++) {
        const lane = lanes[Math.floor(rand()*lanes.length)];
        const s = (lane.length - 7)*(.14+rand()*.72)+3.5;
        const pose = lanePose(lane,s);
        const ahead = (pose.x-player.x)*forward.x+(pose.z-player.z)*forward.z > 0;
        const min = rolling < 5 ? 18 : concentrate ? ahead ? 39 : 26 : ahead ? 62 : 34;
        if (!inRange(pose,min,concentrate ? 76 : 142)) continue;
        const profile = trafficVehicle(rand,lane.from.plan.district,rush);
        if (night && rand() < .24) Object.assign(profile, { style: 'taxi', color: 0xebad15, label: fleet.taxi.label });
        if (fleet[profile.style].length > 5.9 && (!lane.horizontal || s < 5 || lane.length-s < 7)) continue;
        const spec = { ...profile, ...pose, id:`traffic:${++serial}` };
        const actor = api.spawn(spec);
        if (!actor) continue;
        add(actor,spec,lane,s);
        return;
      }
    }
    if (parked >= parkingTarget) return;
    const available = [...graph.bays.values()].filter(bay => {
      const cooldown = idleBays.get(bay.id);
      return !bay.stop && (cooldown === undefined || seconds > cooldown) && !reservedBays.has(bay.id) &&
        inRange(bay,cooldown !== undefined ? 42 : parked < 5 ? 12 : 21,109);
    });
    for (let tries=0;tries<12 && available.length;tries++) {
      const index = Math.floor(rand()*available.length);
      const bay = available.splice(index,1)[0];
      const { col,row } = atChunk(bay.x,bay.z);
      const profile = trafficVehicle(rand,plans.get(keyOf(col,row))?.district ?? district,false,.51);
      if (fleet[profile.style].length > (bay.curb ? 7.5 : 4.9)) continue;
      const spec = { ...profile, ...bay, id:`parked:${bay.id}:${++serial}` };
      const actor = api.spawn(spec);
      if (!actor) continue;
      add(actor,spec,undefined,0,bay);
      return;
    }
  }

  function chooseTurn(driver: Driver, actor: T, player: Point) {
    const lane = driver.lane!;
    const to = graph.nodes.get(lane.to.id);
    if (!to) return;
    const exits = to.outgoing.filter(candidate => candidate.to.id !== lane.from.id && candidate.id !== driver.rejected);
    const rejected = driver.rejected;
    driver.rejected = undefined;
    if (driver.race) {
      const next = driver.race.lanes[driver.race.index + 1];
      if (next) return to.outgoing.find(exit => exit.id === next);
    }
    if (driver.pursuit) {
      const target = nearestNode(graph.nodes.values(), driver.goal);
      if (target && target !== to) {
        const back = to.outgoing.find(exit => exit.to.id === lane.from.id);
        const next = shortestLanes(to, target, rejected ?? back?.id)?.[0];
        if (next && next.to.id !== lane.from.id) return next;
      }
    }
    if (!exits.length) return;
    const forcedStraight = fleet[driver.style].length >= 6.6 && exits.find(exit => exit.yaw === lane.yaw);
    if (forcedStraight) return forcedStraight;
    if (rangeSquared(actor.state,driver.goal) < 25**2 || rangeSquared(actor.state,player)>118**2) driver.goal = newGoal(player);
    let best: Lane | undefined, bestRank = -Infinity;
    for (const exit of exits) {
      const straight = exit.yaw === lane.yaw;
      const destinationMove = Math.hypot(to.x-driver.goal.x,to.z-driver.goal.z) -
        Math.hypot(exit.to.x-driver.goal.x,exit.to.z-driver.goal.z);
      const score = rand()*3.6 + (straight ? 1.65 : driver.turn*.52 * turnOf(lane,exit))
        + MathUtils.clamp(destinationMove/25,-2.4,2.4) - (driver.past.includes(exit.to.id) ? 3.4 : 0);
      if (score > bestRank) { best = exit; bestRank = score; }
    }
    return best;
  }

  function leader(actor: T, lane: Lane, driver: Driver) {
    let result: T | undefined, distance = Infinity;
    const center = lanePose(lane,driver.s,driver.offset);
    for (const other of api.nearby(center.x,center.z,24)) {
      if (other === actor) continue;
      const ahead = projection(lane,other.state)-driver.s;
      const lateral = (other.state.x-center.x)*lane.dz-(other.state.z-center.z)*lane.dx;
      if (ahead <= .05 || ahead > 24 || Math.abs(lateral)>other.halfWidth+actor.halfWidth+.26) continue;
      const gap = ahead-other.halfLength-actor.halfLength;
      if (gap < distance) { result = other; distance = gap; }
    }
    return { result,distance };
  }

  function canPass(actor: T, driver: Driver, lane: Lane, speed: number, lead: T, gap: number) {
    const leadSpeed = Math.max(0,lead.state.speed);
    if (actor.halfLength > 2.85 || driver.s < 2 || gap > 13 || gap < .42 ||
        (leadSpeed < .6 && !actor.signals.priority && driver.blocked < 1.2)) return false;
    const closingSpeed = speed*1.14-leadSpeed;
    if (closingSpeed < 2.6) return false;
    const travel = Math.max(16, (gap + 2*(actor.halfLength+lead.halfLength) + 2) * speed / closingSpeed);
    if (lane.length-driver.s < travel+9) return false;
    if (lane.from.plan.key === '0,0' || lane.to.plan.key === '0,0') return false;
    const p = lanePose(lane,driver.s,-2*laneOffset);
    const sight = travel + 24;
    for (const other of api.nearby(p.x,p.z,sight)) {
      if (other === actor) continue;
      const ahead = projection(lane,other.state)-driver.s;
      const off = (other.state.x-p.x)*lane.dz-(other.state.z-p.z)*lane.dx;
      if (ahead > -7 && ahead < sight && Math.abs(off)<actor.halfWidth+other.halfWidth+.33) return false;
    }
    return true;
  }

  function approachParking(actor: T, driver: Driver, lane: Lane) {
    if (driver.pursuit || driver.race) return;
    if (driver.parking || driver.s>lane.length-17 || driver.s<2 || driver.passing || actor.signals.priority) return;
    const job = fleet[driver.style].job;
    for (const bay of lane.bays) {
      const at = projection(lane,bay);
      const service = job === 'taxi' || job === 'transit';
      const lead = Math.max(5.8,actor.halfLength*2.2);
      if (at-driver.s < lead + .3 || at-driver.s > lead + 3.6 ||
          reservedBays.has(bay.id) || actor.halfLength>3.8 || (bay.stop && !service)) continue;
      if (rand() > (service ? bay.stop ? .17 : .045 : .009) || api.blocked(actor,bay)) continue;
      reservedBays.set(bay.id,actor);
      driver.parking = bay;
      break;
    }
  }

  function driveSpeed(actor: T, target: number, dt: number, gear = 1) {
    const state = actor.state;
    const change = target-state.speed*gear;
    actor.signals.brake = (change < -.35 && Math.abs(state.speed) > .12) || target < .3;
    const grip = roadTraction(environment, actor.handling.mass, actor.handling.grip);
    state.speed += gear*MathUtils.clamp(change,-actor.handling.brake*.78*grip*dt,actor.handling.acceleration*.70*grip*dt);
  }

  function move(actor: T, pose: RoadPose, distance: number, dt: number) {
    const state = actor.state;
    if (api.blocked(actor,pose)) {
      if (!api.collided?.(actor, pose)) state.speed = 0;
      actor.signals.brake = true;
      return false;
    }
    const turn = angleDelta(state.yaw,pose.yaw);
    Object.assign(state,pose);
    api.moved?.(actor);
    state.wheelTravel += distance;
    state.steer = MathUtils.damp(state.steer,Math.atan(turn * actor.halfLength / (Math.sign(distance)*Math.max(.05,Math.abs(distance)))),10,dt);
    return true;
  }

  function driveTrip(actor: T, driver: Driver, dt: number) {
    const trip = driver.trip!;
    const speed = (trip.junction ? Math.min(5.8,4.3 + actor.handling.grip) : trip.reverse ? 1.85 : 3.45) * pace;
    const remaining = trip.curve.length-trip.distance;
    const gear = trip.reverse ? -1 : 1;
    driveSpeed(actor,trip.parkedAt || trip.reverse ? Math.min(speed,Math.sqrt(Math.max(0,2*4.2*remaining))) : speed,dt,gear);
    const travel = Math.min(remaining,Math.abs(actor.state.speed)*dt);
    if (travel < .00001) return;
    const next = trip.distance + travel;
    const pose = trip.curve.at(next);
    if (trip.reverse) pose.yaw += Math.PI;
    if (!move(actor,pose,gear*(next-trip.distance),dt)) { driver.blocked+=dt; return; }
    driver.blocked = 0;
    trip.distance = next;
    if (next+.035 < trip.curve.length) return;
    if (trip.courtExit) {
      driver.trip = { lane: trip.lane, distance: 0, curve: trip.courtExit };
      actor.state.speed = 0;
      actor.signals.indicator = -1;
      return;
    }
    if (trip.junction && junctions.get(trip.junction) === actor) junctions.delete(trip.junction);
    driver.past.push(trip.lane.from.id);
    if (driver.past.length>6) driver.past.shift();
    driver.trip = undefined;
    driver.next = undefined;
    if (trip.parkedAt) {
      actor.state.speed = 0;
      driver.lane = undefined;
      const service = fleet[driver.style].job === 'transit' || fleet[driver.style].job === 'taxi';
      driver.leaveAt = seconds + (service ? 6 + rand()*5 : 12 + rand()*18);
      actor.signals.indicator = 0;
      actor.signals.brake = service;
      actor.signals.boarding = service;
      if (service) boarding?.(trip.parkedAt, actor);
    } else {
      driver.lane = trip.lane;
      if (driver.race && driver.race.lanes[driver.race.index + 1] === trip.lane.id) driver.race.index++;
      driver.s = trip.distance > 0 && !trip.junction ? projection(trip.lane,actor.state) : 0;
      if (driver.parking) reservedBays.delete(driver.parking.id);
      driver.parking = undefined;
      driver.blocked = 0;
    }
  }

  function beginDeparture(actor: T, driver: Driver) {
    const bay = driver.parking;
    if (!bay || seconds<driver.leaveAt) return;
    const lane = findLane(bay);
    if (!lane) return;
    if (bay.court) {
      const { direction, aisle, driveway } = bay.court;
      for (const other of drivers.values()) {
        const court = other.parking?.court;
        if (other.trip && court?.driveway === driveway && court.aisle === aisle) return;
      }
      const merge = projection(lane,{ x:driveway,z:aisle });
      const exit = Math.min(lane.length-2.8,merge+4.8);
      if (!freeAhead(actor,lane,exit-7,14)) return;
      const backed = { x:bay.x-direction*3.1,z:aisle,yaw:lane.yaw };
      const backing = { ...actor.state,yaw:actor.state.yaw+Math.PI };
      const reverse = roadCurve(backing,{ ...backed,yaw:backed.yaw+Math.PI },3.1);
      const courtExit = roadCurve(backed,lanePose(lane,exit),5.9);
      driver.trip = { distance:0,lane,curve:reverse,reverse:true,courtExit };
      return;
    }
    const at = projection(lane,bay);
    const end = at + Math.min(8.2,lane.length-at-.7);
    if (!freeAhead(actor,lane,at-4,15)) return;
    driver.trip = { distance:0,lane,curve:roadCurve(actor.state,lanePose(lane,end),3.2) };
    actor.signals.indicator = -1;
    actor.signals.boarding = false;
  }

  function rejoin(actor: T, spec: FleetSpec, laneId: string) {
    const lane = graph.lanes.get(laneId);
    if (!lane) return false;
    const at = projection(lane, actor.state);
    const center = lanePose(lane, at);
    const distance = 4.8 + actor.halfLength * .5;
    if (at < 1 || at + distance > lane.length - actor.halfLength - 1 ||
      rangeSquared(center, actor.state) > 1.65 ** 2 || Math.abs(angleDelta(actor.state.yaw, lane.yaw)) > .40 ||
      !freeAhead(actor, lane, at - 1, distance + 5)) return false;
    const curve = roadCurve(actor.state, lanePose(lane, at + distance), distance * .36);
    for (let s = .35; s <= curve.length; s += .35) if (api.blocked(actor, curve.at(s))) return false;
    add(actor, spec, lane, at);
    actor.state.speed = 0;
    drivers.get(actor)!.trip = { lane, curve, distance: 0 };
    return true;
  }

  function driveLane(actor: T, driver: Driver, dt: number, player: Point) {
    const lane = driver.lane!;
    const state = actor.state;
    if (driver.race && seconds < driver.race.starts) return;
    const remaining = lane.length-driver.s;
    const grip = roadTraction(environment, actor.handling.mass, actor.handling.grip);
    const paceBoost = driver.pursuit ? 1.55 : driver.race ? 1.48 : actor.signals.priority ? 1.21 : 1;
    let speed = Math.min(lane.limit * driver.cruise * paceBoost, actor.handling.topSpeed * .92) * pace;
    const nearJunction = remaining < 15+actor.halfLength;
    if (nearJunction && !driver.next) driver.next = chooseTurn(driver,actor,player);
    const next = driver.next;
    const turn = next ? turnOf(lane,next) : 0;
    const { result: lead, distance: gap } = leader(actor,lane,driver);
    let hardStop = Infinity;
    let hasRightOfWay = junctions.get(lane.to.id) === actor;
    if (nearJunction && !hasRightOfWay) {
      const light = signalColors(lane.to,seconds)[lane.horizontal ? 0 : 1];
      const pedestrianCrossing = crossings.some(point => rangeSquared(point,lane.to) < 9**2);
      const stopAt = Math.max(0,remaining-actor.halfLength+.12);
      const approved = (actor.signals.priority || driver.race || (lane.to.signal ? light === 2 : turn === 0 || driver.waiting>.55))
        && !pedestrianCrossing && !junctions.has(lane.to.id) && (!lead || gap > remaining + 1.8);
      const space = next && freeAhead(actor,next,-1,4+actor.halfLength*2);
      if (approved && space && remaining < (turn ? 7.0 : 9+actor.halfLength) && Math.abs(driver.offset) < .4) {
        junctions.set(lane.to.id,actor);
        hasRightOfWay = true;
      } else {
        hardStop = Math.min(hardStop,stopAt);
        if (stopAt < .6 && state.speed<.45) driver.waiting+=dt;
        if (approved && next && !space && driver.waiting > 5 && lane.to.outgoing.length > 2) {
          driver.rejected = next.id;
          driver.next = undefined;
          driver.waiting = 2;
        }
      }
    }
    if (lead) {
      const wanted = Math.max(0,gap-.48-state.speed*headway);
      const ahead = Math.max(0,lead.state.speed*Math.cos(angleDelta(state.yaw,lead.state.yaw)));
      speed = Math.min(speed,Math.sqrt(ahead**2 + 2*actor.handling.brake*.63*grip*wanted));
    }

    let blocked = !!lead && hardStop>7 && state.speed < .85;
    const freeSpeed = Math.min(lane.limit*driver.cruise*(actor.signals.priority ? 1.21 : 1), actor.handling.topSpeed) * pace;
    if (pace > .83 && lead && driver.passing <= seconds && driver.offset > -.2 && canPass(actor,driver,lane,freeSpeed,lead,gap))
      driver.passing = seconds+5.5;
    let offset = driver.passing > seconds && remaining > 8 ? -2*laneOffset : 0;
    if (offset === 0 && driver.offset < -.35 && !freeAhead(actor,lane,driver.s-actor.halfLength,actor.halfLength*2+3)) {
      offset = -2*laneOffset;
    }
    if (offset === 0 && !actor.signals.priority && !nearJunction) {
      for (const other of api.nearby(state.x,state.z,29)) {
        if (!other.signals.priority) continue;
        const approach = drivers.get(other)?.lane;
        if (approach ? approach.id !== lane.id : Math.abs(angleDelta(lane.yaw,other.state.yaw)) > .35) continue;
        const behind = driver.s-projection(lane,other.state);
        const lateral = (other.state.x-state.x)*lane.dz-(other.state.z-state.z)*lane.dx;
        if (behind > -(actor.halfLength+other.halfLength+2) && behind < 27 && Math.abs(lateral) < 4.3) {
          offset = .69;
          speed = Math.min(speed,3.6);
          break;
        }
      }
    }
    if (offset < -1 && driver.offset < -1.75 && !lead) speed = Math.max(speed,Math.min(freeSpeed*1.17,13.8));
    for (const point of crossings) {
      const d = projection(lane,point)-driver.s;
      const center = lanePose(lane,driver.s,driver.offset);
      const side = (point.x-center.x)*lane.dz-(point.z-center.z)*lane.dx;
      if (d>0 && Math.abs(side)<actor.halfWidth+.90) hardStop=Math.min(hardStop,Math.max(0,d-actor.halfLength-.8));
    }
    approachParking(actor,driver,lane);
    let pullAt = Infinity;
    if (driver.parking && !nearJunction) {
      pullAt = projection(lane,driver.parking)-Math.max(5.35,actor.halfLength*2.2);
      if (pullAt < driver.s+.18 && Math.abs(driver.offset)<.2) {
        driver.trip = { distance:0, lane, parkedAt:driver.parking, curve:roadCurve(state,driver.parking,2.9) };
        actor.signals.indicator = 1;
        return;
      }
      if (pullAt-driver.s < 8) speed=Math.min(speed,3.7);
    }
    if (hasRightOfWay && turn) speed=Math.min(speed,5.8);
    if (hardStop !== Infinity) speed=Math.min(speed,Math.sqrt(Math.max(0,2*actor.handling.brake*.59*grip*(hardStop-.06))));
    driveSpeed(actor,speed,dt);
    actor.signals.indicator = nearJunction ? turn : offset < -1 ? -1 : pullAt < Infinity ? 1 : 0;
    const ds = Math.min(state.speed*dt,remaining,hardStop);
    if (ds > .0001) {
      const nextOffset = MathUtils.damp(driver.offset,offset,offset === 0 ? 1.8 : 2.6,dt);
      const pose = lanePose(lane,driver.s+ds,nextOffset);
      pose.yaw += Math.atan2(nextOffset-driver.offset,ds);
      if (move(actor,pose,ds,dt)) {
        driver.s += ds;
        driver.offset = nextOffset;
      } else blocked = true;
    }
    driver.blocked = blocked ? driver.blocked+dt : Math.max(0,driver.blocked-dt*1.6);
    if (driver.blocked>3.1 && seconds-actor.signals.horn>8) actor.signals.horn = seconds;
    if (hasRightOfWay && next && lane.length-driver.s < .025) {
      const id = `${lane.id}/${next.id}`;
      const centered = Math.abs(driver.offset) < .03 && Math.abs(angleDelta(lane.yaw,state.yaw)) < .02;
      let curve = centered ? curves.get(id) : undefined;
      if (!curve) {
        // Right turns have less room than left turns; give long vehicles the wider line.
        curve = roadCurve(state,lanePose(next,0),turn ? (turn > 0 ? 2.35 : 3.7) : 3.4);
        if (centered) curves.set(id,curve);
      }
      driver.trip = { distance:0,lane:next,junction:lane.to.id,curve };
      driver.waiting = 0;
      driver.offset = 0;
      driver.passing = 0;
    }
  }

  function update(dt: number, clock: number, player: Point, forward: Point, quality: number, state?: EnvironmentState) {
    environment = state;
    pace = state ? .48 + state.visibility * .35 + state.traction * .17 : 1;
    headway = state ? .25 + (1 - state.visibility) * .75 + (1 - state.traction) * .48 : .25;
    seconds = clock;
    elapsed = Math.min(.10, elapsed + dt);
    let changed = false;
    while (elapsed >= step) {
      elapsed -= step;
      spawnDelay -= step;
      if (spawnDelay <= 0) { spawnDelay = .26; spawnTraffic(player,forward,quality); }
      for (const [actor,driver] of drivers) {
        const distance = rangeSquared(actor.state,player);
        const { col,row } = atChunk(actor.state.x,actor.state.z);
        const laneGone = driver.lane && !graph.lanes.has(driver.lane.id);
        const gone = distance>157**2 || !plans.has(keyOf(col,row)) || laneGone;
        const stuck = driver.blocked > 14 || (!driver.next && driver.waiting > 8);
        if (gone || (stuck && distance > 54**2)) {
          remove(actor);
          changed = true;
          continue;
        }
        if (driver.trip) driveTrip(actor,driver,step);
        else if (driver.lane) driveLane(actor,driver,step,player);
        else beginDeparture(actor,driver);
        changed ||= !!(driver.lane || driver.trip);
      }
    }
    return changed;
  }

  function special(style: FleetStyle, lane: Lane, s: number, plate: string, label: string) {
    const spec = { ...lanePose(lane, s), style, color: referencePaint[style], id: `dispatch:${++serial}`, plate, label };
    const actor = api.spawn(spec);
    if (!actor) return;
    add(actor, spec, lane, s);
    return { actor, driver: drivers.get(actor)! };
  }

  function dispatch(target: Point | undefined, count: number, player: Point) {
    const units: T[] = [];
    for (const [actor, driver] of drivers) {
      if (!driver.pursuit) continue;
      if (!target || units.length >= count || driver.blocked > 8 || driver.waiting > 9) {
        if (distanceFromPlayer(actor.state, player) > 36 && target) remove(actor);
        else {
          driver.pursuit = undefined;
          driver.goal = newGoal(actor.state);
          actor.signals.priority = false;
        }
        continue;
      }
      driver.goal = target;
      units.push(actor);
    }
    if (!target || units.length >= count) return units;
    const candidates = [...graph.lanes.values()].flatMap(lane => {
      const s = lane.length * .55;
      const pose = lanePose(lane, s);
      const range = distanceFromPlayer(pose, player);
      if (lane.length < 14 || range < 36 || range > 92) return [];
      return [{ lane, s, rank: Math.abs(range - 56) + distanceFromPlayer(lane.to, target) * .6 }];
    }).sort((a, b) => a.rank - b.rank);
    for (const { lane, s } of candidates.slice(0, 12)) {
      const unit = special(units.length ? 'patrol' : 'police', lane, s, 'BC PD', 'Fountain Square police');
      if (!unit) continue;
      unit.driver.pursuit = true;
      unit.driver.goal = target;
      unit.driver.cruise = 1.10;
      unit.actor.signals.priority = true;
      units.push(unit.actor);
      break;
    }
    return units;
  }

  return { update, setPlans, forget, rejoin,
    dispatch,
    startRival(lanes: readonly string[], style: FleetStyle) {
      const lane = graph.lanes.get(lanes[0]);
      if (!lane) return;
      for (const at of [9.5, 12.5, 6.5]) {
        if (at > lane.length - 1.7) continue;
        const entry = special(style, lane, at, 'BC 01', 'Time trial rival');
        if (!entry) continue;
        entry.driver.race = { lanes, index: 0, starts: Infinity };
        entry.driver.cruise = .94;
        entry.actor.state.speed = 0;
        return entry.actor;
      }
    },
    launchRival(actor: T) {
      const race = drivers.get(actor)?.race;
      if (race) race.starts = seconds;
    },
    releaseRival(actor: T) {
      const driver = drivers.get(actor);
      if (driver) {
        driver.race = undefined;
        driver.next = undefined;
      }
    },
    laneOf(actor: T) {
      const driver = drivers.get(actor);
      return !driver?.trip ? driver?.lane?.id : undefined;
    },
    setCrossings(points: readonly Point[]) { crossings=points; },
    onBoarding(callback: (bay: ParkingSpace, actor: T) => void) { boarding=callback; },
    get time() { return seconds; },
    isDriving(actor: T) {
      const driver = drivers.get(actor);
      return Boolean(driver?.lane || driver?.trip);
    },
    junctionFree(id: string) { return !junctions.has(id); },
    get nodes() { return graph.nodes.values(); },
    get count() { return drivers.size; },
  };
}

const distanceFromPlayer = (a: Point, b: Point) => Math.sqrt(rangeSquared(a, b));
