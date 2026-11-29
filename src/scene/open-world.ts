import * as T from 'three';
import { createCityBlocks, type CityPlace, type CityPath } from './city-block';
import { atChunk, chunkDepth, chunkWidth, hubKey, keyOf, northBridges, planChunk, roadHalf, type ChunkPlan } from './city-layout';
import { batch, box, mesh, surfacePatch } from './geometry';
import type { Materials } from './materials';
import { dog } from './neighbourhood-animals';
import type { Motion } from './neighbourhood-park';
import { townBack, townFront, townGround, townMax, townMin } from './neighbourhood-streets';
import { trackPedestrian, type Pedestrian, type PedestrianContact, type PedestrianSpace } from './pedestrian-impact';
import { createTownCharacter } from './town-character';
import { circleContact, footprintContact, footprintHitsCircle, type VehicleFootprint } from './vehicle-physics';
import type { WorldObjects } from './world-objects';
import type { EnvironmentState } from './environment-state';

type BlockBuild = ReturnType<ReturnType<typeof createCityBlocks>['build']>;
type CityGeometry = Extract<ReturnType<BlockBuild['next']>, { done: true }>['value'];
type Obstacle = CityGeometry['obstacles'][number];
type Chunk = { plan: ChunkPlan; geometry?: CityGeometry; collision?: Map<string, Obstacle[]>; releaseProps?: (() => void)[] };
type Resident = {
  path: CityPath; progress: number; direction: number; speed: number; alarm: number;
  pedestrian?: Pedestrian; pet?: T.Group;
  preference: number; offset: number; shelter?: { progress: number; offset: number };
};

const residentColors = [0x57847c, 0x657f99, 0xb26455, 0x8c7796, 0xc59b5b, 0x7e8c52];
const viewRadius = 2;
const collisionCell = 5;

