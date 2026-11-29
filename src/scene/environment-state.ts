export const seasons = ['Spring', 'Summer', 'Autumn', 'Winter'] as const;
export const weather = {
  clear: { label: 'Clear', icon: '☀', cloud: .12, rain: 0, snow: 0, fog: .02, wind: .16, storm: 0, cooling: 0 },
  cloudy: { label: 'Partly cloudy', icon: '⛅', cloud: .47, rain: 0, snow: 0, fog: .08, wind: .28, storm: 0, cooling: 1 },
  overcast: { label: 'Overcast', icon: '☁', cloud: .84, rain: 0, snow: 0, fog: .20, wind: .30, storm: 0, cooling: 3 },
  drizzle: { label: 'Light rain', icon: '☂', cloud: .86, rain: .34, snow: 0, fog: .27, wind: .40, storm: 0, cooling: 4 },
  rain: { label: 'Heavy rain', icon: '☔', cloud: .96, rain: .81, snow: 0, fog: .53, wind: .65, storm: 0, cooling: 6 },
  storm: { label: 'Thunderstorm', icon: 'ϟ', cloud: 1, rain: 1, snow: 0, fog: .63, wind: 1, storm: 1, cooling: 7 },
  fog: { label: 'Fog', icon: '≋', cloud: .54, rain: 0, snow: 0, fog: .94, wind: .09, storm: 0, cooling: 4 },
  snow: { label: 'Snow', icon: '❄', cloud: .89, rain: 0, snow: .80, fog: .50, wind: .43, storm: 0, cooling: 5 },
  windy: { label: 'Windy', icon: '↝', cloud: .42, rain: 0, snow: 0, fog: .09, wind: .86, storm: 0, cooling: 2 },
} as const;

export type Weather = keyof typeof weather;
type Climate = Record<'cloud' | 'rain' | 'snow' | 'fog' | 'wind' | 'storm' | 'cooling', number>;
const climateKeys = ['cloud', 'rain', 'snow', 'fog', 'wind', 'storm', 'cooling'] as const;
type Chances = Partial<Record<Weather, number>>;
const fronts: Record<Weather, Chances> = {
  clear: { cloudy: 8, windy: 2, fog: 2 },
  cloudy: { clear: 6, overcast: 5, windy: 2 },
  overcast: { cloudy: 3, drizzle: 5, snow: 6, fog: 2 },
  drizzle: { overcast: 5, rain: 4 },
  rain: { drizzle: 6, storm: 4 },
  storm: { rain: 1 },
  fog: { cloudy: 5, overcast: 2 },
  snow: { overcast: 3, cloudy: 2 },
  windy: { clear: 4, cloudy: 4, overcast: 2 },
};
const stormRecovery = ['rain', 'drizzle', 'overcast', 'cloudy', 'clear'] as const;

const daysPerSeason = 12;
const daySeconds = 16 * 60;
const year = daysPerSeason * seasons.length;
const startDay = Math.floor(daysPerSeason * 1.45);
const startHour = 14;
export const skyLatitude = .72;
export const defaultEnvironment = {
  paused: false, speed: 1, automatic: true, transition: 1, effects: true, sound: true,
};
export type EnvironmentOptions = typeof defaultEnvironment;

