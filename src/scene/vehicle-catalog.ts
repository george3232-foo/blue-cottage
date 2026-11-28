import { standardHandling, type Handling } from './vehicle-physics';

type Shape = 'compact' | 'hatch' | 'sedan' | 'coupe' | 'exotic' | 'suv' | 'pickup' | 'van' | 'bus' | 'truck' | 'bike';
type Job = 'taxi' | 'transit' | 'delivery' | 'police' | 'ambulance' | 'fire' | 'construction' | 'freight';
export type FleetModel = {
  label: string;
  shape: Shape;
  // Dimensions are in world metres, matching the shared road and parking clearances.
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  tire: number;
  handling: Handling;
  job?: Job;
};

const economy = { ...standardHandling, topSpeed: 15, acceleration: 4.4, mass: 790, response: 10.5, steering: .67 };
const family = { ...standardHandling, topSpeed: 19, acceleration: 5.3, mass: 1420 };
const sport = { ...family, topSpeed: 28, acceleration: 8.6, grip: 1.31, steering: .67, brake: 14.2, response: 13, suspension: .004 };
const tall = { ...family, topSpeed: 18, acceleration: 4.3, mass: 2020, grip: .89, steering: .58, brake: 8.4, suspension: .011, lean: .18 };
const heavy = { ...tall, topSpeed: 16, acceleration: 2.6, mass: 6100, grip: .78, steering: .61, brake: 6.2, response: 4.8, reverse: 2.5 };
const twoWheels = { ...economy, topSpeed: 20, acceleration: 6.8, mass: 205, lean: .53, reverse: 1.6, brake: 10, response: 13, grip: 1.12 };

function model(label: string, shape: Shape, length: number, width: number, height: number, wheelbase: number, tire: number,
  handling: Handling, job?: Job): FleetModel {
  return { label, shape, length, width, height, wheelbase, tire, handling, job };
}

export const fleet = {
  compact: model('City compact', 'compact', 2.78, 1.46, 1.42, 1.78, .245, economy),
  supermini: model('Harbor hatchback', 'hatch', 3.50, 1.58, 1.43, 2.12, .263, { ...economy, topSpeed: 17 }),
  sedan: model('Touring sedan', 'sedan', 4.28, 1.73, 1.43, 2.56, .274, family),
  executive: model('Executive saloon', 'sedan', 4.74, 1.84, 1.49, 2.80, .292, { ...family, acceleration: 6, topSpeed: 23, mass: 1710 }),
  suv: model('City SUV', 'suv', 4.17, 1.85, 1.82, 2.51, .341, tall),
  offroad: model('Trail 4×4', 'suv', 3.77, 1.86, 1.96, 2.19, .408, { ...tall, topSpeed: 15, steering: .66, suspension: .015 }),
  pickup: model('Crew cab pickup', 'pickup', 4.62, 1.86, 1.77, 2.89, .355, { ...tall, mass: 2280 }),
  roadster: model('Sports roadster', 'coupe', 3.69, 1.76, 1.15, 2.27, .282, sport),
  supercar: model('Mid-engine supercar', 'exotic', 4.24, 1.94, 1.10, 2.59, .309, { ...sport, acceleration: 12.4, topSpeed: 38, brake: 16, grip: 1.50 }),
  muscle: model('V8 muscle coupé', 'coupe', 4.63, 1.91, 1.36, 2.67, .322, { ...sport, acceleration: 9.3, grip: 1.01, steering: .56, mass: 1830 }),
  cycle: model('City bicycle', 'bike', 1.70, .54, 1.13, 1.10, .29, { ...twoWheels, mass: 85, topSpeed: 6.6, acceleration: 2.6, brake: 6.5, lean: .34 }),
  moped: model('Step-through moped', 'bike', 1.77, .59, 1.04, 1.12, .224, { ...twoWheels, topSpeed: 10.5, acceleration: 3.5 }),
  vesper: model('Coastal scooter', 'bike', 1.90, .68, 1.24, 1.18, .223, { ...twoWheels, topSpeed: 13, acceleration: 4.4 }),
  motorcycle: model('Motorcycle', 'bike', 2.12, .70, 1.20, 1.36, .298, twoWheels),
  sportbike: model('Faired sport bike', 'bike', 2.16, .72, 1.12, 1.38, .301, { ...twoWheels, acceleration: 9.8, topSpeed: 31, grip: 1.37 }),
  cruiser: model('Lowrider cruiser', 'bike', 2.32, .74, 1.13, 1.55, .312, { ...twoWheels, steering: .58, mass: 278, acceleration: 5.6 }),
  adventure: model('Adventure motorcycle', 'bike', 2.25, .77, 1.33, 1.44, .341, { ...twoWheels, grip: 1.19, suspension: .011 }),
  van: model('Parcel delivery van', 'van', 4.47, 1.79, 2.18, 2.67, .295, { ...tall, mass: 2530 }, 'delivery'),
  taxi: model('Harbor taxi', 'hatch', 4.18, 1.73, 1.46, 2.52, .28, family, 'taxi'),
  minibus: model('Community minibus', 'bus', 4.88, 1.90, 2.48, 2.81, .303, { ...heavy, mass: 3300, acceleration: 3.3 }, 'transit'),
  bus: model('Harbor Loop bus', 'bus', 6.91, 2.15, 2.81, 3.89, .378, heavy, 'transit'),
  schoolbus: model('School bus', 'bus', 6.57, 2.09, 2.65, 3.61, .366, heavy, 'transit'),
  coach: model('Coast coach', 'bus', 7.42, 2.19, 2.92, 4.20, .38, { ...heavy, topSpeed: 19, mass: 7200 }, 'transit'),
  lorry: model('Box truck', 'truck', 5.92, 2.10, 2.78, 3.08, .385, heavy, 'delivery'),
  articulated: model('Tractor trailer', 'truck', 8.29, 2.17, 2.94, 4.55, .383, { ...heavy, mass: 9950, acceleration: 2.1, brake: 5.3, steering: .55 }, 'freight'),
  tanker: model('Fuel tanker', 'truck', 7.88, 2.11, 2.82, 4.30, .377, { ...heavy, mass: 8700, acceleration: 2.2, brake: 5.8 }, 'freight'),
  flatbed: model('Flatbed tractor trailer', 'truck', 7.95, 2.14, 2.64, 4.23, .38, { ...heavy, mass: 8100, acceleration: 2.3 }, 'freight'),
  tipper: model('Construction tipper', 'truck', 5.62, 2.13, 2.64, 3.18, .385, { ...heavy, mass: 7700, brake: 5.7 }, 'construction'),
  roller: model('Road roller', 'truck', 4.47, 2.09, 2.38, 2.73, .392, { ...heavy, topSpeed: 6, acceleration: 1.6, mass: 8800 }, 'construction'),
  excavator: model('Wheel excavator', 'truck', 5.7, 2.10, 2.71, 3.18, .42, { ...heavy, topSpeed: 7.7, acceleration: 1.9, mass: 9600 }, 'construction'),
  dozer: model('Compact bulldozer', 'truck', 4.58, 2.16, 2.10, 2.48, .345, { ...heavy, topSpeed: 6.7, acceleration: 1.8, mass: 8900 }, 'construction'),
  police: model('Police interceptor', 'sedan', 4.31, 1.77, 1.48, 2.56, .29, { ...sport, topSpeed: 24 }, 'police'),
  patrol: model('Police patrol SUV', 'suv', 4.49, 1.85, 1.88, 2.65, .353, { ...tall, topSpeed: 20, brake: 9.4 }, 'police'),
  ambulance: model('Ambulance', 'van', 4.68, 1.94, 2.48, 2.89, .315, { ...tall, acceleration: 5.1 }, 'ambulance'),
  fire: model('Fire engine', 'truck', 6.15, 2.10, 2.79, 3.26, .387, { ...heavy, acceleration: 3.5, brake: 7 }, 'fire'),
  tow: model('Recovery tow truck', 'truck', 5.26, 1.98, 2.36, 3.10, .338, { ...heavy, mass: 4380, acceleration: 3.1 }, 'construction'),
  refuse: model('Refuse collection truck', 'truck', 6.21, 2.15, 2.83, 3.34, .386, { ...heavy, mass: 7800 }, 'delivery'),
  works: model('Road maintenance van', 'van', 4.49, 1.88, 2.23, 2.77, .309, { ...tall, mass: 2850 }, 'construction'),
} satisfies Record<string, FleetModel>;

