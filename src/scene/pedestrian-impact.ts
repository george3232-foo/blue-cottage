import { MathUtils } from 'three';
import type { createTownCharacter } from './town-character';
import { circleContact, type Contact, type ImpactBody, type VehicleFootprint } from './vehicle-physics';

type Walker = ReturnType<typeof createTownCharacter>;
export type PedestrianContact = Contact & { pedestrian?: () => ImpactBody };
export type PedestrianSpace = {
  ground(x: number, z: number): number;
  blocked(x: number, y: number, z: number, radius: number): boolean;
  approaching(x: number, y: number, z: number, radius: number): boolean;
};

const radius = .31;
const mass = 72;

export function trackPedestrian(walker: Walker) {
  const point = { x: 0, z: 0 };
  let floor = 0;
  let facing = 0;
  let positionKnown = false;
  let reaction: {
    fromX: number; fromZ: number; yaw: number; vx: number; vz: number;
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

  function impactBody(): ImpactBody {
    return {
      state: { ...point, yaw: 0, speed: 0, slip: 0, spin: 0, steer: 0, wheelTravel: 0, impact: 0 },
      mass, inertia: 9,
      applyImpulse(ix, iz) {
        const impulse = Math.hypot(ix, iz);
        if (!impulse) return;
        const speed = impulse / mass;
        const strength = MathUtils.smoothstep(speed, 2.2, 6.2);
        const travel = MathUtils.clamp(speed * .82, .65, 8.5);
        reaction = {
          fromX: reaction?.fromX ?? point.x, fromZ: reaction?.fromZ ?? point.z,
          yaw: Math.atan2(-ix, -iz), vx: ix / impulse * travel, vz: iz / impulse * travel,
          tilt: MathUtils.lerp(.28, Math.PI / 2, strength), strength,
          bank: (ix * Math.cos(facing) - iz * Math.sin(facing)) / impulse,
          age: 0, hold: MathUtils.lerp(.24, 1.46, strength), rising: 0,
        };
      },
    };
  }

  function contact(body: VehicleFootprint): PedestrianContact | undefined {
    if (!positionKnown || (reaction && reaction.rising < 1) || body.bottom >= floor + 1.53 || body.top <= floor) return;
    const hit = circleContact(body, point.x, point.z, radius);
    if (hit) return { ...hit, material: 'person', pedestrian: impactBody };
  }

  function recover(dt: number, reduced: boolean, space: PedestrianSpace, originX = 0, originZ = 0) {
    if (!reaction) return false;
    const fall = reaction;
    fall.age += dt;
    const ground = (x: number, z: number) => space.ground(x, z) + .025;
    const blocked = (x: number, z: number) => space.blocked(x, ground(x, z), z, radius);
    if (fall.age < fall.hold) {
      const nextX = point.x + fall.vx * dt, nextZ = point.z + fall.vz * dt;
      if (!blocked(nextX, nextZ)) { point.x = nextX; point.z = nextZ; }
      else fall.vx = fall.vz = 0;
      const friction = Math.exp(-dt * 3.9);
      fall.vx *= friction;
      fall.vz *= friction;
    } else if (fall.rising < 1) {
      if (!space.approaching(point.x, floor + .52, point.z, radius + .06)) fall.rising = Math.min(1, fall.rising + dt * 2.5);
    } else {
      const dx = fall.fromX - point.x, dz = fall.fromZ - point.z;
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
    }
    const lean = MathUtils.smoothstep(fall.age, 0, .23 - fall.strength * .075) * (1 - MathUtils.smoothstep(fall.rising, 0, 1));
    const ragdoll = reduced ? 0 : lean * fall.strength * Math.exp(-fall.age * 5);
    const lift = reduced ? 0 : Math.sin(Math.PI * Math.min(1, fall.age / .47)) * fall.strength * .37;
    place(point.x, ground(point.x, point.z), point.z, fall.yaw, originX, originZ);
    walker.impactPose(fall.yaw, fall.tilt * lean, lift, ragdoll, fall.age, fall.bank);
    return true;
  }

  return {
    walker, point, place, contact, recover,
    blocks(x: number, y: number, z: number, reach: number) {
      const height = reaction && reaction.rising < 1 && reaction.tilt >= 1 ? .42 : 1.5;
      return positionKnown && y < floor + height && (point.x - x) ** 2 + (point.z - z) ** 2 < (reach + radius) ** 2;
    },
  };
}

export type Pedestrian = ReturnType<typeof trackPedestrian>;
