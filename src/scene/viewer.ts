import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createCottage, type DoorId, type ScenePart } from './cottage';
import { cafeLot } from './cafe';
import { createNeighbourhood } from './neighbourhood';
import { point, type XYZ } from './geometry';
import { createTownWalk, type WalkInput } from './town-walk';
import { createWalkWorld } from './walk-world';
import { createDepthOfField } from './depth-of-field';
import { atChunk, chunkKey, districtName } from './city-layout';
import { createCityCrossings } from './city-crossings';
import { createOpenWorld } from './open-world';
import { createTownVehicles, type CityContact } from './town-vehicles';
import { createWorldObjects } from './world-objects';
import type { PedestrianSpace } from './pedestrian-impact';
import { createImpactEffects } from './impact-effects';
import { townGround } from './neighbourhood-streets';
import { createDynamicSky } from './procedural-sky';
import { createEnvironmentState, smooth, type EnvironmentState } from './environment-state';
import { createEnvironmentLighting } from './environment-lighting';
import { createEnvironmentSurfaces } from './environment-surfaces';
import { createEnvironmentParticles } from './environment-particles';
import { createEnvironmentAudio } from './environment-audio';
import { createSeasonalDecor } from './environment-decor';
import { createCityActivities, type CityActivities } from './city-activities';
import { createCityActivityMarkers } from './city-activity-markers';

function view(target: XYZ, offset: XYZ, span: [number, number]) {
  return { target: point(target), position: point(target).add(point(offset)), span };
}

export type ViewPreset = keyof typeof presets;
export type ViewMode = ViewPreset | 'custom' | 'walk';
const orbitLabel = 'Blue Cottage neighbourhood in 3D. Arrow keys orbit; shift and arrow keys pan; plus and minus zoom.';
const walkLabel = 'Explore Blue Cottage. Use W A S D or arrow keys to move, Shift to jog, and F to use a door or enter a vehicle.';
const driveLabel = 'Driving around Blue Cottage. Use W A S D or arrow keys to drive, Space to brake, and F when stopped to get out.';
const rideLabel = 'Riding around Blue Cottage. Use W A S D or arrow keys to ride, Space to brake, and F when stopped to get off.';
const lot = new T.Vector3(...cafeLot);
const presets = {
  front: { target: new T.Vector3(0, 3.655, 0), position: new T.Vector3(0, 15.518, 100) },
  orbit: { target: new T.Vector3(.20, 3.69, .2), position: new T.Vector3(20.9, 16.05, 34.1) },
  street: { target: new T.Vector3(4.6, 3.55, .5), position: new T.Vector3(6.4, 15.3, 50.5) },
  cafe: { target: lot.clone().add(new T.Vector3(-.35, 2.66, .62)), position: lot.clone().add(new T.Vector3(-26.6, 20.0, 33.8)) },
  town: view([.6, 4.9, 8.6], [23, 34, 94], [87, 41.5]),
  map: view([0, .66, 7.2], [25, 99, 54], [97, 74]),
  'high-street': view([13.8, 3.0, 2.94], [10, 14, 52], [43.8, 13.15]),
  park: view([9.10, 1.02, 23.4], [13, 20, 37], [34.4, 19.6]),
  homes: view([17.1, 3.19, -12.38], [11, 16, 35], [37.8, 13.8]),
  apartments: view([-21.4, 5.2, -.65], [-12, 18, 47], [31.6, 16.8]),
  market: view([-24.8, 2.5, 22.60], [26, 19, 19], [26.4, 14.6]),
  waterfront: view([-42, 3.15, -22.2], [-11, 13, 29], [29.5, 18]),
};

function isNeighbourhood(preset: ViewPreset) {
  return 'span' in presets[preset];
}

type ViewerCallbacks = {
  selection: (part?: ScenePart) => void;
  view: (mode: ViewMode, exploded: boolean) => void;
  explore: (driving: boolean, action: string, status: string) => void;
  environment?: (state: EnvironmentState) => void;
  city?: (game: CityActivities) => void;
};

