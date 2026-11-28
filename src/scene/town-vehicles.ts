import * as T from 'three';
import type { ChunkPlan } from './city-layout';
import { createCityTraffic, trafficHour, type FleetSpec, type TrafficActor } from './city-traffic';
import type { ScenePart } from './cottage';
import { buildDistantFleetModel, buildFleetModel } from './fleet-models';
import { contactShadow } from './geometry';
import { car, carDimensions, type CarStyle } from './neighbourhood-cars';
import { scooter, scooterDimensions } from './neighbourhood-cycles';
import { townGround } from './neighbourhood-streets';
import { createTownCharacter } from './town-character';
import type { Point, RoadPose } from './traffic-roads';
import { createVehicleAudio } from './vehicle-audio';
import { emergency, fleet, type FleetModel, type FleetStyle } from './vehicle-catalog';
import { paintPlate, vehiclePaint } from './vehicle-parts';
import { footprintHitsCircle, footprintsOverlap, standardHandling, stepVehicle, type DriveInput, type Footprint, type VehicleState } from './vehicle-physics';
import type { WalkWorld } from './walk-world';

type Placement = RoadPose & { id: string; label: string; plate: string };
export type CarSpec = Placement & { style: CarStyle; color: number; walkParking?: RoadPose };
export type VehicleSpec = CarSpec | (Placement & { style: 'scooter' });
type Damage = { front: number; rear: number };
type SavedVehicle = { spec: FleetSpec; pose: RoadPose; damage: Damage };
type Lamp = { mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>; unlit: T.MeshBasicMaterial; lit: T.MeshBasicMaterial };
type Rig = {
  group: T.Group; body: T.Group; wheels: T.Object3D[]; steering: T.Object3D[];
  paint: T.MeshPhysicalMaterial | undefined; plates: { image: HTMLCanvasElement; map: T.Texture; rear: boolean }[];
  lamps: Lamp[]; bumpers: { part: T.Object3D; z: number; front: boolean }[];
  interior: T.Object3D | undefined; trailer: T.Object3D | undefined;
  door: T.Object3D | undefined;
  detail?: T.Group; distant?: T.Group;
  saddle: T.Vector3 | undefined; grips: T.Object3D[];
  stand?: T.Object3D;
};
type Vehicle = TrafficActor & {
  spec: VehicleSpec | FleetSpec; part: ScenePart; rig: Rig; model: FleetModel;
  wheels: T.Object3D[]; scooter?: { rider: ReturnType<typeof createTownCharacter> };
  rideable: boolean; original: boolean; kept: boolean; damage: Damage; flash: number; cell: string;
  lastHorn: number; lastSiren: number;
};

const cellSize = 12;
const vehicleY = townGround + .018;
const bounds = (model: FleetModel) => ({ halfWidth: model.width * .48, halfLength: model.length * .48 });
const lampMaterials = new Map<string, T.MeshBasicMaterial>();
const activeLampColors: Record<string, number> = {
  Headlamp: 0xfff0c8, 'Tail lamp': 0xfa3925, 'Brake lamp': 0xff301a,
  'Reverse lamp': 0xfff9e7, 'Left indicator': 0xffab16, 'Right indicator': 0xffab16,
  'Beacon left': 0xff3727, 'Beacon right': 0x398dff,
};

function litMaterial(color: number) {
  const key = String(color);
  let material = lampMaterials.get(key);
  if (!material) {
    material = new T.MeshBasicMaterial({ color, toneMapped: false });
    lampMaterials.set(key, material);
  }
  return material;
}

