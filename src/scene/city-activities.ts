import { createCityNavigation, distance } from './city-navigation';
import { encounters, formatTime, garage, garageBays, isOpen, jobs, jobText, loaners, money, races, vehiclePrice,
  type Encounter, type Job, type JobKind, type Race, type Stop } from './city-activities-data';
import { blankDamage, createCityProgress } from './city-progress';
import { createCityRadio } from './city-radio';
import { createCityWanted } from './city-wanted';
import { fleet, referencePaint, type FleetStyle } from './vehicle-catalog';
import type { EnvironmentState } from './environment-state';
import type { createTownVehicles } from './town-vehicles';
import type { Point, RoadPose } from './traffic-roads';

type Vehicles = ReturnType<typeof createTownVehicles>;
type Vehicle = NonNullable<Vehicles['occupied']>;
type JobRun = { type: 'job'; job: Job; index: number; until: number; bonus: number; vehicle?: Vehicle; target?: Vehicle };
type RaceRun = { type: 'race'; race: Race; mode: 'solo' | 'versus'; course: ReturnType<ReturnType<typeof createCityNavigation>['course']>;
  index: number; start: number; grid?: Point; vehicle?: Vehicle; rival?: Vehicle; rivalIndex: number; rivalTime?: number; vehicleClass?: string };
type EncounterRun = { type: 'encounter'; event: Encounter; index: number; until: number; animal?: Point };
type Activity = JobRun | RaceRun | EncounterRun;
export type MapPin = Point & { name: string; symbol: string; color: string };

