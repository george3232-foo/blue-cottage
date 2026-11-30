import { distance } from './city-navigation';
import type { Point } from './traffic-roads';

type Unit = { state: Point };

export function createCityWanted<T extends Unit>(dispatch: (target: Point | undefined, count: number, player: Point) => T[],
  notify: (text: string) => void, caught: () => void) {
  let level = 0;
  let search = 0;
  let clock = 0;
  let seenAt = 0;
  let lastOffense = -10;
  let dispatchAt = 0;
  let held = 0;
  let units: T[] = [];
  let lastSeen: Point = { x: 0, z: 0 };

  function clear(point: Point) {
    level = search = held = 0;
    units = dispatch(undefined, 0, point);
  }

  return {
    offense(amount: number, description: string, at: Point) {
      if (clock - lastOffense < .8) return;
      level = Math.min(3, level + amount);
      lastOffense = seenAt = clock;
      lastSeen = { x: at.x, z: at.z };
      search = 0;
      dispatchAt = clock;
      notify(level === 1 ? `${description} · Police warning` : `${description} · Police dispatched`);
    },
    update(dt: number, point: Point, speed: number, sightRange: number, visible: (from: Point, to: Point) => boolean) {
      clock += dt;
      if (!level) return;
      if (level === 1) {
        if (clock - lastOffense >= 27) { clear(point); notify('Police warning expired'); }
        return;
      }
      let nearest = Infinity;
      for (const unit of units) {
        const range = distance(unit.state, point);
        if (range < sightRange && visible(unit.state, point)) nearest = Math.min(nearest, range);
      }
      if (nearest < Infinity) {
        lastSeen = { x: point.x, z: point.z };
        seenAt = clock;
        search = 0;
      } else if (clock - seenAt > 8) {
        if (!search) notify('Police lost sight of you · Searching the last known area');
        search += dt;
        if (search > (level === 3 ? 25 : 18)) { clear(point); notify('Search called off'); return; }
      }
      if (clock >= dispatchAt) {
        dispatchAt = clock + 1.15;
        units = dispatch(lastSeen, level === 3 ? 3 : 2, point);
      }
      held = nearest < 7 && speed < 1.2 ? held + dt : Math.max(0, held - dt * 2);
      if (held > 3.5) { clear(point); caught(); }
    },
    clear,
    get level() { return level; },
    get label() { return held > .3 ? 'Being detained' : search ? 'Police search' : level >= 2 ? 'Police pursuit' : level === 1 ? 'Police warning' : ''; },
    get units() { return units; },
    get lastSeen() { return search ? lastSeen : undefined; },
  };
}
