import * as T from 'three';
import { atChunk, hubKey, keyOf, type ChunkPlan } from './city-layout';
import { createCityTraffic, trafficHour, type FleetSpec, type TrafficActor } from './city-traffic';
import type { ScenePart } from './cottage';
import { buildDistantFleetModel, buildFleetModel } from './fleet-models';
import { contactShadow } from './geometry';
import { car, carDimensions, type CarStyle } from './neighbourhood-cars';
import { scooter, scooterDimensions } from './neighbourhood-cycles';
import { townBack, townFront, townGround, townMax, townMin } from './neighbourhood-streets';
import { trackPedestrian, type Pedestrian, type PedestrianContact, type PedestrianSpace, type RiderFall } from './pedestrian-impact';
import { createTownCharacter } from './town-character';
import type { Point, RoadPose } from './traffic-roads';
import { createVehicleAudio } from './vehicle-audio';
import { emergency, fleet, type FleetModel, type FleetStyle } from './vehicle-catalog';
import { inspectDamage, type VehicleDamage } from './vehicle-damage';
import { paintPlate, vehiclePaint } from './vehicle-parts';
import {
  advanceVehicle, circleContact, collisionImpulse, footprintContact, footprintHitsCircle, groundGrip, standardHandling, stepVehicle,
  sweptFootprintNear, vehicleVelocity,
  type Contact, type DriveInput, type GroundSample, type ImpactBody, type VehicleFootprint, type VehicleState,
} from './vehicle-physics';
import type { WalkWorld } from './walk-world';
import type { PropContact } from './world-objects';
import { roadTraction, wantsHeadlights, type EnvironmentState } from './environment-state';
import type { createEnvironmentSurfaces } from './environment-surfaces';

type Placement = RoadPose & { id: string; label: string; plate: string };
export type CarSpec = Placement & { style: CarStyle; color: number; walkParking?: RoadPose };
export type VehicleSpec = CarSpec | (Placement & { style: 'scooter' });
type SavedVehicle = { spec: FleetSpec; pose: RoadPose; damage: VehicleDamage };
type Lamp = { mesh: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>; unlit: T.MeshBasicMaterial; lit: T.MeshBasicMaterial };
type WheelMount = { hub: T.Object3D; x: number; z: number; y: number; sprung: boolean; trailer: boolean; lift: number };
type Driver = ReturnType<typeof createTownCharacter>;
type Pane = { mesh: T.Mesh<T.BufferGeometry, T.MeshPhysicalMaterial>; tint: T.MeshPhysicalMaterial; clear: T.MeshPhysicalMaterial };
type Rig = {
  group: T.Group; body: T.Group; wheels: T.Object3D[]; steering: T.Object3D[];
  mounts: WheelMount[];
  paint: T.MeshPhysicalMaterial | undefined; plates: { image: HTMLCanvasElement; map: T.Texture; rear: boolean }[];
  lamps: Lamp[]; bumpers: { part: T.Object3D; z: number; front: boolean }[];
  interior: T.Object3D | undefined; trailer: T.Object3D | undefined;
  door: T.Object3D | undefined;
  detail?: T.Group; distant?: T.Group;
  saddle: T.Vector3 | undefined; grips: T.Object3D[];
  seat: T.Object3D | undefined; controls: T.Object3D | undefined; panes: Pane[]; clearCabin: boolean;
  stand?: T.Object3D;
  wipers: { pivot: T.Object3D; axis: T.Vector3 }[];
  damageView: ReturnType<typeof inspectDamage>;
};
type Vehicle = TrafficActor & {
  spec: VehicleSpec | FleetSpec; part: ScenePart; rig: Rig; model: FleetModel;
  wheels: T.Object3D[]; driver?: Driver; driverSteer?: number; hadDriver?: boolean; riderLost?: boolean;
  rideable: boolean; original: boolean; kept: boolean; damage: VehicleDamage; flash: number; cell: string;
  lastHorn: number; lastSiren: number;
  inertia: number; displaced: boolean; grip: number;
  rideHeight: number; pitch: number; roll: number; compression: number; springSpeed: number; impactAt: number; smokeAt: number;
  resumeLane?: string; recoverAt?: number;
  wipeCycle?: number; sprayAt?: number;
  reserved?: boolean;
  tow?: Vehicle;
  towAngle?: number;
  carrier?: Vehicle;
};
export type CityContact = PropContact & PedestrianContact;
type VehicleContact = CityContact & { vehicle?: Vehicle };
type CityPhysics = {
  contact(body: VehicleFootprint, firstHit?: boolean): CityContact | undefined;
  terrain?(x: number, z: number): GroundSample;
  strikeProp?(hit: PropContact, car: ImpactBody, height: number): ImpactBody | undefined;
  stepProps?(dt: number, x: number, z: number): boolean;
  effect?(hit: Contact, strength: number, x: number, y: number, z: number): void;
  offense?(severity: number, description: string, at: Point): void;
  smoke?(x: number, y: number, z: number): void;
  throwPlayer?(fall: RiderFall): void;
  tire?(x: number, y: number, z: number, yaw: number, speed: number, weather: EnvironmentState): void;
  surfaces?: ReturnType<typeof createEnvironmentSurfaces>;
};

const cellSize = 12;
const vehicleY = townGround + .018;
const bounds = (model: FleetModel) => ({ halfWidth: model.width * .48, halfLength: model.length * .48 });
const physicsStep = 1 / 120;
const neutral: DriveInput = { throttle: 0, steering: 0, brake: false };
const stopped = (state: VehicleState) => Math.hypot(state.speed, state.slip) <= .8 && Math.abs(state.spin) < .4;
const severity = (damage: VehicleDamage) => Math.max(damage.front, damage.rear, damage.left, damage.right);
const lampMaterials = new Map<string, T.MeshBasicMaterial>();
const clearGlass = new WeakMap<T.MeshPhysicalMaterial, T.MeshPhysicalMaterial>();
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

