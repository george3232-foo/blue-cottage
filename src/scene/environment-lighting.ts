import * as T from 'three';
import { smooth, type EnvironmentState } from './environment-state';

const colors = {
  dayHorizon: new T.Color(0xaecfdf), nightHorizon: new T.Color(0x273357),
  dawn: new T.Color(0xf3b7a0), dusk: new T.Color(0xd9919c),
  dayZenith: new T.Color(0x3575c1), nightZenith: new T.Color(0x101735), twilight: new T.Color(0x644477),
  cloudDay: new T.Color(0xf4eee8), cloudNight: new T.Color(0x3a4562),
  mistDay: new T.Color(0xb7c4c9), mistNight: new T.Color(0x3a4664),
  stormDay: new T.Color(0x7d8ba2), stormNight: new T.Color(0x232b47),
  sunlight: new T.Color(0xffeed2), dawnSun: new T.Color(0xffab6d), duskSun: new T.Color(0xff9360),
};

export function createEnvironmentLighting(scene: T.Scene, mobile: boolean) {
  const horizon = new T.Color(), zenith = new T.Color(), cloud = new T.Color(), warm = new T.Color(), mist = new T.Color();
  const locals = Array.from({ length: mobile ? 2 : 3 }, () => {
    const light = new T.PointLight(0xffb56d, 0, 11);
    const source = new T.Vector3();
    return { light, source, power: 0, assigned: false };
  });
  const beams = new T.SpotLight(0xffe3b4, 0, 36, .42, .65, 1.65);
  let lastSample = -1;
  let localActive = false;
  function show(active: boolean) {
    if (localActive === active) return;
    localActive = active;
    for (const { light } of locals) {
      if (active) scene.add(light);
      else light.removeFromParent();
    }
    if (active) scene.add(beams, beams.target);
    else {
      beams.removeFromParent();
      beams.target.removeFromParent();
    }
  }

  return {
    horizon, zenith, cloud, warm, show,
    twilight: 0, lamps: 0,
    grade(state: EnvironmentState) {
      const { climate, daylight, sunY } = state;
      this.twilight = Math.exp(-((sunY + .022) ** 2) * 38) * (1 - climate.cloud * .68);
      this.lamps = Math.max(smooth(.23, -.09, sunY), smooth(.59, 1, climate.rain + climate.fog * .55) * .78);
      mist.copy(colors.mistNight).lerp(colors.mistDay, daylight);
      warm.copy(state.hour < 12 ? colors.dawnSun : colors.duskSun).lerp(colors.sunlight, smooth(.04, .63, sunY));
      horizon.copy(colors.nightHorizon).lerp(colors.dayHorizon, daylight)
        .lerp(state.hour < 12 ? colors.dawn : colors.dusk, this.twilight * .57)
        .lerp(mist, climate.fog * .86);
      zenith.copy(colors.nightZenith).lerp(colors.dayZenith, daylight)
        .lerp(colors.twilight, this.twilight * .56);
      cloud.copy(colors.cloudNight).lerp(colors.cloudDay, daylight)
        .lerp(mist.copy(colors.stormNight).lerp(colors.stormDay, daylight), climate.cloud ** 2 * .61 + climate.storm * .32);
    },
    fog(fog: T.Fog, state: EnvironmentState) {
      fog.color.copy(horizon);
      fog.near = 6 + 44 * state.visibility ** 1.7;
      fog.far = 20 + 110 * state.visibility ** 1.35;
    },
    nearby(state: EnvironmentState, dt: number, x: number, z: number, origin: T.Vector3, sources: Iterable<T.Vector3>,
      car?: { x: number; z: number; y: number; yaw: number; length: number; lit: boolean }) {
      if (state.age - lastSample > .28 && this.lamps > .03) {
        lastSample = state.age;
        const nearest: { position: T.Vector3; distance: number }[] = [];
        for (const position of sources) {
          const distance = (position.x - x) ** 2 + (position.z - z) ** 2;
          if (distance > 22 ** 2 || (nearest.length === locals.length && distance > nearest[nearest.length - 1].distance)) continue;
          nearest.push({ position, distance });
          nearest.sort((a, b) => a.distance - b.distance);
          if (nearest.length > locals.length) nearest.pop();
        }
        for (const entry of locals) {
          entry.assigned = nearest.some(({ position }) => entry.source.equals(position));
        }
        for (const { position } of nearest) {
          if (locals.some(entry => entry.assigned && entry.source.equals(position))) continue;
          const entry = locals.find(item => !item.assigned && item.power < .10);
          if (!entry) break;
          entry.source.copy(position);
          entry.assigned = true;
        }
      }
      for (const entry of locals) {
        entry.power = T.MathUtils.damp(entry.power, entry.assigned ? this.lamps : 0, 7, dt);
        entry.light.position.copy(entry.source).sub(origin);
        entry.light.intensity = entry.power * (state.wet * 33 + 65);
      }
      beams.intensity = T.MathUtils.damp(beams.intensity, car?.lit ? 42 + this.lamps * 96 : 0, 8, dt);
      if (car) {
        const dx = Math.sin(car.yaw), dz = Math.cos(car.yaw);
        beams.position.set(car.x - origin.x + dx * car.length * .47, car.y, car.z - origin.z + dz * car.length * .47);
        beams.target.position.copy(beams.position).addScaledVector(beamAim.set(dx, -.10, dz), 13);
      }
    },
  };
}

const beamAim = new T.Vector3();
