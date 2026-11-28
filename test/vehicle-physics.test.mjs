import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null } });
const { advanceVehicle, circleContact, closingSpeed, collisionImpulse, footprintContact, stepVehicle, sweptFootprintNear } =
  await vite.ssrLoadModule('/src/scene/vehicle-physics.ts');
const { trackPedestrian } = await vite.ssrLoadModule('/src/scene/pedestrian-impact.ts');
await vite.close();

function car(options = {}) {
  return { x: 0, z: 0, yaw: 0, speed: 0, slip: 0, spin: 0, steer: 0, wheelTravel: 0, impact: 0, ...options };
}

const box = (state, halfWidth = .8, halfLength = 1.9) => ({ ...state, halfWidth, halfLength });
const body = (state, mass = 1100, inertia = 1500) => ({ state, mass, inertia });

test('rotated bodies report the outward contact normal, shallow overlap, and a contact point', () => {
  const wall = box(car({ yaw: Math.PI / 2, z: 2.04 }), .18, 3);
  const hit = footprintContact(box(car()), wall);
  assert.ok(hit && hit.nz < -.999 && Math.abs(hit.nx) < 1e-8);
  assert.ok(Math.abs(hit.depth - .04) < 1e-7);
  assert.ok(hit.point.z > 1.8);
  assert.equal(footprintContact(box(car({ z: -.2 })), wall), undefined);
  assert.ok(circleContact(box(car()), 1.04, .55, .28).nx < -.99);
});

test('a glancing wall collision retains tangential movement and rebounds on the normal', () => {
  const state = car({ speed: 8, slip: 10 });
  const crossingSpeed = collisionImpulse(body(state), { nx: -1, nz: 0, depth: .03, material: 'stone' });
  assert.equal(crossingSpeed, 10);
  assert.ok(state.slip < -2);
  assert.ok(state.speed > 4);
});

test('rear-end collisions transfer mass-dependent momentum', () => {
  function strike(targetMass) {
    const first = body(car({ speed: 10 }), 950);
    const second = body(car({ z: 4 }), targetMass);
    collisionImpulse(first, { nx: 0, nz: -1, depth: .04, point: { x: 0, z: 2 } }, second);
    const totalMomentum = first.state.speed * first.mass + second.state.speed * second.mass;
    assert.ok(Math.abs(totalMomentum - 9500) < 1e-9);
    return second.state.speed;
  }
  assert.ok(strike(900) > strike(6100) * 3);
});

test('an off-center side impact adds angular velocity to both vehicles', () => {
  const first = body(car({ slip: 8 }));
  const second = body(car({ x: 1.6, z: 2 }));
  const hit = { nx: -1, nz: 0, depth: .05, point: { x: .8, z: 1 } };
  collisionImpulse(first, hit, second);
  assert.ok(first.state.spin < -.5 && second.state.spin < -.5);
  assert.ok(second.state.slip > 1);
});

test('a moving prop receives the equal and opposite impulse, and gets no impulse while separating', () => {
  const first = body(car({ speed: 12 }));
  const prop = body(car({ z: 2, speed: 7 }), 18, 5);
  const hit = { nx: 0, nz: -1, depth: .03, point: { x: 0, z: 2 }, material: 'wood' };
  let impulse = 0;
  prop.applyImpulse = (_x, z) => { impulse += z; };
  assert.equal(closingSpeed(first.state, hit, prop.state), 5);
  collisionImpulse(first, hit, prop);
  assert.ok(Math.abs((12 - first.state.speed) * first.mass - impulse) < 1e-8);
  assert.equal(prop.state.speed, 7);
  prop.state.speed = 15;
  const previous = impulse;
  assert.equal(collisionImpulse(first, hit, prop), 0);
  assert.equal(impulse, previous);
});

test('pedestrian prediction covers the whole approach without flagging parallel movement', () => {
  const vehicle = box(car({ yaw: Math.PI / 2 }));
  assert.ok(sweptFootprintNear(vehicle, 9, 1, .3, 18, 0));
  assert.equal(sweptFootprintNear(vehicle, 9, 1.3, .3, 18, 0), false);
  assert.equal(sweptFootprintNear(vehicle, -9, 0, .3, 18, 0), false);
});