function inspectRig(group: T.Group, generated: boolean, surfaces?: CityPhysics['surfaces']): Rig {
  const body = (group.getObjectByName('Sprung body') ?? group.getObjectByName('Scooter body') ?? group) as T.Group;
  const paint = generated ? vehiclePaint.clone() : undefined;
  const rig: Rig = { group, body, paint, plates: [], lamps: [], wheels: [], mounts: [], steering: [], bumpers: [],
    interior: group.getObjectByName('Upholstered cabin'), trailer: group.getObjectByName('Trailer articulation'),
    door: group.getObjectByName('Passenger door'),
    seat: group.getObjectByName('Driver seat mount'), panes: [], clearCabin: false,
    controls: group.getObjectByName('Interior steering wheel') ?? group.getObjectByName('Operator grips'),
    saddle: group.getObjectByName('Rider saddle')?.position, grips: [], damageView: inspectDamage(body),
    wipers: (group.getObjectByName('Windshield wipers')?.children ?? [])
      .map(pivot => ({ pivot, axis: new T.Vector3().fromArray(pivot.userData.normal) })) };
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  group.traverse(node => {
    if (node.name === 'Spinning wheel' || node.name.endsWith('scooter wheel')) {
      rig.wheels.push(node);
      const hub = node.name === 'Spinning wheel' && node.position.lengthSq() === 0 ? node.parent! : node;
      const center = new T.Vector3().setFromMatrixPosition(node.matrixWorld).applyMatrix4(inverse);
      let sprung = false, trailer = false;
      for (let parent = hub.parent; parent && parent !== group; parent = parent.parent) {
        sprung ||= parent === body;
        trailer ||= parent === rig.trailer;
      }
      rig.mounts.push({ hub, x: center.x, z: center.z, y: hub.position.y, sprung, trailer, lift: 0 });
    }
    if (node.name === 'Steering knuckle' || node.name === 'Bike handlebars' || node.name === 'Interior steering wheel') rig.steering.push(node);
    if (node.name === 'Front bumper mount' || node.name === 'Rear bumper mount')
      rig.bumpers.push({ part: node, z: node.position.z, front: node.position.z > 0 });
    if (!(node instanceof T.Mesh)) return;
    if (paint && node.material === vehiclePaint) node.material = paint;
    const tint = node.material;
    if (tint instanceof T.MeshPhysicalMaterial && /enamel/i.test(tint.name)) surfaces?.apply(tint, 'paint');
    if (rig.seat && tint instanceof T.MeshPhysicalMaterial && /glass/i.test(tint.name) && tint.opacity > .48 &&
      /windshield|window|glazing|hatch glass/i.test(node.name)) {
      let clear = clearGlass.get(tint);
      if (!clear) {
        clear = tint.clone();
        clear.transparent = true;
        clear.opacity = .43;
        clear.depthWrite = false;
        clearGlass.set(tint, clear);
      }
      surfaces?.apply(tint, 'pane');
      surfaces?.apply(clear, 'pane');
      rig.panes.push({ mesh: node, tint, clear });
    }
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
  city: CityPhysics, material: T.MeshStandardMaterial, mobile = false) {
  const root = new T.Group();
  root.name = 'Town vehicles';
  const originals: Vehicle[] = [];
  const active = new Map<string, Vehicle>();
  const saved = new Map<string, SavedVehicle>();
  const templates = new Map<FleetStyle, T.Group>();
  const pool = new Map<FleetStyle, Rig[]>();
  const spatial = new Map<string, Set<Vehicle>>();
  const drifting = new Set<Vehicle>();
  const audio = createVehicleAudio();
  const playerDriver = createTownCharacter(material);
  const driverPool: Driver[] = [];
  const ejectedRiders = new Set<Pedestrian>();
  let occupied: Vehicle | undefined;
  let walking = false;
  let plans: ReadonlyMap<string, ChunkPlan> = new Map();
  let clock = 0;
  let environment: EnvironmentState | undefined;
  let player: (Point & { floor: number }) | undefined;
  let headlamps: boolean | undefined;
  let hornAt = -10;
  let physicsTime = 0;
  let lastSkid = -10;
  let lastImpactEffect = -10;
  let passenger: Vehicle | undefined;
  let passengerRig: Driver | undefined;
  const drawbar = new T.Mesh(new T.CylinderGeometry(.035, .035, .64, 8), new T.MeshStandardMaterial({ color: 0x444950 }));
  drawbar.name = 'Recovery drawbar';
  drawbar.rotation.x = Math.PI / 2;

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

  function* footprint(actor: Vehicle, pose: RoadPose = actor.state, trailerAngle = actor.rig.trailer?.rotation.y ?? 0) {
    const { x, z, yaw } = pose;
    const { halfWidth, halfLength, rideHeight } = actor;
    const bottom = townGround + .225 + rideHeight;
    const top = vehicleY + actor.model.height + rideHeight;
    if (!actor.rig.trailer) {
      yield { x, z, yaw, halfWidth, halfLength, bottom, top };
      if (actor.tow) {
        yield { ...towPose(actor, actor.tow, pose), bottom, top: vehicleY + actor.tow.model.height + .18 + rideHeight,
          halfWidth: actor.tow.halfWidth, halfLength: actor.tow.halfLength };
      }
      return;
    }
    const cab = (halfLength - .40) / 2;
    yield { x: x + Math.sin(yaw) * cab, z: z + Math.cos(yaw) * cab, yaw, halfWidth,
      halfLength: (halfLength + .40) / 2, bottom, top };
    const trailerYaw = yaw + trailerAngle;
    const distance = .5 - (halfLength - .58) / 2;
    yield { x: x - Math.sin(yaw) * .5 + Math.sin(trailerYaw) * distance,
      z: z - Math.cos(yaw) * .5 + Math.cos(trailerYaw) * distance, yaw: trailerYaw, halfWidth,
      halfLength: (halfLength + .58) / 2, bottom, top };
  }

  function towPose(tow: Vehicle, target: Vehicle, pose: RoadPose) {
    const joint = tow.halfLength + .18;
    const back = target.halfLength + .27;
    const yaw = pose.yaw + (tow.towAngle ?? 0);
    return { x: pose.x - Math.sin(pose.yaw) * joint - Math.sin(yaw) * back,
      z: pose.z - Math.cos(pose.yaw) * joint - Math.cos(yaw) * back, yaw };
  }

  function obstruction(body: VehicleFootprint, actor?: Vehicle, firstHit = false): VehicleContact | undefined {
    let best: VehicleContact | undefined;
    for (const other of nearby(body.x, body.z, Math.hypot(body.halfLength, body.halfWidth) + 5.7)) {
      if (other === actor) continue;
      for (const part of footprint(other)) {
        if (body.top <= part.bottom || body.bottom >= part.top) continue;
        const hit = footprintContact(body, part);
        if (hit && (firstHit || !best || hit.depth > best.depth)) best = { ...hit, vehicle: other, material: 'metal' };
        if (firstHit && hit) return best;
      }
    }
    return best;
  }

  function sceneryContact(body: VehicleFootprint, firstHit = false) {
    const reach = Math.hypot(body.halfWidth, body.halfLength);
    const hub = body.x + reach >= townMin && body.x - reach <= townMax && body.z + reach >= townBack && body.z - reach <= townFront;
    const authored = hub ? world.vehicleContact(body, firstHit) : undefined;
    if (authored && firstHit) return authored;
    const generated = city.contact(body, firstHit);
    return generated && (!authored || generated.depth > authored.depth) ? generated : authored;
  }

  function contactAt(actor: Vehicle, pose: RoadPose, firstHit = false, axle = actor.rig.trailer?.rotation.y ?? 0) {
    let best: VehicleContact | undefined;
    for (const body of footprint(actor, pose, axle)) {
      const vehicleHit = obstruction(body, actor, firstHit);
      if (firstHit && vehicleHit) return vehicleHit;
      const cityHit = sceneryContact(body, firstHit);
      const playerHit = player && player.floor < body.top && player.floor + 1.56 > body.bottom ?
        circleContact(body, player.x, player.z, .29) : undefined;
      for (const hit of [vehicleHit, cityHit, playerHit && { ...playerHit, material: 'person' as const }]) {
        if (hit && (!best || hit.depth > best.depth)) best = hit;
      }
      if (firstHit && best) return best;
      for (const rider of ejectedRiders) {
        const hit = rider.contact(body);
        if (hit && (firstHit || !best || hit.depth > best.depth)) best = hit;
        if (firstHit && hit) return best;
      }
    }
    return best;
  }

  function add(spec: Vehicle['spec'], model: FleetModel, rig: Rig, original: boolean,
    pose: RoadPose = spec, damage: VehicleDamage = { front: 0, rear: 0, left: 0, right: 0, steering: 0 }): Vehicle {
    const state: VehicleState = { x: pose.x, z: pose.z, yaw: pose.yaw, speed: 0, slip: 0, spin: 0, steer: 0, wheelTravel: 0, impact: 0 };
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
      lastHorn: 0, lastSiren: -10, inertia: model.handling.mass * (model.width ** 2 + model.length ** 2) / 12,
      displaced: false, grip: groundGrip[groundAt(state.x, state.z).surface], rideHeight: 0, pitch: 0, roll: 0,
      compression: 0, springSpeed: 0, impactAt: -10, smokeAt: -10,
      signals: { brake: false, indicator: 0, priority: false, horn: 0, boarding: false } };
    active.set(spec.id, actor);
    index(actor);
    draw(actor, false);
    return actor;
  }

  function spawn(spec: FleetSpec, old?: SavedVehicle) {
    if (active.has(spec.id)) return;
    const model = fleet[spec.style], pose = old?.pose ?? spec;
    const body = { ...pose, ...bounds(model), bottom: townGround + .225, top: vehicleY + model.height };
    const checkPlacement = !old || spec.id.startsWith('city:');
    if (obstruction(body, undefined, true) || (checkPlacement && sceneryContact(body, true))) return;
    if (checkPlacement && player && footprintHitsCircle(body, player.x, player.z, .65)) return;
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
      rig = inspectRig(template.clone(), true, city.surfaces);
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

  function hireDriver() {
    return driverPool.pop() ?? createTownCharacter(material, 0x956956);
  }

  function mountDriver(actor: Vehicle, driver: Driver) {
    actor.driver = driver;
    actor.driverSteer = undefined;
    driver.root.name = actor.rideable ? 'Seated rider' : 'Seated driver';
    actor.rig.body.add(driver.root);
  }

  function releaseDriver(actor: Vehicle) {
    if (!actor.driver) return;
    actor.driver.root.removeFromParent();
    if (actor.driver !== playerDriver) driverPool.push(actor.driver);
    actor.driver = undefined;
  }

  function retire(actor: Vehicle) {
    if (actor.original || occupied === actor || active.get(actor.spec.id) !== actor) return;
    if (actor.tow) retire(actor.tow);
    if (actor.carrier) {
      actor.carrier.tow = undefined;
      actor.carrier.towAngle = undefined;
      drawbar.removeFromParent();
    }
    drifting.delete(actor);
    actor.resumeLane = undefined;
    releaseDriver(actor);
    unindex(actor);
    active.delete(actor.spec.id);
    actor.rig.group.removeFromParent();
    actor.rig.group.rotation.set(0, 0, 0);
    actor.rig.damageView.reset();
    for (const joint of [actor.rig.trailer, actor.rig.door]) if (joint) joint.rotation.y = 0;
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
    blocked: (actor, pose) => !!contactAt(actor, pose, true),
    collided: (actor, pose) => {
      const hit = contactAt(actor, pose);
      // Keep routine bumps in queues under the traffic controller. A substantial
      // crash takes the affected vehicles off their rails until they settle.
      if (!hit || Math.abs(actor.state.speed) < (hit.vehicle === occupied ? 1.8 : 5.2)) return false;
      const contact = advanceVehicle(actor.state, pose, at => contactAt(actor, at));
      if (contact) respond(actor, contact);
      index(actor);
      return actor.displaced;
    },
  }, mobile);

  function draw(actor: Vehicle, reduced: boolean, dt = 0) {
    const { rig, state, model, damage } = actor;
    const { group, body } = rig;
    const isOriginalView = actor.original && !walking;
    group.position.set(isOriginalView ? actor.spec.x : state.x, vehicleY + (isOriginalView ? 0 : actor.rideHeight), isOriginalView ? actor.spec.z : state.z);
    group.rotation.y = isOriginalView ? actor.spec.yaw : state.yaw;
    if (rig.paint && 'color' in actor.spec) {
      const wear = (actor.spec.color % 7) * .017;
      const damageLevel = isOriginalView ? 0 : severity(damage);
      rig.paint.color.setHex(actor.spec.color).multiplyScalar(1 - wear - damageLevel * .29);
      rig.paint.roughness = vehiclePaint.roughness + wear + damageLevel * .26;
    }
    const driver = walking ? actor.driver : undefined;
    if (actor.driver) actor.driver.root.visible = Boolean(driver);
    const clear = !!(rig.seat && (driver || passenger === actor));
    if (rig.clearCabin !== clear) {
      rig.clearCabin = clear;
      for (const pane of rig.panes) pane.mesh.material = clear ? pane.clear : pane.tint;
    }
    if (rig.distant?.visible) return;
    const speed = isOriginalView ? 0 : Math.abs(state.speed);
    const steering = isOriginalView ? 0 : state.steer;
    for (const mount of rig.mounts) mount.hub.position.y = mount.y + (isOriginalView ? 0 : mount.lift);
    for (const item of rig.steering) {
      if (item.name === 'Interior steering wheel') item.rotation.z = -steering * 2.6;
      else item.rotation.y = steering;
    }
    for (const wheel of rig.wheels) wheel.rotation.x = isOriginalView ? 0 : state.wheelTravel / model.tire;
    const riding = occupied === actor && !isOriginalView;
    const leaned = actor.rideable && (riding || speed > .3);
    body.rotation.z = (isOriginalView ? 0 : actor.roll) + (leaned || !actor.rideable ? -steering * Math.min(1, speed / 4) * model.handling.lean :
      actor.spec.style === 'scooter' ? -.075 : 0);
    body.position.y = isOriginalView ? 0 : actor.compression +
      (reduced ? 0 : Math.sin(state.wheelTravel * 2.9) * Math.min(1, speed / 4) * model.handling.suspension);
    actor.flash = Math.max(0, actor.flash - dt * 3);
    body.rotation.x = isOriginalView ? 0 : actor.pitch + (!reduced ? actor.flash * (damage.front >= damage.rear ? .095 : -.095) : 0);
    rig.damageView.draw(damage, model, walking);
    if (rig.stand) rig.stand.visible = !driver;
    if (driver && actor.driverSteer !== steering) {
      actor.driverSteer = steering;
      if (actor.rideable) driver.sitOnScooter(rig.grips, rig.saddle);
      else if (rig.seat && rig.controls) driver.sitAtControls(rig.seat, rig.controls);
    }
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
    const automatic = environment ? wantsHeadlights(environment) : trafficHour(clock) >= 18 || trafficHour(clock) < 7;
    const headlight = riding ? headlamps ?? automatic : automatic && traffic.isDriving(actor);
    const rain = walking && !reduced && (riding || traffic.isDriving(actor)) ? environment?.climate.rain ?? 0 : 0;
    if (rig.wipers.length && (rain > .13 || actor.wipeCycle)) {
      const cycle = (actor.wipeCycle ?? 0) + dt * (.38 + 1.43 * rain);
      actor.wipeCycle = !walking || rain < .13 && cycle >= 1 ? 0 : cycle % 1;
      const sweep = Math.sin(Math.min(1, actor.wipeCycle * (2.15 - rain)) * Math.PI) ** 2;
      for (const { pivot, axis } of rig.wipers) pivot.quaternion.setFromAxisAngle(axis, sweep * 1.22);
    }
    for (const light of rig.lamps) {
      const lampDamage = light.mesh.name === 'Headlamp' ? damage.front : damage.rear;
      const broken = !isOriginalView && lampDamage > (.57 + (light.mesh.position.x > 0 ? .18 : 0)) &&
        ['Headlamp', 'Tail lamp', 'Brake lamp', 'Reverse lamp'].includes(light.mesh.name);
      const lit = !broken && !isOriginalView && ({
        Headlamp: headlight, 'Tail lamp': headlight,
        'Brake lamp': actor.signals.brake, 'Reverse lamp': state.speed < -.14,
        'Left indicator': blink && actor.signals.indicator < 0, 'Right indicator': blink && actor.signals.indicator > 0,
        'Beacon left': actor.signals.priority && (reduced || blink),
        'Beacon right': actor.signals.priority && (reduced || !blink),
      })[light.mesh.name];
      light.mesh.material = lit ? light.lit : light.unlit;
      light.mesh.visible = !broken && (!light.mesh.userData.litOnly || !!lit);
    }
  }

  for (const spec of authored) {
    const group = new T.Group();
    if (spec.style === 'scooter') {
      const custom = scooter(group, spec.plate);
      const rig = inspectRig(group, false, city.surfaces);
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
        wheelbase: shape.frontAxle - shape.rearAxle }, inspectRig(group, false, city.surfaces), true, spec.walkParking ?? spec);
    }
    originals.push(active.get(spec.id)!);
  }

  function updateVisibility(isWalking: boolean, x = 0, z = 0) {
    walking = isWalking;
    if (!walking) { audio.engine(); audio.nearby(); }
    root.position.set(-x, 0, -z);
    for (const actor of active.values()) {
      if (actor.carrier) continue;
      draw(actor, true);
      actor.rig.group.visible = walking || actor.original;
    }
  }

  function nearest(x: number, z: number, range: number, feet = world.ground(x, z, townGround)) {
    let best: Vehicle | undefined;
    for (const actor of nearby(x, z, range + 4)) {
      if (actor.reserved || !stopped(actor.state)) continue;
      const { state, halfWidth, halfLength } = actor;
      const d = Math.hypot(state.x - x, state.z - z);
      if (d >= range) continue;
      const body = { ...state, halfWidth, halfLength };
      const floor = world.ground(x, z, townGround);
      if (feet > floor + .44 || Math.abs(floor - (townGround + actor.rideHeight)) > .34) continue;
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
    if (occupied || actor.reserved || !stopped(actor.state)) return;
    if (traffic.isDriving(actor) || actor.signals.boarding) city.offense?.(1, 'Vehicle reported taken', actor.state);
    traffic.forget(actor);
    releaseDriver(actor);
    occupied = actor;
    actor.kept = true;
    drifting.delete(actor);
    actor.resumeLane = undefined;
    actor.state.speed = actor.state.slip = actor.state.spin = 0;
    actor.signals.brake = false;
    if (actor.rig.detail) actor.rig.detail.visible = true;
    if (actor.rig.distant) actor.rig.distant.visible = false;
    headlamps = undefined;
    mountDriver(actor, playerDriver);
    audio.unlock();
    draw(actor, false);
  }

  function exit() {
    const actor = occupied;
    if (!actor || !stopped(actor.state)) return;
    const { state, halfWidth, halfLength } = actor;
    const sideX = Math.cos(state.yaw), sideZ = -Math.sin(state.yaw);
    for (const [side, along] of [[-1, 0], [1, 0], [-1, halfLength * .65], [1, halfLength * .65],
      [-1, -halfLength * .65], [1, -halfLength * .65]]) {
      const x = state.x + side * (halfWidth + .60) * sideX + along * Math.sin(state.yaw);
      const z = state.z + side * (halfWidth + .60) * sideZ + along * Math.cos(state.yaw);
      const floor = world.ground(x, z, townGround);
      if (world.blocksBody(x, floor, z, .30) || hitsVehicle(x, floor + .3, z, .30, true)) continue;
      const accessX = x - side * .33 * sideX, accessZ = z - side * .33 * sideZ;
      if (world.blocksBody(accessX, floor, accessZ, .23)) continue;
      occupied = undefined;
      actor.state.speed = actor.state.steer = actor.state.slip = actor.state.spin = 0;
      actor.signals.brake = actor.signals.priority = false;
      releaseDriver(actor);
      remember(actor);
      audio.engine();
      draw(actor, false);
      return { x, z, yaw: state.yaw + side * Math.PI / 2 };
    }
  }

  function remember(actor: Vehicle) {
    if (!actor.original && actor.kept && !actor.spec.id.startsWith('city:')) saved.set(actor.spec.id, { spec: actor.spec as FleetSpec,
      pose: { x: actor.state.x, z: actor.state.z, yaw: actor.state.yaw }, damage: actor.damage });
  }

  function letCoast(actor: Vehicle) {
    if (actor === occupied) return;
    actor.hadDriver ||= traffic.isDriving(actor) || actor.signals.boarding;
    actor.resumeLane ??= traffic.laneOf(actor);
    actor.recoverAt = clock + 1.3;
    traffic.forget(actor);
    actor.displaced = true;
    drifting.add(actor);
  }

  function throwRider(actor: Vehicle, before: Pick<VehicleState, 'speed' | 'slip' | 'spin'>, nx: number, nz: number) {
    if (!actor.rideable) return;
    const { state, rig } = actor;
    const change = Math.hypot(state.speed - before.speed, state.slip - before.slip);
    if (change < 3.0 && (change < 1.35 || Math.abs(state.spin - before.spin) < 1.3)) return;
    const isPlayer = actor === occupied;
    if (isPlayer ? !city.throwPlayer : actor.riderLost || !(actor.hadDriver || traffic.isDriving(actor))) return;
    const rightX = Math.cos(state.yaw), rightZ = -Math.sin(state.yaw);
    const z = (rig.saddle?.z ?? -.38) + .14;
    const x = state.x - rightZ * z, atZ = state.z + rightX * z;
    const floor = groundAt(x, atZ).height + .025;
    const seatHeight = vehicleY + actor.rideHeight + rig.body.position.y + (rig.saddle?.y ?? .86) + .04 - floor;
    const forward = before.speed * .42 + state.speed * .60;
    const side = before.slip * .10 + state.slip * .60 + (nx * rightX + nz * rightZ) * 1.25;
    const kick = Math.sign(side || 1) * Math.max(Math.abs(side), 3.7);
    const fall: RiderFall = {
      x, z: atZ, floor, seatHeight, yaw: state.yaw,
      vx: -rightZ * forward + rightX * kick, vz: rightX * forward + rightZ * kick,
    };
    if (isPlayer) {
      occupied = undefined;
      releaseDriver(actor);
      audio.engine();
      letCoast(actor);
      city.throwPlayer!(fall);
    } else {
      const driver = actor.driver ?? hireDriver();
      actor.driver = undefined;
      actor.riderLost = true;
      driver.root.name = 'Ejected rider';
      driver.root.visible = true;
      driver.root.scale.setScalar(1);
      root.add(driver.root);
      const rider = trackPedestrian(driver);
      rider.launch(fall);
      ejectedRiders.add(rider);
    }
    // A riderless bike should stay where it comes to rest.
    actor.resumeLane = undefined;
  }

  function damageAt(actor: Vehicle, hit: Contact, strength: number) {
    if (clock - actor.impactAt < .19) return;
    const { state, damage } = actor;
    actor.impactAt = clock;
    actor.flash = Math.max(actor.flash, strength);
    actor.springSpeed -= strength * 1.65;
    const longitudinal = -(hit.nx * Math.sin(state.yaw) + hit.nz * Math.cos(state.yaw));
    const lateral = -(hit.nx * Math.cos(state.yaw) - hit.nz * Math.sin(state.yaw));
    const area = Math.abs(longitudinal) < .52 ? lateral < 0 ? 'left' : 'right' : longitudinal > 0 ? 'front' : 'rear';
    damage[area] = Math.min(1, damage[area] + strength * .50);
    actor.pitch = T.MathUtils.clamp(actor.pitch + longitudinal * strength * .1, -.23, .23);
    actor.roll = T.MathUtils.clamp(actor.roll - lateral * strength * (actor.rideable ? .42 : .18), -.48, .48);
    if (strength > .48) damage.steering = T.MathUtils.clamp(damage.steering + lateral * (strength - .33) * .63, -1, 1);
    remember(actor);
  }

  function respond(actor: Vehicle, hit: VehicleContact) {
    const { state, model, inertia } = actor;
    const other = hit.vehicle;
    const mass = model.handling.mass;
    const before = { speed: state.speed, slip: state.slip, spin: state.spin };
    const playerAtFault = actor === occupied;
    const chassis = { state, mass, inertia };
    const prop = hit.prop && city.strikeProp?.(hit, chassis, vehicleY + actor.rideHeight + Math.min(model.height * .48, .75));
    const otherSpeed = other && { speed: other.state.speed, slip: other.state.slip, spin: other.state.spin };
    const target = other ? { state: other.state, mass: other.model.handling.mass, inertia: other.inertia } :
      prop ?? hit.pedestrian?.();
    const closing = collisionImpulse(chassis, hit, target);
    state.impact = Math.max(state.impact, closing);
    if (closing < .14) return;
    if (actor !== occupied && closing > 1.0 && !hit.pedestrian) letCoast(actor);
    if (other && otherSpeed) {
      const change = Math.hypot(other.state.speed - otherSpeed.speed, other.state.slip - otherSpeed.slip);
      if (change > .23 || Math.abs(other.state.spin) > .18) letCoast(other);
      throwRider(other, otherSpeed, -hit.nx, -hit.nz);
      if (change > 1.3) damageAt(other, { ...hit, nx: -hit.nx, nz: -hit.nz }, Math.min(1, change / 10));
    }
    throwRider(actor, before, hit.nx, hit.nz);
    const change = Math.hypot(state.speed - before.speed, state.slip - before.slip);
    const strength = Math.min(1, Math.max(change / 12, closing / (prop ? 42 : 25)));
    if (playerAtFault && (hit.pedestrian ? closing > 2.5 : strength > .42 && (other || prop))) {
      city.offense?.(hit.pedestrian ? 2 : 1, hit.pedestrian ? 'Dangerous driving reported' : 'Collision reported', state);
    }
    if (closing > 1.45 && (!prop || change > 1.45) && hit.material !== 'person' && hit.material !== 'water') damageAt(actor, hit, strength);
    if ((closing > 1.35 || prop) && clock - lastImpactEffect > .10) {
      const point = hit.point ?? state;
      city.effect?.(hit, strength, point.x, vehicleY + actor.rideHeight + .33, point.z);
      const focus = occupied?.state ?? player;
      const distance = focus ? Math.hypot(point.x - focus.x, point.z - focus.z) : 0;
      if (distance < 35 && (hit.material !== 'person' || hit.pedestrian))
        audio.contact(hit.material ?? 'stone', Math.max(prop ? .20 : 0, strength) * (1 - distance / 38));
      lastImpactEffect = clock;
    }
  }

  function groundAt(x: number, z: number): GroundSample {
    return city.terrain?.(x, z) ?? { height: townGround, surface: 'asphalt' };
  }

  function suspension(actor: Vehicle, dt: number) {
    const { state, model, rig } = actor;
    const { mounts } = rig;
    const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
    const turn = rig.trailer?.rotation.y ?? 0, turnSin = Math.sin(turn), turnCos = Math.cos(turn);
    let min = Infinity, max = -Infinity, total = 0, grip = 0;
    let front = 0, rear = 0, left = 0, right = 0, nf = 0, nr = 0, nl = 0, nrt = 0;
    for (const mount of mounts) {
      const x = mount.trailer ? mount.x * turnCos + (mount.z + .5) * turnSin : mount.x;
      const z = mount.trailer ? (mount.z + .5) * turnCos - mount.x * turnSin - .5 : mount.z;
      const ground = groundAt(state.x + x * cos + z * sin, state.z - x * sin + z * cos);
      const height = ground.height - townGround;
      mount.lift = height;
      min = Math.min(min, height);
      max = Math.max(max, height);
      total += height;
      grip += groundGrip[ground.surface];
      if (z > .15) { front += height; nf++; }
      if (z < -.15) { rear += height; nr++; }
      if (x < -.15) { left += height; nl++; }
      if (x > .15) { right += height; nrt++; }
    }
    const center = mounts.length ? undefined : groundAt(state.x, state.z);
    const height = center ? center.height - townGround : total / mounts.length;
    const span = mounts.length ? max - min : 0;
    actor.grip = (center ? groundGrip[center.surface] : grip / mounts.length) *
      (1 - Math.min(.24, span * Math.abs(state.speed) * .22));
    if (height > actor.rideHeight + .025 && Math.abs(state.speed) > 2) {
      actor.springSpeed -= Math.min(1.0, (height - actor.rideHeight) * Math.abs(state.speed) * .21);
    }
    actor.rideHeight = T.MathUtils.damp(actor.rideHeight, height, 17, dt);
    const pitch = nf && nr ? Math.atan2(rear / nr - front / nf, model.wheelbase) : 0;
    const roll = nl && nrt ? Math.atan2(right / nrt - left / nl, model.width * .8) : 0;
    actor.pitch = T.MathUtils.damp(actor.pitch, pitch, 9, dt);
    actor.roll = T.MathUtils.damp(actor.roll, roll, 8, dt);
    actor.springSpeed += (-actor.compression * 137 - actor.springSpeed * 13) * dt;
    actor.compression = T.MathUtils.clamp(actor.compression + actor.springSpeed * dt, -.18, .09);
    for (const mount of mounts) {
      const shellTravel = mount.sprung ? actor.compression + mount.x * Math.sin(actor.roll) - mount.z * Math.sin(actor.pitch) : 0;
      mount.lift = T.MathUtils.clamp(mount.lift - actor.rideHeight - shellTravel, -.13, .13);
    }
  }

  function simulate(actor: Vehicle, input: DriveInput) {
    const { state, damage, model, handling } = actor;
    const conditions = roadTraction(environment, handling.mass, handling.grip);
    const grip = actor.grip * conditions;
    const damageGrip = 1 - Math.min(.43, Math.abs(damage.steering) * .39 + Math.max(damage.left, damage.right) * .14);
    const effectiveGrip = grip * damageGrip;
    const broken = damage.front > .97;
    const control = broken ? { ...input, throttle: 0 } :
      { ...input, steering: T.MathUtils.clamp(input.steering + damage.steering * .32, -1, 1) };
    stepVehicle(state, control, physicsStep, model.wheelbase, handling.topSpeed * (1 - severity(damage) * .38) * (.49 + grip * .51), pose => {
      const hit = advanceVehicle(state, pose, next => contactAt(actor, next));
      if (hit) respond(actor, hit);
    }, { ...handling, grip: handling.grip * effectiveGrip, brake: handling.brake * (.58 + actor.grip * damageGrip * .42) * conditions,
      acceleration: handling.acceleration * (1 - damage.front * .64) * (.50 + grip * .50) * (actor.tow ? .69 : 1) });
    index(actor);
    actor.signals.brake = input.brake || state.impact > 0 || input.throttle * state.speed < 0;
  }

  function updateTrailer(actor: Vehicle, dt: number) {
    const trailer = actor.rig.trailer;
    if (!trailer) return;
    const before = trailer.rotation.y;
    const target = -actor.state.steer * Math.min(1, Math.abs(actor.state.speed) * .35) * .58;
    const next = T.MathUtils.damp(before, target, 4.5, dt);
    if (Math.abs(next - before) > .0001 && !contactAt(actor, actor.state, true, next)) trailer.rotation.y = next;
  }

  function drawTow(actor: Vehicle, dt: number) {
    const target = actor.tow!;
    const before = actor.towAngle ?? 0;
    const swing = -actor.state.steer * Math.min(1, Math.abs(actor.state.speed) * .50) * .9;
    actor.towAngle = T.MathUtils.damp(before, swing, 3.1, dt);
    if (Math.abs(actor.towAngle - before) > .0001 && contactAt(actor, actor.state, true)) actor.towAngle = before;
    const { group } = target.rig;
    const back = target.halfLength + .27;
    group.position.set(-Math.sin(actor.towAngle) * back, .18, -actor.halfLength - .18 - Math.cos(actor.towAngle) * back);
    group.rotation.set(.10, actor.towAngle, 0, 'YXZ');
    for (const wheel of target.rig.wheels) wheel.rotation.x = actor.state.wheelTravel / target.model.tire;
  }

  function hitsVehicle(x: number, y: number, z: number, radius: number, includeOccupied = false) {
    for (const actor of nearby(x, z, 6.3 + radius)) {
      if (!includeOccupied && actor === occupied) continue;
      for (const body of footprint(actor)) {
        if (y + radius > vehicleY + actor.rideHeight && y < body.top + radius && footprintHitsCircle(body, x, z, radius)) return true;
      }
    }
    return false;
  }

  function approaching(x: number, y: number, z: number, radius: number) {
    if (hitsVehicle(x, y, z, radius, true)) return true;
    for (const actor of nearby(x, z, 23)) {
      if (Math.hypot(actor.state.speed, actor.state.slip) < .8) continue;
      const velocity = vehicleVelocity(actor.state);
      for (const body of footprint(actor)) {
        if (y < body.top && y + .25 > body.bottom &&
          sweptFootprintNear(body, x, z, radius, velocity.x * .78, velocity.z * .78)) return true;
      }
    }
    return false;
  }

  function updateEjected(dt: number, x: number, z: number, reduced: boolean, space: PedestrianSpace) {
    let changed = false;
    for (const rider of ejectedRiders) {
      if (Math.hypot(rider.point.x - x, rider.point.z - z) > 60) {
        rider.walker.root.removeFromParent();
        driverPool.push(rider.walker);
        ejectedRiders.delete(rider);
        changed = true;
      } else if (rider.recover(dt, reduced, space)) changed = true;
    }
    return changed;
  }

  function update(dt: number, x: number, z: number, input: DriveInput, reduced: boolean, forward = { x: 0, z: -1 },
    quality = 1, floor = townGround, playerOnFoot = true, state?: EnvironmentState) {
    clock += dt;
    environment = state;
    player = !occupied && playerOnFoot ? { x, z, floor } : undefined;
    physicsTime = Math.min(.075, physicsTime + dt);
    let propsMoved = false;
    while (physicsTime + 1e-9 >= physicsStep) {
      physicsTime -= physicsStep;
      const driven = occupied;
      if (driven) simulate(driven, input);
      for (const actor of drifting) {
        if (actor === driven) continue;
        simulate(actor, neutral);
        if (!actor.state.speed && !actor.state.slip && !actor.state.spin) {
          drifting.delete(actor);
          remember(actor);
        }
      }
      if (city.stepProps?.(physicsStep, x, z)) propsMoved = true;
    }
    if (occupied) {
      audio.engine(occupied.damage.front > .97 ? undefined : occupied.model, occupied.state.speed, input.throttle);
      if (Math.abs(occupied.state.slip) > 1.9 && clock - lastSkid > .36) {
        const { x, z, slip } = occupied.state;
        const strength = Math.min(.7, Math.abs(slip) / 14);
        audio.contact('rubber', strength);
        if (!reduced) city.effect?.({ nx: 0, nz: 0, depth: 0, material: 'rubber' }, strength, x, vehicleY + occupied.rideHeight, z);
        lastSkid = clock;
      }
    }
    const changed = traffic.update(dt, clock, { x, z }, forward, quality, environment);
    for (const [id, old] of saved) {
      if (active.has(id) || Math.hypot(x - old.pose.x, z - old.pose.z) > 118 || !plans.has(chunkKey(old.pose.x, old.pose.z))) continue;
      spawn(old.spec, old);
    }
    let audible: Vehicle | undefined, close = 23;
    for (const actor of active.values()) {
      if (actor.carrier) continue;
      const distance = Math.hypot(actor.state.x - x, actor.state.z - z);
      if (actor.displaced && !actor.kept && distance > 69) { retire(actor); continue; }
      if (actor !== occupied && actor.kept && !actor.original && distance > 156) {
        remember(actor);
        retire(actor);
        continue;
      }
      if (actor.resumeLane && !actor.kept && !drifting.has(actor) && clock >= (actor.recoverAt ?? 0)) {
        const { damage, model } = actor;
        actor.recoverAt = clock + 2.1;
        if (severity(damage) > .62) actor.resumeLane = undefined;
        else {
          actor.handling = { ...model.handling, topSpeed: model.handling.topSpeed * (1 - severity(damage) * .38),
            acceleration: model.handling.acceleration * (1 - damage.front * .64) };
          if (traffic.rejoin(actor, actor.spec as FleetSpec, actor.resumeLane)) {
            actor.displaced = false;
            actor.resumeLane = undefined;
          }
        }
      }
      const { rig, signals } = actor;
      rig.group.visible = actor === occupied || distance < (mobile ? 100 : 128);
      if (!rig.group.visible) {
        releaseDriver(actor);
        continue;
      }
      if (actor === occupied || drifting.has(actor) || (distance < 22 && (actor.displaced || Math.abs(actor.state.speed) > 1))) suspension(actor, dt);
      updateTrailer(actor, dt);
      const detail = actor === occupied || distance < (mobile ? 26 : 43);
      if (rig.detail) rig.detail.visible = detail;
      if (rig.distant) rig.distant.visible = !detail;
      if (actor !== occupied) {
        actor.hadDriver ||= traffic.isDriving(actor) || signals.boarding;
        const hasDriver = !actor.kept && !actor.riderLost && actor.hadDriver;
        if (detail && hasDriver) {
          if (!actor.driver) mountDriver(actor, hireDriver());
        } else releaseDriver(actor);
      }
      if (rig.interior) rig.interior.visible = distance < (mobile ? 19 : 29) || !!actor.driver;
      draw(actor, reduced, dt);
      if (actor.tow) drawTow(actor, dt);
      if (state && !reduced && distance < 25 && Math.abs(actor.state.speed) > 1.6 &&
          (state.snowpack > .31 || state.wet > .29) && clock >= (actor.sprayAt ?? 0)) {
        const { x: px, z: pz, yaw, speed } = actor.state;
        const sin = Math.sin(yaw), cos = Math.cos(yaw);
        const back = actor.model.wheelbase * .49;
        for (const side of actor.rideable ? [0] : [-1, 1]) {
          const lateral = side * actor.halfWidth * .78;
          const tx = px + cos * lateral - sin * back, tz = pz - sin * lateral - cos * back;
          const sample = groundAt(tx, tz);
          if (sample.surface === 'asphalt' || sample.surface === 'stone') city.tire?.(tx, sample.height, tz, yaw, speed, state);
        }
        actor.sprayAt = clock + (state.snowpack > .31 ? .19 : .095);
      }
      if (!reduced && distance < 45 && actor.damage.front > .76 && clock >= actor.smokeAt && !actor.rideable) {
        const end = actor.halfLength * .64;
        city.smoke?.(actor.state.x + Math.sin(actor.state.yaw) * end, vehicleY + actor.rideHeight + actor.model.height * .58,
          actor.state.z + Math.cos(actor.state.yaw) * end);
        actor.smokeAt = clock + (actor.damage.front > .97 ? .13 : .24);
      }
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
    return changed || propsMoved || !!occupied || drifting.size > 0;
  }

  return {
    root, traffic, update, updateVisibility, updateEjected, nearest, enter, exit,
    get(id: string) { return active.get(id); },
    nearby,
    stopped: (actor: Vehicle) => stopped(actor.state),
    spawnCity(spec: FleetSpec, damage?: VehicleDamage, reserved = false) {
      const actor = spawn(spec, damage && { spec, pose: spec, damage: { ...damage } });
      if (actor) {
        actor.kept = true;
        actor.reserved = reserved;
      }
      return actor;
    },
    removeCity(actor: Vehicle) {
      if (actor.spec.id.startsWith('city:')) retire(actor);
    },
    passenger(actor?: Vehicle) {
      passengerRig?.root.removeFromParent();
      passenger = undefined;
      if (!actor?.rig.seat) return;
      passengerRig ??= createTownCharacter(material, 0xa16555);
      passengerRig.root.name = 'Taxi passenger';
      actor.rig.body.add(passengerRig.root);
      passengerRig.sitAsPassenger(actor.rig.seat);
      passenger = actor;
    },
    hook(tow: Vehicle, target: Vehicle) {
      const pose = towPose(tow, target, tow.state);
      const body = { ...pose, halfWidth: target.halfWidth, halfLength: target.halfLength, bottom: townGround + .28, top: townGround + target.model.height };
      if (sceneryContact(body, true)) return false;
      for (const other of nearby(body.x, body.z, 7)) {
        if (other !== target && other !== tow && [...footprint(other)].some(part => footprintContact(body, part))) return false;
      }
      unindex(target);
      drifting.delete(target);
      target.carrier = tow;
      tow.tow = target;
      tow.rig.group.add(target.rig.group);
      drawbar.position.set(0, .25, target.halfLength + .18);
      target.rig.group.add(drawbar);
      drawTow(tow, 0);
      if (target.rig.detail) target.rig.detail.visible = true;
      if (target.rig.distant) target.rig.distant.visible = false;
      return true;
    },
    service(actor: Vehicle, color?: number) {
      if (color === undefined) Object.assign(actor.damage, { front: 0, rear: 0, left: 0, right: 0, steering: 0 });
      else if ('color' in actor.spec) actor.spec.color = color;
      draw(actor, true);
    },
    get occupied() { return occupied; },
    get groups() { return originals.map(actor => actor.part.group); },
    syncChunks(activePlans: ReadonlyMap<string, ChunkPlan>) {
      plans = activePlans;
      traffic.setPlans(plans);
    },
    hitsVehicle, approaching,
    blocksRider(x: number, y: number, z: number, radius: number) {
      for (const rider of ejectedRiders) if (rider.blocks(x, y, z, radius)) return true;
      return false;
    },
    support(x: number, z: number, ceiling: number) {
      let y = townGround;
      for (const actor of nearby(x, z, 5)) for (const body of footprint(actor)) {
        if (body.top <= ceiling && body.top > y && footprintHitsCircle(body, x, z, .025)) y = body.top;
      }
      return y;
    },
    unlockSound: audio.unlock, toggleSound: audio.toggle,
    get headlights() { return !!occupied && occupied.damage.front < .75 && (headlamps ?? wantsHeadlights(environment)); },
    toggleLights() { if (occupied) headlamps = !(headlamps ?? wantsHeadlights(environment)); },
    horn() {
      if (!occupied || clock - hornAt < .45) return;
      audio.unlock();
      audio.cue('horn', .9, occupied.model);
      hornAt = clock;
    },
  };
}