const wrap = (value: number, period: number) => {
  const remainder = value % period;
  return remainder < 0 ? remainder + period : remainder;
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const damp = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt));
export function smooth(a: number, b: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function createEnvironmentState(random = Math.random, probabilities: Chances = {}) {
  const options = { ...defaultEnvironment };
  let day = startDay;
  let hour = startHour;
  let hourOffset = 0;
  let seasonOffset = 0;
  let target: Weather = 'cloudy';
  let current: Weather = target;
  let remaining = 85;
  let recovery: number = stormRecovery.length;
  let fade = 1;
  let from: Climate = { ...weather[target] };
  const climate: Climate = { ...from };
  let nextStrike = 5;
  let pulseAge = 10;
  const state = {
    hour, day: day + 1, season: 1, weather: 'cloudy' as Weather,
    climate, temperature: 23, wet: 0, snowpack: 0, daylight: 1, darkness: 0,
    spring: 0, summer: 1, autumn: 0, winter: 0, bare: 0,
    sunX: 0, sunY: 1, sunZ: 0, moonPhase: 0, flash: 0, strike: 0, strikeAngle: 0, strikeDistance: 0,
    windX: .65, windZ: .76, windTravel: 0, age: 0, traction: 1, visibility: 1, activity: 1,
  };

  function select(next: Weather) {
    if (next === target) return;
    from = { ...climate };
    target = next;
    fade = 0;
    remaining = (next === 'storm' ? 28 : 44) + random() * (next === 'storm' ? 32 : 72);
    if (next === 'storm') recovery = 0;
  }

  function forecast() {
    while (recovery < stormRecovery.length) {
      const next = stormRecovery[recovery++];
      if ((probabilities[next] ?? 1) > 0) { select(next); return; }
    }
    const choices = Object.entries(fronts[target]).map(([id, weight]) => {
      const condition = id as Weather;
      const seasonal = condition === 'snow' ? smooth(3, -1.5, state.temperature) :
        condition === 'storm' ? .18 + state.summer * 1.4 + state.spring * .43 :
          condition === 'fog' ? .20 + state.autumn + (1 - state.daylight) * .85 :
            condition === 'drizzle' ? 1 + state.spring * .6 : 1;
      return { condition, weight: weight * Math.max(0, probabilities[condition] ?? 1) * seasonal };
    });
    let draw = random() * choices.reduce((sum, choice) => sum + choice.weight, 0);
    for (const choice of choices) {
      draw -= choice.weight;
      if (draw < 0) { select(choice.condition); return; }
    }
    remaining = 45;
  }

  function update(dt: number) {
    state.age += dt;
    if (!options.paused) {
      hour += dt * 24 / daySeconds * options.speed;
      // A tick that lands on midnight can fall a few ulps short after repeated additions.
      if (Math.abs(hour - 24) < 1e-10) hour = 24;
      day += Math.floor(hour / 24);
      hour = wrap(hour, 24);
    }
    // Only edits slew. Normal clock advancement follows the selected time rate directly.
    hourOffset = damp(hourOffset, 0, 2.5, dt);
    seasonOffset = damp(seasonOffset, 0, .52, dt);
    if (Math.abs(hourOffset) < 1e-7) hourOffset = 0;
    if (Math.abs(seasonOffset) < 1e-7) seasonOffset = 0;
    state.hour = wrap(hour + hourOffset, 24);
    const seasonPosition = wrap(day + (hour + hourOffset) / 24 + seasonOffset, year);
    const s = seasonPosition / daysPerSeason;
    const influence = (i: number) => 1 - smooth(.26, .74, Math.abs(wrap(s - i + 1.5, 4) - 2));
    state.spring = influence(0);
    state.summer = influence(1);
    state.autumn = influence(2);
    state.winter = influence(3);
    const barePhase = wrap(s - 2.25, 4);
    state.bare = smooth(0, .73, barePhase) * (1 - smooth(1.59, 2.05, barePhase));
    state.day = day + 1;
    state.season = Math.floor(s);

    const angle = (state.hour - 12) / 24 * 2 * Math.PI;
    const declination = Math.sin((s - .52) * Math.PI / 2) * .31;
    state.sunX = -Math.sin(angle) * Math.cos(declination);
    state.sunY = Math.sin(skyLatitude) * Math.sin(declination) + Math.cos(skyLatitude) * Math.cos(declination) * Math.cos(angle);
    state.sunZ = Math.sin(skyLatitude) * Math.cos(declination) * Math.cos(angle) - Math.cos(skyLatitude) * Math.sin(declination);
    state.daylight = smooth(-.22, .17, state.sunY);
    state.darkness = 1 - smooth(-.14, .10, state.sunY);
    state.moonPhase = wrap(seasonPosition / 16, 1);

    if (options.automatic && (remaining -= dt) <= 0) forecast();
    fade = Math.min(1, fade + dt * options.transition / 9);
    const ratio = smooth(0, 1, fade);
    for (const key of climateKeys) climate[key] = mix(from[key], weather[target][key], ratio);
    if (ratio >= .5) current = target;
    state.weather = current;
    const baseTemperature = 15 + state.summer * 11 - state.winter * 16 - state.autumn * 3;
    const temperature = baseTemperature + 5 * Math.cos((state.hour - 15) * Math.PI / 12) - climate.cooling;
    // A manually selected snow front brings cold air even during a warm season.
    state.temperature = mix(temperature, Math.min(-2, temperature), smooth(.05, .72, climate.snow));
    state.wet = damp(state.wet, Math.min(1, climate.rain * 2.4), climate.rain > .08 ? .064 : .012 + state.daylight * .006, dt);
    const melt = smooth(-2, 5, state.temperature);
    state.snowpack = damp(state.snowpack, Math.min(1, climate.snow * 1.35 + state.winter * (1 - melt) * .24),
      climate.snow > .08 ? .054 : .004 + melt * .017 + climate.rain * .04, dt);
    state.traction = 1 - state.wet * .17 - state.snowpack * .39;
    state.visibility = Math.max(.17, 1 - climate.fog * .73 - climate.rain * .12 - climate.snow * .15);
    const businessHours = smooth(5.5, 8, state.hour) * (1 - smooth(19, 23.5, state.hour));
    const outside = 1 - climate.rain * .60 - climate.snow * .30 - climate.storm * .18;
    const mild = mix(.82, 1, smooth(-5, 10, state.temperature));
    state.activity = Math.max(.18, (.28 + .27 * state.daylight + .45 * businessHours) * outside * mild);
    state.windX = Math.cos(.86 + Math.sin(state.age * .025) * .66);
    state.windZ = Math.sin(.86 + Math.sin(state.age * .025) * .66);
    state.windTravel += dt * (.075 + climate.wind * .27);
    pulseAge += dt;
    if (climate.storm > .65 && (nextStrike -= dt) <= 0) {
      state.strike++;
      state.strikeAngle = random() * Math.PI * 2;
      state.strikeDistance = 160 + random() * 1110;
      nextStrike = 8 + random() * 17;
      pulseAge = 0;
    }
    state.flash = climate.storm * Math.exp(-pulseAge * 9) * (.55 + .45 * Math.cos(pulseAge * 45) ** 2);
  }

  function setHour(next: number) {
    const before = hour + hourOffset;
    hour = wrap(next, 24);
    hourOffset = wrap(state.hour - hour + 12, 24) - 12;
    seasonOffset += (before - hour - hourOffset) / 24;
  }

  function setDay(next: number) {
    seasonOffset = wrap(day + seasonOffset - next + year / 2, year) - year / 2;
    day = next;
  }

  update(0);
  return {
    state, options, update,
    setHour,
    setSeason(season: number) {
      setDay(Math.floor(day / year) * year + (season + .5) * daysPerSeason);
    },
    setWeather(next: Weather) {
      options.automatic = false;
      recovery = next === 'storm' ? 0 : stormRecovery.length;
      select(next);
    },
    reset() {
      Object.assign(options, defaultEnvironment);
      setDay(Math.floor(day / year) * year + startDay);
      setHour(startHour);
      select('cloudy');
      remaining = 85;
      recovery = stormRecovery.length;
    },
  };
}

export type EnvironmentState = ReturnType<typeof createEnvironmentState>['state'];
export type EnvironmentControl = ReturnType<typeof createEnvironmentState>;

export function wantsHeadlights(state?: EnvironmentState) {
  return !!state && (state.sunY < .10 || state.visibility < .56 || state.climate.rain > .45);
}

export function roadTraction(state: EnvironmentState | undefined, mass: number, tires: number) {
  if (!state) return 1;
  const snowLoss = state.snowpack * Math.max(.27, Math.min(.47, .39 + (1 - tires) * .14 - (mass > 2800 ? .035 : 0)));
  return 1 - state.wet * .17 - snowLoss;
}