export type FleetStyle = keyof typeof fleet;

export const referencePaint: Record<FleetStyle,number> = {
  compact:0xe39872, supermini:0x58b4d5, sedan:0xe2caa8, executive:0x343a40,
  suv:0x69784e, offroad:0x5e7049, pickup:0x246fac, roadster:0xd0251e, supercar:0xf2b916, muscle:0x72458f,
  cycle:0x548a61, moped:0xd8785c, vesper:0x398fc5,
  motorcycle:0x30363f, sportbike:0xc82c28, cruiser:0x3a4e67, adventure:0xddd1b9,
  van:0xe8ded0, taxi:0xebad15, minibus:0x54a8c9, bus:0x2383c0, schoolbus:0xeeb22d, coach:0xe6ddc9,
  lorry:0xe3ded0, articulated:0x206da7, tanker:0xe9e0ce, flatbed:0x216faf,
  tipper:0xeab01f, roller:0xe5ab20, excavator:0xecad20, dozer:0xe2aa1e,
  police:0x2b3139, patrol:0x293440, ambulance:0xece3d5, fire:0xc82d27, tow:0xe6ac20, refuse:0xe5e0d1, works:0xf28e23,
};

export function emergency(model: FleetModel) {
  return model.job === 'police' || model.job === 'ambulance' || model.job === 'fire';
}

const ordinary: FleetStyle[] = ['compact', 'supermini', 'sedan', 'supermini', 'executive', 'suv', 'compact', 'offroad', 'pickup', 'roadster',
  'supercar', 'muscle', 'cycle', 'moped', 'vesper', 'motorcycle', 'sportbike', 'cruiser', 'adventure', 'van',
  'taxi', 'minibus', 'bus', 'coach', 'schoolbus', 'lorry', 'articulated', 'tanker', 'flatbed', 'tipper', 'tow', 'refuse', 'works'];

export function trafficVehicle(rand: () => number, district: number, rush: boolean, service = rand()) {
  const style: FleetStyle = service < .047 ? (['police', 'patrol', 'ambulance', 'fire'] as const)[Math.floor(rand() * 4)]
    : service < (rush ? .24 : .17) ? (['taxi', 'van', 'minibus', 'bus'] as const)[Math.floor(rand() * 4)]
      : service < .31 && district === 1 ? (['van', 'lorry', 'taxi', 'refuse'] as const)[Math.floor(rand() * 4)]
        : service < .37 && district === 2 ? (['tipper', 'excavator', 'roller', 'dozer'] as const)[Math.floor(rand() * 4)]
          : ordinary[Math.floor(rand() * ordinary.length)];
  const job = fleet[style].job;
  // Keep seeded routes, parking assignments and plates stable after replacing random paint.
  if (job !== 'taxi' && job !== 'police' && job !== 'ambulance' && job !== 'fire' && job !== 'construction' && style !== 'schoolbus') rand();
  return { style, color: referencePaint[style], label: fleet[style].label, plate: `BC ${Math.floor(100 + rand() * 900)}` };
}