export function createCityActivities(vehicles: Vehicles, canSee: (from: Point, to: Point) => boolean,
  petCanWalk: (point: Point) => boolean) {
  const navigation = createCityNavigation();
  const progress = createCityProgress();
  const radio = createCityRadio();
  const courses = new Map(races.map(race => [race.id, navigation.course(race.nodes)]));
  const eventCooldowns = new Map<Encounter['id'], number>();
  const loanId = (kind: JobKind) => `city:loan:${kind}`;
  const ownedId = (style: FleetStyle) => `city:owned:${style}`;
  let active: Activity | undefined;
  let deployed: FleetStyle | undefined;
  let point: RoadPose = { x: 0, z: 0, yaw: 0 };
  let climate: EnvironmentState | undefined;
  let clock = 0;
  let serviceAt = 0;
  let nextSave = 0;
  let notification = '';
  let noticeUntil = 0;
  let tuned = '';
  let waypoint: Stop | undefined;
  let route: Point[] = [];
  let routeFrom: Point | undefined;
  let routeTarget: Point | undefined;
  let speed = 0;
  let grounded = true;
  let windowAt = 0;
  let roamingEvent: Encounter | undefined;
  let stalledVan: Vehicle | undefined;

  function notify(text: string) {
    notification = text;
    noticeUntil = clock + 5;
  }

  const wanted = createCityWanted(vehicles.traffic.dispatch, notify, () => {
    const fine = Math.min(progress.state.cash, 60);
    progress.state.cash -= fine;
    stopActivity(`Police detained you · ${money(fine)} fine`);
    persist();
  });

  function persist() {
    if (deployed) {
      const current = vehicles.get(ownedId(deployed));
      const owned = progress.state.fleet.find(vehicle => vehicle.style === deployed)!;
      if (current) Object.assign(owned.damage, current.damage);
    }
    progress.save();
  }

  function stopActivity(message: string) {
    if (active?.type === 'job') {
      vehicles.passenger();
      if (active.target) vehicles.removeCity(active.target);
    }
    if (active?.type === 'race' && active.rival) vehicles.traffic.releaseRival(active.rival);
    if (active?.type === 'encounter') {
      eventCooldowns.set(active.event.id, clock + 115);
      roamingEvent = undefined;
      windowAt = clock + 20 + Math.random() * 22;
      if (stalledVan) vehicles.removeCity(stalledVan);
      stalledVan = undefined;
    }
    active = undefined;
    notify(message);
  }

  function pay(id: string, amount: number, message: string) {
    progress.state.cash += amount;
    progress.state.completed[id] = (progress.state.completed[id] ?? 0) + 1;
    persist();
    stopActivity(`${message} · +${money(amount)}`);
  }

  function eligible(kind: JobKind, vehicle?: Vehicle) {
    if (!vehicle) return false;
    if (kind === 'taxi') return vehicle.model.job === 'taxi';
    if (kind === 'tow') return vehicle.spec.style === 'tow';
    return vehicle.model.job === 'delivery' && vehicle.spec.style !== 'refuse' || vehicle.spec.style === 'delivery';
  }

  function raceClass(vehicle: Vehicle) {
    if (vehicle.rideable) return 'Two-wheel';
    if (vehicle.model.job || vehicle.model.shape === 'truck' || vehicle.model.shape === 'bus') return 'Utility';
    if (vehicle.original || ['compact', 'wagon', 'classic', 'muscle'].includes(vehicle.spec.style)) return 'Classic';
    return vehicle.model.handling.topSpeed >= 20 ? 'Sport' : 'Street';
  }

  function spawnAt(id: string, style: FleetStyle, name: string, places: readonly RoadPose[],
    owned?: (typeof progress.state.fleet)[number], reserved = false) {
    for (const pose of places) {
      const actor = vehicles.spawnCity({ ...pose, id, style, color: owned?.color ?? referencePaint[style],
        plate: owned ? 'BC OWN' : 'BC JOB', label: name }, owned?.damage, reserved);
      if (actor) return actor;
    }
  }

  function availableEvents() {
    const hour = climate?.hour ?? 14;
    const rough = (climate?.climate.rain ?? 0) > .35 || (climate?.snowpack ?? 0) > .22;
    return encounters.filter(event => (eventCooldowns.get(event.id) ?? 0) <= clock &&
      (event.id === 'dog' ? hour >= 6 && hour < 21 && !rough :
        event.id === 'stall' ? hour >= 7 && hour < 19 : rough || hour >= 18 || hour < 8));
  }

  function updateServices() {
    if (clock < serviceAt) return;
    serviceAt = clock + 1.1;
    for (const [kind, { style, bays }] of Object.entries(loaners) as [JobKind, (typeof loaners)[JobKind]][]) {
      const id = loanId(kind);
      const car = vehicles.get(id);
      if (car && car !== vehicles.occupied && car.damage.front > .97 && distance(point, car.state) > 9) vehicles.removeCity(car);
      if (!vehicles.get(id) && distance(point, bays[0]) < 74) spawnAt(id, style, `${fleet[style].label} · loan car`, bays);
    }
    if (active?.type === 'job' && active.job.kind === 'tow' && active.index === 0) {
      const stop = active.job.stops[0];
      if (active.target && !active.target.rig.group.parent) active.target = undefined;
      if (!active.target && distance(point, stop) < 61) {
        const ids = ['east-tow', 'south-tow'];
        const yaw = ids.indexOf(active.job.id) === 0 ? -Math.PI / 2 : Math.PI / 2;
        const pose = { ...stop, yaw };
        active.target = spawnAt(`city:stranded:${active.job.id}`, 'compact', 'Stranded runabout', [pose,
          { ...pose, x: pose.x - 8 }, { ...pose, x: pose.x + 8 }], undefined, true);
        if (active.target) active.target.damage.front = .99;
      }
    }
    const event = active?.type === 'encounter' ? active.event : roamingEvent;
    if (stalledVan && !stalledVan.rig.group.parent) stalledVan = undefined;
    if (event?.id === 'van' && !stalledVan && distance(point, event.stops[0]) < 68) {
      const pose = { ...event.stops[0], yaw: Math.PI / 2 };
      stalledVan = spawnAt('city:encounter:van', 'van', 'Stalled parcel van', [pose, { ...pose, x: pose.x + 8 }], undefined, true);
      if (stalledVan) stalledVan.damage.front = .98;
    } else if (event?.id !== 'van' && stalledVan) {
      vehicles.removeCity(stalledVan);
      stalledVan = undefined;
    }
  }

  function eventStop(run: EncounterRun) {
    const stop = run.event.stops[run.index % run.event.stops.length];
    return run.event.id === 'van' && run.index !== 1 && stalledVan ? { ...stop, ...anchor(stalledVan.state) } : stop;
  }
  const anchor = (p: Point) => ({ x: p.x, z: p.z });

  function target(): Stop | undefined {
    if (!active) return waypoint;
    if (active.type === 'encounter') return eventStop(active);
    if (active.type === 'race') {
      return active.index < 0 ? { ...active.course[0].start, name: `Starting grid${active.race.class === 'Open' ? '' : ` · ${active.race.class}`}` }
        : { ...active.course[active.index].checkpoint, name: `Checkpoint ${active.index + 1} / ${active.course.length}` };
    }
    const { job, index, vehicle } = active;
    if (vehicle && vehicles.occupied !== vehicle) return { ...anchor(vehicle.state), name: 'Return to your job vehicle' };
    if (!eligible(job.kind, vehicles.occupied)) {
      return { ...(vehicles.get(loanId(job.kind))?.state ?? loaners[job.kind].bays[0]), name: `Borrow ${jobText[job.kind].vehicle}` };
    }
    return index === 0 && active.target ? { ...job.stops[0], ...anchor(active.target.state) } : job.stops[index];
  }

  function interaction() {
    if (!grounded || !active) return '';
    if (active.type === 'race') {
      if (active.index !== -2 || !vehicles.occupied || speed > .8 || distance(point, active.course[0].start) > 8.5) return '';
      const required = active.race.class;
      return required === 'Open' || raceClass(vehicles.occupied) === required ? 'Start race' : '';
    }
    if (active.type === 'encounter') {
      const range = active.event.id === 'van' && active.index !== 1 ? 4.4 : 3.5;
      return !vehicles.occupied && distance(point, eventStop(active)) <= range ? active.event.actions[active.index] : '';
    }
    const { job, index, vehicle } = active;
    const car = vehicles.occupied;
    if (!car || !eligible(job.kind, car) || (vehicle && vehicle !== car) || !vehicles.stopped(car)) return '';
    if (job.kind === 'tow' && index === 0 && !active.target) return '';
    return distance(point, target()!) <= (job.kind === 'tow' ? 8 : 4.6) ? jobText[job.kind].actions[Number(index > 0)] : '';
  }

  function interact() {
    if (!interaction() || !active) return false;
    if (active.type === 'race') {
      const car = vehicles.occupied!;
      if (Math.cos(car.state.yaw - active.course[0].start.yaw) < .65) {
        notify('Face the course arrow before starting');
        return true;
      }
      if (active.mode === 'versus') {
        active.rival = vehicles.traffic.startRival(active.course.map(leg => leg.lane), active.race.rival);
        if (!active.rival) { notify('The rival grid is blocked. Clear the lane or switch to solo.'); return true; }
      }
      active.vehicle = car;
      active.vehicleClass = raceClass(car);
      active.index = -1;
      active.grid = anchor(point);
      active.start = clock + 3;
      return true;
    }
    if (active.type === 'encounter') {
      const { event, index } = active;
      if (event.id === 'dog' && index === 0) active.animal = { ...event.stops[0] };
      if (event.id === 'dog' && index === 1 && active.animal && distance(active.animal, point) > 4) {
        notify('Wait for Biscuit to catch up');
        return true;
      }
      if (index === event.actions.length - 1) pay(event.id, event.pay, 'Neighbour helped');
      else { active.index++; notify(event.id === 'dog' ? 'Biscuit is following you. Stay on foot.' : 'Follow the next stop'); }
      return true;
    }
    const { job, index } = active;
    if (!isOpen(job.stops[index], climate?.hour ?? 14)) {
      notify(`${job.stops[index].name} is closed · ${job.stops[index].hours!.join(':00–')}:00`);
      return true;
    }
    const car = vehicles.occupied!;
    if (index === 0) {
      if (job.kind === 'tow' && !vehicles.hook(car, active.target!)) {
        notify('Leave clear space behind the truck before hooking up');
        return true;
      }
      if (job.kind === 'taxi') vehicles.passenger(car);
      active.vehicle = car;
      active.index++;
      notify(`${jobText[job.kind].actions[0]} complete · ${job.stops[1].name} is next`);
    } else if (index + 1 === job.stops.length) {
      const timeBonus = clock < active.until - job.seconds * .33 ? 25 : 0;
      pay(job.id, job.pay + active.bonus + timeBonus, `${job.name} complete`);
    } else {
      active.index++;
      notify(`Parcel delivered · ${job.stops[active.index].name} is next`);
    }
    return true;
  }

  function tickRace(run: RaceRun) {
    if (run.index === -2) return;
    if (vehicles.occupied !== run.vehicle || run.vehicle!.damage.front > .97) {
      stopActivity('Race ended · You left the vehicle or stalled');
      return;
    }
    if (run.index === -1) {
      if (distance(point, run.grid!) > 1.45) {
        stopActivity('False start · Hold the brake until GO');
        return;
      }
      if (clock < run.start) return;
      run.index = 0;
      if (run.rival) vehicles.traffic.launchRival(run.rival);
      notify('GO!');
    }
    const elapsed = clock - run.start;
    if (elapsed > 360) { stopActivity('Race expired'); return; }
    if (run.rival && run.rivalIndex < run.course.length &&
        distance(run.rival.state, run.course[run.rivalIndex].checkpoint) < 4.6) {
      if (++run.rivalIndex === run.course.length) {
        run.rivalTime = elapsed;
        vehicles.traffic.releaseRival(run.rival);
      }
    }
    const gate = run.course[run.index].checkpoint;
    if (distance(point, gate) > 5.4 || Math.cos(point.yaw - gate.yaw) < .18 || run.vehicle!.state.speed < .1) return;
    if (++run.index < run.course.length) return;
    const key = `${run.race.id}:${run.vehicleClass!.toLowerCase().replace('-', '')}`;
    const best = progress.state.records[key] ?? Infinity;
    if (elapsed < best) progress.state.records[key] = elapsed;
    const wins = run.mode === 'versus' && run.rivalTime === undefined;
    const result = run.mode === 'solo' ? 'Time trial finished' : wins ? 'Rival beaten' : 'Second place';
    pay(`${run.race.id}:${run.mode}`, (wins ? 155 : 70) + (elapsed <= run.race.goal ? 60 : 0) + (elapsed < best ? 30 : 0),
      `${result} · ${formatTime(elapsed)}${elapsed < best ? ' · Personal best' : ''}`);
  }

  function tick(dt: number, state: EnvironmentState, position: Point, yaw: number, canInteract: boolean) {
    clock += dt;
    const previous = point;
    point = { x: position.x, z: position.z, yaw };
    grounded = canInteract;
    const car = vehicles.occupied;
    speed = car ? Math.hypot(car.state.speed, car.state.slip) : dt > 0 ? distance(point, previous) / dt : 0;
    climate = state;
    wanted.update(dt, point, speed, 18 + 35 * state.visibility, canSee);
    if (clock >= windowAt && active?.type !== 'encounter') {
      windowAt = clock + 52 + Math.random() * 40;
      const choices = availableEvents();
      roamingEvent = choices[Math.floor(Math.random() * choices.length)];
    }
    if (roamingEvent && !availableEvents().includes(roamingEvent) && active?.type !== 'encounter') roamingEvent = undefined;
    updateServices();
    if (active?.type === 'race') tickRace(active);
    if (active?.type === 'job' && (clock >= active.until || (active.vehicle &&
        (active.vehicle.damage.front > .97 || !active.vehicle.rig.group.parent)))) {
      stopActivity(clock >= active.until ? 'Job expired' : 'Job ended · Your work vehicle is unavailable');
    }
    if (active?.type === 'encounter') {
      if (clock >= active.until) stopActivity('Street encounter expired');
      else if (active.animal && !car) {
        const gap = distance(active.animal, point);
        if (gap > 1.65) {
          const step = Math.min(gap - 1.65, dt * 3.4);
          const yaw = Math.atan2(point.x - active.animal.x, point.z - active.animal.z);
          for (const offset of [0, .7, -.7, 1.35, -1.35]) {
            const next = { x: active.animal.x + Math.sin(yaw + offset) * step, z: active.animal.z + Math.cos(yaw + offset) * step };
            if (!petCanWalk(next)) continue;
            active.animal = next;
            break;
          }
        }
      }
    }
    if (waypoint && distance(point, waypoint) < 5) {
      if (!active) notify(`Arrived · ${waypoint.name}`);
      waypoint = undefined;
    }
    if (deployed && clock >= nextSave) { nextSave = clock + 4; persist(); }
    tuned = radio.update(progress.state.radio, progress.state.volume, !!car && !document.hidden, state);
  }

  function changeGarage(action: 'buy' | 'retrieve' | 'store' | 'repair' | 'paint', style: FleetStyle, color?: number) {
    if (distance(point, garage) > 15 || speed > .8) return 'Stop at Fountain Motor Works to use the workshop';
    if (wanted.level > 1) return 'The workshop is closed while police are pursuing you';
    if (active?.type === 'race' && active.index >= -1) return 'Finish the race first';
    const owned = progress.state.fleet.find(vehicle => vehicle.style === style);
    const car = vehicles.occupied;
    const current = deployed ? vehicles.get(ownedId(deployed)) : undefined;
    if (action === 'buy') {
      if (owned) return 'Already in your garage';
      const price = vehiclePrice(style);
      if (progress.state.cash < price) return 'Insufficient funds';
      progress.state.cash -= price;
      progress.state.fleet.push({ style, color: referencePaint[style], damage: blankDamage() });
    } else if (action === 'retrieve' || action === 'store') {
      if (!owned) return 'Purchase this vehicle first';
      if (car) return 'Step out before storing or retrieving a vehicle';
      if (action === 'store' && deployed !== style) return 'That vehicle is already stored';
      if (action === 'retrieve' && deployed === style && current) return 'That vehicle is already out. Store it first to recall it.';
      persist();
      if (action === 'retrieve' && !spawnAt(ownedId(style), style, fleet[style].label, garageBays, owned)) return 'The workshop bays are blocked';
      if (current) vehicles.removeCity(current);
      deployed = action === 'retrieve' ? style : undefined;
    } else {
      if (!owned) return 'Purchase this vehicle first';
      const actor = deployed === style ? current : undefined;
      if (actor && (distance(actor.state, garage) > 17 || !vehicles.stopped(actor))) return 'Bring that vehicle to the workshop first';
      if (action === 'paint') {
        if (color === undefined || !Number.isInteger(color) || color < 0 || color > 0xffffff) return 'Choose a valid paint color';
        if (color === owned.color) return 'This color is already applied';
        if (progress.state.cash < 35) return 'A respray costs £35';
        progress.state.cash -= 35;
        owned.color = color;
        if (actor) vehicles.service(actor, color);
      } else {
        const damage = actor?.damage ?? owned.damage;
        const price = Math.ceil(Math.max(...Object.values(damage).map(Math.abs)) * 140);
        if (!price) return 'This vehicle is already undamaged';
        if (progress.state.cash < price) return `Repairs cost ${money(price)}`;
        progress.state.cash -= price;
        owned.damage = blankDamage();
        if (actor) vehicles.service(actor);
      }
    }
    persist();
    notify({ buy: 'Vehicle purchased · Retrieve it from your garage', retrieve: 'Vehicle ready in a workshop bay', store: 'Vehicle stored',
      repair: 'Repairs complete', paint: 'Respray complete' }[action]);
    return '';
  }

  function pins(): MapPin[] {
    return [
      ...jobs.map(job => ({ ...job.stops[0], name: job.name, symbol: job.kind === 'taxi' ? 'T' : job.kind === 'tow' ? 'W' : 'D', color: '#f0ca8a' })),
      ...races.map(race => ({ ...courses.get(race.id)![0].start, name: race.name, symbol: 'R', color: '#a6d6d9' })),
      ...(active?.type === 'race' ? active.course.map((leg, index) => ({ ...leg.checkpoint,
        name: `Checkpoint ${index + 1}`, symbol: String(index + 1), color: index < active!.index ? '#829f96' : '#a6d6d9' })) : []),
      { ...garage, symbol: 'G', color: '#a8dd9d' },
      ...(roamingEvent ? [{ ...roamingEvent.stops[0], name: roamingEvent.name, symbol: '!', color: '#faab8e' }] : []),
      ...wanted.units.map(unit => ({ ...anchor(unit.state), name: 'Police', symbol: 'P', color: '#89a7fc' })),
    ];
  }

  return {
    tick, interact, interaction,
    offense: wanted.offense,
    get progress() { return progress.state; },
    get deployed() { return deployed; },
    get active() { return active; },
    get event() { return roamingEvent; },
    get location() { return point; },
    get parkedAtGarage() { return distance(point, garage) <= 15 && speed <= .8; },
    get notice() { return clock < noticeUntil ? notification : ''; },
    get wanted() { return wanted; },
    get tuned() { return tuned; },
    get currentTarget() { return target(); },
    get driving() { return !!vehicles.occupied; },
    get waypoint() { return waypoint; },
    get remaining() {
      if (active?.type === 'race') return active.index === -1 ? Math.ceil(active.start - clock) : Math.max(0, clock - active.start);
      return active ? Math.max(0, active.until - clock) : 0;
    },
    changeGarage,
    mapArea: navigation.mapArea,
    setWaypoint(point?: Point, name = 'Pinned waypoint') { waypoint = point && { ...anchor(point), name }; routeTarget = undefined; },
    nav() {
      const goal = target();
      if (!goal) return { goal, path: [], distance: 0, pins: pins() };
      if (!routeTarget || distance(routeTarget, goal) > 2 || !routeFrom || distance(routeFrom, point) > 8) {
        routeFrom = anchor(point);
        routeTarget = anchor(goal);
        route = navigation.route(point, goal);
      }
      return { goal, path: route, distance: route.length ? route.slice(1).reduce((sum, next, i) => sum + distance(route[i], next), 0) : distance(point, goal), pins: pins() };
    },
    start(id: string, mode: 'solo' | 'versus' = 'solo') {
      if (active) return 'Finish or abandon your current activity first';
      if (wanted.level > 1) return 'Lose the police first';
      const job = jobs.find(job => job.id === id);
      if (job) {
        if (!isOpen(job.stops[0], climate?.hour ?? 14)) return `${job.stops[0].name} is closed now`;
        const bonus = (climate?.visibility ?? 1) < .63 ? 35 : (climate?.hour ?? 14) >= 20 ? 20 : 0;
        active = { type: 'job', job, index: 0, until: clock + job.seconds, bonus };
        notify(`${job.name} accepted${bonus ? ` · ${money(bonus)} conditions bonus` : ''}`);
        return '';
      }
      const race = races.find(race => race.id === id);
      if (race) {
        active = { type: 'race', race, mode, course: courses.get(race.id)!, index: -2, start: 0, rivalIndex: 0 };
        notify(`${race.name} · Head to the grid${race.class === 'Open' ? '' : ` in a ${race.class.toLowerCase()} vehicle`}`);
        return '';
      }
      if (roamingEvent?.id !== id) return 'There is no report at that location now';
      active = { type: 'encounter', event: roamingEvent, index: 0, until: clock + 185 };
      notify(`${roamingEvent.name} · Head there on foot`);
      return '';
    },
    abandon() { if (active) stopActivity('Activity abandoned'); },
    tune(station: number, volume = progress.state.volume) {
      progress.state.radio = Math.max(0, Math.min(3, Math.trunc(station)));
      progress.state.volume = Math.max(0, Math.min(1, volume));
      if (station && vehicles.occupied) radio.unlock();
      persist();
    },
    unlockRadio() { if (progress.state.radio && vehicles.occupied) radio.unlock(); },
    enter() { serviceAt = 0; },
    leave() { radio.stop(); persist(); },
    persist,
  };
}

export type CityActivities = ReturnType<typeof createCityActivities>;