function lightScene(scene: T.Scene, mobile: boolean) {
  const bounce = new T.HemisphereLight(0xe8f4ff, 0x978d87, 1.78);
  scene.add(bounce);
  const sun = new T.DirectionalLight(0xffdfb9, 4.02);
  sun.position.set(-8.7, 12.0, 6.5);
  sun.target.position.set(.0, 2.6, .25);
  sun.castShadow = true;
  const { shadow } = sun;
  shadow.mapSize.setScalar(mobile ? 2048 : 3072);
  Object.assign(shadow.camera, { left: -12.5, right: 17.5, top: 10.8, bottom: -14.6, near: .25, far: 34 });
  shadow.normalBias = .029;
  shadow.bias = -.00013;
  shadow.radius = 3.4;
  scene.add(sun, sun.target);
  const fill = new T.DirectionalLight(0xb7ddff, .70);
  fill.position.set(8, 6, 6);
  scene.add(fill);
  const rim = new T.DirectionalLight(0xffedca, .53);
  rim.position.set(-2, 6, -9);
  scene.add(rim);
  const westLight = new T.PointLight(0xffedcc, 96, 0, 2);
  westLight.position.set(-5.2, 7.2, 6.6);
  scene.add(westLight);
  const direction = sun.position.clone().sub(sun.target.position).normalize();
  const projected = new T.Vector3(), lastShadow = new T.Vector3();
  const daylightColor = new T.Color(0xe8f4ff), moonColor = new T.Color(0x8fafff);
  const clayBounce = new T.Color(0x978d87), nightBounce = new T.Color(0x5b6b91);
  let shadowAt = -1;
  function setup(town: boolean, walking = false) {
    bounce.color.copy(daylightColor);
    bounce.groundColor.copy(clayBounce);
    fill.color.setHex(0xb7ddff);
    fill.position.set(8, 6, 6);
    sun.color.setHex(0xffdfb9);
    sun.castShadow = true;
    bounce.intensity = town ? 1.48 : 1.78;
    sun.intensity = town ? 3.60 : 4.02;
    fill.intensity = town ? .46 : .70;
    rim.intensity = town ? .39 : .53;
    westLight.visible = !town;
    if (town) {
      sun.target.position.set(0, 1, 8);
      sun.position.copy(sun.target.position).addScaledVector(direction, 65);
      Object.assign(shadow.camera, walking
        ? { left: -29, right: 29, top: 25, bottom: -25, near: 20, far: 106 }
        : { left: -59, right: 59, top: 53, bottom: -53, near: .5, far: 139 });
      shadow.normalBias = .056;
    } else {
      sun.target.position.set(0, 2.6, .25);
      sun.position.set(-8.7, 12.0, 6.5);
      Object.assign(shadow.camera, { left: -12.5, right: 17.5, top: 10.8, bottom: -14.6, near: .25, far: 34 });
      shadow.normalBias = .029;
    }
    shadow.camera.updateProjectionMatrix();
    lastShadow.setScalar(0);
  }
  function follow(x: number, z: number, state: EnvironmentState, warm: T.Color, flash: number) {
    const nextX = Math.round(x / 12) * 12, nextZ = Math.round(z / 12) * 12;
    const { daylight, sunY, climate } = state;
    const direct = smooth(-.025, .22, sunY);
    sun.intensity = direct * 3.62 * (1 - .83 * climate.cloud ** 1.8) * (1 - climate.fog * .63);
    sun.color.copy(warm);
    bounce.color.copy(moonColor).lerp(daylightColor, daylight);
    bounce.groundColor.copy(nightBounce).lerp(clayBounce, daylight);
    bounce.intensity = .48 + daylight * (1.12 - climate.rain * .31 - climate.storm * .15) + flash * 2.5;
    fill.color.setHex(0xaabfff);
    fill.intensity = (.25 + state.darkness * .45) * (1 - climate.cloud * .58) + flash * 1.35;
    fill.position.set(-state.sunX * 8, Math.max(2.5, -sunY * 9), -state.sunZ * 8);
    rim.intensity = daylight * .36;
    const casts = sun.intensity > .04;
    const changed = sun.castShadow !== casts;
    sun.castShadow = casts;
    projected.set(state.sunX, Math.max(.048, sunY), state.sunZ).normalize();
    const moved = sun.target.position.x !== nextX || sun.target.position.z !== nextZ;
    if (moved || changed || lastShadow.distanceToSquared(projected) > .000006 && state.age - shadowAt > (mobile ? .17 : .10)) {
      sun.target.position.set(nextX, 1, nextZ);
      sun.position.copy(sun.target.position).addScaledVector(projected, 65);
      lastShadow.copy(projected);
      shadowAt = state.age;
      return casts || changed;
    }
    return false;
  }
  return { setup, follow };
}

