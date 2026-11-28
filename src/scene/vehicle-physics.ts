import { MathUtils } from 'three';

export type Footprint = { x: number; z: number; yaw: number; halfWidth: number; halfLength: number };
export type VehicleFootprint = Footprint & { bottom: number; top: number };
export type ContactMaterial = 'stone' | 'wood' | 'metal' | 'glass' | 'water' | 'person' | 'rubber';
export type Contact = { nx: number; nz: number; depth: number; point?: { x: number; z: number }; material?: ContactMaterial };
export type GroundSample = { height: number; surface: 'asphalt' | 'stone' | 'gravel' | 'grass' | 'sand' | 'mud' };
export const groundGrip: Record<GroundSample['surface'], number> = { asphalt: 1, stone: .88, gravel: .69, grass: .58, sand: .49, mud: .38 };
type Pose = Pick<Footprint, 'x' | 'z' | 'yaw'>;
export type VehicleState = Pose & { speed: number; slip: number; spin: number; steer: number; wheelTravel: number; impact: number };
export type DriveInput = { throttle: number; steering: number; brake: boolean };
export type Handling = {
  acceleration: number; topSpeed: number; brake: number; steering: number; response: number;
  grip: number; mass: number; suspension: number; reverse: number; lean: number;
};

export const standardHandling: Handling = {
  acceleration: 5, topSpeed: 16, brake: 11, steering: .61, response: 8.5,
  grip: 1, mass: 1080, suspension: .006, reverse: 4.6, lean: .085,
};

export function angleDelta(from: number, to: number) {
  return MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;
}

export function footprintContact(a: Footprint, b: Footprint): Contact | undefined {
  const dx = a.x - b.x, dz = a.z - b.z;
  const ac = Math.cos(a.yaw), as = Math.sin(a.yaw), bc = Math.cos(b.yaw), bs = Math.sin(b.yaw);
  const parallel = Math.abs(ac * bc + as * bs);
  const crossed = Math.abs(ac * bs - as * bc);
  const aw = dx * ac - dz * as, al = dx * as + dz * ac;
  const bw = dx * bc - dz * bs, bl = dx * bs + dz * bc;
  const sideA = a.halfWidth + b.halfWidth * parallel + b.halfLength * crossed - Math.abs(aw);
  const endA = a.halfLength + b.halfWidth * crossed + b.halfLength * parallel - Math.abs(al);
  const sideB = b.halfWidth + a.halfWidth * parallel + a.halfLength * crossed - Math.abs(bw);
  const endB = b.halfLength + a.halfWidth * crossed + a.halfLength * parallel - Math.abs(bl);
  const depth = Math.min(sideA, endA, sideB, endB);
  if (depth <= 0) return;
  // The shallowest separating axis points from the obstacle toward the moving body.
  let nx: number, nz: number;
  if (depth === sideA) [nx, nz] = aw < 0 ? [-ac, as] : [ac, -as];
  else if (depth === endA) [nx, nz] = al < 0 ? [-as, -ac] : [as, ac];
  else if (depth === sideB) [nx, nz] = bw < 0 ? [-bc, bs] : [bc, -bs];
  else [nx, nz] = bl < 0 ? [-bs, -bc] : [bs, bc];
  const tangentA = a.x * nz - a.z * nx, tangentB = b.x * nz - b.z * nx;
  const widthA = a.halfWidth * Math.abs(ac * nz + as * nx) + a.halfLength * Math.abs(as * nz - ac * nx);
  const widthB = b.halfWidth * Math.abs(bc * nz + bs * nx) + b.halfLength * Math.abs(bs * nz - bc * nx);
  const offset = (Math.max(tangentA - widthA, tangentB - widthB) + Math.min(tangentA + widthA, tangentB + widthB)) / 2 - tangentA;
  const face = a.halfWidth * Math.abs(ac * nx - as * nz) + a.halfLength * Math.abs(as * nx + ac * nz) - depth / 2;
  return { nx, nz, depth, point: { x: a.x - face * nx + offset * nz, z: a.z - face * nz - offset * nx } };
}

export const footprintsOverlap = (a: Footprint, b: Footprint) => !!footprintContact(a, b);

export function footprintHitsCircle(body: Footprint, x: number, z: number, radius: number) {
  const dx = x - body.x, dz = z - body.z;
  const cos = Math.cos(body.yaw), sin = Math.sin(body.yaw);
  const side = Math.max(0, Math.abs(dx * cos - dz * sin) - body.halfWidth);
  const along = Math.max(0, Math.abs(dx * sin + dz * cos) - body.halfLength);
  return side * side + along * along < radius * radius;
}

