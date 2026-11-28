import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null } });
const { advanceVehicle, circleContact, closingSpeed, collisionImpulse, footprintContact, stepVehicle, sweptFootprintNear } =
  await vite.ssrLoadModule('/src/scene/vehicle-physics.ts');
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
