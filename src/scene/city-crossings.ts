import * as T from 'three';
import type { EnvironmentState } from './environment-state';
import { hubKey, type ParkingSpace } from './city-layout';
import { batch, box, cylinder } from './geometry';
import type { Materials } from './materials';
import { townGround } from './neighbourhood-streets';
import { trackPedestrian, type Pedestrian, type PedestrianContact, type PedestrianSpace } from './pedestrian-impact';
import { createTownCharacter } from './town-character';
import { signalColors, type Point, type RoadNode } from './traffic-roads';
import { footprintContact, footprintHitsCircle, type VehicleFootprint } from './vehicle-physics';

type Walker = ReturnType<typeof createTownCharacter>;
type Crossing = { pedestrian: Pedestrian; node: RoadNode; acrossX: boolean; side: number; distance: number; readyAt: number; alarm: number };
type Passenger = { pedestrian: Pedestrian; from: Point; to: Point; progress: number; available: () => boolean };

const colors = [0x9b6750, 0x6f8b68, 0x7c789b, 0xc49d58, 0x537f93];
const signalOn = [0xff392a, 0xffbc24, 0x57ff99].map(color => new T.Color(color));
const signalOff = [0x542727, 0x5e4520, 0x20513c].map(color => new T.Color(color));
const signalLimit = 128;

