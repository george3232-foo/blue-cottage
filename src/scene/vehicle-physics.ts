import { MathUtils } from 'three';

export type Footprint = { x: number; z: number; yaw: number; halfWidth: number; halfLength: number };
export type VehicleState = { x: number; z: number; yaw: number; speed: number; steer: number; wheelTravel: number; impact: number };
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

export function footprintsOverlap(a: Footprint, b: Footprint) {
  const dx = b.x - a.x, dz = b.z - a.z;
  const ac = Math.cos(a.yaw), as = Math.sin(a.yaw), bc = Math.cos(b.yaw), bs = Math.sin(b.yaw);
  const parallel = Math.abs(ac * bc + as * bs);
  const crossed = Math.abs(ac * bs - as * bc);
  // Separating axes of the two oriented rectangles.
  return Math.abs(dx * ac - dz * as) < a.halfWidth + b.halfWidth * parallel + b.halfLength * crossed
    && Math.abs(dx * as + dz * ac) < a.halfLength + b.halfWidth * crossed + b.halfLength * parallel
    && Math.abs(dx * bc - dz * bs) < b.halfWidth + a.halfWidth * parallel + a.halfLength * crossed
    && Math.abs(dx * bs + dz * bc) < b.halfLength + a.halfWidth * crossed + a.halfLength * parallel;
}

export function footprintHitsCircle(body: Footprint, x: number, z: number, radius: number) {
  const dx = x - body.x, dz = z - body.z;
  const cos = Math.cos(body.yaw), sin = Math.sin(body.yaw);
  const side = Math.max(0, Math.abs(dx * cos - dz * sin) - body.halfWidth);
  const along = Math.max(0, Math.abs(dx * sin + dz * cos) - body.halfLength);
  return side * side + along * along < radius * radius;
}

export function stepVehicle(state: VehicleState, input: DriveInput, delta: number, wheelbase: number, maxSpeed: number,
  blocked: (x: number, z: number, yaw: number) => boolean, handling = standardHandling) {
  let distance = 0;
  state.impact = 0;
  const steps = Math.max(1, Math.ceil(delta * 120));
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
    else if (input.throttle) state.speed = MathUtils.clamp(speed + (torque - Math.sign(speed) * resistance) * dt, -handling.reverse, maxSpeed);
    else state.speed = Math.sign(speed) * Math.max(0, Math.abs(speed) - drag * dt);

    const steeringLimit = handling.steering / (1 + Math.abs(state.speed) * .075 / handling.grip);
    state.steer = MathUtils.damp(state.steer, input.steering * steeringLimit, handling.response, dt);
    const travel = state.speed * dt;
    const corneringGrip = Math.min(1, (9 * handling.grip * wheelbase) / (state.speed ** 2 * Math.abs(Math.tan(state.steer)) + .01));
    const turn = travel * Math.tan(state.steer) * corneringGrip / wheelbase;
    const middle = state.yaw + turn / 2;
    const x = state.x + Math.sin(middle) * travel;
    const z = state.z + Math.cos(middle) * travel;
    const yaw = MathUtils.euclideanModulo(state.yaw + turn + Math.PI, Math.PI * 2) - Math.PI;
    if (travel && blocked(x, z, yaw)) {
      state.impact = Math.abs(state.speed);
      state.speed = 0;
      break;
    }
    state.x = x;
    state.z = z;
    state.yaw = yaw;
    distance += travel;
  }
  state.wheelTravel += distance;
}