export function sweptFootprintNear(body: Footprint, x: number, z: number, radius: number, dx: number, dz: number) {
  const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw);
  const sx = x - body.x, sz = z - body.z;
  let start = 0, end = 1;
  for (const [offset, distance, reach] of [
    [sx * cos - sz * sin, dx * cos - dz * sin, body.halfWidth + radius],
    [sx * sin + sz * cos, dx * sin + dz * cos, body.halfLength + radius],
  ]) {
    if (Math.abs(distance) < 1e-8) {
      if (Math.abs(offset) > reach) return false;
      continue;
    }
    const enter = (offset - reach) / distance, leave = (offset + reach) / distance;
    start = Math.max(start, Math.min(enter, leave));
    end = Math.min(end, Math.max(enter, leave));
    if (start > end) return false;
  }
  return true;
}

export function circleContact(body: Footprint, x: number, z: number, radius: number): Contact | undefined {
  const cos = Math.cos(body.yaw), sin = Math.sin(body.yaw);
  const dx = x - body.x, dz = z - body.z;
  const side = dx * cos - dz * sin, along = dx * sin + dz * cos;
  let nx = MathUtils.clamp(side, -body.halfWidth, body.halfWidth) - side;
  let nz = MathUtils.clamp(along, -body.halfLength, body.halfLength) - along;
  const gap = Math.hypot(nx, nz);
  if (gap >= radius) return;
  let depth = radius - gap;
  if (gap > 0) {
    nx /= gap;
    nz /= gap;
  } else {
    const toSide = body.halfWidth - Math.abs(side), toEnd = body.halfLength - Math.abs(along);
    depth += Math.min(toSide, toEnd);
    nx = toSide <= toEnd ? (side < 0 ? 1 : -1) : 0;
    nz = toEnd < toSide ? (along < 0 ? 1 : -1) : 0;
  }
  return { nx: nx * cos + nz * sin, nz: nz * cos - nx * sin, depth, point: { x, z } };
}

export function vehicleVelocity(state: VehicleState, yaw = state.yaw) {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  return { x: state.speed * sin + state.slip * cos, z: state.speed * cos - state.slip * sin };
}

function setVelocity(state: VehicleState, x: number, z: number) {
  const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
  state.speed = x * sin + z * cos;
  state.slip = x * cos - z * sin;
}

export type ImpactBody = { state: VehicleState; mass: number; inertia: number; applyImpulse?: (x: number, z: number) => void };

const impactMaterial: Record<ContactMaterial, [restitution: number, friction: number]> = {
  stone: [.24, .29], wood: [.10, .36], metal: [.16, .22], glass: [.04, .16],
  water: [0, .68], person: [0, .12], rubber: [.35, .72],
};

function contactVelocity(state: VehicleState, point: { x: number; z: number }) {
  const velocity = vehicleVelocity(state);
  velocity.x += state.spin * (point.z - state.z);
  velocity.z -= state.spin * (point.x - state.x);
  return velocity;
}

export function closingSpeed(state: VehicleState, contact: Contact, target?: VehicleState) {
  const point = contact.point ?? state;
  const a = contactVelocity(state, point);
  const b = target ? contactVelocity(target, point) : { x: 0, z: 0 };
  return Math.max(0, (b.x - a.x) * contact.nx + (b.z - a.z) * contact.nz);
}

export function collisionImpulse(a: ImpactBody, contact: Contact, b?: ImpactBody) {
  const { state, mass } = a;
  const { nx, nz } = contact;
  const point = contact.point ?? state;
  const ax = point.x - state.x, az = point.z - state.z;
  const bx = b ? point.x - b.state.x : 0, bz = b ? point.z - b.state.z : 0;
  const velocity = vehicleVelocity(state);
  const target = b ? vehicleVelocity(b.state) : { x: 0, z: 0 };
  const aAt = contactVelocity(state, point);
  const bAt = b ? contactVelocity(b.state, point) : target;
  const dx = aAt.x - bAt.x, dz = aAt.z - bAt.z;
  const closing = -(dx * nx + dz * nz);
  if (closing <= 0) return 0;
  const inverseMass = 1 / mass;
  const otherInverse = b ? 1 / b.mass : 0;
  const armA = az * nx - ax * nz, armB = bz * nx - bx * nz;
  const totalInverse = inverseMass + otherInverse + armA ** 2 / a.inertia + (b ? armB ** 2 / b.inertia : 0);
  const [restitution, grip] = impactMaterial[contact.material ?? 'metal'];
  // Restitution only kicks in on impacts; slow contact should stay settled.
  const normal = closing * (1 + restitution * MathUtils.smoothstep(closing, .8, 4)) / totalInverse;
  const tangentA = az * nz + ax * nx, tangentB = bz * nz + bx * nx;
  const tangentInverse = inverseMass + otherInverse + tangentA ** 2 / a.inertia + (b ? tangentB ** 2 / b.inertia : 0);
  const friction = MathUtils.clamp(-(dx * nz - dz * nx) / tangentInverse, -normal * grip, normal * grip);
  const impulseX = normal * nx + friction * nz;
  const impulseZ = normal * nz - friction * nx;
  setVelocity(state, velocity.x + impulseX * inverseMass, velocity.z + impulseZ * inverseMass);
  state.spin = MathUtils.clamp(state.spin + (az * impulseX - ax * impulseZ) / a.inertia, -3.8, 3.8);
  if (b?.applyImpulse) {
    b.applyImpulse(-impulseX, -impulseZ);
  } else if (b) {
    setVelocity(b.state, target.x - impulseX * otherInverse, target.z - impulseZ * otherInverse);
    b.state.spin = MathUtils.clamp(b.state.spin - (bz * impulseX - bx * impulseZ) / b.inertia, -3.8, 3.8);
  }
  return closing;
}

