import { MathUtils } from 'three';
import type { createTownCharacter } from './town-character';
import { circleContact, type Contact, type ImpactBody, type VehicleFootprint } from './vehicle-physics';

type Walker = ReturnType<typeof createTownCharacter>;
export type PedestrianContact = Contact & { pedestrian?: () => ImpactBody };
export type PedestrianSpace = {
  ground(x: number, z: number): number;
  blocked(x: number, y: number, z: number, radius: number): boolean;
  approaching(x: number, y: number, z: number, radius: number): boolean;
  vehicleAt?(x: number, y: number, z: number, radius: number): boolean;
};
export type RiderFall = { x: number; z: number; floor: number; seatHeight: number; yaw: number; vx: number; vz: number };

const radius = .31;
const mass = 72;

export function trackPedestrian(walker: Walker) {
  const point = { x: 0, z: 0 };
  let floor = 0;
  let facing = 0;
  let positionKnown = false;
  let reaction: {
    returnTo?: { x: number; z: number }; seatHeight?: number; yaw: number; vx: number; vz: number;
    tilt: number; strength: number; bank: number; age: number; hold: number; rising: number;
  } | undefined;

  function place(x: number, y: number, z: number, yaw: number, originX = 0, originZ = 0) {
    point.x = x;
    point.z = z;
    floor = y;
    facing = yaw;
    positionKnown = true;
    walker.place(x - originX, y, z - originZ, y, yaw, 10);
  }

  function react(vx: number, vz: number, seatHeight?: number) {
    const speed = Math.hypot(vx, vz);
    if (!speed) return;
    const ejected = seatHeight !== undefined;
    const strength = ejected ? Math.max(.85, MathUtils.smoothstep(speed, 2.2, 6.2)) : MathUtils.smoothstep(speed, 2.2, 6.2);
    const travel = ejected ? Math.min(speed, 11) : MathUtils.clamp(speed * .82, .65, 8.5);
    reaction = {
      returnTo: ejected ? undefined : reaction?.returnTo ?? { ...point },
      seatHeight, yaw: Math.atan2(-vx, -vz), vx: vx / speed * travel, vz: vz / speed * travel,
      tilt: MathUtils.lerp(.28, Math.PI / 2, strength), strength,
      bank: (vx * Math.cos(facing) - vz * Math.sin(facing)) / speed,
      age: 0, hold: MathUtils.lerp(.24, 1.46, strength), rising: 0,
    };
  }

  function launch({ x, z, floor, seatHeight, yaw, vx, vz }: RiderFall, originX = 0, originZ = 0) {
    place(x, floor, z, yaw, originX, originZ);
    react(vx, vz, seatHeight);
  }

  function impactBody(): ImpactBody {
    return {
      state: { ...point, yaw: 0, speed: 0, slip: 0, spin: 0, steer: 0, wheelTravel: 0, impact: 0 },
      mass, inertia: 9,
      applyImpulse(ix, iz) { react(ix / mass, iz / mass); },
    };
  }

  function contact(body: VehicleFootprint): PedestrianContact | undefined {
    if (!positionKnown || (reaction && reaction.rising < 1) || body.bottom >= floor + 1.53 || body.top <= floor) return;
    const hit = circleContact(body, point.x, point.z, radius);
    if (hit) return { ...hit, material: 'person', pedestrian: impactBody };
  }

  function rollClear(dt: number, yaw: number, space: PedestrianSpace, reach: number) {
    // A bike or the vehicle it struck can come to rest across the rider's landing spot.
    // Look for space around the obstruction and roll there before standing.
    for (const distance of [.45, .9, 1.35, 1.8, 2.25]) {
      for (let i = 0; i < 8; i++) {
        const angle = yaw + Math.PI + i * Math.PI / 4;
        const dx = Math.sin(angle), dz = Math.cos(angle);
        const x = point.x + dx * distance, z = point.z + dz * distance;
        const ground = space.ground(x, z) + .025;
        if (space.blocked(x, ground, z, reach) || space.approaching(x, ground + .52, z, reach)) continue;
        const step = Math.min(distance, dt * 1.8);
        const nextX = point.x + dx * step, nextZ = point.z + dz * step;
        if (space.blocked(nextX, space.ground(nextX, nextZ) + .025, nextZ, reach)) continue;
        point.x = nextX;
        point.z = nextZ;
        return;
      }
    }
  }

  function recover(dt: number, reduced: boolean, space: PedestrianSpace, originX = 0, originZ = 0) {
    if (!reaction) return false;
    const fall = reaction;
    fall.age += dt;
    const ground = (x: number, z: number) => space.ground(x, z) + .025;
    const blocked = (x: number, z: number) => space.blocked(x, ground(x, z), z, radius);
    if (fall.age < fall.hold) {
      const nextX = point.x + fall.vx * dt, nextZ = point.z + fall.vz * dt;
      if (!blocked(nextX, nextZ)) {
        point.x = nextX;
        point.z = nextZ;
      } else {
        if (!blocked(nextX, point.z)) point.x = nextX;
        else fall.vx = 0;
        if (!blocked(point.x, nextZ)) point.z = nextZ;
        else fall.vz = 0;
      }
      const friction = Math.exp(-dt * (fall.seatHeight === undefined ? 3.9 : 3.2));
      fall.vx *= friction;
      fall.vz *= friction;
    } else if (fall.rising < 1) {
      const reach = radius + .06;
      if (fall.seatHeight !== undefined && space.vehicleAt?.(point.x, floor + .52, point.z, reach)) {
        rollClear(dt, fall.yaw, space, reach);
      } else if (!space.approaching(point.x, floor + .52, point.z, reach)) {
        fall.rising = Math.min(1, fall.rising + dt * 2.5);
      }
    } else if (fall.returnTo) {
      const dx = fall.returnTo.x - point.x, dz = fall.returnTo.z - point.z;
      const distance = Math.hypot(dx, dz);
      const step = Math.min(distance, dt * 1.65);
      const yaw = distance > .001 ? Math.atan2(dx, dz) : fall.yaw;
      let moved = 0;
      if (distance > .001) {
        const x = point.x + dx * step / distance, z = point.z + dz * step / distance;
        if (!blocked(x, z) && !space.approaching(x, ground(x, z) + .52, z, radius)) {
          point.x = x;
          point.z = z;
          moved = step;
        }
      }
      walker.pose(moved, false, dt, reduced);
      place(point.x, ground(point.x, point.z), point.z, yaw, originX, originZ);
      if (distance - moved <= .001) reaction = undefined;
      return true;
    } else {
      walker.pose(0, false, dt, reduced);
      reaction = undefined;
      return false;
    }
    const lean = MathUtils.smoothstep(fall.age, 0, .23 - fall.strength * .075) * (1 - MathUtils.smoothstep(fall.rising, 0, 1));
    const ragdoll = reduced ? 0 : lean * fall.strength * Math.exp(-fall.age * 5);
    const tilt = fall.tilt * lean;
    const lift = fall.seatHeight === undefined ? (reduced ? 0 : Math.sin(Math.PI * Math.min(1, fall.age / .47)) * fall.strength * .37) :
      Math.max(0, fall.seatHeight + (reduced ? 0 : 1.8) * fall.age - 5.6 * fall.age ** 2 -
        (.78 * Math.cos(tilt) + .24 * Math.sin(tilt)));
    place(point.x, ground(point.x, point.z), point.z, fall.yaw, originX, originZ);
    walker.impactPose(fall.yaw, tilt, lift, ragdoll, fall.age, fall.bank);
    return true;
  }

  return {
    walker, point, place, contact, recover, launch,
    blocks(x: number, y: number, z: number, reach: number) {
      const height = reaction && reaction.rising < 1 && reaction.tilt >= 1 ? .42 : 1.5;
      return positionKnown && y < floor + height && (point.x - x) ** 2 + (point.z - z) ** 2 < (reach + radius) ** 2;
    },
  };
}

export type Pedestrian = ReturnType<typeof trackPedestrian>;