export function mountViewer(host: HTMLElement, stage: HTMLElement, callbacks: ViewerCallbacks) {
  const mobile = matchMedia('(pointer: coarse)').matches;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xffffff, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, mobile ? 1.6 : 1.8));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.13;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const { domElement: canvas } = renderer;
  canvas.setAttribute('aria-label', orbitLabel);
  canvas.tabIndex = 0;
  host.appendChild(canvas);
  const townPixelRatio = () => Math.min(window.devicePixelRatio, mobile ? 1.25 : 1.5);

  const scene = new T.Scene();
  const lighting = lightScene(scene, mobile);
  const walkWorld = createWalkWorld();
  const props = createWorldObjects(mobile);
  const effects = createImpactEffects(mobile);
  const model = createCottage(walkWorld);
  const environment = createEnvironmentState();
  const grade = createEnvironmentLighting(scene, mobile);
  const surfaces = createEnvironmentSurfaces(model.materials);
  const ambient = createEnvironmentAudio();
  const sky = createDynamicSky(mobile);
  const neighbourhood = createNeighbourhood(model.materials, walkWorld);
  const seasonalDecor = createSeasonalDecor(neighbourhood.root, model.materials);
  const openWorld = createOpenWorld(model.materials, [neighbourhood.fountain], props);
  const crossings = createCityCrossings(model.materials, openWorld.origin, mobile);
  const terrain = (x: number, z: number) => openWorld.terrain(x, z) ?? walkWorld.terrain(x, z);
  const precipitation = createEnvironmentParticles(mobile, terrain);
  const hubLamps: T.Vector3[] = [];
  const insects: T.Object3D[] = [];
  for (const root of [neighbourhood.root, model.root]) {
    root.updateMatrixWorld(true);
    root.traverse(node => {
      if (typeof node.userData.lantern === 'number')
        hubLamps.push(node.localToWorld(new T.Vector3(0, node.userData.lantern, 0)));
      if (node.name === 'Butterfly over the garden') insects.push(node);
    });
  }
  function* lanterns() {
    if (model.root.visible) yield* hubLamps;
    yield* openWorld.lanterns();
  }
  const vehicles = createTownVehicles(walkWorld, neighbourhood.vehicles, chunkKey, {
    surfaces, tire: precipitation.tire,
    offense: (severity, description, point) => game.offense(severity, description, point),
    contact(body, firstHit) {
      const world = openWorld.vehicleContact(body, firstHit);
      if (world && firstHit) return world;
      const loose = props.vehicleContact(body);
      const crossing = crossings.vehicleContact(body);
      let hit: CityContact | undefined = world;
      for (const candidate of [loose, crossing]) if (candidate && (!hit || candidate.depth > hit.depth)) hit = candidate;
      return hit;
    },
    terrain,
    strikeProp: props.strike,
    stepProps(dt, x, z) {
      const moved = props.update(dt, x, z);
      if (moved) renderer.shadowMap.needsUpdate = true;
      return moved;
    },
    effect(hit, strength, x, y, z) {
      effects.emit(hit.material ?? 'stone', x, y, z, strength, hit.nx, hit.nz);
      if (strength >= .25 || hit.material === 'person') {
        openWorld.reactToCrash(x, z, strength);
        crossings.reactToCrash(x, z, strength, traffic.time);
      }
    },
    smoke: (x, y, z) => effects.emit('smoke', x, y, z, .65),
    throwPlayer(fall) {
      walker.throwFromBike(fall);
      canvas.setAttribute('aria-label', walkLabel);
      explorationNotice = 'Knocked off the bike';
      noticeUntil = performance.now() + 2100;
    },
  }, model.materials.plain, mobile);
  const game = createCityActivities(vehicles, (from, to) => {
    const length = Math.hypot(to.x - from.x, to.z - from.z);
    for (let step = 2; step < length - 2; step += 1.35) {
      const x = T.MathUtils.lerp(from.x, to.x, step / length);
      const z = T.MathUtils.lerp(from.z, to.z, step / length);
      if (walkWorld.blocksScenery(x, 1.15, z, .13) || openWorld.blocksScenery(x, 1.15, z, .13)) return false;
    }
    return true;
  }, point => {
    const floor = terrain(point.x, point.z).height;
    return !walkWorld.blocksScenery(point.x, floor, point.z, .19) && !openWorld.blocksScenery(point.x, floor, point.z, .19);
  });
  const activityMarkers = createCityActivityMarkers(model.materials, (x, z) => terrain(x, z).height);
  const traffic = vehicles.traffic;
  traffic.onBoarding((bay, actor) => {
    const side = bay.curb!.direction;
    crossings.board(bay, { x: bay.x + side * actor.halfLength * .6, z: bay.z - side * actor.halfWidth },
      () => actor.part.group.parent !== null && Math.abs(actor.state.speed) < .4 && vehicles.occupied !== actor);
  });
  const walker = createTownWalk(walkWorld, model.materials, openWorld.origin);
  function hazardAhead(x: number, y: number, z: number, radius: number) {
    const p = walker.position;
    return pedestrianSpace.approaching(x, y, z, radius) || !vehicles.occupied && !walker.falling &&
      y < p.y + 1.55 && y + .35 > p.y && (p.x - x) ** 2 + (p.z - z) ** 2 < (radius + .29) ** 2;
  }
  const pedestrianSpace: PedestrianSpace = {
    ground: (x, z) => terrain(x, z).height,
    blocked: (x, y, z, radius) => openWorld.blocksScenery(x, y, z, radius) ||
      walkWorld.blocksScenery(x, y, z, radius) || crossings.blocksPost(x, y, z, radius) || props.blocks(x, y + .035, z, radius, 1.5),
    vehicleAt: (x, y, z, radius) => vehicles.hitsVehicle(x, y, z, radius, true),
    approaching: (x, y, z, radius) => vehicles.approaching(x, y, z, radius) || props.blocks(x, y - .25, z, radius, .6),
  };
  walkWorld.setExtraCollision({
    body: (x, y, z, radius) => openWorld.blocksBody(x, y, z, radius) || props.blocks(x, y + .035, z, radius, 1.56) ||
      crossings.blocks(x, y, z, radius) || vehicles.blocksRider(x, y, z, radius) || vehicles.hitsVehicle(x, y + .41, z, radius),
    camera: (x, y, z) => openWorld.blocksCamera(x, y, z) || props.blocks(x, y - .18, z, .18, .36) || vehicles.hitsVehicle(x, y, z, .18),
    support(x, z, ceiling, landing) {
      const surface = openWorld.terrain(x, z)?.height ?? townGround;
      if (!landing) return surface <= ceiling ? surface : townGround;
      return Math.max(surface <= ceiling ? surface : townGround, props.support(x, z, ceiling), vehicles.support(x, z, ceiling));
    },
    push: props.push,
  });
  vehicles.updateVisibility(false);
  scene.add(model.root, neighbourhood.root, walker.root, openWorld.root, vehicles.root, effects.mesh);
  scene.add(sky.mesh, precipitation.group, activityMarkers.root);
  for (const { group, id, spec } of neighbourhood.props) props.register(group, id, spec);
  props.setScenery((x, z, reach) => [...openWorld.obstaclesNear(x, z, reach), ...walkWorld.obstaclesNear(x, z, reach)],
    (x, z) => terrain(x, z).height);
  openWorld.root.add(crossings.root);
  const townFog = new T.Color(0x86bbcf);
  const fog = new T.Fog(townFog, 133, 234);
  let town = true;
  model.backdrop.visible = false;
  lighting.setup(town);
  scene.fog = fog;
  stage.dataset.scene = 'town';
  renderer.setPixelRatio(townPixelRatio());
  const renderDepthOfField = createDepthOfField(renderer, mobile);
  const focusRing = document.createElement('span');
  focusRing.className = 'focus-ring';
  focusRing.hidden = true;
  focusRing.setAttribute('aria-hidden', 'true');
  host.appendChild(focusRing);
  const focusUv = new T.Vector2();

  const camera = new T.OrthographicCamera(-8.5, 8.5, 4.78, -4.78, .1, 240);
  camera.position.copy(presets.town.position);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(presets.town.target);
  controls.enableDamping = true;
  controls.dampingFactor = .095;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.rotateSpeed = .66;
  controls.zoomSpeed = .90;
  controls.minZoom = .075;
  controls.maxZoom = 4.4;
  controls.minPolarAngle = .14;
  controls.maxPolarAngle = Math.PI / 2 - .037;
  controls.touches.ONE = T.TOUCH.ROTATE;
  controls.touches.TWO = T.TOUCH.DOLLY_PAN;
  controls.update();

  let needsRender = true;
  let exploded = false;
  let depthOfField = true;
  const openDoors = new Set<DoorId>();
  const doors = Object.entries(model.doors) as [DoorId, T.Group][];
  const updateDoorBounds = doors.map(([, door]) => walkWorld.trackDoor(door, model.root.position));
  let mode: ViewMode = 'town';
  let lastPreset: ViewPreset = 'town';
  let spread = 0;
  let explorationNotice = '';
  let noticeUntil = 0;
  let lastHud = '';
  let returningToWalk = false;
  let flight: { from: T.Spherical; to: T.Spherical; target: T.Vector3; origin: T.Vector3; zoom: number; endZoom: number; start: number } | undefined;
  let held = false;
  let pointerOrigin: { x: number; y: number; id: number } | undefined;
  let walkDrag: { id: number; x: number; y: number; moved: boolean } | undefined;
  const activePointers = new Set<number>();

  const horizon = new T.Vector3();
  let vertical = 9.55;
  let horizontal = 17;
  const activeCamera = () => mode === 'walk' ? walker.camera : camera;

  function clearFocus() {
    if (focusRing.hidden) return;
    focusRing.hidden = true;
    needsRender = true;
  }

  function moveFocus(event: PointerEvent) {
    if (!depthOfField || !town || (mode !== 'walk' && lastPreset === 'map')) return;
    const rect = canvas.getBoundingClientRect();
    const u = (event.clientX - rect.left) / rect.width;
    const v = (event.clientY - rect.top) / rect.height;
    if (!(u >= 0 && u < 1 && v >= 0 && v < 1)) {
      clearFocus();
      return;
    }
    focusUv.set(u, 1 - v);
    focusRing.style.left = `${u * 100}%`;
    focusRing.style.top = `${v * 100}%`;
    focusRing.hidden = false;
    needsRender = true;
  }

  function presetZoom(preset: ViewPreset) {
    const scale = exploded ? .77 : 1;
    const frame = presets[preset];
    if ('span' in frame) return Math.min(horizontal / frame.span[0], vertical / frame.span[1]);
    if (preset === 'street') return Math.min(horizontal / 27.2, vertical / 10.9) * (exploded ? .89 : 1);
    if (preset === 'cafe') return Math.min(horizontal / 10.7, vertical / 8.75) * scale;
    return exploded ? scale : preset === 'orbit' ? .855 : 1;
  }

  function frameProjection() {
    const verticalShift = lastPreset === 'front' || lastPreset === 'orbit' ? Math.max(0, vertical - 12.5) * .155 : 0;
    camera.left = -horizontal / 2;
    camera.right = horizontal / 2;
    camera.top = vertical / 2 + verticalShift;
    camera.bottom = -vertical / 2 + verticalShift;
    camera.updateProjectionMatrix();
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    const aspect = width / height;
    const previousZoom = presetZoom(lastPreset);
    vertical = Math.max(9.55, 16.35 / aspect);
    horizontal = vertical * aspect;
    const nextZoom = presetZoom(lastPreset);
    if (flight) flight.endZoom = nextZoom;
    else if (mode !== 'custom') camera.zoom *= nextZoom / previousZoom;
    frameProjection();
    walker.resize(aspect);
    renderer.setSize(width, height, false);
    needsRender = true;
  }

  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();
  camera.zoom = presetZoom('town');
  camera.updateProjectionMatrix();

  function paint() {
    const walking = mode === 'walk';
    sky.mesh.visible = walking;
    if (walking) {
      grade.fog(fog, environment.state);
      // Geometry beyond the opaque fog contributes no color to the view.
      if (walker.camera.far !== fog.far + 2) {
        walker.camera.far = fog.far + 2;
        walker.camera.updateProjectionMatrix();
      }
    } else if (town) {
      // Orthographic views use different orbit radii; offset the fog so district views keep the same color.
      const radius = camera.position.distanceTo(controls.target);
      fog.color.copy(townFog);
      fog.near = radius + 22;
      fog.far = radius + 119;
    } else {
      const height = (1 - horizon.set(0, 0, -.21).project(camera).y) * 50;
      stage.style.setProperty('--horizon', `${T.MathUtils.clamp(height, 55, 98).toFixed(2)}%`);
    }
    if (!focusRing.hidden) {
      renderDepthOfField(scene, activeCamera(), focusUv);
    } else {
      renderer.render(scene, activeCamera());
    }
    needsRender = false;
  }

  function publish() {
    callbacks.view(mode, exploded);
  }

  function customView() {
    if (mode === 'custom') return;
    mode = 'custom';
    publish();
  }

  controls.addEventListener('change', () => {
    needsRender = true;
    if (held) customView();
  });
  controls.addEventListener('start', () => { flight = undefined; held = true; });
  controls.addEventListener('end', () => { held = false; });

  function showTown(nextTown: boolean) {
    if (nextTown === town) return;
    town = nextTown;
    neighbourhood.root.visible = town;
    vehicles.root.visible = town;
    model.backdrop.visible = !town;
    scene.fog = town ? fog : null;
    stage.dataset.scene = town ? 'town' : 'reference';
    lighting.setup(town);
    renderer.setPixelRatio(town ? townPixelRatio() : Math.min(window.devicePixelRatio, mobile ? 1.6 : 1.8));
    renderer.shadowMap.needsUpdate = true;
  }

  function clearWalkInput() {
    walker.clearInput();
    const drag = walkDrag;
    walkDrag = undefined;
    if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id);
  }

  function setSpread(amount: number) {
    spread = amount;
    for (const part of model.parts) part.group.position.copy(part.rest).addScaledVector(part.offset, spread);
    for (const update of updateDoorBounds) update();
    renderer.shadowMap.needsUpdate = needsRender = true;
  }

  function goTo(next: ViewPreset) {
    clearFocus();
    if (mode === 'walk') {
      clearWalkInput();
      game.leave();
      activityMarkers.root.visible = false;
      walker.root.visible = false;
      model.root.visible = true;
      model.root.position.setScalar(0);
      neighbourhood.root.position.setScalar(0);
      neighbourhood.root.visible = town;
      openWorld.root.visible = false;
      props.show(false);
      effects.mesh.visible = false;
      precipitation.group.visible = false;
      seasonalDecor.root.visible = false;
      grade.show(false);
      surfaces.update(environment.state, false, false, openWorld.origin, 0, grade.horizon);
      for (const insect of insects) insect.visible = true;
      vehicles.updateVisibility(false);
      lighting.setup(town);
      renderer.setPixelRatio(townPixelRatio());
      renderer.shadowMap.needsUpdate = true;
      controls.enabled = true;
      canvas.setAttribute('aria-label', orbitLabel);
      callbacks.selection();
    }
    const { position, target } = presets[next];
    const nextTown = isNeighbourhood(next);
    if (nextTown) exploded = false;
    showTown(nextTown);
    const from = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    const to = new T.Spherical().setFromVector3(position.clone().sub(target));
    const difference = T.MathUtils.euclideanModulo(to.theta - from.theta + Math.PI, Math.PI * 2) - Math.PI;
    to.theta = from.theta + difference;
    flight = { from, to, target, origin: controls.target.clone(), zoom: camera.zoom, endZoom: presetZoom(next), start: performance.now() };
    lastPreset = mode = next;
    controls.minZoom = town ? .075 : next === 'street' ? .48 : .68;
    frameProjection();
    publish();
  }

  function toggleWalk() {
    if (mode === 'walk') {
      goTo('town');
      canvas.focus({ preventScroll: true });
      return;
    }
    showTown(true);
    lighting.setup(true, true);
    clearFocus();
    flight = undefined;
    exploded = false;
    if (spread) setSpread(0);
    controls.enabled = false;
    mode = 'walk';
    game.enter();
    game.unlockRadio();
    vehicles.unlockSound();
    if (environment.options.sound) ambient.unlock();
    grade.show(true);
    seasonalDecor.root.visible = true;
    openWorld.root.visible = true;
    props.show(true);
    void props.prepare().catch(error => console.warn('Movable scenery physics could not load', error));
    effects.mesh.visible = true;
    walker.root.visible = !vehicles.occupied;
    returningToWalk = true;
    needsRender = true;
    pointerOrigin = undefined;
    canvas.classList.remove('can-select');
    canvas.setAttribute('aria-label', vehicles.occupied?.rideable ? rideLabel : vehicles.occupied ? driveLabel : walkLabel);
    callbacks.selection();
    lastHud = '';
    publish();
    canvas.focus({ preventScroll: true });
  }

  const orbitOffset = new T.Vector3();
  const pickRay = new T.Raycaster();
  const pointer = new T.Vector2();
  const pickBounds = new T.Box3();
  const roots = model.parts.map(part => part.group);

  function hit(x: number, y: number) {
    const rect = canvas.getBoundingClientRect();
    pointer.set((x - rect.left) / rect.width * 2 - 1, -(y - rect.top) / rect.height * 2 + 1);
    pickRay.setFromCamera(pointer, activeCamera());
    const candidates = model.root.visible ? [...roots] : [];
    if (neighbourhood.root.visible) {
      for (const part of neighbourhood.parts) {
        pickBounds.copy(neighbourhood.bounds.get(part.group)!).translate(neighbourhood.root.position);
        if (pickRay.ray.intersectsBox(pickBounds)) candidates.push(part.group);
      }
    }
    if (town) candidates.push(...vehicles.groups);
    for (const { object } of pickRay.intersectObjects(candidates, true)) {
      let node: T.Object3D | null = object;
      while (node?.visible) {
        if (node.userData.part) return node.userData.part as ScenePart;
        node = node.parent;
      }
    }
    return undefined;
  }

  canvas.addEventListener('pointerdown', event => {
    if (mode === 'walk') {
      if (walkDrag || event.button !== 0) return;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
      walkDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      return;
    }
    activePointers.add(event.pointerId);
    pointerOrigin = activePointers.size === 1 && event.button === 0 ? { x: event.clientX, y: event.clientY, id: event.pointerId } : undefined;
  });
  canvas.addEventListener('pointerup', event => {
    activePointers.delete(event.pointerId);
    if (mode === 'walk') {
      if (walkDrag?.id !== event.pointerId) return;
      if (!walkDrag.moved && Math.hypot(event.clientX - walkDrag.x, event.clientY - walkDrag.y) < 5) {
        moveFocus(event);
        callbacks.selection(hit(event.clientX, event.clientY));
      }
      walkDrag = undefined;
      return;
    }
    if (pointerOrigin?.id === event.pointerId && Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) < 6) {
      moveFocus(event);
      callbacks.selection(hit(event.clientX, event.clientY));
    }
    pointerOrigin = undefined;
  });
  canvas.addEventListener('pointercancel', event => {
    activePointers.delete(event.pointerId);
    pointerOrigin = undefined;
  });
  canvas.addEventListener('lostpointercapture', event => {
    if (walkDrag?.id === event.pointerId) walkDrag = undefined;
  });
  canvas.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'touch') moveFocus(event);
  });
  canvas.addEventListener('pointerleave', event => {
    if (event.pointerType !== 'touch') clearFocus();
    canvas.classList.remove('can-select');
  });
  let lastHover = 0;
  canvas.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch') moveFocus(event);
    if (walkDrag?.id === event.pointerId) {
      const dx = event.clientX - walkDrag.x, dy = event.clientY - walkDrag.y;
      if (!walkDrag.moved && Math.hypot(dx, dy) < 5) return;
      walker.look(dx, dy);
      walkDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: true };
      return;
    }
    const now = performance.now();
    if (event.pointerType !== 'mouse' || event.buttons || now - lastHover < 90) return;
    lastHover = now;
    canvas.classList.toggle('can-select', Boolean(hit(event.clientX, event.clientY)));
  });

  function zoom(amount: number) {
    if (mode === 'walk') {
      walker.zoom(amount);
      return;
    }
    flight = undefined;
    camera.zoom = T.MathUtils.clamp(camera.zoom * amount, controls.minZoom, controls.maxZoom);
    camera.updateProjectionMatrix();
    needsRender = true;
  }

  function workOutside() {
    const { x, z } = vehicles.occupied?.state ?? walker.position;
    const changed = openWorld.stepStreaming(x, z);
    const update = openWorld.takeVehicles();
    const { origin } = openWorld;
    if (update) vehicles.syncChunks(update);
    if (update || returningToWalk) {
      vehicles.updateVisibility(true, origin.x, origin.z);
    }
    const nearHub = Math.abs(x) < 175 && Math.abs(z) < 156;
    if (model.root.visible !== nearHub || changed || returningToWalk) {
      model.root.visible = neighbourhood.root.visible = nearHub;
      model.root.position.set(-origin.x, 0, -origin.z);
      neighbourhood.root.position.copy(model.root.position);
      renderer.shadowMap.needsUpdate = needsRender = true;
    }
    returningToWalk = false;
  }

  function showExplorationStatus(now: number) {
    const { x, y, z } = walker.position;
    const occupied = vehicles.occupied;
    const nearby = occupied || walker.falling ? undefined : vehicles.nearest(x, z, 3.65, y);
    const place = occupied || nearby || walker.falling ? undefined : openWorld.closestPlace(x, z);
    const action = game.interaction() || (occupied ? (occupied.rideable ? (occupied.spec.style === 'scooter' ? 'Get off scooter' : 'Dismount') : 'Exit vehicle')
      : nearby ? `${nearby.rideable ? 'Ride' : 'Enter'} ${nearby.part.label}`
      : place?.door ? `${place.open ? 'Close' : 'Open'} ${place.label}`
        : place?.water ? (place.open ? 'Stop fountain' : 'Start fountain') : '');
    const { col, row } = atChunk(x, z);
    let status = col === 0 && row === 0 ? 'Fountain Square'
      : `${districtName(col, row)} · ${col >= 0 ? 'E' : 'W'}${Math.abs(col)} ${row >= 0 ? 'S' : 'N'}${Math.abs(row)}`;
    if (occupied) {
      const speed = occupied.state.speed;
      const vehicleLabel = speed < -.2 ? (occupied.rideable ? 'Backing up' : 'Reverse') : occupied.part.label;
      const { front, rear, left, right } = occupied.damage;
      const damage = Math.round(Math.max(front, rear, left, right) * 100);
      const condition = front > .97 ? 'engine stalled' : damage ? `${damage}% damage` : '';
      status = `${Math.round(Math.abs(speed) * 3.6)} km/h · ${vehicleLabel}${condition ? ` · ${condition}` : ''}`;
    }
    if (now < noticeUntil) status = explorationNotice;
    const key = `${Boolean(occupied)}|${action}|${status}`;
    if (key === lastHud) return;
    lastHud = key;
    callbacks.explore(Boolean(occupied), action, status);
  }

  function interact() {
    if (mode !== 'walk' || walker.falling) return;
    if (game.interact()) {
      callbacks.city?.(game);
      canvas.focus({ preventScroll: true });
      return;
    }
    explorationNotice = '';
    const { x, y, z } = walker.position;
    const occupied = vehicles.occupied;
    if (occupied) {
      const exit = vehicles.exit();
      if (exit) {
        walker.leaveVehicle(exit);
        walker.clearInput();
        walker.root.visible = true;
        canvas.setAttribute('aria-label', walkLabel);
      } else {
        const leaving = occupied.rideable ? 'getting off' : 'getting out';
        const { speed, slip, spin } = occupied.state;
        explorationNotice = Math.hypot(speed, slip) > .8 || Math.abs(spin) >= .4 ? `Brake before ${leaving}` : 'No room to exit here';
      }
    } else {
      const nearby = vehicles.nearest(x, z, 3.65, y);
      const place = nearby ? undefined : openWorld.closestPlace(x, z);
      if (nearby) {
        vehicles.enter(nearby);
        game.unlockRadio();
        walker.clearInput();
        walker.root.visible = false;
        canvas.setAttribute('aria-label', nearby.rideable ? rideLabel : driveLabel);
      } else if (place) {
        explorationNotice = openWorld.interact(place, x, z);
        renderer.shadowMap.needsUpdate = true;
      } else {
        explorationNotice = 'Move closer to a vehicle, shop door, or fountain';
      }
    }
    noticeUntil = explorationNotice ? performance.now() + 1800 : 0;
    callbacks.selection();
    needsRender = true;
    canvas.focus({ preventScroll: true });
  }

  canvas.addEventListener('keydown', event => {
    if (mode === 'walk') return;
    const directions: Record<string, [number, number]> = { ArrowLeft: [.13, 0], ArrowRight: [-.13, 0], ArrowUp: [0, -.11], ArrowDown: [0, .11] };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    flight = undefined;
    if (event.shiftKey) {
      const distance = vertical * .078 / camera.zoom;
      orbitOffset.set(direction[0] ? -Math.sign(direction[0]) * distance : 0, direction[1] ? -Math.sign(direction[1]) * distance : 0, 0).applyQuaternion(camera.quaternion);
      camera.position.add(orbitOffset);
      controls.target.add(orbitOffset);
      controls.update();
      customView();
      needsRender = true;
      return;
    }
    const orbit = new T.Spherical().setFromVector3(orbitOffset.copy(camera.position).sub(controls.target));
    orbit.theta += direction[0];
    orbit.phi = T.MathUtils.clamp(orbit.phi + direction[1], controls.minPolarAngle, controls.maxPolarAngle);
    camera.position.copy(controls.target).add(orbitOffset.setFromSpherical(orbit));
    controls.update();
    customView();
    needsRender = true;
  });

  canvas.addEventListener('blur', clearWalkInput);
  canvas.addEventListener('webglcontextrestored', () => {
    renderer.shadowMap.needsUpdate = needsRender = true;
  });
  window.addEventListener('blur', clearWalkInput);
  window.addEventListener('blur', clearFocus);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearWalkInput(); });
  window.addEventListener('pagehide', game.persist);
  canvas.addEventListener('wheel', event => {
    if (mode !== 'walk' || event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1);
    zoom(Math.exp(T.MathUtils.clamp(-pixels * .00175, -.22, .22)));
  }, { passive: false });

  const spherical = new T.Spherical();
  let previous = performance.now();
  let previousMotion = 0;
  let averageFrame = 1/60;
  let trafficQuality = 1;
  let resolutionScale = 1;
  let resolutionAt = 0;
  let environmentHudAt = 0;
  let lastStrike = 0;
  let thunderAt = Infinity;
  const positionOnScreen = new T.Vector3();
  const travelDirection = new T.Vector3();
  renderer.setAnimationLoop(now => {
    const elapsed = Math.max(0, (now - previous) / 1000);
    const delta = Math.min(.05, elapsed);
    previous = now;
    if (flight) {
      const p = reducedMotion.matches ? 1 : T.MathUtils.clamp((now - flight.start) / 520, 0, 1);
      const t = p * p * (3 - 2 * p);
      spherical.set(T.MathUtils.lerp(flight.from.radius, flight.to.radius, t), T.MathUtils.lerp(flight.from.phi, flight.to.phi, t), T.MathUtils.lerp(flight.from.theta, flight.to.theta, t));
      controls.target.lerpVectors(flight.origin, flight.target, t);
      camera.position.copy(controls.target).add(orbitOffset.setFromSpherical(spherical));
      camera.zoom = T.MathUtils.lerp(flight.zoom, flight.endZoom, t);
      camera.updateProjectionMatrix();
      needsRender = true;
      if (p === 1) flight = undefined;
    }
    if (mode !== 'walk') controls.update();
    const ease = reducedMotion.matches ? 1 : 1 - Math.exp(-delta * 10);
    const desiredSpread = Number(exploded);
    if (spread !== desiredSpread) {
      setSpread(Math.abs(spread - desiredSpread) < .002 ? desiredSpread : T.MathUtils.lerp(spread, desiredSpread, ease));
    }
    for (const [i, [id, door]] of doors.entries()) {
      const angle = openDoors.has(id) ? 1.43 : 0;
      if (door.rotation.y === angle) continue;
      door.rotation.y = Math.abs(door.rotation.y - angle) < .003 ? angle : T.MathUtils.lerp(door.rotation.y, angle, ease);
      updateDoorBounds[i]();
      renderer.shadowMap.needsUpdate = needsRender = true;
    }
    const walking = mode === 'walk';
    const { state, options } = environment;
    environment.update(document.hidden ? 0 : Math.min(elapsed, .25));
    if (walking) {
      workOutside();
      const origin = openWorld.origin;
      const { x, z } = walker.position;
      averageFrame = T.MathUtils.damp(averageFrame, Math.min(elapsed,.12), .56, delta);
      trafficQuality = T.MathUtils.damp(trafficQuality, T.MathUtils.clamp(.032/averageFrame,.63,1), .65, delta);
      if (now >= resolutionAt) {
        resolutionAt = now + 1600;
        // Hysteresis keeps the render buffer from resizing repeatedly near a threshold.
        if (averageFrame > .052) resolutionScale = .72;
        else if (averageFrame > .037 && resolutionScale > .86) resolutionScale = .86;
        else if (averageFrame < .027) resolutionScale = Math.min(1, resolutionScale + .14);
        const ratio = townPixelRatio() * resolutionScale;
        if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
      }
      walker.camera.getWorldDirection(travelDirection);
      const motion = options.effects && !reducedMotion.matches;
      const flash = motion ? state.flash : 0;
      grade.grade(state);
      surfaces.update(state, true, motion, origin, grade.lamps, grade.horizon);
      sky.update(state, grade.horizon, grade.zenith, grade.cloud, grade.warm, grade.twilight, flash, motion);
      precipitation.update(state, delta, x, z, origin, motion, renderer.getPixelRatio(), trafficQuality);
      if (vehicles.update(delta, x, z, walker.driveInput(), reducedMotion.matches, travelDirection, trafficQuality,
        walker.position.y, !walker.falling, state)) needsRender = true;
      if (vehicles.updateEjected(delta, x, z, reducedMotion.matches, pedestrianSpace)) needsRender = true;
      if (walker.updateFall(delta, reducedMotion.matches, pedestrianSpace)) needsRender = true;
      const occupied = vehicles.occupied;
      const oldX = walker.position.x, oldZ = walker.position.z;
      if (walker.update(delta, reducedMotion.matches, occupied?.state, occupied?.model.length)) needsRender = true;
      game.tick(document.hidden ? 0 : Math.min(.12, elapsed), state, occupied?.state ?? walker.position,
        occupied?.state.yaw ?? Math.atan2(travelDirection.x, travelDirection.z), !walker.falling);
      activityMarkers.update(game, origin, now / 1000, reducedMotion.matches);
      if (crossings.update(traffic.nodes, x, z, traffic.time, delta, reducedMotion.matches, traffic.junctionFree, hazardAhead, pedestrianSpace, state)) needsRender = true;
      traffic.setCrossings(crossings.present);
      if (lighting.follow(walker.position.x - origin.x, walker.position.z - origin.z, state, grade.warm, flash)) renderer.shadowMap.needsUpdate = true;
      grade.nearby(state, delta, x, z, origin, lanterns(), occupied && {
        x: occupied.state.x, z: occupied.state.z, yaw: occupied.state.yaw,
        y: .24 + occupied.model.height * .34 + occupied.rideHeight, length: occupied.model.length, lit: vehicles.headlights,
      });
      const foot = occupied || walker.falling || !delta ? 0 : Math.hypot(walker.position.x - oldX, walker.position.z - oldZ) / delta;
      ambient.update(state, options.sound, travelDirection, Math.abs(occupied?.state.speed ?? 0), foot);
      if (state.strike !== lastStrike) {
        lastStrike = state.strike;
        if (state.strikeDistance < 780) thunderAt = state.age + state.strikeDistance / 343;
      }
      if (state.age >= thunderAt) {
        thunderAt = Infinity;
        openWorld.reactToCrash(x, z, .24);
        crossings.reactToCrash(x, z, .24, traffic.time);
      }
      showExplorationStatus(now);
      if (openWorld.updateActivities(x, z, now / 1000, delta, reducedMotion.matches, hazardAhead, pedestrianSpace, state)) needsRender = true;
      if (effects.update(delta, openWorld.origin)) needsRender = true;
      if (neighbourhood.root.visible) seasonalDecor.update(state, delta, motion);
      if (now >= environmentHudAt) {
        callbacks.environment?.(state);
        callbacks.city?.(game);
        environmentHudAt = now + 150;
        for (const insect of insects) insect.visible = state.daylight > .42 && state.climate.rain < .26 && state.temperature > 8;
      }
      needsRender = true;
    } else {
      lastStrike = state.strike;
      thunderAt = Infinity;
      ambient.update(state, false, travelDirection, 0, 0);
    }
    if (neighbourhood.root.visible && !reducedMotion.matches && (walking || (!held && !flight && horizontal / camera.zoom < 63)) && now - previousMotion > 48) {
      previousMotion = now;
      for (const motion of neighbourhood.motions) {
        const p = positionOnScreen.copy(motion.at).add(neighbourhood.root.position).project(activeCamera());
        if (Math.abs(p.x) > 1.16 || Math.abs(p.y) > 1.16 || Math.abs(p.z) > 1) continue;
        motion.update(now / 1000, walking ? state.activity : undefined);
        needsRender = true;
      }
    }
    if (needsRender) paint();
  });
  paint();

  return {
    setView: goTo,
    zoom,
    toggleWalk,
    interact,
    toggleSpeedCamera: walker.toggleSpeedCamera,
    toggleSound: vehicles.toggleSound,
    toggleLights: vehicles.toggleLights,
    horn: vehicles.horn,
    environment,
    game,
    unlockEnvironmentAudio: ambient.unlock,
    setWalkInput(source: string, input?: WalkInput) {
      if (mode === 'walk') walker.setInput(source, input);
    },
    toggleDepthOfField() {
      depthOfField = !depthOfField;
      if (!depthOfField) clearFocus();
      return depthOfField;
    },
    toggleExplode() {
      exploded = !exploded;
      if (exploded) goTo(town ? 'street' : lastPreset === 'front' ? 'orbit' : lastPreset);
      else if (mode !== 'custom' && mode !== 'walk') goTo(mode);
      publish();
    },
    isDoorOpen: (id: DoorId) => openDoors.has(id),
    toggleDoor(id: DoorId) {
      if (openDoors.delete(id)) return false;
      openDoors.add(id);
      return true;
    },
    reset() {
      exploded = false;
      openDoors.clear();
      callbacks.selection();
      goTo('front');
    },
  };
}
