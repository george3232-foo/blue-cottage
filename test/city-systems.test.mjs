import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
const { createCityNavigation, distance } = await vite.ssrLoadModule('/src/scene/city-navigation.ts');
const { jobs, races } = await vite.ssrLoadModule('/src/scene/city-activities-data.ts');
const { createCityProgress } = await vite.ssrLoadModule('/src/scene/city-progress.ts');
const { createCityWanted } = await vite.ssrLoadModule('/src/scene/city-wanted.ts');
await vite.close();

test('navigation routes mission stops and the authored harbor crossings in both directions', () => {
  const navigation = createCityNavigation();
  const cafe = jobs[0].stops[0];
  for (const job of jobs) {
    for (let i = 1; i < job.stops.length; i++) {
      const [start, end] = [job.stops[i - 1], job.stops[i]];
      const route = navigation.route(start, end);
      assert.ok(route.length >= 3);
      assert.equal(distance(route[0], start), 0);
      assert.ok(distance(route.at(-1), end) < .11);
    }
  }
  const north = { x: 25, z: -46 };
  for (const [start, end] of [[cafe, north], [north, cafe]]) {
    const route = navigation.route(start, end);
    assert.ok(route.some(point => point.x === 25 && point.z === -25.2));
    assert.ok(route.some(point => point.x === 36.1 && point.z === -11.2));
  }
  for (const race of races) {
    const course = navigation.course(race.nodes);
    assert.equal(course.length, race.nodes.length - 1);
    assert.ok(course.every(leg => distance(leg.start, leg.checkpoint) > 3.8));
  }
});

test('garage inventory, damage, cash, radio and race records survive a reload', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const progress = createCityProgress(storage);
  Object.assign(progress.state, {
    cash: 175, radio: 2, volume: .7, records: { 'square:twowheel': 36.2 }, completed: { 'cafe-taxi': 2 },
    fleet: [{ style: 'compact', color: 0x659998, damage: { front: .35, rear: 0, left: 0, right: .05, steering: -.2 } }],
  });
  progress.save();
  assert.deepEqual(createCityProgress(storage).state, progress.state);
  values.set('blue-cottage-city-v1', '{"cash":-4,"fleet":[{"style":"constructor"},{"style":"compact","damage":{"front":99}}]}');
  const restored = createCityProgress(storage).state;
  assert.equal(restored.cash, 0);
  assert.equal(restored.fleet.length, 1);
  assert.equal(restored.fleet[0].damage.front, 1);
});

test('the wanted system escalates, searches the last sighting, clears, and can detain a stopped player', () => {
  const player = { x: 12, z: 14 }, unit = { state: { x: 13, z: 16 } };
  const notices = [];
  const orders = [];
  let detentions = 0;
  const wanted = createCityWanted((target, count) => {
    orders.push({ target, count });
    return target ? [unit] : [];
  }, message => notices.push(message), () => detentions++);

  wanted.offense(1, 'Reported', player);
  assert.equal(wanted.level, 1);
  wanted.update(1, player, 5, 32, () => true);
  wanted.offense(1, 'Repeat report', player);
  wanted.update(1, player, 5, 32, () => true);
  assert.equal(wanted.level, 2);
  assert.equal(orders.at(-1).count, 2);
  wanted.offense(1, 'Third report', player);
  wanted.update(1, player, 5, 32, () => true);
  assert.equal(orders.at(-1).count, 3);
  for (let i = 0; i < 11; i++) wanted.update(1, player, 5, 32, () => false);
  assert.equal(wanted.label, 'Police search');
  assert.deepEqual(wanted.lastSeen, player);
  for (let i = 0; i < 25; i++) wanted.update(1, player, 5, 32, () => false);
  assert.equal(wanted.level, 0);
  assert.ok(notices.includes('Search called off'));

  wanted.offense(2, 'Pursuit', player);
  for (let i = 0; i < 10; i++) wanted.update(.5, player, 0, 32, () => true);
  assert.equal(detentions, 1);
  assert.equal(wanted.level, 0);
});
