import * as T from 'three';
import { box, mesh, type XYZ } from './geometry';
import type { Materials } from './materials';
import { bar, fixture, pebble, tube } from './neighbourhood-craft';
import type { Motion } from './neighbourhood-park';

const dark = 0x3f2c2b;
const milk = 0xf2dcba;

function pointedEar(parent: T.Group, m: Materials, at: XYZ, color: number, tilt: number) {
  const ear = mesh(parent, 'Soft molded triangular ear', new T.ConeGeometry(.098, .232, 12), m.fur, at, color);
  ear.rotation.z = tilt;
  ear.scale.z = .48;
  const inner = pebble(parent, 'Warm pink ear inset', [.043, .074, .028], [at[0], at[1] + .004, at[2] + .035], m.fur, 0xca8c85);
  inner.rotation.z = tilt;
}

function face(parent: T.Group, m: Materials, y: number, z: number, color: number, asleep: boolean) {
  pebble(parent, 'Round clay animal head', [.235, .203, .179], [0, y, z], m.fur, color);
  for (const side of [-1, 1]) {
    const x = side * .095;
    pebble(parent, asleep ? 'Closed smiling eye' : 'Shiny dark eye', [asleep ? .047 : .033, asleep ? .010 : .038, .023], [x, y + .015, z + .154], m.glass, dark).rotation.z = side * (asleep ? .18 : .04);
    if (!asleep) pebble(parent, 'Sunlit eye glint', [.009, .011, .006], [x - .011, y + .028, z + .174], m.plain, 0xffe8cc);
    pebble(parent, 'Round cheek', [.089, .059, .070], [side * .055, y - .062, z + .143], m.fur, milk);
  }
  pebble(parent, 'Small nose button', [.041, .024, .025], [0, y - .039, z + .211], m.plain, 0x8a5b50);
  pebble(parent, 'Little mouth', [.032, .011, .019], [0, y - .081, z + .203], m.plain, dark);
}

export function cat(parent: T.Group, m: Materials, anim: Motion[], at: XYZ, asleep: boolean, tint: number) {
  const y = asleep ? .222 : .562, z = asleep ? .256 : .17;
  pebble(parent, 'Cat haunch and body', [.226, asleep ? .143 : .255, asleep ? .377 : .245], [0, asleep ? .14 : .25, -.066], m.fur, tint);
  pebble(parent, 'Pale chest bib', [.173, asleep ? .13 : .248, .133], [.01, asleep ? .146 : .307, .12], m.fur, milk);
  face(parent, m, y, z, tint, asleep);
  for (const side of [-1, 1]) {
    pointedEar(parent, m, [side * .137, y + .168, z + .008], tint, side * -.29);
    pebble(parent, 'Licked front paw', [.077, .075, .141], [side * .082, .08, z + .08], m.fur, milk);
    for (let i = 0; i < 2; i++) bar(parent, 'Fine cat whisker', [side * .054, y - .062 + i * .025, z + .193], [side * .242, y - .047 + i * .058, z + .21], .004, m.plain, 0x62514b);
  }
  for (let i = 0; i < 3; i++) pebble(parent, 'Ginger tabby forehead marking', [.020, .063, .021], [(i - 1) * .05, y + .141, z + .109], m.fur, 0xa76c47).rotation.x = -.53;
  const tail = fixture(parent, 'Animated curled tail', [0, .15, -.24]);
  tube(tail, 'Curled cat tail', asleep ? [[0, 0, 0], [-.265, -.015, -.02], [-.32, -.002, .184], [-.19, .026, .365]] : [[0, 0, 0], [-.24, -.018, -.11], [-.39, .13, -.12], [-.27, .28, -.08]], .058, m.fur, tint);
  anim.push({ at: new T.Vector3(...at), update(time, activity = 1) {
    tail.rotation.y = Math.sin(time * 1.38) * (asleep ? .093 : .29) * activity;
  } });
  return tail;
}