export function createOpenWorld(m: Materials, hubPlaces: readonly CityPlace[] = [], props?: WorldObjects) {
  const root = new T.Group();
  root.name = 'Streamed miniature city';
  root.visible = false;
  const blocks = createCityBlocks(m);
  const chunks = new Map<string, Chunk>();
  const vehicleChunks = new Map<string, ChunkPlan>();
  const changedPlaces = new Set<string>();
  const residents = new Map<string, Resident[]>();
  const pedestrianPool: ReturnType<typeof createTownCharacter>[] = [];
  let pedestrianCount = 0;
  const petTemplate = new T.Group();
  let petReady = false;
  const pending: { col: number; row: number; distance: number }[] = [];
  const origin = new T.Vector3();
  const routeTransform = new T.Object3D();
  const waterTransform = new T.Object3D();
  let lastCol: number | undefined;
  let lastRow: number | undefined;
  let vehiclesChanged = true;
  let building: { plan: ChunkPlan; steps: BlockBuild } | undefined;

  const approach = new T.Group();
  approach.name = 'Road links out of Fountain Square';
  // Fill the gap left by the bevel of the original clay landform.
  box(approach, 'South embankment join', [chunkWidth, .24, .8],
    [(townMin + townMax) / 2, townGround - .123, townFront], m.stone, 0xb7a183, 0).castShadow = false;
  box(approach, 'East embankment join', [.8, .24, chunkDepth],
    [townMax, townGround - .123, (townBack + townFront) / 2], m.stone, 0xb7a183, 0).castShadow = false;
  for (const x of [-9.62, 27.88]) {
    box(approach, 'Harbor Road extension', [6.46, .12, 1.80], [x, -.193, townFront - .90], m.stone, 0x696768, 0);
    box(approach, 'Harbor Road centre line', [.114, .012, .83], [x, -.12, townFront - .47], m.stone, 0xe8d9b7, 0);
  }
  // Fit the waterfront approaches into gaps between the original lots.
  for (const [points, width] of [
    [[[-38.55, -8.1], [-36.7, -9.3], [-34.2, -10.6], [-33.7, -14.9], [-32.4, -17.2], [northBridges[0], -20.5], [northBridges[0], townBack]], 2.85],
    [[[38.5, -8.3], [36.1, -11.2], [34.15, -15.1], [31.7, -16], [27.5, -16.6], [northBridges[1], -19.8], [northBridges[1], townBack]], 1.85],
  ] as const) {
    const curve = new T.CatmullRomCurve3(points.map(([x, z]) => new T.Vector3(x, -.128, z)));
    const road = surfacePatch(1, 56, (u, v) => {
      const p = curve.getPoint(v), tangent = curve.getTangent(v);
      const across = (u - .5) * width;
      return [p.x - tangent.z * across, p.y, p.z + tangent.x * across];
    });
    const { position, uv } = road.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / 5, -position.getZ(i) / 5);
    mesh(approach, 'Lane to the north harbor bridge', road, m.stone, [0, 0, 0], 0x736f69).castShadow = false;
  }
  batch(approach, true);
  root.add(approach);

  function placeChunk(chunk: Chunk) {
    chunk.geometry?.root.position.set(chunk.plan.x - origin.x, 0, chunk.plan.z - origin.z);
  }

  function attach(plan: ChunkPlan, geometry?: CityGeometry) {
    const chunk: Chunk = { plan, geometry };
    chunks.set(plan.key, chunk);
    if (geometry) {
      const collision = new Map<string, Obstacle[]>();
      for (const obstacle of geometry.obstacles) {
        const cos = Math.abs(Math.cos(obstacle.yaw)), sin = Math.abs(Math.sin(obstacle.yaw));
        const dx = obstacle.moving ? obstacle.halfWidth * 3 + .15 : obstacle.halfWidth * cos + obstacle.halfLength * sin;
        const dz = obstacle.moving ? dx : obstacle.halfWidth * sin + obstacle.halfLength * cos;
        for (let x = Math.floor((obstacle.x - dx) / collisionCell); x <= Math.floor((obstacle.x + dx) / collisionCell); x++) {
          for (let z = Math.floor((obstacle.z - dz) / collisionCell); z <= Math.floor((obstacle.z + dz) / collisionCell); z++) {
            const id = keyOf(x, z);
            let list = collision.get(id);
            if (!list) collision.set(id, list = []);
            list.push(obstacle);
          }
        }
      }
      chunk.collision = collision;
      placeChunk(chunk);
      root.add(geometry.root);
      if (props) chunk.releaseProps = geometry.props.map(({ group, id, spec }) => props.register(group, id, spec, origin));
    }
  }

  function loadNearby(col: number, row: number) {
    const key = keyOf(col, row);
    if (chunks.has(key)) return false;
    if (key === hubKey) attach(planChunk(col, row));
    else {
      const plan = building?.plan.key === key ? building.plan : planChunk(col, row);
      const steps = building?.plan.key === key ? building.steps : blocks.build(plan, changedPlaces);
      if (building?.plan.key === key) building = undefined;
      let result = steps.next();
      while (!result.done) result = steps.next();
      attach(plan, result.value);
    }
    return true;
  }

  function retireResidents(key: string) {
    for (const actor of residents.get(key) ?? []) {
      if (actor.pedestrian) {
        const { walker } = actor.pedestrian;
        walker.root.removeFromParent();
        pedestrianPool.push(walker);
      }
      actor.pet?.removeFromParent();
    }
    residents.delete(key);
  }

  function stepStreaming(x: number, z: number) {
    const { col, row } = atChunk(x, z);
    let changed = false;
    if (Math.abs(x - origin.x) > chunkWidth * 5 || Math.abs(z - origin.z) > chunkDepth * 5) {
      origin.set(Math.round(x / chunkWidth) * chunkWidth, 0, Math.round(z / chunkDepth) * chunkDepth);
      approach.position.set(-origin.x, 0, -origin.z);
      for (const chunk of chunks.values()) placeChunk(chunk);
      changed = true;
    }
    if (col !== lastCol || row !== lastRow) {
      lastCol = col;
      lastRow = row;
      for (const [key, chunk] of chunks) {
        const index = atChunk(chunk.plan.x + 1, chunk.plan.z + 1);
        if (Math.abs(index.col - col) <= viewRadius && Math.abs(index.row - row) <= viewRadius) continue;
        retireResidents(key);
        for (const release of chunk.releaseProps ?? []) release();
        chunk.geometry?.dispose();
        chunks.delete(key);
        changed = true;
      }
      pending.length = 0;
      building = undefined;
      for (let dx = -viewRadius; dx <= viewRadius; dx++) {
        for (let dz = -viewRadius; dz <= viewRadius; dz++) {
          const next = { col: col + dx, row: row + dz, distance: dx * dx + dz * dz };
          if (!chunks.has(keyOf(next.col, next.row))) pending.push(next);
        }
      }
      pending.sort((a, b) => a.distance - b.distance);
      vehiclesChanged = true;
    }

    changed = loadNearby(col, row) || changed;
    // Make the colliders across an imminent seam available before movement.
    const low = atChunk(x - 10, z - 10);
    const high = atChunk(x + 10, z + 10);
    for (let c = low.col; c <= high.col; c++) {
      for (let r = low.row; r <= high.row; r++) changed = loadNearby(c, r) || changed;
    }
    if (!building) {
      while (pending.length) {
        const { col, row } = pending.shift()!;
        const key = keyOf(col, row);
        if (chunks.has(key)) continue;
        if (key === hubKey) {
          changed = loadNearby(col, row) || changed;
          continue;
        }
        const plan = planChunk(col, row);
        building = { plan, steps: blocks.build(plan, changedPlaces) };
        break;
      }
    }
    if (building) {
      const start = performance.now();
      do {
        const result = building.steps.next();
        if (result.done) {
          attach(building.plan, result.value);
          building = undefined;
          changed = true;
          break;
        }
      } while (performance.now() - start < 4);
    }
    if (changed || vehiclesChanged) {
      vehicleChunks.clear();
      for (const [key, chunk] of chunks) vehicleChunks.set(key, chunk.plan);
      vehiclesChanged = true;
    }
    return changed;
  }

  function forNearbyObstacles(x: number, z: number, reach: number, test: (item: Obstacle) => boolean) {
    const min = atChunk(x - reach, z - reach), max = atChunk(x + reach, z + reach);
    for (let c = min.col; c <= max.col; c++) {
      for (let r = min.row; r <= max.row; r++) {
        const collision = chunks.get(keyOf(c, r))?.collision;
        if (!collision) continue;
        for (let i = Math.floor((x - reach) / collisionCell); i <= Math.floor((x + reach) / collisionCell); i++) {
          for (let j = Math.floor((z - reach) / collisionCell); j <= Math.floor((z + reach) / collisionCell); j++) {
            for (const obstacle of collision.get(keyOf(i, j)) ?? []) {
              if (test(obstacle)) return true;
            }
          }
        }
      }
    }
    return false;
  }

  function closestPlace(x: number, z: number, range = 2.25) {
    const { col, row } = atChunk(x, z);
    let nearest: CityPlace | undefined;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const key = keyOf(col + dx, row + dz);
        const places = key === hubKey ? hubPlaces : chunks.get(key)?.geometry?.places ?? [];
        for (const place of places) {
          const distance = Math.hypot(place.x - x, place.z - z);
          if (distance >= range) continue;
          range = distance;
          nearest = place;
        }
      }
    }
    return nearest;
  }

  function interact(place: CityPlace, x: number, z: number) {
    if (place.door && place.open && footprintHitsCircle(place.door.doorway, x, z, .40)) return 'Step away from the doorway first';
    place.open = !place.open;
    if (place.open === Boolean(place.water)) changedPlaces.delete(place.id);
    else changedPlaces.add(place.id);
    if (place.water) place.water.visible = place.open;
    return place.door ? (place.open ? `${place.label} is open` : `${place.label} is closed`)
      : place.open ? 'Fountain jets on' : 'Fountain jets off';
  }

  function activateResidents(chunk: Chunk, paths: CityPath[]) {
    const { plan } = chunk;
    const cast: Resident[] = [];
    const indices = [plan.seed % paths.length, (plan.seed + 3) % paths.length];
    for (const index of new Set(indices)) {
      const path = paths[index];
      const walker = pedestrianPool.pop() ?? createTownCharacter(m.plain, residentColors[pedestrianCount++ % residentColors.length]);
      walker.root.name = 'Neighbourhood pedestrian';
      walker.root.scale.setScalar(.89 + ((plan.seed + index) % 24) / 100);
      chunk.geometry!.root.add(walker.root);
      const phase = ((plan.seed + index * 33) % 100) / 100;
      const dx = Math.sin(path.yaw), dz = Math.cos(path.yaw);
      const shelter = chunk.geometry!.shelters.map(({ x, z }) => ({
        progress: (x - path.x) * dx + (z - path.z) * dz,
        offset: (x - path.x) * dz - (z - path.z) * dx,
      })).filter(item => Math.abs(item.offset) < 5 && Math.abs(item.progress) < path.length / 2 - .3)
        .sort((a, b) => Math.abs(a.offset) - Math.abs(b.offset))[0];
      cast.push({ path, pedestrian: trackPedestrian(walker), progress: (phase - .5) * path.length, direction: phase < .5 ? 1 : -1,
        speed: 1.00 + (plan.seed % 7) * .074, alarm: 0, preference: phase, offset: 0, shelter });
    }
    const garden = paths.find(path => path.animal);
    if (garden) {
      if (!petReady) {
        const animations: Motion[] = [];
        dog(petTemplate, m, animations, [0, 0, 0]);
        petTemplate.traverse(node => { if (node instanceof T.Group) batch(node, true); });
        petTemplate.traverse(node => { if (node instanceof T.Mesh) node.castShadow = false; });
        petReady = true;
      }
      const pet = petTemplate.clone();
      pet.name = 'Neighbourhood corgi';
      chunk.geometry!.root.add(pet);
      cast.push({ path: { ...garden, z: garden.z - .55 }, pet, progress: 0, direction: 1, speed: .78, alarm: 0,
        preference: .6, offset: 0 });
    }
    residents.set(plan.key, cast);
    return cast;
  }

  function updateActivities(x: number, z: number, time: number, delta: number, reducedMotion: boolean,
    occupiedAt: (x: number, y: number, z: number, radius: number) => boolean, pedestrianSpace: PedestrianSpace, environment?: EnvironmentState) {
    let changed = false;
    for (const chunk of chunks.values()) {
      const { geometry, plan } = chunk;
      if (!geometry) continue;
      const distance = Math.hypot(x - (plan.x + chunkWidth / 2), z - (plan.z + chunkDepth / 2));
      if (distance <= 84 && geometry.paths.length) {
        const cast = residents.get(plan.key) ?? activateResidents(chunk, geometry.paths);
        for (const actor of cast) {
          const { path, speed, pedestrian, pet, preference, shelter } = actor;
          actor.alarm = Math.max(0, actor.alarm - delta);
          if (pedestrian?.recover(delta, reducedMotion, pedestrianSpace, plan.x, plan.z)) {
            changed = true;
            continue;
          }
          const half = path.length / 2, dx = Math.sin(path.yaw), dz = Math.cos(path.yaw);
          const rains = environment?.climate.rain ?? 0;
          const severe = rains > .47 + preference * .34 || (environment?.climate.snow ?? 0) > .54 + preference * .28;
          const quiet = (environment?.activity ?? 1) < .17 + preference * .32;
          const seeking = (severe || quiet) && !!shelter && actor.alarm === 0;
          const destination = seeking ? shelter.progress : pet && severe && actor.alarm === 0 ? -half * .84 : undefined;
          const past = destination !== undefined && Math.abs(actor.progress - destination) < .12;
          const wantedOffset = seeking && past ? shelter.offset : 0;
          const deltaOffset = T.MathUtils.clamp(wantedOffset - actor.offset, -delta * 1.5, delta * 1.5);
          const newOffset = actor.offset + deltaOffset;
          const pxAt = (p: number, off = actor.offset) => path.x + dx * p + dz * off;
          const pzAt = (p: number, off = actor.offset) => path.z + dz * p - dx * off;
          const oldOffset = actor.offset;
          if (Math.abs(deltaOffset) > .0001) {
            const sx = plan.x + pxAt(actor.progress, newOffset), sz = plan.z + pzAt(actor.progress, newOffset);
            if (!occupiedAt(sx, .61, sz, .34) && !pedestrianSpace.blocked(sx, .05, sz, .34)) actor.offset = newOffset;
          }
          const wait = past || (!shelter && quiet && Math.sin(time * .22 + preference * 9) < .15);
          const pace = speed * (wait ? 0 : actor.alarm > 0 ? pet ? 2.6 : 1.85 : severe ? 1.31 : 1);
          const old = actor.progress;
          if (destination !== undefined && !past) actor.direction = destination > old ? 1 : -1;
          else if (Math.abs(old + actor.direction * pace * delta) >= half) actor.direction *= -1;
          function clear(direction: number) {
            const ahead = T.MathUtils.clamp(old + direction * (pace * delta + .40), -half, half);
            return !occupiedAt(plan.x + pxAt(ahead), pet ? .22 : .65,
              plan.z + pzAt(ahead), pet ? .33 : .38);
          }
          if (clear(actor.direction)) actor.progress += actor.direction * pace * delta;
          else if (actor.alarm > 0 && Math.abs(old - actor.direction * pace * delta) < half && clear(-actor.direction)) {
            actor.direction *= -1;
            actor.progress += actor.direction * pace * delta;
          }
          const facing = path.yaw + (actor.direction < 0 ? Math.PI : 0);
          const px = pxAt(actor.progress), pz = pzAt(actor.progress);
          const travel = Math.abs(actor.progress - old) + Math.abs(actor.offset - oldOffset);
          changed ||= travel > 0;
          if (pedestrian) {
            pedestrian.walker.pose(travel, actor.alarm > 0, delta, reducedMotion);
            const cold = (environment?.temperature ?? 20) < 7 - preference * 4;
            const underCover = seeking && past && Math.abs(actor.offset - shelter.offset) < .18;
            pedestrian.walker.weatherGear(!underCover && preference < .83 && rains > .17 + preference * .18, cold,
              cold && !reducedMotion && distance < 45 ? (time * .61 + preference * 3) % 1 : 0,
              reducedMotion ? 0 : Math.sin(time * 4 + preference * 11) * (environment?.climate.wind ?? 0));
            pedestrian.place(plan.x + px, townGround + .047, plan.z + pz, facing, plan.x, plan.z);
          } else if (pet) {
            routeTransform.position.set(px, townGround + .04 + (reducedMotion || !travel ? 0 : Math.abs(Math.sin(time * 8)) * .034), pz);
            pet.position.copy(routeTransform.position);
            pet.rotation.y = facing;
            const tail = pet.getObjectByName('Raised wagging dog tail');
            if (tail && !reducedMotion) tail.rotation.z = Math.sin(time * 6.4) * (severe ? .04 : .36);
          }
        }
        changed ||= !reducedMotion;
      } else if (residents.has(plan.key)) {
        retireResidents(plan.key);
        changed = true;
      }

      for (const place of geometry.places) {
        if (place.door) {
          const { hinge } = place.door;
          const wanted = place.open ? 1.92 : 0;
          const old = hinge.rotation.y;
          if (wanted !== old) {
            hinge.rotation.y = reducedMotion || Math.abs(wanted - old) < .004 ? wanted : T.MathUtils.damp(old, wanted, 12, delta);
            place.door.updateCollider();
            changed = true;
          }
        }
        if (!(place.water instanceof T.InstancedMesh) || !place.open ||
            (reducedMotion && place.water.userData.initialized) || Math.hypot(x - place.x, z - place.z) > 60) continue;
        for (let i = 0; i < place.water.count; i++) {
          const direction = i / place.water.count * Math.PI * 2;
          const phase = (i * .289 + time * .86) % 1;
          const radius = .11 + phase * 1.37;
          waterTransform.position.set(Math.sin(direction) * radius, 1.28 + .53 * Math.sin(phase * Math.PI) - .84 * phase ** 3, Math.cos(direction) * radius);
          waterTransform.scale.set(.048, .17 - phase * .06, .045);
          waterTransform.updateMatrix();
          place.water.setMatrixAt(i, waterTransform.matrix);
        }
        place.water.instanceMatrix.needsUpdate = true;
        place.water.userData.initialized = true;
        changed = true;
      }
    }
    return changed;
  }

  function terrain(x: number, z: number) {
    const { col, row } = atChunk(x, z);
    const plan = chunks.get(keyOf(col, row))?.plan;
    if (!plan || plan.key === hubKey) return;
    const localX = x - plan.x, localZ = z - plan.z;
    const fromRoad = Math.min(...plan.avenues.map(a => Math.abs(localX - a)), ...plan.streets.map(s => Math.abs(localZ - s)));
    if (fromRoad < roadHalf) return { height: townGround + .01, surface: 'asphalt' } as const;
    const plot = plan.plots.find(p => Math.abs(p.x - localX) < p.width / 2 && Math.abs(p.z - localZ) < p.depth / 2);
    if (fromRoad < roadHalf + 1.04) return { height: -.095, surface: 'stone' } as const;
    if (plot?.kind === 'parking' || plot?.kind === 'market') return { height: -.10, surface: 'gravel' } as const;
    if (plot && (Math.abs(plot.x - localX) < .94 || Math.abs(plot.z + .2 - localZ) < .94) &&
      ['park', 'garden'].includes(plot.kind)) return { height: -.104, surface: 'gravel' } as const;
    return { height: townGround, surface: 'grass' } as const;
  }

  function vehicleContact(body: VehicleFootprint, firstHit = false): PedestrianContact | undefined {
    let best: PedestrianContact | undefined;
    const reach = Math.hypot(body.halfLength, body.halfWidth);
    if (forNearbyObstacles(body.x, body.z, reach, obstacle => {
      if (obstacle.material !== 'water' && (body.bottom >= obstacle.top || body.top <= obstacle.bottom)) return false;
      const contact = footprintContact(body, obstacle);
      if (contact && (!best || best.depth < contact.depth)) best = { ...contact, material: obstacle.material };
      return firstHit && !!contact;
    })) return best;
    const { col, row } = atChunk(body.x, body.z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const chunk = chunks.get(keyOf(col + dx, row + dz));
        if (!chunk) continue;
        for (const actor of residents.get(chunk.plan.key) ?? []) {
          const position = actor.pet?.position;
          const contact = position && body.bottom < position.y + .41 && body.top > position.y ?
            circleContact(body, chunk.plan.x + position.x, chunk.plan.z + position.z, .29) : actor.pedestrian?.contact(body);
          if (contact && (!best || best.depth < contact.depth)) best = { ...contact, material: 'person' };
          if (contact && firstHit) return best;
        }
      }
    }
    return best;
  }

  function obstaclesNear(x: number, z: number, reach: number) {
    const obstacles = new Set<Obstacle>();
    forNearbyObstacles(x, z, reach, obstacle => { obstacles.add(obstacle); return false; });
    return obstacles;
  }

  function blocksResident(x: number, y: number, z: number, radius: number) {
    const { col, row } = atChunk(x, z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const chunk = chunks.get(keyOf(col + dx, row + dz));
        if (!chunk) continue;
        for (const actor of residents.get(chunk.plan.key) ?? []) {
          if (actor.pedestrian?.blocks(x, y, z, radius)) return true;
          const p = actor.pet?.position;
          if (p && y <= .45 && (chunk.plan.x + p.x - x) ** 2 + (chunk.plan.z + p.z - z) ** 2 < (radius + .24) ** 2) return true;
        }
      }
    }
    return false;
  }

  const blocksScenery = (x: number, y: number, z: number, radius: number) =>
    forNearbyObstacles(x, z, radius, obstacle => (obstacle.material === 'water' ||
      (obstacle.top > y + .24 && obstacle.bottom < y + 1.62)) && footprintHitsCircle(obstacle, x, z, radius));

  return {
    *lanterns() {
      for (const chunk of chunks.values()) if (chunk.geometry) yield* chunk.geometry.lanterns;
    },
    root, origin, stepStreaming, closestPlace, interact, updateActivities, terrain, vehicleContact, obstaclesNear,
    blocksScenery,
    reactToCrash(x: number, z: number, strength: number) {
      const { col, row } = atChunk(x, z);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const chunk = chunks.get(keyOf(col + dx, row + dz));
        if (!chunk) continue;
        for (const actor of residents.get(chunk.plan.key) ?? []) {
          const p = actor.pedestrian?.point;
          const awayX = (p?.x ?? chunk.plan.x + actor.pet!.position.x) - x;
          const awayZ = (p?.z ?? chunk.plan.z + actor.pet!.position.z) - z;
          if (Math.hypot(awayX, awayZ) > 3 + strength * 7) continue;
          actor.alarm = 1.15 + strength;
          actor.direction = Math.sign(awayX * Math.sin(actor.path.yaw) + awayZ * Math.cos(actor.path.yaw)) || actor.direction;
        }
      }
    },
    get chunkCount() { return chunks.size; },
    takeVehicles() {
      if (!vehiclesChanged) return undefined;
      vehiclesChanged = false;
      return vehicleChunks;
    },
    blocksBody(x: number, y: number, z: number, radius: number) {
      return blocksScenery(x, y, z, radius) || blocksResident(x, y, z, radius);
    },
    blocksCamera(x: number, y: number, z: number) {
      return forNearbyObstacles(x, z, .16, obstacle => y < obstacle.top + .16 && y > obstacle.bottom - .16 &&
        footprintHitsCircle(obstacle, x, z, .16));
    },
    blocksVehicle(body: VehicleFootprint) { return !!vehicleContact(body, true); },
  };
}
