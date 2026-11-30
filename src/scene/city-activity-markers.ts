import * as T from 'three';
import type { CityActivities } from './city-activities';
import { garage } from './city-activities-data';
import { distance } from './city-navigation';
import { box } from './geometry';
import type { Materials } from './materials';
import { dog } from './neighbourhood-animals';
import type { Motion } from './neighbourhood-park';
import type { Point } from './traffic-roads';
import { createTownCharacter } from './town-character';

export function createCityActivityMarkers(materials: Materials, ground: (x: number, z: number) => number) {
  const root = new T.Group();
  root.name = 'Walk activity markers and characters';
  root.visible = false;
  const marker = new T.Group();
  const beacon = new T.Mesh(new T.CylinderGeometry(.86, 1.15, .13, 36, 1, true),
    new T.MeshBasicMaterial({ color: 0xe8b568, side: T.DoubleSide, transparent: true, opacity: .8 }));
  const ring = new T.Mesh(new T.TorusGeometry(1.08, .072, 8, 36), beacon.material);
  ring.rotation.x = -Math.PI / 2;
  const arrow = new T.Mesh(new T.ConeGeometry(.28, .53, 4), beacon.material);
  arrow.rotation.x = Math.PI;
  marker.add(beacon, ring, arrow);
  root.add(marker);

  const raceGate = new T.Group();
  const gateMaterial = new T.MeshBasicMaterial({ color: 0x96e9d9, transparent: true, opacity: .75 });
  const upright = new T.Mesh(new T.BoxGeometry(.13, 3, .13), gateMaterial);
  const opposite = upright.clone();
  upright.position.set(-2.25, 1.5, 0);
  opposite.position.set(2.25, 1.5, 0);
  const header = new T.Mesh(new T.BoxGeometry(4.63, .23, .13), gateMaterial);
  header.position.y = 2.98;
  raceGate.add(upright, opposite, header);
  root.add(raceGate);

  const resident = createTownCharacter(materials.plain, 0xa16555);
  const animal = new T.Group(), props = new T.Group();
  const motions: Motion[] = [];
  dog(animal, materials, motions, [0, 0, 0]);
  root.add(animal, resident.root, props);
  for (const [i, x] of [-.37, .10, .51].entries()) {
    const crate = box(props, 'Collected market parcel', [.31, .29, .31], [x, .18, i % 2 ? .16 : -.12], materials.plain, 0xa8754f, .025);
    crate.rotation.y = i * .6;
  }

  const workshop = new T.Group();
  box(workshop, 'Workshop signpost', [.095, 1.76, .095], [0, .88, 0], materials.stone, 0x486869, .015);
  const label = document.createElement('canvas');
  label.width = 384;
  label.height = 128;
  const ink = label.getContext('2d')!;
  ink.fillStyle = '#19383c';
  ink.fillRect(0, 0, 384, 128);
  ink.strokeStyle = '#e8bf83';
  ink.lineWidth = 7;
  ink.strokeRect(8, 8, 368, 112);
  ink.fillStyle = '#fff1d5';
  ink.textAlign = 'center';
  ink.font = 'bold 32px system-ui';
  ink.fillText('FOUNTAIN', 192, 54);
  ink.fillText('MOTOR WORKS', 192, 94);
  const texture = new T.CanvasTexture(label);
  texture.colorSpace = T.SRGBColorSpace;
  const sign = new T.Mesh(new T.PlaneGeometry(1.78, .59), new T.MeshBasicMaterial({ map: texture, side: T.DoubleSide }));
  sign.position.y = 1.79;
  workshop.add(sign);
  root.add(workshop);

  function place(object: T.Object3D, at: Point | undefined, center: Point, range: number) {
    object.visible = !!at && distance(at, center) < range;
    if (at && object.visible) object.position.set(at.x, ground(at.x, at.z), at.z);
  }

  return {
    root,
    update(game: CityActivities, origin: Point, time: number, reduced: boolean) {
      root.visible = true;
      root.position.set(-origin.x, 0, -origin.z);
      const center = game.location, run = game.active;
      const goal = game.currentTarget;
      place(marker, goal, center, 72);
      ring.position.y = .12;
      arrow.position.y = reduced ? 2.3 : 2.3 + Math.sin(time * 3) * .17;
      beacon.material.color.set(run?.type === 'race' ? 0x96e9d9 : 0xecc586);
      const leg = run?.type === 'race' ? run.course[Math.max(0, run.index)] : undefined;
      place(raceGate, leg && goal, center, 80);
      if (leg) raceGate.rotation.y = leg.start.yaw;
      place(workshop, { x: garage.x, z: 40.4 }, center, 73);
      const dogEvent = run?.type === 'encounter' && run.event.id === 'dog' ? run : undefined;
      const dogAt = dogEvent ? dogEvent.animal ?? dogEvent.event.stops[0] : game.event?.id === 'dog' ? game.event.stops[0] : undefined;
      place(animal, dogAt, center, 48);
      if (animal.visible && dogAt) {
        animal.rotation.y = Math.atan2(center.x - dogAt.x, center.z - dogAt.z);
        if (!reduced) for (const motion of motions) motion.update(time);
      }
      const taxi = run?.type === 'job' && run.job.kind === 'taxi' && run.index === 0 ? run.job.stops[0] : undefined;
      const residentAt = taxi ? { x: taxi.x, z: taxi.z - 2.95 } :
        dogEvent?.event.stops[1] ?? (run?.type === 'encounter' && run.event.id === 'van' && run.index !== 1 && goal ?
          { x: goal.x + 2.65, z: goal.z + 1 } : undefined);
      place(resident.root, residentAt, center, 58);
      if (residentAt && resident.root.visible) {
        const turn = Math.atan2(center.x - residentAt.x, center.z - residentAt.z);
        resident.root.rotation.y = turn;
        resident.pose(0, false, .05, reduced);
      }
      const stack = run?.type === 'job' && run.job.kind === 'courier' && run.index === 0 ? run.job.stops[0] :
        run?.type === 'encounter' && run.event.id === 'stall' && run.index === 0 ? run.event.stops[0] : undefined;
      place(props, stack && { x: stack.x, z: stack.z - 1.25 }, center, 55);
    },
  };
}