test('pedestrian impacts let the vehicle continue and scale from a stumble to a recoverable ragdoll', () => {
  const obstacle = { ground: () => 0, blocked: (_x, _y, z) => z > 900.9, approaching: () => false };
  function strike(speed, reduced = false) {
    const poses = [];
    const walker = { place() {}, pose() {}, impactPose: (...pose) => poses.push(pose) };
    const person = trackPedestrian(walker);
    person.place(0, 0, 900, Math.PI / 2, 0, 900);
    const vehicle = body(car({ z: 896, speed }));
    const shape = pose => ({ ...box(pose), top: 1.4, bottom: .14 });
    let hit = false;
    for (let i = 0; i < 250 && !hit; i++) {
      stepVehicle(vehicle.state, { throttle: 1, steering: 0, brake: false }, 1 / 120, 2.4, speed, pose => {
        const contact = advanceVehicle(vehicle.state, pose, next => person.contact(shape(next)));
        if (contact) hit = collisionImpulse(vehicle, contact, contact.pedestrian()) > 0;
      });
    }
    assert.ok(hit);
    assert.ok(vehicle.state.speed > speed * .85);
    assert.equal(person.contact(shape(car({ z: 900 }))), undefined);
    for (let i = 0; i < 48; i++) person.recover(1 / 120, reduced, obstacle, 0, 900);
    const displacement = person.point.z - 900;
    assert.ok(displacement > 0 && displacement <= .9);
    const leaning = Math.max(...poses.map(pose => pose[1]));
    const flail = Math.max(...poses.map(pose => pose[3]));
    for (let i = 0; i < 400; i++) person.recover(1 / 120, reduced, obstacle, 0, 900);
    assert.ok(Math.abs(person.point.z - 900) < .001);
    assert.ok(person.contact(shape(car({ z: 900 }))));
    return { displacement, leaning, flail };
  }
  const slow = strike(1.5);
  const fast = strike(12);
  assert.ok(slow.leaning < .5 && fast.leaning > 1.4);
  assert.ok(fast.displacement > slow.displacement * 2 && fast.flail > .25);
  assert.equal(strike(12, true).flail, 0);
});

test('an ejected rider starts above the ground and recovers where they land', () => {
  let bodyLift = 0;
  const rider = trackPedestrian({ place() {}, pose() {}, impactPose: (_yaw, _tilt, lift) => { bodyLift = lift; } });
  rider.launch({ x: 0, z: 0, floor: 0, seatHeight: 1, yaw: 0, vx: 4, vz: 5 });
  let vehicleNearby = true;
  const space = { ground: () => 0, blocked: (_x, _y, z) => z > .7, approaching: () => vehicleNearby };
  rider.recover(1 / 60, false, space);
  assert.ok(bodyLift > .2);
  for (let i = 0; i < 140; i++) assert.equal(rider.recover(1 / 60, false, space), true);
  const landed = { ...rider.point };
  assert.ok(landed.x > .8 && landed.z > .4 && landed.z <= .7);
  vehicleNearby = false;
  for (let i = 0; i < 50; i++) rider.recover(1 / 60, false, space);
  assert.equal(rider.recover(1 / 60, false, space), false);
  assert.deepEqual(rider.point, landed);
});

test('an ejected rider can get up after a stopped vehicle blocks their landing', () => {
  const rider = trackPedestrian({ place() {}, pose() {}, impactPose() {} });
  const vehicleAt = (x, _y, _z, reach) => Math.abs(x) < .8 + reach;
  const space = { ground: () => 0, blocked: () => false, approaching: vehicleAt, vehicleAt };
  rider.launch({ x: 0, z: 0, floor: 0, seatHeight: 1, yaw: 0, vx: 1, vz: 0 });
  for (let i = 0; i < 240; i++) rider.recover(1 / 60, false, space);
  assert.equal(rider.recover(1 / 60, false, space), false);
  assert.ok(rider.point.x >= 1.17);
});

test('a fast car remains on the near side of a narrow blocker under sustained throttle', () => {
  const state = car({ speed: 38 });
  const wall = box(car({ z: 4 }), 5, .025);
  const maxCenter = wall.z - wall.halfLength - 1.9;
  let nearest = 0;
  for (let i = 0; i < 24; i++) {
    stepVehicle(state, { throttle: 1, steering: 0, brake: false }, 1 / 24, 2.4, 38, pose => {
      const hit = advanceVehicle(state, pose, target => footprintContact(box(target), wall));
      if (hit) collisionImpulse(body(state), { ...hit, material: 'stone' });
    });
    assert.ok(state.z <= maxCenter + 1e-8);
    nearest = Math.max(nearest, state.z);
  }
  assert.ok(nearest > maxCenter - .3);
  assert.ok(state.z < nearest - .10);
  assert.equal(footprintContact(box(state), wall), undefined);
});