export function createCityCrossings(materials: Materials, origin: T.Vector3, mobile: boolean) {
  const root = new T.Group();
  root.name = 'Street signals and crossing pedestrians';
  const fitting = new T.Group();
  box(fitting, 'Rounded signal housing', [.28,.68,.22], [0,2.35,0], materials.iron, 0x354244, .046);
  cylinder(fitting, 'Galvanized signal post', .037,.048,2.45, [0,1.18,0], materials.iron, 0x566468, 12);
  box(fitting, 'Pole foot', [.20,.10,.20], [0,.06,0], materials.iron, 0x555d58, .026);
  batch(fitting, true);
  const housings = new T.InstancedMesh((fitting.children[0] as T.Mesh).geometry, materials.iron, signalLimit);
  const bulb = new T.SphereGeometry(.084,12,8).scale(1,1,.46);
  const lenses = new T.InstancedMesh(bulb, new T.MeshBasicMaterial({ toneMapped: false }), signalLimit * 3);
  for (const instances of [housings, lenses]) {
    instances.frustumCulled = false;
    instances.count = 0;
    root.add(instances);
  }
  const transform = new T.Object3D();
  const crossing = new Map<string, Crossing>();
  const passengers: Passenger[] = [];
  const pool: Walker[] = [];
  const present: Point[] = [];
  const posts = new Map<string, VehicleFootprint[]>();
  let castSize = 0;
  let signalsAt = -1;
  const lastCenter = new T.Vector2(Infinity, Infinity);

  function hire() {
    const walker = pool.pop() ?? createTownCharacter(materials.plain, colors[castSize++ % colors.length]);
    root.add(walker.root);
    walker.root.scale.setScalar(.94);
    walker.root.visible = true;
    return walker;
  }

  function release(walker: Walker) {
    walker.root.removeFromParent();
    pool.push(walker);
  }

  function drawSignals(nodes: Iterable<RoadNode>, x: number, z: number, clock: number) {
    let index = 0;
    posts.clear();
    for (const node of nodes) {
      if (!node.signal || Math.hypot(node.x - x, node.z - z) > (mobile ? 70 : 99) || index + 4 > signalLimit) continue;
      const phases = signalColors(node, clock);
      const curb = node.plan.key === hubKey ? 3.47 : 3.59;
      for (const [dx,dz,yaw,phase] of [
        [-1,-1,-Math.PI/2,phases[0]], [1,1,Math.PI/2,phases[0]],
        [1,-1,Math.PI,phases[1]], [-1,1,0,phases[1]],
      ]) {
        transform.rotation.y = yaw;
        transform.position.set(node.x+dx*curb, townGround+.04, node.z+dz*curb);
        const post = { x: transform.position.x, z: transform.position.z, yaw, halfWidth: .10, halfLength: .10, bottom: townGround, top: 2.35 };
        const key = `${Math.floor(post.x / 10)},${Math.floor(post.z / 10)}`;
        let group = posts.get(key);
        if (!group) posts.set(key, group = []);
        group.push(post);
        transform.updateMatrix();
        housings.setMatrixAt(index, transform.matrix);
        transform.position.x += Math.sin(yaw)*.115;
        transform.position.z += Math.cos(yaw)*.115;
        for (let n=0;n<3;n++) {
          transform.position.y = townGround + 2.60 - n * .196;
          transform.updateMatrix();
          lenses.setMatrixAt(index*3+n, transform.matrix);
          lenses.setColorAt(index*3+n, n === phase ? signalOn[n] : signalOff[n]);
        }
        index++;
      }
    }
    housings.count = index;
    lenses.count = index*3;
    housings.instanceMatrix.needsUpdate = lenses.instanceMatrix.needsUpdate = true;
    if (lenses.instanceColor) lenses.instanceColor.needsUpdate = true;
  }

  function positionAt(node: RoadNode, acrossX: boolean, distance: number) {
    if (node.plan.key === hubKey) {
      const x = node.gx === 0 ? (node.gz === 0 ? -13.92 : -14.46) : (node.gz === 0 ? 32.34 : 32.60);
      return { x, z: node.z + distance };
    }
    return { x: node.x + (acrossX ? distance : 4.14), z: node.z + (acrossX ? -4.14 : distance) };
  }

  function update(nodes: Iterable<RoadNode>, x: number, z: number, clock: number, dt: number, reduced: boolean,
    freeJunction: (id: string) => boolean, approaching: (x: number, y: number, z: number, r: number) => boolean,
    pedestrianSpace: PedestrianSpace, environment?: EnvironmentState) {
    root.position.set(-origin.x, 0, -origin.z);
    const refresh = clock - signalsAt > .19 || (lastCenter.x-x)**2 + (lastCenter.y-z)**2 > 12;
    const nearby = refresh ? [...nodes] : [];
    if (refresh) {
      signalsAt = clock;
      lastCenter.set(x, z);
      drawSignals(nearby, x, z, clock);
      const capacity = Math.max(1, Math.round((mobile ? 3 : 6) * (environment?.activity ?? 1)));
      if (crossing.size < capacity) for (const node of nearby) {
        if (Math.hypot(node.x-x,node.z-z) > 62 ||
          crossing.has(node.id) || crossing.size >= capacity) continue;
        const acrossX = node.plan.key !== hubKey && (node.gx + node.gz) % 2 === 0;
        const side = (node.plan.seed + node.gx) % 2 ? -1 : 1;
        const walker = hire();
        walker.root.name = 'Pedestrian at a zebra crossing';
        crossing.set(node.id,{ pedestrian:trackPedestrian(walker),node,acrossX,side,distance:0,readyAt:clock+1+node.offset%6,alarm:0 });
      }
    }
    present.length = 0;
    for (const [id, actor] of crossing) {
      const { node, acrossX, side, pedestrian } = actor;
      const { walker } = pedestrian;
      if (Math.hypot(node.x-x,node.z-z) > 79) {
        release(walker);
        crossing.delete(id);
        continue;
      }
      actor.alarm = Math.max(0, actor.alarm - dt);
      if (pedestrian.recover(dt, reduced, pedestrianSpace)) {
        present.push(pedestrian.point);
        continue;
      }
      const light = signalColors(node,clock)[acrossX ? 1 : 0];
      const rain = environment?.climate.rain ?? 0;
      const available = (environment?.activity ?? 1) > .48 || Math.sin(clock * .34 + node.offset) > .25;
      if (!actor.distance && available && clock >= actor.readyAt && (!node.signal || light === 0) && freeJunction(id)) {
        let clear = true;
        for (const at of [-2.8, -1.53, 0, 1.53, 2.8]) {
          const p = positionAt(node,acrossX,at);
          if (approaching(p.x,.6,p.z,.45)) { clear = false; break; }
        }
        if (clear) actor.distance = .001;
      }
      let gait = 0;
      if (actor.distance > 0) {
        const next = positionAt(node,acrossX,side*(3.84-actor.distance-.56));
        // Pause before a vehicle's swept footprint, even when the driver ignores the signal.
        if (!approaching(next.x,.6,next.z,.36)) gait = dt * (actor.alarm > 0 ? 2.4 : 1.40);
        else if (actor.alarm > 0) {
          const back = positionAt(node, acrossX, side * (3.84 - actor.distance + .50));
          if (!approaching(back.x,.6,back.z,.36)) gait = -Math.min(actor.distance, dt * 2.15);
        }
        actor.distance += gait;
        if (actor.distance >= 7.68) {
          actor.distance = 0;
          actor.side = -side;
          actor.readyAt = clock + 5 + node.offset%8;
        } else present.push(pedestrian.point);
      }
      const point = positionAt(node,acrossX,actor.side*(3.84-actor.distance));
      const yaw = (acrossX ? -actor.side*Math.PI/2 : actor.side > 0 ? Math.PI : 0) + (gait < 0 ? Math.PI : 0);
      walker.pose(Math.abs(gait),actor.alarm > 0,dt,reduced);
      walker.weatherGear(rain > (node.gx % 2 ? .46 : .21), (environment?.temperature ?? 20) < 6 + node.gz % 3,
        reduced ? 0 : (clock * .6 + node.offset) % 1);
      pedestrian.place(point.x,townGround+.06,point.z,yaw);
    }

    for (let i=passengers.length-1;i>=0;i--) {
      const rider = passengers[i];
      const { pedestrian } = rider;
      const nearby = rider.progress < 1 && Math.hypot(rider.to.x-x,rider.to.z-z) <= 70;
      if (nearby && pedestrian.recover(dt, reduced, pedestrianSpace)) continue;
      if (!nearby || !rider.available()) {
        release(pedestrian.walker);
        passengers.splice(i,1);
        continue;
      }
      rider.progress = Math.min(1,rider.progress + dt * .48);
      const t = rider.progress;
      pedestrian.walker.pose(dt*1.12,false,dt,reduced);
      pedestrian.walker.weatherGear(false, (environment?.temperature ?? 20) < 6);
      const px = T.MathUtils.lerp(rider.from.x,rider.to.x,t), pz = T.MathUtils.lerp(rider.from.z,rider.to.z,t);
      const yaw = Math.atan2(rider.to.x-rider.from.x,rider.to.z-rider.from.z);
      pedestrian.place(px,townGround+.08,pz,yaw);
    }
    return refresh || crossing.size > 0 || passengers.length > 0;
  }

  function* nearPosts(x: number, z: number, reach: number) {
    for (let i = Math.floor((x - reach) / 10); i <= Math.floor((x + reach) / 10); i++) {
      for (let j = Math.floor((z - reach) / 10); j <= Math.floor((z + reach) / 10); j++) yield* posts.get(`${i},${j}`) ?? [];
    }
  }

  function blocksPost(x: number, y: number, z: number, radius: number) {
    for (const post of nearPosts(x, z, radius + .14)) {
      if (y < post.top && footprintHitsCircle(post, x, z, radius)) return true;
    }
    return false;
  }

  return {
    root, update, blocksPost, get present() { return present; },
    reactToCrash(x: number, z: number, strength: number, clock: number) {
      for (const actor of crossing.values()) {
        if (Math.hypot(actor.pedestrian.point.x - x, actor.pedestrian.point.z - z) > 3 + strength * 7) continue;
        actor.alarm = 1.15 + strength;
        actor.readyAt = Math.max(actor.readyAt, clock + actor.alarm);
      }
    },
    vehicleContact(body: VehicleFootprint): PedestrianContact | undefined {
      for (const post of nearPosts(body.x, body.z, Math.hypot(body.halfWidth, body.halfLength))) {
        if (body.bottom >= post.top) continue;
        const hit = footprintContact(body, post);
        if (hit) return { ...hit, material: 'metal' };
      }
      for (const { pedestrian } of crossing.values()) {
        const hit = pedestrian.contact(body);
        if (hit) return hit;
      }
      for (const { pedestrian, progress } of passengers) {
        if (progress >= .78) continue;
        const hit = pedestrian.contact(body);
        if (hit) return hit;
      }
    },
    blocks(x: number, y: number, z: number, radius: number) {
      if (blocksPost(x, y, z, radius)) return true;
      for (const { pedestrian } of crossing.values()) if (pedestrian.blocks(x, y, z, radius)) return true;
      return passengers.some(({ pedestrian, progress }) => progress < .78 && pedestrian.blocks(x, y, z, radius));
    },
    board(bay: ParkingSpace, door: Point, available: () => boolean) {
      if (!bay.curb || passengers.length >= 4) return;
      const side = bay.curb.direction;
      const walker = hire();
      walker.root.name = 'Boarding Harbor Loop passenger';
      const from = { x: door.x - side * 1.55, z: door.z - side * .78 };
      const pedestrian = trackPedestrian(walker);
      pedestrian.place(from.x,townGround+.08,from.z,bay.yaw);
      passengers.push({ pedestrian, from, to: door, progress: 0, available });
    },
  };
}