// Find the last clear pose along a short motion; the caller resolves the impact at that pose.
export function advanceVehicle<C extends Contact>(state: VehicleState, pose: Pose, query: (pose: Pose) => C | undefined) {
  const contact = query(pose);
  if (!contact) {
    Object.assign(state, pose);
    return;
  }
  const start = query(state);
  if (start) {
    // A parked vehicle or opening door can already overlap; allow motion back out.
    if (contact.depth + .00001 >= start.depth) return contact;
    Object.assign(state, pose);
    return;
  }
  const turn = angleDelta(state.yaw, pose.yaw);
  let low = 0, high = 1;
  let hit = contact;
  for (let i = 0; i < 6; i++) {
    const t = (low + high) / 2;
    const sample = { x: MathUtils.lerp(state.x, pose.x, t), z: MathUtils.lerp(state.z, pose.z, t), yaw: state.yaw + turn * t };
    const obstruction = query(sample);
    if (obstruction) {
      high = t;
      hit = obstruction;
    } else low = t;
  }
  state.x = MathUtils.lerp(state.x, pose.x, low);
  state.z = MathUtils.lerp(state.z, pose.z, low);
  state.yaw += turn * low;
  return hit;
}

export function stepVehicle(state: VehicleState, input: DriveInput, delta: number, wheelbase: number, maxSpeed: number,
  move: (pose: Pose) => void, handling = standardHandling) {
  let distance = 0;
  state.impact = 0;
  const steps = Math.max(1, Math.ceil(delta * Math.max(120, Math.hypot(state.speed, state.slip) / .14)));
  const dt = delta / steps;
  for (let i = 0; i < steps; i++) {
    const speed = state.speed;
    const opposite = speed * input.throttle < 0;
    const braking = input.brake || opposite;
    const limit = speed < 0 ? handling.reverse : maxSpeed;
    const drag = .46 + .095 * Math.abs(speed) + .009 * speed * speed;
    const torque = input.throttle * handling.acceleration * (speed < 0 ? .66 : 1) * (1 - Math.min(.94, (speed / limit) ** 4));
    const resistance = drag * (1 + .18 * (1 - handling.grip)) / (1 + Math.abs(speed) * .036);
    if (braking) state.speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - handling.brake * (input.brake ? 1 : .73) * dt);
    else if (input.throttle) state.speed = MathUtils.clamp(speed + (torque - Math.sign(speed) * resistance) * dt,
      Math.min(speed, -handling.reverse), Math.max(speed, maxSpeed));
    else state.speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - drag * dt);
    state.slip = MathUtils.damp(state.slip, 0, (input.brake ? 8 : 4.5) * handling.grip, dt);
    if (Math.abs(state.slip) < .012) state.slip = 0;

    const steeringLimit = handling.steering / (1 + Math.abs(state.speed) * .075 / handling.grip);
    state.steer = MathUtils.damp(state.steer, input.steering * steeringLimit, handling.response, dt);
    state.spin = MathUtils.damp(state.spin, 0, 3.8 * handling.grip, dt);
    if (Math.abs(state.spin) < .012) state.spin = 0;
    if (!state.speed && !state.slip && !state.spin) break;
    const travel = state.speed * dt;
    const tangent = Math.tan(state.steer);
    const corneringGrip = Math.min(1, (9 * handling.grip * wheelbase) / (state.speed ** 2 * Math.abs(tangent) + .01));
    const turn = travel * tangent * corneringGrip / wheelbase + state.spin * dt;
    const middle = state.yaw + turn / 2;
    const velocity = vehicleVelocity(state, middle);
    const { x, z } = state;
    const yaw = MathUtils.euclideanModulo(state.yaw + turn + Math.PI, Math.PI * 2) - Math.PI;
    move({ x: x + velocity.x * dt, z: z + velocity.z * dt, yaw });
    distance += (state.x - x) * Math.sin(middle) + (state.z - z) * Math.cos(middle);
  }
  state.wheelTravel += distance;
}
