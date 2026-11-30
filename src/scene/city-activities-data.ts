import { planChunk } from './city-layout';
import { fleet, type FleetStyle } from './vehicle-catalog';
import type { Point, RoadPose } from './traffic-roads';

export type Stop = Point & { name: string; hours?: readonly [number, number] };
export type JobKind = 'taxi' | 'courier' | 'tow';
export type Job = { id: string; kind: JobKind; name: string; stops: Stop[]; pay: number; seconds: number };

const stop = (name: string, x: number, z: number, hours?: Stop['hours']): Stop => ({ name, x, z, hours });
function curb(col: number, row: number, index: number) {
  return planChunk(col, row).parking[index];
}
const roadside = (name: string, col: number, row: number, index: number, hours?: Stop['hours']) =>
  ({ ...curb(col, row, index), name, hours });

export const garage = stop('Fountain Motor Works', 7, 38.4);
export const garageBays: RoadPose[] = [8, 1, 13, -5].map(x => ({ x, z: 40.16, yaw: Math.PI / 2 }));
const cafe = stop('Blue Cup Café curb', 13.2, 8.7);
const depot = stop('Market Court dispatch', -24, 38.1);
const park = stop('Fountain Square south gate', 7, 35.45);
const east = roadside('East Terrace curb', 1, 0, 0);
const market = roadside('Eastside grocer', 1, 0, 3, [7, 22]);
const south = roadside('Garden Quarter lodge', 0, 1, 0);
const west = roadside('West Quay apartments', -1, 0, 1);
const eastBreakdown = roadside('Eastbound breakdown', 1, 0, 1);
const southBreakdown = roadside('Garden Lane breakdown', 0, 1, 2);

export const jobs: Job[] = [
  { id: 'cafe-taxi', kind: 'taxi', name: 'Café to East Terrace', stops: [cafe, east], pay: 135, seconds: 175 },
  { id: 'quay-taxi', kind: 'taxi', name: 'Quayside fare', stops: [west, south], pay: 220, seconds: 250 },
  { id: 'market-courier', kind: 'courier', name: 'Market parcel run', stops: [depot, market, park], pay: 220, seconds: 240 },
  { id: 'garden-courier', kind: 'courier', name: 'The garden round', stops: [park, south, east], pay: 260, seconds: 270 },
  { id: 'east-tow', kind: 'tow', name: 'Eastbound recovery', stops: [eastBreakdown, garage], pay: 285, seconds: 250 },
  { id: 'south-tow', kind: 'tow', name: 'Garden Lane recovery', stops: [southBreakdown, garage], pay: 315, seconds: 280 },
];

export const loaners: Record<JobKind, { style: FleetStyle; bays: RoadPose[] }> = {
  taxi: { style: 'taxi', bays: [13.2, 19.3, 7.8].map(x => ({ x, z: 6.57, yaw: -Math.PI / 2 })) },
  courier: { style: 'van', bays: [-26, -31, -20].map(x => ({ x, z: 40.12, yaw: Math.PI / 2 })) },
  tow: { style: 'tow', bays: [31.6, 25.5, 35.4].map(x => ({ x, z: 40.12, yaw: Math.PI / 2 })) },
};

export const jobText: Record<JobKind, { vehicle: string; actions: readonly [string, string] }> = {
  taxi: { vehicle: 'a taxi', actions: ['Pick up passenger', 'Drop off passenger'] },
  courier: { vehicle: 'a parcel van', actions: ['Load parcels', 'Deliver parcel'] },
  tow: { vehicle: 'a tow truck', actions: ['Hook up stranded car', 'Unhook at the workshop'] },
};

export const races = [
  { id: 'square', name: 'Fountain Square Sprint', class: 'Two-wheel', rival: 'vesper',
    nodes: ['1,1', '0,1', '0,0', '1,0', '1,1'], goal: 46 },
  { id: 'eastside', name: 'East Terrace Circuit', class: 'Open', rival: 'roadster',
    nodes: ['1,0', '2,0', '3,0', '3,1', '2,1', '1,1', '1,0'], goal: 68 },
  { id: 'harbor', name: 'Harbor Long Loop', class: 'Classic', rival: 'compact',
    nodes: ['0,1', '-1,1', '-2,1', '-2,0', '-1,0', '0,0', '1,0', '1,1', '0,1'], goal: 88 },
] as const satisfies readonly { id: string; name: string; class: string; rival: FleetStyle; nodes: readonly string[]; goal: number }[];
export type Race = typeof races[number];

export const encounters = [
  { id: 'dog', name: 'Biscuit slipped his lead', pay: 65,
    stops: [stop('Fountain Square verge', 7.8, 34.6), stop('South gate dog walker', 19, 34.85)],
    actions: ['Call Biscuit', 'Return Biscuit to the walker'] },
  { id: 'stall', name: 'Market crates in the lane', pay: 90,
    stops: [stop('Market Court loading edge', -24, 34.4), stop('Market Court stand', -18.5, 34.48)],
    actions: ['Pick up scattered crates', 'Return crates to the market stall'] },
  { id: 'van', name: 'A van without a spark', pay: 110,
    stops: [roadside('East Terrace stalled van', 1, 0, 2), roadside('East Terrace parts pickup', 1, 0, 0)],
    actions: ['Talk to stranded driver', 'Collect a spare battery', 'Fit the spare battery'] },
] as const;
export type Encounter = typeof encounters[number];

export function formatTime(seconds: number) {
  const tenths = Math.round(seconds * 10);
  return `${Math.floor(tenths / 600)}:${((tenths % 600) / 10).toFixed(1).padStart(4, '0')}`;
}
export const money = (amount: number) => `£${amount.toLocaleString('en-GB')}`;
export const isOpen = (place: Stop, hour: number) => !place.hours || (hour >= place.hours[0] && hour < place.hours[1]);
export function vehiclePrice(style: FleetStyle) {
  const { handling, job } = fleet[style];
  return Math.round((120 + handling.topSpeed * 13 + handling.mass * .075 + (job ? 80 : 0)) / 10) * 10;
}
