import { seasons, weather, type EnvironmentControl, type EnvironmentState, type Weather } from './scene/environment-state';

const get = <T extends HTMLElement>(id: string) => document.getElementById(`environment-${id}`) as T;
const hud = get<HTMLButtonElement>('hud');
const dialog = get<HTMLDialogElement>('dialog');
const formatTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const clockMinutes = (hour: number) => Math.round(hour * 60) % 1440;

export function mountEnvironmentHud(environment: EnvironmentControl, unlock: () => void) {
  const hour = get<HTMLInputElement>('hour'), hourValue = get<HTMLOutputElement>('hour-value');
  const season = get<HTMLSelectElement>('season'), forecast = get<HTMLSelectElement>('weather');
  const speed = get<HTMLSelectElement>('speed'), transition = get<HTMLSelectElement>('transition');
  const paused = get<HTMLInputElement>('paused'), automatic = get<HTMLInputElement>('automatic');
  const effects = get<HTMLInputElement>('effects'), sound = get<HTMLInputElement>('sound');
  const icon = get('icon'), time = get('time'), summary = get('summary');
  const { options, state } = environment;
  let last = '';
  seasons.forEach((name, i) => season.add(new Option(name, String(i))));
  for (const [id, { label }] of Object.entries(weather)) forecast.add(new Option(label, id));

  function sync() {
    const minutes = clockMinutes(state.hour);
    hour.value = String(minutes);
    hourValue.value = formatTime(minutes);
    season.value = String(state.season);
    forecast.value = state.weather;
    speed.value = String(options.speed);
    transition.value = String(options.transition);
    paused.checked = options.paused;
    automatic.checked = options.automatic;
    effects.checked = options.effects;
    sound.checked = options.sound;
  }
  hud.onclick = () => { sync(); dialog.showModal(); };
  hour.oninput = () => {
    environment.setHour(hour.valueAsNumber / 60);
    hourValue.value = formatTime(hour.valueAsNumber);
  };
  season.onchange = () => environment.setSeason(Number(season.value));
  forecast.onchange = () => { environment.setWeather(forecast.value as Weather); automatic.checked = false; };
  paused.onchange = () => { options.paused = paused.checked; };
  speed.onchange = () => { options.speed = Number(speed.value); };
  transition.onchange = () => { options.transition = Number(transition.value); };
  automatic.onchange = () => { options.automatic = automatic.checked; };
  effects.onchange = () => { options.effects = effects.checked; };
  sound.onchange = () => { options.sound = sound.checked; if (sound.checked) unlock(); };
  get('reset').onclick = () => { environment.reset(); unlock(); sync(); };

  return (state: EnvironmentState) => {
    const clock = formatTime(clockMinutes(state.hour));
    const details = `Day ${state.day} · ${seasons[state.season]} · ${weather[state.weather].label}`;
    const clockAndTemperature = `${clock} · ${Math.round(state.temperature)} °C`;
    const symbol = state.darkness > .65 && state.weather === 'clear' ? '☾' : weather[state.weather].icon;
    const key = `${clockAndTemperature}|${details}|${symbol}`;
    if (key === last) return;
    last = key;
    time.textContent = clockAndTemperature;
    summary.textContent = details;
    icon.textContent = symbol;
  };
}