function inspectRig(group: T.Group, generated: boolean): Rig {
  const body = group.getObjectByName('Sprung body') as T.Group ?? group;
  const paint = generated ? vehiclePaint.clone() : undefined;
  const rig: Rig = { group, body, paint, plates: [], lamps: [], wheels: [], steering: [], bumpers: [],
    interior: group.getObjectByName('Upholstered cabin'), trailer: group.getObjectByName('Trailer articulation'),
    door: group.getObjectByName('Passenger door'),
    saddle: group.getObjectByName('Rider saddle')?.position, grips: [] };
  group.traverse(node => {
    if (node.name === 'Spinning wheel') rig.wheels.push(node);
    if (node.name === 'Steering knuckle' || node.name === 'Bike handlebars' || node.name === 'Interior steering wheel') rig.steering.push(node);
    if (node.name === 'Front bumper mount' || node.name === 'Rear bumper mount')
      rig.bumpers.push({ part: node, z: node.position.z, front: node.position.z > 0 });
    if (!(node instanceof T.Mesh)) return;
    if (paint && node.material === vehiclePaint) node.material = paint;
    const registration = node.parent?.name;
    if (registration === 'Front registration' || registration === 'Rear registration') {
      const material = node.material.clone() as T.MeshStandardMaterial;
      const image = document.createElement('canvas');
      image.width = 256;
      image.height = 64;
      const map = new T.CanvasTexture(image);
      map.colorSpace = T.SRGBColorSpace;
      material.map = map;
      node.material = material;
      rig.plates.push({ image, map, rear: registration === 'Rear registration' });
    }
    if (node.material instanceof T.MeshBasicMaterial && node.name in activeLampColors) {
      const amber = node.material.color.getHex() === 0xa7580c;
      rig.lamps.push({ mesh: node, unlit: node.material, lit: litMaterial(amber ? 0xffa928 : activeLampColors[node.name]) });
    }
  });
  const left = group.getObjectByName('Left grip'), right = group.getObjectByName('Right grip');
  if (left && right) rig.grips.push(left, right);
  return rig;
}

