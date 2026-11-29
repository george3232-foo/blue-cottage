import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, watch: null } });
const { createEnvironmentState, roadTraction, wantsHeadlights } = await vite.ssrLoadModule('/src/scene/environment-state.ts');
await vite.close();

function run(environment, seconds, step = .05) {
  for (let i = 0; i < Math.round(seconds / step); i++) environment.update(step);
}

test('the sun traverses a full day continuously, then the clock can be paused and slewed', () => {
  const environment = createEnvironmentState(() => .5);
  const { options, state } = environment;
  options.automatic = false;
  options.speed = 64;
  const firstDay = state.day;
  assert.equal(state.hour, 14);
  const history = [];
  for (let i = 0; i < 300; i++) {
    environment.update(.05);
    history.push([state.sunX, state.sunY, state.sunZ]);
  }
  assert.equal(state.day, firstDay + 1);
  assert.ok(history.some(([, y]) => y < -.45));
  assert.ok(history.some(([, y]) => y > .80));
  for (let i = 1; i < history.length; i++) {
    assert.ok(Math.hypot(...history[i].map((value, j) => value - history[i - 1][j])) < .024);
  }
  options.paused = true;
  environment.setHour(0);
  run(environment, 6);
  assert.ok(state.hour < .001 || state.hour > 23.999);
  assert.ok(wantsHeadlights(state));
  run(environment, 5);
  assert.equal(state.hour, 0);
  assert.equal(state.day, firstDay + 1);
  options.paused = false;
  run(environment, 15);
  assert.equal(state.hour, 0);
  assert.equal(state.day, firstDay + 2);
});

test('forecast advances through cloud buildup, rain and storm, then reverses through the wet front', () => {
  const environment = createEnvironmentState(() => .72, { windy: 0, fog: 0, snow: 0 });
  environment.options.paused = true;
  const finished = [];
  for (let i = 0; i < 9500; i++) {
    environment.update(.1);
    const condition = environment.state.weather;
    if (condition !== finished.at(-1)) finished.push(condition);
  }
  assert.deepEqual(finished.slice(0, 10),
    ['cloudy', 'overcast', 'drizzle', 'rain', 'storm', 'rain', 'drizzle', 'overcast', 'cloudy', 'clear']);
  assert.ok(environment.state.strike >= 1);
});

test('wet roads build and dry gradually, snow persists, and traction preserves different handling', () => {
  const environment = createEnvironmentState(() => .25);
  const { state, options } = environment;
  options.paused = true;
  options.transition = 3;
  environment.setWeather('rain');
  environment.update(.1);
  assert.ok(state.climate.rain < .01 && state.wet < .0001);
  run(environment, 24);
  assert.ok(state.wet > .65);
  const wetGrip = roadTraction(state, 1000, 1);
  assert.ok(wetGrip < .90 && wetGrip > .82);
  environment.setWeather('clear');
  run(environment, 4);
  assert.ok(state.wet > .50 && state.climate.rain === 0);
  run(environment, 150);
  assert.ok(state.wet < .10);

  environment.setSeason(3);
  environment.setWeather('snow');
  run(environment, 50);
  assert.ok(state.winter > .99 && state.snowpack > .86 && state.temperature < 0);
  const snowyGrip = roadTraction(state, 1000, 1);
  assert.ok(snowyGrip < wetGrip && snowyGrip > roadTraction(state, 1000, .72));
  environment.setWeather('clear');
  run(environment, 15);
  assert.ok(state.snowpack > .64);
  environment.setSeason(1);
  environment.setHour(15);
  run(environment, 120);
  assert.ok(state.snowpack < .13);
});

test('calendar controls blend seasons, and reset restores the default options', () => {
  const environment = createEnvironmentState(() => .1);
  const { state, options } = environment;
  options.paused = true;
  options.effects = false;
  options.sound = false;
  options.speed = 16;
  options.transition = 3;
  environment.setWeather('fog');
  for (const [index, name] of ['spring', 'summer', 'autumn', 'winter'].entries()) {
    environment.setSeason(index);
    assert.notEqual(state[name], 1);
    run(environment, 12);
    assert.equal(state.season, index);
    assert.ok(state[name] > .99);
  }
  assert.ok(state.visibility < .35 && wantsHeadlights(state));
  environment.reset();
  run(environment, 15);
  assert.equal(state.weather, 'cloudy');
  assert.equal(state.season, 1);
  assert.equal(options.automatic, true);
  assert.equal(options.paused, false);
  assert.equal(options.speed, 1);
  assert.equal(options.transition, 1);
  assert.equal(options.sound, true);
  assert.equal(options.effects, true);
});
