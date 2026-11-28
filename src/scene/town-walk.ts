import * as T from 'three';
import type { Materials } from './materials';
import { townGround } from './neighbourhood-streets';
import { trackPedestrian, type Pedestrian, type PedestrianSpace, type RiderFall } from './pedestrian-impact';
import { createTownCharacter } from './town-character';
import type { VehicleState } from './vehicle-physics';
import type { WalkWorld } from './walk-world';

export type WalkInput = 'forward' | 'backward' | 'left' | 'right' | 'jog' | 'brake' | 'jump';

const bodyRadius = .28;

export function createTownWalk(world: WalkWorld, materials: Materials, origin: T.Vector3) {
  const character = createTownCharacter(materials.plain);
  const camera = new T.PerspectiveCamera(51, 1, .09, 250);
  character.root.visible = false;
  const inputs = new Map<string, WalkInput>();

  let x = 10.30;
  let z = 30.68;
  let floor = world.ground(x, z, townGround);
  let y = floor;
  let verticalSpeed = 0;
  let grounded = true;
  let jumpQueued = false;
  let yaw = 0;
  let pitch = .27;
  let heading = Math.PI;
  let desiredHeading = heading;
  let distance = 5.35;
  let cameraArm = distance;
  let chaseYaw = yaw;
  let driveOrbit = 0;
  let speedCamera = true;
  let chaseSpeed = 0;
  let draggingAt = 0;
  let driving = false;
  let fall: Pedestrian | undefined;
  let dirty = true;
  const position = new T.Vector3(x, floor, z);
  const lastOrigin = origin.clone();
  const pivot = new T.Vector3();
  const offset = new T.Vector3();
  const sample = new T.Vector3();
  const lookAt = new T.Vector3();

  function setInput(source: string, input?: WalkInput) {
    if (input === 'jump' && !Array.from(inputs.values()).includes('jump')) jumpQueued = true;
    if (input) inputs.set(source, input);
    else inputs.delete(source);
  }

  function tryStep(nextX: number, nextZ: number) {
    const stepFloor = world.ground(nextX, nextZ, floor);
    const nextFloor = grounded && floor > .20 ? Math.max(stepFloor, world.ground(nextX, nextZ, floor, true)) : stepFloor;
    const feet = grounded ? Math.max(y, nextFloor) : y;
    if (world.blocksBody(nextX, feet, nextZ, bodyRadius)) {
      world.push(nextX, feet, nextZ, bodyRadius, nextX - x, nextZ - z);
      return false;
    }
    x = nextX;
    z = nextZ;
    if (grounded) {
      if (nextFloor < y - .065) grounded = false;
      else floor = y = nextFloor;
    }
    return true;
  }

  function driveInput() {
    const controls = new Set(inputs.values());
    return {
      throttle: Number(controls.has('forward')) - Number(controls.has('backward')),
      steering: Number(controls.has('left')) - Number(controls.has('right')),
      brake: controls.has('brake'),
    };
  }

  function update(delta: number, reducedMotion: boolean, vehicle?: VehicleState, vehicleSize = 3.6) {
    const active = new Set(inputs.values());
    const forward = Number(active.has('forward')) - Number(active.has('backward'));
    const side = Number(active.has('right')) - Number(active.has('left'));
    const jogging = active.has('jog');
    const oldX = x, oldY = y, oldZ = z;
    const oldHeading = heading, oldArm = cameraArm, oldChaseYaw = chaseYaw;
    const oldChaseSpeed = chaseSpeed;
    const changedMode = driving !== Boolean(vehicle);
    driving = Boolean(vehicle);
    const originChanged = !lastOrigin.equals(origin);
    lastOrigin.copy(origin);

    if (vehicle) {
      x = vehicle.x;
      z = vehicle.z;
      y = floor = townGround;
      grounded = true;
      verticalSpeed = 0;
      if (changedMode) {
        driveOrbit = 0;
        chaseYaw = yaw;
      }
      if (Math.abs(vehicle.speed) > 1 && performance.now() - draggingAt > 1700) {
        driveOrbit = T.MathUtils.damp(driveOrbit, 0, 2.5, delta);
      }
      const lead = speedCamera && !reducedMotion ? vehicle.steer * Math.min(.38, Math.abs(vehicle.speed) * .038) : 0;
      const turn = T.MathUtils.euclideanModulo(Math.PI - vehicle.yaw + driveOrbit - chaseYaw - lead + Math.PI, Math.PI * 2) - Math.PI;
      chaseYaw += reducedMotion ? turn : turn * (1 - Math.exp(-delta * 5.4));
    } else if (!fall) {
      if (jumpQueued && grounded) {
        verticalSpeed = 4.6;
        grounded = false;
      }
      if (forward || side) {
        const sin = Math.sin(yaw), cos = Math.cos(yaw);
        const travel = (jogging ? 5.0 : 2.65) * delta;
        const steps = Math.max(1, Math.ceil(travel / .11));
        const stride = travel / (steps * Math.hypot(forward, side));
        const dx = (forward * sin + side * cos) * stride;
        const dz = (-forward * cos + side * sin) * stride;
        for (let step = 0; step < steps; step++) {
          if (tryStep(x + dx, z + dz)) continue;
          if (dx && dz) {
            tryStep(x + dx, z);
            tryStep(x, z + dz);
          }
        }
      }
      if (!grounded) {
        const steps = Math.max(1, Math.ceil(delta * 120));
        const dt = delta / steps;
        for (let step = 0; step < steps; step++) {
          verticalSpeed -= 10.6 * dt;
          const next = y + verticalSpeed * dt;
          if (verticalSpeed > 0 && world.blocksBody(x, next, z, bodyRadius)) {
            verticalSpeed = 0;
            break;
          }
          if (verticalSpeed <= 0) {
            const support = world.ground(x, z, y, true);
            if (next <= support) {
              y = floor = support;
              verticalSpeed = 0;
              grounded = true;
              break;
            }
          }
          y = next;
        }
      } else if (!forward && !side && floor > .20 && world.ground(x, z, floor, true) < floor - .055) {
        grounded = false;
      }
    }
    jumpQueued = false;
    const travelled = Math.hypot(x - oldX, z - oldZ);
    if (!driving && !fall && travelled > .00001) desiredHeading = Math.atan2(x - oldX, z - oldZ);
    const turn = T.MathUtils.euclideanModulo(desiredHeading - heading + Math.PI, 2 * Math.PI) - Math.PI;
    heading += reducedMotion || Math.abs(turn) < .002 ? turn : turn * (1 - Math.exp(-delta * 18));

    // Pull the camera toward the player when a wall or awning crosses its boom.
    const angle = driving ? chaseYaw : yaw;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const wantedSpeed = speedCamera && vehicle && !reducedMotion ? Math.min(1, Math.abs(vehicle.speed) / 19) : 0;
    chaseSpeed = reducedMotion ? 0 : T.MathUtils.damp(chaseSpeed, wantedSpeed, 3.9, delta);
    if (Math.abs(chaseSpeed - wantedSpeed) < .002) chaseSpeed = wantedSpeed;
    const long = driving ? Math.max(0, vehicleSize - 4) : 0;
    const boom = driving ? distance * 1.15 + 1.1 + long*.43 + chaseSpeed*2.1 : distance;
    pivot.set(x, y + (driving ? 1.12 + long*.24 + chaseSpeed*.27 : 1.31), z);
    const horizontal = Math.cos(pitch) * boom;
    offset.set(-sin * horizontal + cos * .41, Math.sin(pitch) * boom, cos * horizontal + sin * .41);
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
    const changed = dirty || changedMode || originChanged || travelled > 0 || y !== oldY || heading !== oldHeading ||
      cameraArm !== oldArm || chaseSpeed !== oldChaseSpeed || Math.abs(chaseYaw - oldChaseYaw) > .00001;
    const animated = !driving && !fall && character.pose(grounded ? travelled : 0, jogging, delta, reducedMotion);
    if (changed) {
      const ahead = driving ? 1.95 + long*.21 + chaseSpeed*2.12 : .96;
      const fov = (camera.aspect < .85 ? 62 : 51) + (driving ? chaseSpeed * 7 : 0);
      if (camera.fov !== fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      camera.position.copy(pivot).addScaledVector(offset, cameraArm / length).sub(origin);
      camera.lookAt(lookAt.set(x + sin * ahead - origin.x, y + (driving ? 1.10 + long*.14 : 1.39), z - cos * ahead - origin.z));
      camera.updateMatrixWorld();
      position.set(x, y, z);
      if (!driving && !fall) character.place(x - origin.x, y, z - origin.z, floor, heading, cameraArm);
    }
    dirty = false;
    return changed || animated;
  }

  update(0, true);
  return {
    root: character.root,
    camera,
    position,
    setInput,
    driveInput,
    get falling() { return !!fall; },
    throwFromBike(launch: RiderFall) {
      inputs.clear();
      jumpQueued = false;
      yaw = chaseYaw;
      desiredHeading = heading = Math.atan2(-launch.vx, -launch.vz);
      character.root.visible = true;
      fall = trackPedestrian(character);
      fall.launch(launch, origin.x, origin.z);
    },
    updateFall(delta: number, reducedMotion: boolean, space: PedestrianSpace) {
      if (!fall) return false;
      const recovering = fall.recover(delta, reducedMotion, space, origin.x, origin.z);
      x = fall.point.x;
      z = fall.point.z;
      y = floor = space.ground(x, z) + .025;
      grounded = true;
      verticalSpeed = 0;
      if (!recovering) fall = undefined;
      dirty = true;
      return true;
    },
    toggleSpeedCamera() {
      speedCamera = !speedCamera;
      dirty = true;
      return speedCamera;
    },
    clearInput() { inputs.clear(); jumpQueued = false; },
    update,
    leaveVehicle(exit: { x: number; z: number; yaw: number }) {
      fall = undefined;
      x = exit.x;
      z = exit.z;
      floor = y = world.ground(x, z, townGround);
      grounded = true;
      verticalSpeed = 0;
      yaw = chaseYaw;
      desiredHeading = heading = exit.yaw;
      position.set(x, floor, z);
      dirty = true;
    },
    look(dx: number, dy: number) {
      if (driving) {
        driveOrbit = T.MathUtils.euclideanModulo(driveOrbit + dx * .005 + Math.PI, Math.PI * 2) - Math.PI;
        draggingAt = performance.now();
      } else {
        yaw = T.MathUtils.euclideanModulo(yaw + dx * .005, Math.PI * 2);
      }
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