export function createTownVehicles(world: WalkWorld, authored: readonly VehicleSpec[], chunkKey: (x: number, z: number) => string,
  blocksCity: (body: Footprint) => boolean, material: T.MeshStandardMaterial, mobile = false) {
  const root = new T.Group();
  root.name = 'Town vehicles';
  const originals: Vehicle[] = [];
  const active = new Map<string, Vehicle>();
  const saved = new Map<string, SavedVehicle>();
  const templates = new Map<FleetStyle, T.Group>();
  const pool = new Map<FleetStyle, Rig[]>();
  const spatial = new Map<string, Set<Vehicle>>();
  const audio = createVehicleAudio();
  const rider = createTownCharacter(material, 0x648882);
  rider.root.name = 'Seated rider';
  const npcRiders = new Map<Vehicle, ReturnType<typeof createTownCharacter>>();
  const riderPool: ReturnType<typeof createTownCharacter>[] = [];
  let occupied: Vehicle | undefined;
  let walking = false;
  let plans: ReadonlyMap<string, ChunkPlan> = new Map();
  let clock = 0;
  let player: Point | undefined;
  let headlamps: boolean | undefined;
  let hornAt = -10;
  let lastImpact = -10;

  function index(actor: Vehicle) {
    const { x, z } = actor.state;
    const cell = `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    if (cell === actor.cell) return;
    unindex(actor);
    let bucket = spatial.get(cell);
    if (!bucket) spatial.set(cell, bucket = new Set());
    bucket.add(actor);
    actor.cell = cell;
  }

  function unindex(actor: Vehicle) {
    const old = spatial.get(actor.cell);
    old?.delete(actor);
    if (old?.size === 0) spatial.delete(actor.cell);
    actor.cell = '';
  }

  function* nearby(x: number, z: number, range: number) {
    for (let i = Math.floor((x - range) / cellSize); i <= Math.floor((x + range) / cellSize); i++) {
      for (let j = Math.floor((z - range) / cellSize); j <= Math.floor((z + range) / cellSize); j++) {
        const cell = spatial.get(`${i},${j}`);
        if (cell) for (const actor of cell) {
          if (Math.abs(actor.state.x - x) <= range && Math.abs(actor.state.z - z) <= range) yield actor;
        }
      }
    }
  }

  function obstruction(body: Footprint, actor?: Vehicle) {
    for (const other of nearby(body.x, body.z, body.halfLength + 5.5)) {
      if (other !== actor && footprintsOverlap(body, { ...other.state, halfWidth: other.halfWidth, halfLength: other.halfLength })) return other;
    }
    return undefined;
  }

  function hitsScenery(body: Footprint) {
    return (chunkKey(body.x, body.z) === '0,0' && world.blocksVehicle(body)) || blocksCity(body);
  }

  function add(spec: Vehicle['spec'], model: FleetModel, rig: Rig, original: boolean,
    pose: RoadPose = spec, damage: Damage = { front: 0, rear: 0 }): Vehicle {
    const state: VehicleState = { x: pose.x, z: pose.z, yaw: pose.yaw, speed: 0, steer: 0, wheelTravel: 0, impact: 0 };
    const group = rig.group;
    group.name = spec.label;
    if (original) group.add(contactShadow(model.width * 1.34, model.length * 1.18, -.014));
    root.add(group);
    const part: ScenePart = { id: spec.id, label: spec.label, category: 'Street transport',
      description: spec.style === 'scooter' ? 'A step-through scooter with pressed blue bodywork and a black saddle.'
        : `${spec.label} · ${spec.plate}. Take it for a drive in Walk mode.`,
      group, rest: new T.Vector3(spec.x, vehicleY, spec.z), offset: new T.Vector3() };
    group.userData.part = part;
    const actor: Vehicle = { spec, part, model, rig, state, damage, handling: model.handling, ...bounds(model),
      wheels: rig.wheels, rideable: model.shape === 'bike', original, kept: original, flash: 0, cell: '',
      lastHorn: 0, lastSiren: -10, signals: { brake: false, indicator: 0, priority: false, horn: 0, boarding: false } };
    active.set(spec.id, actor);
    index(actor);
    draw(actor, false);
    return actor;
  }

  function spawn(spec: FleetSpec, old?: SavedVehicle) {
    const model = fleet[spec.style], pose = old?.pose ?? spec;
    const body = { ...pose, ...bounds(model) };
    if (obstruction(body) || (!old && hitsScenery(body))) return;
    if (!old && player && footprintHitsCircle(body, player.x, player.z, .65)) return;
    let rigs = pool.get(spec.style);
    if (!rigs) pool.set(spec.style, rigs = []);
    let rig = rigs.pop();
    if (!rig) {
      let template = templates.get(spec.style);
      if (!template) {
        template = new T.Group();
        const detail = new T.Group();
        detail.name = 'Detailed vehicle';
        buildFleetModel(detail,spec.style);
        const distant = buildDistantFleetModel(detail);
        distant.visible = false;
        template.add(detail,distant,contactShadow(model.width * 1.34, model.length * 1.18, -.014));
        templates.set(spec.style, template);
      }
      rig = inspectRig(template.clone(), true);
      rig.detail = rig.group.getObjectByName('Detailed vehicle') as T.Group;
      rig.distant = rig.group.getObjectByName('Distant vehicle') as T.Group;
    }
    for (const plate of rig.plates) {
      paintPlate(plate.image, spec.plate, plate.rear);
      plate.map.needsUpdate = true;
    }
    const actor = add(spec, model, rig, false, pose, old?.damage);
    actor.kept = Boolean(old);
    return actor;
  }

  function releaseRider(actor: Vehicle) {
    const commuter = npcRiders.get(actor);
    if (!commuter) return;
    commuter.root.removeFromParent();
    npcRiders.delete(actor);
    riderPool.push(commuter);
  }

  function retire(actor: Vehicle) {
    if (actor.original || occupied === actor) return;
    releaseRider(actor);
    unindex(actor);
    active.delete(actor.spec.id);
    actor.rig.group.removeFromParent();
    const rigs = pool.get(actor.spec.style as FleetStyle)!;
    if (rigs.length < (mobile ? 1 : 2)) rigs.push(actor.rig);
    else {
      actor.rig.paint?.dispose();
      for (const plate of actor.rig.plates) plate.map.dispose();
      actor.rig.group.traverse(node => {
        if (node instanceof T.Mesh && node.material.map instanceof T.CanvasTexture &&
          actor.rig.plates.some(plate => node.material.map === plate.map)) node.material.dispose();
      });
    }
  }

  const traffic = createCityTraffic<Vehicle>({
    spawn, retire, nearby, moved: index,
    blocked: (actor, pose) => {
      const body = { ...pose, halfLength: actor.halfLength, halfWidth: actor.halfWidth };
      return !!obstruction(body, actor) || hitsScenery(body) ||
        (!!player && footprintHitsCircle(body, player.x, player.z, .32));
    },
  }, mobile);

  function draw(actor: Vehicle, reduced: boolean, dt = 0) {
    const { rig, state, model, damage } = actor;
    const { group, body } = rig;
    const isOriginalView = actor.original && !walking;
    group.position.set(isOriginalView ? actor.spec.x : state.x, vehicleY, isOriginalView ? actor.spec.z : state.z);
    group.rotation.y = isOriginalView ? actor.spec.yaw : state.yaw;
    if (rig.paint && 'color' in actor.spec) {
      const wear = (actor.spec.color % 7) * .017;
      rig.paint.color.setHex(actor.spec.color).multiplyScalar(1 - wear - Math.max(damage.front, damage.rear) * .29);
      rig.paint.roughness = vehiclePaint.roughness + wear + Math.max(damage.front, damage.rear) * .26;
    }
    if (rig.distant?.visible) return;
    const speed = isOriginalView ? 0 : Math.abs(state.speed);
    const steering = isOriginalView ? 0 : state.steer;
    for (const item of rig.steering) {
      if (item.name === 'Interior steering wheel') item.rotation.z = -steering * 2.6;
      else item.rotation.y = steering;
    }
    for (const wheel of rig.wheels) wheel.rotation.x = isOriginalView ? 0 : state.wheelTravel / model.tire;
    const riding = occupied === actor && !isOriginalView;
    const leaned = actor.rideable && (riding || speed > .3);
    body.rotation.z = leaned || !actor.rideable ? -steering * Math.min(1, speed / 4) * model.handling.lean :
      actor.spec.style === 'scooter' ? -.075 : 0;
    body.position.y = reduced || isOriginalView ? 0 : Math.sin(state.wheelTravel * 2.9) * Math.min(1, speed / 4) * model.handling.suspension;
    actor.flash = Math.max(0, actor.flash - dt * 3);
    body.rotation.x = !reduced && !isOriginalView ? actor.flash * (damage.front >= damage.rear ? -.13 : .13) : 0;
    if (rig.stand) rig.stand.visible = !riding;
    if (actor.scooter) {
      actor.scooter.rider.root.visible = riding;
      if (riding) actor.scooter.rider.sitOnScooter(rig.grips, rig.saddle);
    }
    if (rig.trailer) rig.trailer.rotation.y = T.MathUtils.damp(rig.trailer.rotation.y,
      steering * -Math.min(1, speed * .35) * .58, 4.5, dt);
    if (rig.door) {
      const target = actor.signals.boarding ? .84 : 0;
      rig.door.rotation.y = reduced ? target : T.MathUtils.damp(rig.door.rotation.y,target,8,dt);
    }
    for (const bumper of rig.bumpers) {
      const amount = isOriginalView ? 0 : bumper.front ? damage.front : damage.rear;
      bumper.part.position.z = bumper.z - Math.sign(bumper.z) * amount * .16;
      bumper.part.rotation.x = amount * .39;
      bumper.part.rotation.z = amount * .13;
    }
    const blink = Math.floor(clock * 2.75) % 2 === 0;
    const night = trafficHour(clock) >= 18 || trafficHour(clock) < 7;
    for (const light of rig.lamps) {
      const lit = !isOriginalView && ({
        Headlamp: riding ? headlamps ?? night : night, 'Tail lamp': night || (riding && headlamps === true),
        'Brake lamp': actor.signals.brake, 'Reverse lamp': state.speed < -.14,
        'Left indicator': blink && actor.signals.indicator < 0, 'Right indicator': blink && actor.signals.indicator > 0,
        'Beacon left': actor.signals.priority && (reduced || blink),
        'Beacon right': actor.signals.priority && (reduced || !blink),
      })[light.mesh.name];
      light.mesh.material = lit ? light.lit : light.unlit;
      light.mesh.visible = !light.mesh.userData.litOnly || !!lit;
    }
  }

  for (const spec of authored) {
    const group = new T.Group();
    if (spec.style === 'scooter') {
      const custom = scooter(group, spec.plate);
      const rig = inspectRig(group, false);
      Object.assign(rig, custom);
      add(spec, { ...fleet.vesper, wheelbase: scooterDimensions.frontAxle - scooterDimensions.rearAxle,
        tire: scooterDimensions.tireRadius, width: .75, length: 1.87 }, rig, true);
    } else {
      const shape = carDimensions(spec.style);
      car(group, spec.color, spec.style, spec.plate);
      const service = spec.style === 'delivery' || spec.style === 'service';
      add(spec, { ...fleet[spec.style === 'runabout' ? 'compact' : service ? 'van' : 'supermini'],
        height: 1.43, width: 1.56, length: shape.front - shape.rear, tire: shape.tireRadius,
        handling: { ...standardHandling, topSpeed: service ? 13 : 16 },
        wheelbase: shape.frontAxle - shape.rearAxle }, inspectRig(group, false), true, spec.walkParking ?? spec);
    }
    originals.push(active.get(spec.id)!);
  }

  function updateVisibility(isWalking: boolean, x = 0, z = 0) {
    walking = isWalking;
    if (!walking) { audio.engine(); audio.nearby(); }
    root.position.set(-x, 0, -z);
    for (const actor of active.values()) {
      draw(actor, true);
      actor.rig.group.visible = walking || actor.original;
    }
  }

  function nearest(x: number, z: number, range: number) {
    let best: Vehicle | undefined;
    for (const actor of nearby(x, z, range + 4)) {
      if (Math.abs(actor.state.speed) > .85) continue;
      const { state, halfWidth, halfLength } = actor;
      const d = Math.hypot(state.x - x, state.z - z);
      if (d >= range) continue;
      const body = { ...state, halfWidth, halfLength };
      const floor = world.ground(x, z, townGround);
      let reachable = true;
      const samples = Math.ceil(d / .36);
      for (let i = 1; i < samples; i++) {
        const px = T.MathUtils.lerp(x, state.x, i / samples), pz = T.MathUtils.lerp(z, state.z, i / samples);
        if (footprintHitsCircle(body, px, pz, .23)) break;
        if (world.blocksBody(px, floor, pz, .19)) { reachable = false; break; }
      }
      if (!reachable) continue;
      best = actor;
      range = d;
    }
    return best;
  }

  function enter(actor: Vehicle) {
    if (occupied || Math.abs(actor.state.speed) > .85) return;
    traffic.forget(actor);
    releaseRider(actor);
    occupied = actor;
    actor.kept = true;
    actor.state.speed = 0;
    actor.signals.brake = false;
    if (actor.rig.detail) actor.rig.detail.visible = true;
    if (actor.rig.distant) actor.rig.distant.visible = false;
    headlamps = undefined;
    if (actor.rideable) {
      actor.rig.body.add(rider.root);
      actor.scooter = { rider };
    }
    audio.unlock();
    draw(actor, false);
  }

  function exit() {
    const actor = occupied;
    if (!actor || Math.abs(actor.state.speed) > .8) return;
    const { state, halfWidth, halfLength } = actor;
    const sideX = Math.cos(state.yaw), sideZ = -Math.sin(state.yaw);
    for (const [side, along] of [[-1, 0], [1, 0], [-1, halfLength * .65], [1, halfLength * .65],
      [-1, -halfLength * .65], [1, -halfLength * .65]]) {
      const x = state.x + side * (halfWidth + .60) * sideX + along * Math.sin(state.yaw);
      const z = state.z + side * (halfWidth + .60) * sideZ + along * Math.cos(state.yaw);
      const floor = world.ground(x, z, townGround);
      if (world.blocksBody(x, floor, z, .30)) continue;
      occupied = undefined;
      actor.state.speed = actor.state.steer = 0;
      actor.signals.brake = actor.signals.priority = false;
      actor.scooter?.rider.root.removeFromParent();
      actor.scooter = undefined;
      if (!actor.original) saved.set(actor.spec.id, { spec: actor.spec as FleetSpec,
        pose: { x: state.x, z: state.z, yaw: state.yaw }, damage: actor.damage });
      audio.engine();
      draw(actor, false);
      return { x, z, yaw: state.yaw + side * Math.PI / 2 };
    }
  }

  function update(dt: number, x: number, z: number, input: DriveInput, reduced: boolean, forward = { x: 0, z: -1 }, quality = 1) {
    clock += dt;
    player = occupied ? undefined : { x, z };
    if (occupied) {
      const actor = occupied, { model, state } = actor;
      let hit: Vehicle | undefined;
      const backward = state.speed < 0 || input.throttle < 0;
      const condition = Math.max(actor.damage.front, actor.damage.rear);
      stepVehicle(state, input, dt, model.wheelbase, model.handling.topSpeed * (1 - condition * .22), (x, z, yaw) => {
        const body = { x, z, yaw, halfWidth: actor.halfWidth, halfLength: actor.halfLength };
        hit = obstruction(body, actor);
        return !!hit || hitsScenery(body);
      }, model.handling);
      index(actor);
      actor.signals.brake = input.brake || state.impact > 0 || input.throttle * state.speed < 0;
      if (state.impact > 1.4 && clock - lastImpact > .24) {
        const strength = Math.min(1, state.impact / 11);
        const end = backward ? 'rear' : 'front';
        actor.damage[end] = Math.min(1, actor.damage[end] + strength * .43);
        actor.flash = strength;
        if (hit) {
          hit.flash = strength * .6;
          const end = (state.x - hit.state.x) * Math.sin(hit.state.yaw) + (state.z - hit.state.z) * Math.cos(hit.state.yaw) > 0 ? 'front' : 'rear';
          hit.damage[end] = Math.min(1, hit.damage[end] + strength * .28);
        }
        lastImpact = clock;
        audio.cue('impact', strength, model);
      }
      audio.engine(model, state.speed, input.throttle);
    }
    const changed = traffic.update(dt, clock, { x, z }, forward, quality);
    for (const [id, old] of saved) {
      if (active.has(id) || Math.hypot(x - old.pose.x, z - old.pose.z) > 118 || !plans.has(chunkKey(old.pose.x, old.pose.z))) continue;
      spawn(old.spec, old);
    }
    let audible: Vehicle | undefined, close = 23;
    for (const actor of active.values()) {
      const distance = Math.hypot(actor.state.x - x, actor.state.z - z);
      if (actor !== occupied && actor.kept && !actor.original && distance > 156) {
        retire(actor);
        continue;
      }
      const { rig, signals } = actor;
      rig.group.visible = actor === occupied || distance < (mobile ? 100 : 128);
      if (!rig.group.visible) {
        releaseRider(actor);
        continue;
      }
      const detail = actor === occupied || distance < (mobile ? 26 : 43);
      if (rig.detail) rig.detail.visible = detail;
      if (rig.distant) rig.distant.visible = !detail;
      if (rig.interior) rig.interior.visible = distance < (mobile ? 19 : 29);
      draw(actor, reduced, dt);
      if (actor !== occupied && actor.rideable && rig.grips.length && !actor.kept && detail && traffic.isDriving(actor)) {
        let commuter = npcRiders.get(actor);
        if (!commuter) {
          commuter = riderPool.pop() ?? createTownCharacter(material, 0x956956);
          rig.body.add(commuter.root);
          npcRiders.set(actor, commuter);
        }
        commuter.sitOnScooter(rig.grips, rig.saddle);
      } else releaseRider(actor);
      if (actor !== occupied && distance < 32) {
        const pan = ((actor.state.x - x) * -forward.z + (actor.state.z - z) * forward.x) / 22;
        if (distance < close && Math.abs(actor.state.speed) > .65) { audible = actor; close = distance; }
        if (signals.horn > actor.lastHorn) audio.cue('horn', 1 - distance / 33, actor.model, pan);
        if (signals.priority && clock - actor.lastSiren > 1.15) {
          audio.cue('siren', .75 * (1 - distance / 33), actor.model, pan);
          actor.lastSiren = clock;
        }
      }
      actor.lastHorn = signals.horn;
    }
    if (audible) {
      const side = (audible.state.x-x)*-forward.z + (audible.state.z-z)*forward.x;
      audio.nearby(audible.model,audible.state.speed,.66*(1-close/23)**2,side/14);
    } else audio.nearby();
    return changed || !!occupied;
  }

  return {
    root, traffic, update, updateVisibility, nearest, enter, exit,
    get occupied() { return occupied; },
    get groups() { return originals.map(actor => actor.part.group); },
    syncChunks(activePlans: ReadonlyMap<string, ChunkPlan>) {
      plans = activePlans;
      traffic.setPlans(plans);
    },
    hitsVehicle(x: number, y: number, z: number, radius: number, includeOccupied = false) {
      for (const actor of nearby(x, z, 5 + radius)) {
        if ((!includeOccupied && actor === occupied) || y > vehicleY + actor.model.height + radius) continue;
        if (footprintHitsCircle({ ...actor.state, halfWidth: actor.halfWidth, halfLength: actor.halfLength }, x, z, radius)) return true;
      }
      return false;
    },
    unlockSound: audio.unlock, toggleSound: audio.toggle,
    toggleLights() { if (occupied) headlamps = !(headlamps ?? (trafficHour(clock) >= 18 || trafficHour(clock) < 7)); },
    horn() {
      if (!occupied || clock - hornAt < .45) return;
      audio.unlock();
      audio.cue('horn', .9, occupied.model);
      hornAt = clock;
    },
  };
}