export function dog(parent: T.Group, m: Materials, anim: Motion[], at: XYZ) {
  const tan = 0xba824a;
  pebble(parent, 'Corgi’s long body', [.212, .235, .367], [0, .344, -.034], m.fur, tan);
  pebble(parent, 'White chest', [.169, .216, .154], [0, .332, .194], m.fur, milk);
  face(parent, m, .582, .274, tan, false);
  for (const side of [-1, 1]) {
    pointedEar(parent, m, [side * .144, .759, .244], tan, side * -.15);
    for (const z of [-.229, .204]) {
      pebble(parent, 'Stout dog leg', [.074, .146, .075], [side * .137, .146, z], m.fur, tan);
      pebble(parent, 'Little white paw', [.081, .061, .105], [side * .137, .062, z + .034], m.fur, milk);
    }
  }
  const collar = new T.TorusGeometry(.14, .025, 8, 22);
  mesh(parent, 'Blue enamel collar', collar, m.tile, [0, .455, .209], 0x4e8795).rotation.x = Math.PI / 2 - .24;
  pebble(parent, 'Brass dog tag', [.052, .057, .02], [0, .390, .344], m.iron, 0xd3a761);
  const tail = fixture(parent, 'Raised wagging dog tail', [0, .43, -.344]);
  tube(tail, 'Upturned tail with cream tip', [[0, 0, 0], [.045, .135, -.09], [.042, .269, -.095], [.02, .337, -.035]], .060, m.fur, tan);
  pebble(tail, 'Corgi tail tip', [.061, .071, .061], [.02, .329, -.045], m.fur, milk);
  anim.push({ at: new T.Vector3(...at), update(time, activity = 1) {
    tail.rotation.z = Math.sin(time * 6.4) * .40 * activity;
  } });
  return tail;
}

export function rabbit(parent: T.Group, m: Materials) {
  const gray = 0xa1958e;
  pebble(parent, 'Crouched gray rabbit body', [.186, .200, .259], [0, .195, -.074], m.fur, gray);
  face(parent, m, .319, .118, gray, false);
  for (const side of [-1, 1]) {
    pebble(parent, 'Long upright rabbit ear', [.053, .183, .054], [side * .095, .578, .088], m.fur, gray).rotation.z = side * -.17;
    pebble(parent, 'Pink inside of rabbit ear', [.028, .137, .028], [side * .104, .59, .124], m.fur, 0xbb8481).rotation.z = side * -.17;
    pebble(parent, 'Rabbit paw', [.078, .059, .108], [side * .101, .052, .192], m.fur, gray);
  }
  pebble(parent, 'Cotton tail', [.112, .117, .109], [0, .168, -.278], m.fur, milk);
}

export function bird(parent: T.Group, m: Materials, breast: number, feathers: number) {
  pebble(parent, 'Small round bird body', [.111, .132, .169], [0, .134, -.028], m.fur, feathers);
  pebble(parent, 'Sculpted breast feathers', [.094, .103, .076], [0, .13, .085], m.fur, breast);
  pebble(parent, 'Bird head', [.080, .080, .078], [0, .253, .066], m.fur, feathers);
  const beak = mesh(parent, 'Small conical beak', new T.ConeGeometry(.029, .064, 8), m.tile, [0, .246, .154], 0xd2a45a);
  beak.rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    pebble(parent, 'Bird eye', [.015, .017, .013], [side * .054, .265, .114], m.glass, dark);
    pebble(parent, 'Folded wing', [.042, .084, .139], [side * .091, .146, -.053], m.fur, feathers).rotation.x = -.29;
    bar(parent, 'Thin bird leg and claw', [side * .037, .063, -.006], [side * .04, .012, .025], .010, m.tile, 0xa97f58);
  }
  box(parent, 'Tail feathers', [.116, .025, .204], [0, .135, -.188], m.fur, feathers, .011).rotation.x = -.22;
}

export function butterfly(parent: T.Group, m: Materials, anim: Motion[], at: XYZ, seed: number, color: number) {
  const wingPair = [-1, 1].map(side => {
    const wing = fixture(parent, 'Flapping butterfly wing', [0, 0, 0]);
    pebble(wing, 'Large upper wing', [.086, .013, .114], [side * .071, .004, .037], m.tile, color).rotation.y = side * -.54;
    pebble(wing, 'Rounded lower wing', [.059, .013, .073], [side * .050, .005, -.043], m.tile, color).rotation.y = side * .38;
    pebble(wing, 'Bright butterfly wing spot', [.027, .012, .021], [side * .093, .013, .066], m.tile, 0xf6d692);
    return wing;
  });
  pebble(parent, 'Slender body', [.017, .022, .080], [0, .012, 0], m.plain, dark);
  for (const side of [-1, 1]) bar(parent, 'Threadlike antenna', [0, .021, .069], [side * .029, .038, .105], .004, m.plain, dark);
  const origin = parent.position.clone();
  anim.push({ at: new T.Vector3(...at), update(time) {
    const t = time * 1.27 + seed;
    parent.position.set(origin.x + .27 * Math.cos(t), origin.y + .168 * Math.sin(t * 2.2), origin.z + .36 * Math.sin(t));
    parent.rotation.y = -t + .16;
    wingPair.forEach((wing, i) => { wing.rotation.z = (i * 2 - 1) * (.50 + Math.sin(t * 16) * .48); });
  } });
  return wingPair;
}
