import type { CityActivities, MapPin } from './scene/city-activities';
import { distance } from './scene/city-navigation';
import type { Point } from './scene/traffic-roads';

const colors = { homes: '#234047', shops: '#44504c', flats: '#314951', park: '#31574c', market: '#575147', garden: '#2c4b44', parking: '#3c4348' };

export function drawCityMap(canvas: HTMLCanvasElement, game: CityActivities, center: Point, radius: number,
  navigation: ReturnType<CityActivities['nav']>, detailed = false) {
  const ctx = canvas.getContext('2d')!;
  const width = canvas.width, height = canvas.height, scale = Math.min(width, height) / (2 * radius);
  const x = (p: Point) => width / 2 + (p.x - center.x) * scale;
  const y = (p: Point) => height / 2 + (p.z - center.z) * scale;
  const unproject = (px: number, py: number) => ({ x: center.x + (px - width / 2) / scale, z: center.z + (py - height / 2) / scale });
  const { plans, lanes } = game.mapArea(center, Math.max(width, height) / (2 * scale));
  ctx.fillStyle = '#102a34';
  ctx.fillRect(0, 0, width, height);
  for (const plan of plans.values()) {
    if (plan.col === 0 && plan.row === 0) {
      ctx.fillStyle = '#34564c';
      const center = { x: -6.42, z: 13.4 };
      ctx.fillRect(x(center), y(center), 31 * scale, 20 * scale);
      continue;
    }
    for (const plot of plan.plots) {
      const corner = { x: plan.x + plot.x - plot.width / 2, z: plan.z + plot.z - plot.depth / 2 };
      ctx.fillStyle = colors[plot.kind];
      ctx.fillRect(x(corner), y(corner), plot.width * scale, plot.depth * scale);
    }
  }
  ctx.strokeStyle = '#587078';
  ctx.lineWidth = Math.max(1.2, 5.5 * scale);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const lane of lanes.values()) {
    if (lane.from.id > lane.to.id) continue;
    ctx.moveTo(x(lane.from), y(lane.from));
    ctx.lineTo(x(lane.to), y(lane.to));
  }
  ctx.stroke();
  if (game.wanted.lastSeen) {
    ctx.beginPath();
    ctx.arc(x(game.wanted.lastSeen), y(game.wanted.lastSeen), Math.max(6, 32 * scale), 0, Math.PI * 2);
    ctx.fillStyle = '#8b7de53a';
    ctx.strokeStyle = '#9b9ee4';
    ctx.lineWidth = 1.8;
    ctx.fill();
    ctx.stroke();
  }
  const path = navigation.path;
  if (path.length > 1) {
    ctx.strokeStyle = '#f6cb85';
    ctx.lineWidth = detailed ? 4 : 4.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    path.forEach((point, i) => i ? ctx.lineTo(x(point), y(point)) : ctx.moveTo(x(point), y(point)));
    ctx.stroke();
  }

  const pins: MapPin[] = [...navigation.pins];
  if (navigation.goal) pins.push({ ...navigation.goal, symbol: '◆', color: '#ffda8c' });
  if (game.waypoint && navigation.goal !== game.waypoint) pins.push({ ...game.waypoint, symbol: '•', color: '#e3c4ed' });
  const pinSize = detailed ? 11 : 9;
  ctx.font = `bold ${detailed ? 13 : 11}px system-ui`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const pin of pins) {
    if (x(pin) < -pinSize || y(pin) < -pinSize || x(pin) > width + pinSize || y(pin) > height + pinSize) continue;
    ctx.beginPath();
    ctx.fillStyle = pin.color;
    ctx.arc(x(pin), y(pin), pinSize, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#15272c';
    ctx.fillText(pin.symbol, x(pin), y(pin) + .45);
  }
  const here = game.location;
  ctx.save();
  ctx.translate(x(here), y(here));
  ctx.rotate(Math.PI - here.yaw);
  ctx.fillStyle = '#fff7e5';
  ctx.strokeStyle = '#102832';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -10); ctx.lineTo(6.6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6.6, 7); ctx.closePath();
  ctx.stroke(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff7e5';
  ctx.textAlign = 'left';
  ctx.fillText('N ↑', 9, 11);

  return (px: number, py: number) => {
    const point = unproject(px, py);
    const closest = [...pins].reverse().find(pin => distance(point, pin) * scale < 12 && pin.symbol !== 'P');
    return closest ?? { ...point, name: 'Pinned waypoint' };
  };
}

export function instruction(game: CityActivities, data: ReturnType<CityActivities['nav']>) {
  if (!data.goal) return '';
  if (distance(game.location, data.goal) < 9) return 'Destination ahead';
  if (!data.path.length) return 'Direct bearing · No mapped route';
  const next = data.path.slice(1).find(point => distance(game.location, point) >= 12) ?? data.goal;
  const bearing = Math.atan2(next.x - game.location.x, next.z - game.location.z);
  const turn = Math.atan2(Math.sin(bearing - game.location.yaw), Math.cos(bearing - game.location.yaw));
  if (Math.abs(turn) > 2.45) return '↶ Turn around';
  if (turn > .55) return '↰ Bear left';
  if (turn < -.55) return '↱ Bear right';
  return '↑ Continue ahead';
}
