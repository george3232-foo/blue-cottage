import * as T from 'three';
import { batch, box, cylinder, type XYZ } from './geometry';
import { fixture, pebble, sign } from './neighbourhood-craft';
import type { Materials } from './materials';
import { smooth, type EnvironmentState } from './environment-state';

function isMarketDay(state: EnvironmentState) {
  return state.day % 7 === 0 && state.hour >= 9 && state.hour < 17 && state.temperature > 5 &&
    state.climate.rain < .46 && state.snowpack < .30;
}

export function createSeasonalDecor(parent: T.Group, m: Materials) {
  const root = fixture(parent, 'Seasonal details', [0, 0, 0]);
  root.visible = false;
  const harvest = fixture(root, 'Market harvest display', [-27.15, 0, 21.96]);
  for (const [x, y, z, size] of [[-2.1, .96, .39, 1], [-1.65, .95, .37, .79], [2.32, .96, .34, 1.14]]) {
    for (let i = 0; i < 5; i++) {
      const angle = i * Math.PI * .4;
      pebble(harvest, 'Pumpkin lobe', [.17 * size, .154 * size, .17 * size],
        [x + Math.sin(angle) * .065, y + .16 * size, z + Math.cos(angle) * .065], m.tile, i % 2 ? 0xdd692e : 0xf48e37);
    }
    cylinder(harvest, 'Pumpkin stem', .022, .031, .095, [x, y + .34 * size, z], m.wood, 0x647244, 6);
  }
  const winter = fixture(root, 'Park snowman', [4.22, .025, 22.65], .27);
  for (const [y, width] of [[.28, .32], [.69, .25], [.99, .18]]) {
    pebble(winter, 'Rolled snow', [width, width, width], [0, y, 0], m.plain, 0xe6f0fa);
  }
  for (const x of [-.061, .061]) pebble(winter, 'Coal eye', [.025,.026,.016], [x, 1.022, .159], m.plain, 0x35434d);
  const nose = cylinder(winter, 'Carrot nose', .006,.035,.18,[0,.97,.228],m.plain,0xe77e3a,7);
  nose.rotation.x = Math.PI / 2;
  cylinder(winter, 'Felt hat brim', .214,.214,.046,[0,1.13,0],m.wood,0x394954,12);
  cylinder(winter, 'Felt hat', .141,.153,.172,[0,1.224,0],m.wood,0x394954,12);
  const festival = fixture(root, 'Market Day', [-27.15, 0, 21.96]);
  sign(festival, m, 'MARKET DAY', 'MEET THE GROWERS', [0, 2.73, 1.05], 2.0, .43, '#516b61');
  const ribbons: T.Object3D[] = [];
  for (let i = 0; i < 15; i++) {
    const x = (i - 7) * .41;
    const pennant = fixture(festival, 'Market bunting flag', [x, 2.81 + x * x * .027, 1.02], .05);
    const flag = box(pennant, 'Coloured cloth', [.25,.24,.018], [0,-.13,0], m.plain,
      [0xc7604d, 0x67a58b, 0xe4b55b, 0x90a9c2][i % 4], .009);
    flag.rotation.z = i % 2 ? .12 : -.11;
    ribbons.push(pennant);
  }
  const bulbs = fixture(root, 'Winter garland at the gazebo', [2.72, .042, 19.91]);
  for (let i = 0; i < 26; i++) {
    const angle = i / 26 * Math.PI * 2;
    const at: XYZ = [Math.cos(angle) * 1.49, 2.12 - .10 * Math.sin(i * 1.49) ** 2, Math.sin(angle) * 1.49];
    pebble(bulbs, 'Pressed-glass winter light', [.047,.067,.051], at, m.festive, [0xffb960, 0xf98a70, 0x99d0ca][i % 3]);
  }
  for (const object of [harvest, winter, bulbs]) batch(object, true);
  root.traverse(node => { if (node instanceof T.Mesh) node.castShadow = false; });
  let market = 0;

  return {
    root,
    update(state: EnvironmentState, dt: number, motion: boolean) {
      const autumn = smooth(.24, .76, state.autumn);
      const snow = smooth(.27, .64, state.snowpack);
      harvest.scale.setScalar(autumn);
      winter.scale.setScalar(snow);
      market = T.MathUtils.damp(market, Number(isMarketDay(state)), 2, dt);
      festival.scale.setScalar(market);
      bulbs.scale.setScalar(.88 + .12 * state.winter);
      harvest.visible = autumn > .006;
      winter.visible = snow > .006;
      festival.visible = market > .008;
      bulbs.visible = state.winter > .28;
      if (festival.visible && motion) for (const [i, ribbon] of ribbons.entries()) {
        ribbon.rotation.x = Math.sin(state.age * (1.5 + state.climate.wind * 3) + i * .73) * (.12 + state.climate.wind * .56);
      }
    },
  };
}
