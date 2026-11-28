import * as T from 'three';
import type { Collider, RigidBody, World } from '@dimforge/rapier3d-compat';
import { townGround } from './neighbourhood-streets';
import { closingSpeed, footprintContact, footprintHitsCircle, type Contact, type ContactMaterial,
  type ImpactBody, type VehicleFootprint, type VehicleState } from './vehicle-physics';

export type PropSpec = {
  width: number; height: number; depth: number; mass: number; release: number;
  material: ContactMaterial; glass?: boolean; pushable?: boolean;
};
export type PropObstacle = VehicleFootprint & { material: ContactMaterial };
type Pose = { position: T.Vector3; rotation: T.Quaternion; broken: boolean };
type Prop = {
  id: string; group: T.Object3D; spec: PropSpec; shape: PropObstacle; original: Pose; pose: Pose;
  localPosition: T.Vector3; localRotation: T.Quaternion; parentInverse: T.Matrix4; parentRotation: T.Quaternion;
  body?: RigidBody;
};
export type PropContact = Contact & { prop?: Prop };

export function createWorldObjects(mobile: boolean) {
  let physics: { rapier: typeof import('@dimforge/rapier3d-compat').default; world: World } | undefined;
  let preparation: Promise<void> | undefined;
  function prepare() {
    preparation ??= import('@dimforge/rapier3d-compat').then(async ({ default: rapier }) => {
      await rapier.init();
      const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
      world.timestep = 1 / 120;
      world.maxCcdSubsteps = 2;
      world.createCollider(rapier.ColliderDesc.cuboid(82, .4, 82).setTranslation(0, townGround - .4, 0).setFriction(.78));
      physics = { rapier, world };
    }).catch(error => {
      preparation = undefined;
      throw error;
    });
    return preparation;
  }
  const limit = mobile ? 16 : 28;
  const active = new Set<Prop>();
  const shifted = new Set<Prop>();
  const saved = new Map<string, Pose>();
  const cells = new Map<string, Set<Prop>>();
  const propCells = new Map<Prop, string>();
  const boxes = new Map<PropObstacle, Collider>();
  const terrainBoxes = new Map<string, Collider>();
  const physicsOrigin = new T.Vector3();
  const localBox = new T.Box3(), globalBox = new T.Box3();
  const matrix = new T.Matrix4();
  const local = new T.Vector3();
  const scale = new T.Vector3(1, 1, 1);
  const rotation = new T.Quaternion();
  const cellSize = 6;
  let visible = false;
  let time = 0;
  let refresh = 0;
  let scenery: ((x: number, z: number, reach: number) => Iterable<PropObstacle>) | undefined;
  let ground: ((x: number, z: number) => number) | undefined;
  const cellKey = (x: number, z: number) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;

  function unindex(prop: Prop) {
    const key = propCells.get(prop);
    if (key === undefined) return;
    const entries = cells.get(key)!;
    entries.delete(prop);
    if (!entries.size) cells.delete(key);
    propCells.delete(prop);
  }

  function index(prop: Prop) {
    const { x, z } = prop.shape, key = cellKey(x, z);
    if (key === propCells.get(prop)) return;
    unindex(prop);
    let entries = cells.get(key);
    if (!entries) cells.set(key, entries = new Set());
    entries.add(prop);
    propCells.set(prop, key);
  }

  function* nearby(x: number, z: number, radius: number) {
    const reach = radius + 1.6;
    for (let i = Math.floor((x - reach) / cellSize); i <= Math.floor((x + reach) / cellSize); i++) {
      for (let j = Math.floor((z - reach) / cellSize); j <= Math.floor((z + reach) / cellSize); j++) {
        yield* cells.get(`${i},${j}`) ?? [];
      }
    }
  }

  function show(prop: Prop) {
    if (!visible) {
      prop.group.visible = true;
      prop.group.position.copy(prop.localPosition);
      prop.group.quaternion.copy(prop.localRotation);
      return;
    }
    const { position, rotation: turn, broken } = prop.pose;
    prop.group.visible = !broken;
    if (broken) return;
    local.set(0, -prop.spec.height / 2, 0).applyQuaternion(turn).add(position);
    prop.group.position.copy(local.applyMatrix4(prop.parentInverse));
    prop.group.quaternion.multiplyQuaternions(prop.parentRotation, turn);
  }

  function sync(prop: Prop) {
    const { pose, shape, spec } = prop;
    if (pose.broken) { unindex(prop); show(prop); return; }
    if (prop.body) {
      const p = prop.body.translation(), q = prop.body.rotation();
      pose.position.set(p.x + physicsOrigin.x, p.y, p.z + physicsOrigin.z);
      pose.rotation.set(q.x, q.y, q.z, q.w);
    }
    const p = pose.position, r = pose.rotation;
    shape.x = p.x;
    shape.z = p.z;
    local.set(0, 1, 0).applyQuaternion(r);
    if (local.y > .998) {
      local.set(0, 0, 1).applyQuaternion(r);
      shape.yaw = Math.atan2(local.x, local.z);
      shape.halfWidth = spec.width / 2;
      shape.halfLength = spec.depth / 2;
      shape.bottom = p.y - spec.height / 2;
      shape.top = p.y + spec.height / 2;
    } else {
      local.set(spec.width / 2, spec.height / 2, spec.depth / 2);
      localBox.min.copy(local).negate();
      localBox.max.copy(local);
      globalBox.copy(localBox).applyMatrix4(matrix.compose(p, r, scale));
      shape.yaw = 0;
      shape.halfWidth = (globalBox.max.x - globalBox.min.x) / 2;
      shape.halfLength = (globalBox.max.z - globalBox.min.z) / 2;
      shape.bottom = globalBox.min.y;
      shape.top = globalBox.max.y;
    }
    index(prop);
    show(prop);
  }

  function freeze(prop: Prop) {
    if (!prop.body) return;
    sync(prop);
    physics!.world.removeRigidBody(prop.body);
    prop.body = undefined;
    active.delete(prop);
    refresh = 0;
  }

  function register(group: T.Object3D, id: string, spec: PropSpec, renderOrigin = new T.Vector3()) {
    group.updateWorldMatrix(true, false);
    const turn = group.getWorldQuaternion(new T.Quaternion());
    const position = group.localToWorld(new T.Vector3(0, spec.height / 2, 0)).add(renderOrigin);
    const inverse = group.parent!.matrixWorld.clone().premultiply(new T.Matrix4().makeTranslation(renderOrigin.x, 0, renderOrigin.z)).invert();
    const original: Pose = { position, rotation: turn, broken: false };
    const restored = saved.get(id);
    const prop: Prop = { group, id, spec, original, pose: restored ?? original,
      localPosition: group.position.clone(), localRotation: group.quaternion.clone(), parentInverse: inverse,
      parentRotation: rotation.setFromRotationMatrix(inverse).clone(),
      shape: { x: 0, z: 0, yaw: 0, halfWidth: 0, halfLength: 0, bottom: 0, top: 0, material: spec.material } };
    if (restored) shifted.add(prop);
    sync(prop);
    return () => {
      freeze(prop);
      unindex(prop);
      refresh = 0;
      if (shifted.delete(prop)) {
        saved.delete(id);
        saved.set(id, prop.pose);
        if (saved.size > 480) saved.delete(saved.keys().next().value!);
      }
    };
  }

  function wake(prop: Prop) {
    if (prop.body) return prop.body;
    const { rapier, world } = physics!;
    const p = prop.pose.position, q = prop.pose.rotation;
    prop.body = world.createRigidBody(rapier.RigidBodyDesc.dynamic()
      .setTranslation(p.x - physicsOrigin.x, p.y, p.z - physicsOrigin.z).setRotation(q)
      .setLinearDamping(.72).setAngularDamping(1.25).setCcdEnabled(true));
    world.createCollider(rapier.ColliderDesc.cuboid(prop.spec.width / 2, prop.spec.height / 2, prop.spec.depth / 2)
      .setMass(prop.spec.mass).setFriction(.69).setRestitution(prop.spec.material === 'metal' ? .25 : .1), prop.body);
    active.add(prop);
    refresh = 0;
    return prop.body;
  }

  function release(prop: Prop, energy: number) {
    if (prop.pose.broken || energy < (prop.pose === prop.original ? prop.spec.release : 0)) return false;
    if (!prop.body && !prop.spec.glass && (!physics || active.size >= limit)) return false;
    if (prop.pose === prop.original) prop.pose = { position: prop.pose.position.clone(), rotation: prop.pose.rotation.clone(), broken: false };
    shifted.add(prop);
    if (prop.spec.glass) {
      prop.pose.broken = true;
      sync(prop);
      return true;
    }
    wake(prop);
    return true;
  }

  function strike(hit: PropContact, car: ImpactBody, height: number): ImpactBody | undefined {
    const { prop } = hit;
    if (!prop) return;
    const { spec, shape } = prop;
    const velocity = prop.body?.linvel();
    const state: VehicleState = { x: shape.x, z: shape.z, yaw: 0, speed: velocity?.z ?? 0, slip: velocity?.x ?? 0,
      spin: prop.body?.angvel().y ?? 0, steer: 0, wheelTravel: 0, impact: 0 };
    const closing = closingSpeed(car.state, hit, state);
    if (closing < .06 || !release(prop, .5 * car.mass * closing ** 2)) return;
    return { state, mass: spec.mass, inertia: spec.mass * (spec.width ** 2 + spec.depth ** 2) / 12,
      applyImpulse(x, z) {
        const body = prop.body;
        if (!body) return; // Shattered glass uses the impulse for its fragments.
        const point = hit.point ?? shape;
        body.applyImpulseAtPoint({ x, y: 0, z }, { x: point.x - physicsOrigin.x, z: point.z - physicsOrigin.z,
          y: T.MathUtils.clamp(height, shape.bottom + .02, shape.top - .02) }, true);
      } };
  }

  function pushImpulse(prop: Prop, nx: number, nz: number, energy: number, height: number) {
    if (!release(prop, energy) || !prop.body) return;
    const body = prop.body;
    const impulse = Math.min(prop.spec.mass * .72, Math.sqrt(energy * prop.spec.mass) * .43);
    const p = body.translation();
    body.applyImpulseAtPoint({ x: nx * impulse, y: 0, z: nz * impulse },
      { x: p.x, y: T.MathUtils.clamp(height, prop.shape.bottom + .05, prop.shape.top - .02), z: p.z }, true);
  }

  function vehicleContact(body: VehicleFootprint) {
    let best: PropContact | undefined;
    for (const prop of nearby(body.x, body.z, Math.hypot(body.halfLength, body.halfWidth))) {
      if (body.bottom >= prop.shape.top || body.top <= prop.shape.bottom) continue;
      const contact = footprintContact(body, prop.shape);
      if (contact && (!best || contact.depth > best.depth)) best = { ...contact, prop, material: prop.spec.material };
    }
    return best;
  }

  function blocks(x: number, y: number, z: number, radius: number, height: number) {
    for (const prop of nearby(x, z, radius)) {
      if (y < prop.shape.top && y + height > prop.shape.bottom && footprintHitsCircle(prop.shape, x, z, radius)) return true;
    }
    return false;
  }

  function push(x: number, y: number, z: number, radius: number, dx: number, dz: number) {
    const length = Math.hypot(dx, dz);
    if (!length) return;
    for (const prop of nearby(x, z, radius)) {
      if (prop.spec.pushable && y < prop.shape.top && y + 1.5 > prop.shape.bottom && footprintHitsCircle(prop.shape, x, z, radius)) {
        pushImpulse(prop, dx / length, dz / length, length * 550, y + .45);
      }
    }
  }

  function updateScenery() {
    const { rapier, world } = physics!;
    const wanted = new Set<PropObstacle>();
    const surfaces = new Map<string, { x: number; z: number; y: number }>();
    for (const prop of active) {
      const { x, z } = prop.shape;
      for (const other of nearby(x, z, 2.5)) {
        if (!other.body && Math.hypot(other.shape.x - x, other.shape.z - z) < 3.5) wanted.add(other.shape);
      }
      for (const box of scenery?.(x, z, 3.5) ?? []) {
        if (wanted.size >= 220) break;
        wanted.add(box);
      }
      const sx = Math.floor(x / 2) * 2 + 1, sz = Math.floor(z / 2) * 2 + 1;
      const height = ground?.(sx, sz) ?? townGround;
      if (height > townGround + .025) surfaces.set(`${sx},${sz}`, { x: sx, z: sz, y: height });
    }
    for (const [shape, collider] of boxes) {
      if (wanted.has(shape) && !('moving' in shape)) continue;
      world.removeCollider(collider, false);
      boxes.delete(shape);
    }
    for (const shape of wanted) {
      if (boxes.has(shape) || shape.top - shape.bottom < .003 || shape.material === 'water') continue;
      boxes.set(shape, world.createCollider(rapier.ColliderDesc.cuboid(shape.halfWidth, (shape.top - shape.bottom) / 2, shape.halfLength)
        .setTranslation(shape.x - physicsOrigin.x, (shape.top + shape.bottom) / 2, shape.z - physicsOrigin.z)
        .setRotation(rotation.setFromAxisAngle(T.Object3D.DEFAULT_UP, shape.yaw)).setFriction(.78)));
    }
    for (const [key, collider] of terrainBoxes) {
      if (surfaces.has(key)) continue;
      world.removeCollider(collider, false);
      terrainBoxes.delete(key);
    }
    for (const [key, { x, y, z }] of surfaces) {
      if (terrainBoxes.has(key)) continue;
      terrainBoxes.set(key, world.createCollider(rapier.ColliderDesc.cuboid(1, .35, 1)
        .setTranslation(x - physicsOrigin.x, y - .35, z - physicsOrigin.z).setFriction(.78)));
    }
  }

  return {
    prepare, register, vehicleContact, blocks, strike, push,
    support(x: number, z: number, ceiling: number) {
      let y = townGround;
      for (const prop of nearby(x, z, 0)) {
        if (prop.shape.top <= ceiling && prop.shape.top > y && footprintHitsCircle(prop.shape, x, z, .025)) y = prop.shape.top;
      }
      return y;
    },
    setScenery(query: typeof scenery, groundAt: typeof ground) { scenery = query; ground = groundAt; },
    show(walking: boolean) {
      visible = walking;
      for (const prop of shifted) show(prop);
    },
    update(dt: number, focusX: number, focusZ: number) {
      if (!physics) return false;
      const { world } = physics;
      for (const prop of active) if (Math.hypot(prop.shape.x - focusX, prop.shape.z - focusZ) > 46) freeze(prop);
      if (Math.abs(focusX - physicsOrigin.x) > 34 || Math.abs(focusZ - physicsOrigin.z) > 34) {
        for (const prop of active) {
          const p = prop.body!.translation();
          prop.body!.setTranslation({ x: p.x + physicsOrigin.x - focusX, y: p.y, z: p.z + physicsOrigin.z - focusZ }, false);
        }
        for (const collider of [...boxes.values(), ...terrainBoxes.values()]) world.removeCollider(collider, false);
        boxes.clear();
        terrainBoxes.clear();
        physicsOrigin.set(focusX, 0, focusZ);
        refresh = 0;
      }
      if (!active.size && !boxes.size && !terrainBoxes.size) { time = 0; return false; }
      if ((refresh -= dt) <= 0) { updateScenery(); refresh = .17; }
      time = Math.min(.085, time + dt);
      let dirty = false;
      while (time >= world.timestep) {
        time -= world.timestep;
        world.step();
        dirty = true;
      }
      if (dirty) for (const prop of active) {
        if (prop.body!.isSleeping()) freeze(prop);
        else sync(prop);
      }
      return dirty;
    },
  };
}

export type WorldObjects = ReturnType<typeof createWorldObjects>;
