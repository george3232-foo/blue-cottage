import * as T from 'three';
import { cylinder, mesh, type XYZ } from './geometry';
import { bar } from './neighbourhood-craft';

// A broad sky reflection gives curved paint and glass readable highlights at street level.
function reflectionMap() {
  const width = 64, height = 32;
  const pixels = new Uint8Array(width * height * 4);
  const ground = new T.Color(0x53504b), horizon = new T.Color(0xc8dce4), sky = new T.Color(0x7cb0d9);
  const color = new T.Color();
  for (let y = 0; y < height; y++) {
    const elevation = (y + .5) / height * 2 - 1;
    color.copy(ground).lerp(horizon, T.MathUtils.smoothstep(elevation, -.20, .12));
    color.lerp(sky, T.MathUtils.smoothstep(elevation, .12, 1));
    for (let x = 0; x < width; x++) {
      const cloud = Math.max(0, Math.cos(x / width * Math.PI * 4)) ** 3 * Math.exp(-((elevation - .42) ** 2) * 28) * .32;
      const index = (y * width + x) * 4;
      pixels.set([color.r, color.g, color.b].map(channel => (channel + (1 - channel) * cloud) * 255), index);
      pixels[index + 3] = 255;
    }
  }
  const map = new T.DataTexture(pixels, width, height);
  map.mapping = T.EquirectangularReflectionMapping;
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

const reflections = reflectionMap();
export const vehiclePaint = new T.MeshPhysicalMaterial({ name: 'vehicle enamel', vertexColors: true, roughness: .37, clearcoat: .53, clearcoatRoughness: .30, envMap: reflections, envMapIntensity: .40 });
export const vehicleGlass = new T.MeshPhysicalMaterial({ name: 'vehicle glazing', vertexColors: true, roughness: .27, clearcoat: .72, clearcoatRoughness: .20, specularIntensity: .62, envMap: reflections, envMapIntensity: .64 });
export const rubber = new T.MeshStandardMaterial({ name: 'rubber and plastic', vertexColors: true, roughness: .79 });
export const brightMetal = new T.MeshStandardMaterial({ name: 'polished fittings', vertexColors: true, roughness: .28, metalness: .54, envMap: reflections, envMapIntensity: .69 });
export const tireBlack = 0x26272a;

export function windshieldWipers(parent: T.Group, surface: (u: number, v: number) => XYZ) {
  const mount = new T.Group();
  mount.name = 'Windshield wipers';
  parent.add(mount);
  for (const u of [.21, .55]) {
    const pivot = new T.Group();
    pivot.position.set(...surface(u, .08));
    const at = (x: number, y: number) => new T.Vector3(...surface(u + x, y)).sub(pivot.position);
    const along = at(.26, .14), high = at(0, .69);
    pivot.userData.normal = along.clone().cross(high).normalize().toArray();
    bar(pivot, 'Wiper arm', [0, 0, 0], at(.17, .12).toArray(), .010, rubber, tireBlack);
    bar(pivot, 'Wiper blade', at(.092, .11).toArray(), along.toArray(), .012, rubber, tireBlack);
    mount.add(pivot);
  }
}
export const chrome = 0xbfc5c6;

export function vehicleLamp(parent: T.Group, name: string, x: number, y: number, z: number, width: number, height: number,
  color: number, litOnly = false, geometry: T.BufferGeometry = new T.BoxGeometry(width,height,.013)) {
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ color }));
  mesh.name = name;
  mesh.position.set(x,y,z);
  mesh.userData.litOnly = litOnly;
  mesh.visible = !litOnly;
  parent.add(mesh);
  return mesh;
}

export function axleDisc(parent: T.Group, name: string, at: XYZ, radius: number, depth: number, tint: number) {
  const disc = cylinder(parent, name, radius, radius, depth, at, brightMetal, tint, 24);
  disc.rotation.z = Math.PI / 2;
  return disc;
}

export function roadWheel(parent: T.Group, at: XYZ, radius: number, width: number, faces: number[], spokes: number) {
  const profile = [
    [.55, -.43], [.77, -.50], [.89, -.47], [.98, -.33], [1, -.18],
    [1, .18], [.98, .33], [.89, .47], [.77, .50], [.55, .43], [.55, -.43],
  ];
  const tire = new T.LatheGeometry(profile.map(([r, x]) => new T.Vector2(radius * r, width * x)), 32);
  mesh(parent, 'Rounded tire carcass and tread', tire, rubber, at, tireBlack).rotation.z = Math.PI / 2;
  axleDisc(parent, 'Pressed steel wheel', at, radius * .616, width * .90, 0x565b60);
  for (const side of faces) {
    const [x, y, z] = at;
    const face = x + side * width * .49;
    const rim = new T.TorusGeometry(radius * .575, radius * .045, 7, 24);
    mesh(parent, 'Rolled wheel rim', rim, brightMetal, [face, y, z], chrome).rotation.y = Math.PI / 2;
    for (let i = 0; i < spokes; i++) {
      const angle = i * Math.PI * 2 / spokes;
      bar(parent, 'Cast wheel spoke', [face, y, z], [face, y + Math.cos(angle) * radius * .56, z + Math.sin(angle) * radius * .56], radius * .065, brightMetal, chrome);
    }
    axleDisc(parent, 'Domed hub cap', [face + side * .009, y, z], radius * .235, .026, chrome);
  }
}

export function paintPlate(canvas: HTMLCanvasElement, label: string, rear: boolean) {
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = rear ? '#f1c25a' : '#e8e8dc';
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = '#45484b';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 56);
  ctx.fillStyle = '#26272d';
  ctx.font = 'bold 41px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 34);
}

export function numberPlate(parent: T.Group, label: string, at: XYZ, rear = false, width = .42) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  paintPlate(canvas, label, rear);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const plate = mesh(parent, `${label} enamel number plate`, new T.PlaneGeometry(width, width * .25), new T.MeshStandardMaterial({ map, roughness: .49, vertexColors: true }), at);
  if (rear) plate.rotation.y = Math.PI;
  return plate;
}
