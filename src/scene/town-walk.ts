import * as T from 'three';
import type { Materials } from './materials';
import { townBack, townFront, townGround, townMax, townMin } from './neighbourhood-streets';
import { createTownCharacter } from './town-character';
import type { WalkWorld } from './walk-world';

export type WalkInput = 'forward' | 'backward' | 'left' | 'right' | 'jog';

const bodyRadius = .28;
const edgeMargin = .45;

export function createTownWalk(world: WalkWorld, materials: Materials) {
  const character = createTownCharacter(materials.plain);
  const camera = new T.PerspectiveCamera(51, 1, .09, 250);
  character.root.visible = false;
  const inputs = new Map<string, WalkInput>();

  let x = 10.30;
  let z = 30.68;
  let floor = world.ground(x, z, townGround);
  let y = floor;
  let yaw = 0;
  let pitch = .27;
  let heading = Math.PI;
  let desiredHeading = heading;
  let distance = 5.35;
  let cameraArm = distance;
  let dirty = true;
  const pivot = new T.Vector3();
  const offset = new T.Vector3();
  const sample = new T.Vector3();
  const lookAt = new T.Vector3();

  function setInput(source: string, input?: WalkInput) {
    if (input) inputs.set(source, input);
    else inputs.delete(source);
  }

  function tryStep(nextX: number, nextZ: number) {
    const xx = T.MathUtils.clamp(nextX, townMin + edgeMargin, townMax - edgeMargin);
    const zz = T.MathUtils.clamp(nextZ, townBack + edgeMargin, townFront - edgeMargin);
    const nextFloor = world.ground(xx, zz, floor);
    if (world.blocksBody(xx, nextFloor, zz, bodyRadius)) return false;
    x = xx;
    z = zz;
    floor = nextFloor;
    return true;
  }

  function update(delta: number, reducedMotion: boolean) {
    const active = new Set(inputs.values());
    const forward = Number(active.has('forward')) - Number(active.has('backward'));
    const side = Number(active.has('right')) - Number(active.has('left'));
    const jogging = active.has('jog');
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const oldX = x, oldY = y, oldZ = z;
    const oldHeading = heading, oldArm = cameraArm;

    if (forward || side) {
      const travel = (jogging ? 5.0 : 2.65) * delta;
      const steps = Math.max(1, Math.ceil(travel / .11));
      const stride = travel / (steps * Math.hypot(forward, side));
      const dx = (forward * sin + side * cos) * stride;
      const dz = (-forward * cos + side * sin) * stride;
      for (let step = 0; step < steps; step++) {
        if (tryStep(x + dx, z + dz)) continue;
        if (dx) tryStep(x + dx, z);
        if (dz) tryStep(x, z + dz);
      }
    }
    const travelled = Math.hypot(x - oldX, z - oldZ);
    if (travelled > .00001) desiredHeading = Math.atan2(x - oldX, z - oldZ);
    const turn = T.MathUtils.euclideanModulo(desiredHeading - heading + Math.PI, 2 * Math.PI) - Math.PI;
    heading += reducedMotion || Math.abs(turn) < .002 ? turn : turn * (1 - Math.exp(-delta * 18));
    y = reducedMotion || Math.abs(floor - y) < .002 ? floor : T.MathUtils.damp(y, floor, 18, delta);

    // Pull the camera toward the player when a wall or awning crosses its boom.
    pivot.set(x, y + 1.31, z);
    const horizontal = Math.cos(pitch) * distance;
    offset.set(-sin * horizontal + cos * .41, Math.sin(pitch) * distance, cos * horizontal + sin * .41);
    const low = world.ground(x + offset.x, z + offset.z, townGround);
    offset.y = Math.max(offset.y, low + .38 - pivot.y);
    const length = offset.length();
    const segments = Math.ceil(length / .15);
    let clear = length;
    for (let step = 2; step <= segments; step++) {
      sample.copy(pivot).addScaledVector(offset, step / segments);
      if (!world.blocksCamera(sample.x, sample.y, sample.z)) continue;
      clear = Math.max(.30, length * (step - 1) / segments);
      break;
    }
    cameraArm = reducedMotion || clear - cameraArm < .004 ? clear : T.MathUtils.damp(cameraArm, clear, 10, delta);
    const changed = dirty || travelled > 0 || y !== oldY || heading !== oldHeading || cameraArm !== oldArm;
    const animated = character.pose(travelled, jogging, delta, reducedMotion);
    if (changed) {
      camera.position.copy(pivot).addScaledVector(offset, cameraArm / length);
      camera.lookAt(lookAt.set(x + sin * .96, y + 1.39, z - cos * .96));
      camera.updateMatrixWorld();
      character.place(x, y, z, floor, heading, cameraArm);
    }
    dirty = false;
    return changed || animated;
  }

  update(0, true);
  return {
    root: character.root,
    camera,
    setInput,
    clearInput: () => inputs.clear(),
    update,
    look(dx: number, dy: number) {
      yaw = T.MathUtils.euclideanModulo(yaw + dx * .005, Math.PI * 2);
      pitch = T.MathUtils.clamp(pitch + dy * .0045, -.25, .93);
      dirty = true;
    },
    zoom(amount: number) {
      distance = T.MathUtils.clamp(distance / amount, 2.75, 8.4);
      dirty = true;
    },
    resize(aspect: number) {
      camera.aspect = aspect;
      camera.fov = aspect < .85 ? 62 : 51;
      camera.updateProjectionMatrix();
      dirty = true;
    },
  };
}
