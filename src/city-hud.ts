import { drawCityMap, instruction } from './city-map';
import type { CityActivities } from './scene/city-activities';
import { formatTime, garage, jobs, jobText, money, races, vehiclePrice } from './scene/city-activities-data';
import { stations } from './scene/city-radio';
import type { Point } from './scene/traffic-roads';
import { fleet, referencePaint, type FleetStyle } from './scene/vehicle-catalog';

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const put = (node: HTMLElement, text: string) => { if (node.textContent !== text) node.textContent = text; };
type Tab = 'work' | 'races' | 'garage' | 'map' | 'radio';

export function mountCityHud(game: CityActivities, focus: () => void) {
  const hud = element('city-hud');
  const mini = element<HTMLCanvasElement>('city-mini');
  const dialog = element<HTMLDialogElement>('city-dialog');
  const panel = element('city-panel'), feedback = element('city-feedback');
  const objective = element('city-objective'), goal = element('city-goal'), directions = element('city-directions');
  const notification = element('city-notice'), rating = element('city-wanted'), cash = element('city-cash');
  const abandon = element('city-abandon'), radioCycle = element('city-radio-cycle');
  const workshopButton = element('city-workshop-button');
  const tabs = [...dialog.querySelectorAll<HTMLButtonElement>('[data-city-tab]')];
  let tab: Tab = 'work';
  let map: HTMLCanvasElement | undefined;
  let mapMessage: HTMLElement | undefined;
  let mapCenter: Point = { x: 0, z: 0 };
  let mapRadius = 140;
  let selectPoint: ReturnType<typeof drawCityMap> | undefined;
  let nowPlaying: HTMLElement | undefined;
  let style: FleetStyle = 'compact';
  let listedEvent = '';

  function button(label: string, handle: () => void) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'detail-action';
    node.textContent = label;
    node.onclick = handle;
    return node;
  }

  function text(tag: 'h3' | 'p' | 'span' | 'label', value: string) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }

  function row(title: string, description: string, ...actions: HTMLButtonElement[]) {
    const article = document.createElement('article');
    const details = document.createElement('div'), controls = document.createElement('div');
    controls.className = 'city-row-actions';
    details.append(text('h3', title), text('p', description));
    controls.append(...actions);
    article.append(details, controls);
    return article;
  }

  function start(id: string, mode: 'solo' | 'versus' = 'solo') {
    const error = game.start(id, mode);
    if (error) put(feedback, error);
    else { dialog.close(); refresh(); }
  }

  function work() {
    listedEvent = game.event?.id ?? '';
    panel.append(text('p', 'Accept a job, follow the GPS and press Interact at each stop. Courtesy taxis, vans and tow trucks are available near the square.'));
    for (const job of jobs) {
      const count = game.progress.completed[job.id];
      const route = job.stops.map(stop => `${stop.name}${stop.hours ? ` (${stop.hours[0]}:00–${stop.hours[1]}:00)` : ''}`).join(' → ');
      panel.append(row(job.name, `${job.kind === 'tow' ? 'Tow' : job.kind === 'taxi' ? 'Taxi' : 'Courier'} · ${money(job.pay)} base · ${route}${count ? ` · Done ${count}×` : ''}`,
        button('Accept', () => start(job.id))));
    }
    panel.append(text('h3', 'Street reports'));
    if (game.event) {
      const event = game.event;
      panel.append(row(event.name, `${event.stops[0].name} · On foot · ${money(event.pay)}`, button('Investigate', () => start(event.id))));
    } else panel.append(text('p', 'No reports right now. Encounters change with time of day and weather.'));
  }

  function racing() {
    panel.append(text('p', 'Drive to the marked grid and line up with the arrow. Hold the brake through the countdown, then pass every gate in order.'));
    for (const race of races) {
      const records = Object.entries(game.progress.records).filter(([key]) => key.startsWith(`${race.id}:`));
      panel.append(row(race.name,
        `${race.class} class · ${race.nodes.length - 1} gates · Target ${formatTime(race.goal)}${records.length ?
          ` · Bests: ${records.map(([key, time]) => `${key.split(':')[1].replace('twowheel', 'two-wheel')} ${formatTime(time)}`).join(', ')}` : ''}`,
        button('Time trial', () => start(race.id)), button('Race rival', () => start(race.id, 'versus'))));
    }
  }

  function workshop() {
    panel.append(text('p', `${money(game.progress.cash)} available · Vehicles, paint and damage are saved in this browser.`));
    if (!game.parkedAtGarage) panel.append(row(garage.name, 'Stop beside the workshop sign on the harbor road to buy, retrieve, paint or repair.',
      button('Set workshop waypoint', () => { game.setWaypoint(garage, garage.name); dialog.close(); refresh(); })));
    const catalogue = document.createElement('select');
    const vehicleLabel = text('label', 'Vehicle ');
    vehicleLabel.className = 'city-field';
    for (const [id, vehicle] of Object.entries(fleet)) {
      const owned = game.progress.fleet.some(entry => entry.style === id);
      catalogue.add(new Option(`${owned ? 'Owned · ' : ''}${vehicle.label}${owned ? '' : ` · ${money(vehiclePrice(id as FleetStyle))}`}`, id));
    }
    catalogue.value = style;
    catalogue.onchange = () => { style = catalogue.value as FleetStyle; render('garage'); (panel.querySelector('select') as HTMLElement).focus(); };
    vehicleLabel.append(catalogue);
    panel.append(vehicleLabel);
    const owned = game.progress.fleet.find(entry => entry.style === style);
    const paint = document.createElement('input');
    paint.type = 'color';
    paint.value = `#${(owned?.color ?? referencePaint[style]).toString(16).padStart(6, '0')}`;
    const paintLabel = text('label', 'Paint ');
    paintLabel.className = 'city-field';
    paintLabel.append(paint);
    function perform(action: Parameters<CityActivities['changeGarage']>[0]) {
      const error = game.changeGarage(action, style, Number.parseInt(paint.value.slice(1), 16));
      if (!error) render('garage');
      put(feedback, error || game.notice);
      refresh();
    }
    if (!owned) panel.append(row(fleet[style].label, `Price ${money(vehiclePrice(style))} · ${Math.round(fleet[style].handling.topSpeed * 3.6)} km/h`,
      button('Purchase', () => perform('buy'))));
    else {
      const percentage = Math.round(Math.max(...Object.values(owned.damage).map(Math.abs)) * 100);
      panel.append(row(fleet[style].label, `${game.deployed === style ? 'Out of storage' : 'Stored'} · ${percentage}% damage`,
        game.deployed === style ? button('Store', () => perform('store')) : button('Retrieve', () => perform('retrieve')),
        button('Repair', () => perform('repair')), button('Respray · £35', () => perform('paint'))), paintLabel);
    }
  }

  function gps() {
    map = document.createElement('canvas');
    map.width = 816;
    map.height = 460;
    map.tabIndex = 0;
    map.className = 'city-map';
    map.setAttribute('aria-label', 'City road map. Click or tap to pin a destination. Arrow keys pan. Enter pins the center.');
    map.onclick = event => {
      const rect = map!.getBoundingClientRect();
      const pin = selectPoint?.((event.clientX - rect.left) * map!.width / rect.width, (event.clientY - rect.top) * map!.height / rect.height);
      if (pin) setPin(pin, pin.name);
    };
    const tools = document.createElement('div');
    tools.className = 'city-map-tools';
    function pan(x: number, z: number) {
      mapCenter = { x: mapCenter.x + x * mapRadius * .64, z: mapCenter.z + z * mapRadius * .64 };
      refresh();
    }
    function zoom(factor: number) { mapRadius = Math.max(36, Math.min(360, mapRadius * factor)); refresh(); }
    tools.append(
      button('Center on me', () => { mapCenter = { ...game.location }; refresh(); }),
      button('−', () => zoom(1.4)), button('+', () => zoom(1 / 1.4)),
      button('←', () => pan(-1, 0)), button('↑', () => pan(0, -1)), button('↓', () => pan(0, 1)), button('→', () => pan(1, 0)),
      button('Clear pin', () => { game.setWaypoint(); refresh(); }));
    map.onkeydown = event => {
      const keys: Record<string, () => void> = {
        ArrowLeft: () => pan(-1, 0), ArrowRight: () => pan(1, 0),
        ArrowUp: () => pan(0, -1), ArrowDown: () => pan(0, 1),
        '+': () => zoom(1 / 1.4), '-': () => zoom(1.4), Enter: () => setPin(mapCenter),
      };
      if (!keys[event.key]) return;
      event.preventDefault();
      keys[event.key]();
    };
    mapMessage = text('p', '');
    panel.append(map, tools, mapMessage, text('p', 'T Taxi · D Delivery · W Tow · R Race · G Garage · ! Encounter · P Police'));
  }

  function setPin(point: Point, name?: string) {
    game.setWaypoint(point, name);
    refresh();
  }

  function radio() {
    const channel = document.createElement('select'), volume = document.createElement('input');
    const stationLabel = text('label', 'Station '), volumeLabel = text('label', 'Volume ');
    stationLabel.className = volumeLabel.className = 'city-field';
    stations.forEach((station, i) => channel.add(new Option(station, String(i))));
    channel.value = String(game.progress.radio);
    volume.type = 'range';
    volume.min = '0';
    volume.max = '1';
    volume.step = '.05';
    volume.value = String(game.progress.volume);
    channel.onchange = volume.oninput = () => { game.tune(Number(channel.value), Number(volume.value)); refresh(); };
    stationLabel.append(channel);
    volumeLabel.append(volume);
    nowPlaying = text('p', '');
    panel.append(text('p', 'Three local stations broadcast original music, town weather and fictional shop ads. The radio plays inside vehicles.'), stationLabel, volumeLabel, nowPlaying);
  }

  function render(next: Tab) {
    tab = next;
    for (const item of tabs) item.setAttribute('aria-pressed', String(item.dataset.cityTab === tab));
    panel.replaceChildren();
    map = undefined;
    nowPlaying = undefined;
    const renderers = { work, races: racing, garage: workshop, map: gps, radio };
    renderers[tab]();
  }

  function open(next: Tab = 'work') {
    if (hud.hidden) return;
    if (!dialog.open) {
      mapCenter = { ...game.location };
      dialog.showModal();
    }
    put(feedback, '');
    render(next);
    refresh();
  }

  function cycle() {
    if (!game.driving) return;
    game.tune((game.progress.radio + 1) % stations.length);
    refresh();
  }

  function refresh() {
    if (hud.hidden) return;
    workshopButton.hidden = !game.parkedAtGarage;
    put(cash, money(game.progress.cash));
    rating.hidden = !game.wanted.level;
    const stars = '★'.repeat(game.wanted.level) + '☆'.repeat(3 - game.wanted.level);
    put(rating, `${stars} ${game.wanted.label}`);
    notification.hidden = !game.notice;
    put(notification, game.notice);
    put(radioCycle, game.progress.radio ? stations[game.progress.radio] : 'Radio');
    radioCycle.title = game.tuned || 'Next radio station (B)';
    if (nowPlaying) put(nowPlaying, game.tuned ? `On air: ${game.tuned}` : game.driving ? 'Radio off' : 'Enter a vehicle to listen');
    const data = game.nav(), run = game.active;
    const target = data.goal;
    objective.hidden = !target;
    if (target) {
      const timer = !run || (run.type === 'race' && run.index < 0) ? '' : ` · ${formatTime(game.remaining)}`;
      put(goal, run?.type === 'race' && run.index === -1 ? `Start in ${game.remaining}` : target.name);
      put(directions, `${instruction(game, data)} · ${Math.round(data.distance)} m${timer}${run?.type === 'race' && run.rival ?
        ` · Rival ${run.rivalIndex}/${run.course.length}` : ''}`);
    }
    drawCityMap(mini, game, game.location, game.driving ? 57 : 41, data);
    if (!dialog.open) return;
    abandon.hidden = !run;
    if (tab === 'work' && listedEvent !== (game.event?.id ?? '')) render('work');
    if (tab === 'map' && map) {
      selectPoint = drawCityMap(map, game, mapCenter, mapRadius, data, true);
      put(mapMessage!, `${game.waypoint ? `Pinned: ${game.waypoint.name}` : 'Tap the map to choose a waypoint'}${run ? ' · Current activity takes priority' : ''}.`);
    }
  }

  element('city-mini-button').onclick = () => open('map');
  element('city-board-button').onclick = () => open();
  workshopButton.onclick = () => open('garage');
  radioCycle.onclick = cycle;
  for (const item of tabs) item.onclick = () => open(item.dataset.cityTab as Tab);
  abandon.onclick = () => { game.abandon(); refresh(); };
  dialog.addEventListener('close', focus);
  return {
    open, cycle, refresh, dialog,
    show(walking: boolean) {
      hud.hidden = !walking;
      if (!walking && dialog.open) dialog.close();
    },
  };
}
