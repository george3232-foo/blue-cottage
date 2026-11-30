import { fleet, referencePaint, type FleetStyle } from './vehicle-catalog';
import type { VehicleDamage } from './vehicle-damage';

export const blankDamage = (): VehicleDamage => ({ front: 0, rear: 0, left: 0, right: 0, steering: 0 });
export type OwnedVehicle = { style: FleetStyle; color: number; damage: VehicleDamage };
export type CityProgress = {
  cash: number;
  fleet: OwnedVehicle[];
  records: Record<string, number>;
  completed: Record<string, number>;
  radio: number;
  volume: number;
};
const storageKey = 'blue-cottage-city-v1';
const defaults = (): CityProgress => ({ cash: 480, fleet: [], records: {}, completed: {}, radio: 0, volume: .55 });
const finite = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

function scores(value: unknown) {
  return Object.fromEntries(Object.entries(value && typeof value === 'object' ? value : {})
    .filter(([key, score]) => /^[a-z0-9:-]{1,60}$/i.test(key) && typeof score === 'number' && Number.isFinite(score) && score > 0));
}

export function createCityProgress(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  const state = defaults();
  try {
    storage ??= globalThis.localStorage;
    const data = JSON.parse(storage?.getItem(storageKey) ?? 'null');
    if (data && typeof data === 'object') {
      state.cash = Math.floor(finite(data.cash, state.cash, 0, 1e8));
      state.radio = Math.floor(finite(data.radio, state.radio, 0, 3));
      state.volume = finite(data.volume, state.volume, 0, 1);
      state.records = scores(data.records);
      state.completed = scores(data.completed);
      const seen = new Set<FleetStyle>();
      if (Array.isArray(data.fleet)) for (const entry of data.fleet) {
        if (!entry || typeof entry.style !== 'string' || !Object.hasOwn(fleet, entry.style) || seen.has(entry.style)) continue;
        const style = entry.style as FleetStyle, damage = blankDamage();
        for (const key of Object.keys(damage) as (keyof VehicleDamage)[]) {
          damage[key] = finite(entry.damage?.[key], 0, key === 'steering' ? -1 : 0, 1);
        }
        state.fleet.push({ style, damage, color: Math.floor(finite(entry.color, referencePaint[style], 0, 0xffffff)) });
        seen.add(style);
      }
    }
  } catch { /* In private or restricted contexts the current session still works. */ }

  return {
    state,
    save() {
      try { storage?.setItem(storageKey, JSON.stringify(state)); }
      catch { /* Storage can be full or disabled. */ }
    },
  };
}
