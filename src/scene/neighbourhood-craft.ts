import * as T from 'three';
import { box, cylinder, mesh, point, random, type Surface, type Tint, type XYZ } from './geometry';
import type { Materials } from './materials';

export const cream = 0xf1d5a0;
export const timber = 0x734b3a;
export const iron = 0x344a49;
export const soil = 0x6e5641;
const oval = new T.SphereGeometry(1, 12, 8);

export function fixture(parent: T.Group, name: string, at: XYZ, yaw = 0) {
  const group = new T.Group();
  group.name = name;
  group.position.set(...at);
  group.rotation.y = yaw;
  parent.add(group);
  return group;
}

export function pebble(parent: T.Group, name: string, size: XYZ, at: XYZ, material: Surface, tint: Tint) {
  const stone = mesh(parent, name, oval, material, at, tint);
  stone.scale.set(...size);
  return stone;
}

export function bar(parent: T.Group, name: string, a: XYZ, b: XYZ, radius: number, material: Surface, tint: Tint) {
  const start = point(a), end = point(b);
  const axis = end.clone().sub(start);
  const rod = cylinder(parent, name, radius, radius, axis.length(), start.addScaledVector(axis, .5).toArray(), material, tint, 8);
  rod.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize());
  return rod;
}

export function tube(parent: T.Group, name: string, points: XYZ[], radius: number, material: Surface, tint: Tint) {
  const path = new T.CatmullRomCurve3(points.map(point));
  return mesh(parent, name, new T.TubeGeometry(path, points.length * 4, radius, 7, false), material, [0, 0, 0], tint);
}

export function relief(parent: T.Group, name: string, profile: T.Shape, at: XYZ, depth: number, bevel: number, material: Surface, tint: Tint) {
  return mesh(parent, name, new T.ExtrudeGeometry(profile, {
    depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 10,
  }), material, at, tint);
}

export function arch(width: number, height: number, spring = height - width / 2) {
  const s = new T.Shape();
  s.moveTo(-width / 2, 0);
  s.lineTo(width / 2, 0);
  s.lineTo(width / 2, spring);
  s.bezierCurveTo(width / 2, height, -width / 2, height, -width / 2, spring);
  s.closePath();
  return s;
}

export function sign(parent: T.Group, m: Materials, title: string, subtitle: string, at: XYZ, width: number, height: number, background: string, { ink = '#ffe6b6', fascia = false } = {}) {
  box(parent, `${title} · beveled signboard`, [width, height, .12], at, m.wood, background, .061);
  const faceWidth = width - .115;
  const faceHeight = height - .087;
  const canvas = document.createElement('canvas');
  canvas.width = fascia ? Math.min(2048, Math.round(192 * faceWidth / faceHeight)) : 384;
  canvas.height = Math.round(canvas.width * (fascia ? faceHeight / faceWidth : height / width));
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width, h = canvas.height;
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = ink;
  ctx.lineWidth = fascia ? h * .022 : 1.7;
  const insetX = fascia ? w * .024 : 7;
  const insetY = fascia ? h * .076 : 6;
  ctx.strokeRect(insetX, insetY, w - 2 * insetX, h - 2 * insetY);
  ctx.fillStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const textWidth = fascia ? w - 2 * insetX - h * .18 : w - 33;
  const headlineSize = fascia ? .63 : .44;
  const headlineCenter = fascia ? .374 : .40;
  ctx.font = `bold ${h * (subtitle ? headlineSize : .56)}px Georgia, serif`;
  ctx.fillText(title, w / 2, h * (subtitle ? headlineCenter : .53), textWidth);
  if (subtitle) {
    ctx.font = `600 ${h * (fascia ? .25 : .20)}px sans-serif`;
    ctx.fillText(subtitle, w / 2, h * .76, fascia ? textWidth : w - 36);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = fascia ? 8 : 4;
  const plate = new T.Mesh(new T.PlaneGeometry(faceWidth, faceHeight), new T.MeshStandardMaterial({ map, roughness: .86 }));
  plate.name = `${title} · hand-lettered face`;
  plate.position.set(at[0], at[1], at[2] + .063);
  parent.add(plate);
  return plate;
}

export function daisies(container: T.Group, m: Materials, at: XYZ, spread: XYZ, count: number, colors: number[], seed: number) {
  const parent = fixture(container, 'Decorative flowers', [0, 0, 0]);
  parent.userData.walkThrough = true;
  const rng = random(seed);
  for (let i = 0; i < count; i++) {
    const x = at[0] + (rng() - .5) * spread[0], z = at[2] + (rng() - .5) * spread[2];
    const h = spread[1] * (.42 + rng() * .58);
    const center: XYZ = [x + h * .12, at[1] + h, z];
    bar(parent, 'Flower stem', [x, at[1], z], center, .014, m.leaves, 0x5e793b);
    pebble(parent, 'Pointed leaf', [.078, .023, .042], [x - .021, at[1] + h * .54, z], m.leaves, rng() < .5 ? 0x71853f : 0x456c45).rotation.z = .55;
    const radius = .045 + rng() * .026;
    const tint = colors[i % colors.length];
    for (let j = 0; j < 4; j++) {
      const angle = j * Math.PI / 2 + i;
      pebble(parent, 'Pressed flower petal', [radius, radius * .42, radius * .69], [center[0] + Math.cos(angle) * radius * .72, center[1], z + Math.sin(angle) * radius * .72], m.blossom, tint).rotation.y = -angle;
    }
    pebble(parent, 'Golden flower eye', [radius * .51, radius * .41, radius * .51], [center[0], center[1] + .021, z], m.blossom, 0xebad4e);
  }
}

export function flowerBox(parent: T.Group, m: Materials, at: XYZ, width: number, tint: number, seed: number) {
  box(parent, 'Painted planter trough', [width, .26, .34], at, m.wood, tint, .039);
  box(parent, 'Trough rim', [width + .07, .055, .38], [at[0], at[1] + .116, at[2]], m.wood, tint, .016);
  box(parent, 'Dark planting compost', [width - .06, .023, .29], [at[0], at[1] + .146, at[2]], m.stone, soil, 0);
  daisies(parent, m, [at[0], at[1] + .15, at[2]], [width * .89, .31, .25], Math.ceil(width * 5), [0xc95863, 0xf4bb57, 0xe8bcac, 0xd87f95], seed);
}

export function pot(parent: T.Group, m: Materials, at: XYZ, radius: number, color: number, seed: number) {
  cylinder(parent, 'Hand-thrown garden pot', radius * .69, radius, radius * 1.35, [at[0], at[1] + radius * .675, at[2]], m.tile, color, 14);
  cylinder(parent, 'Rolled pot lip', radius * 1.06, radius * 1.09, radius * .22, [at[0], at[1] + radius * 1.32, at[2]], m.tile, color, 14);
  cylinder(parent, 'Soil in pot', radius * .87, radius * .87, .03, [at[0], at[1] + radius * 1.44, at[2]], m.stone, soil, 12);
  daisies(parent, m, [at[0], at[1] + radius * 1.44, at[2]], [radius * 1.43, radius * 1.65, radius * 1.43], 5, [0xeb8950, 0xeec465, 0xdf6c8b, 0xf3d5ae], seed);
}

export function rail(parent: T.Group, m: Materials, width: number, height: number, color: number, pickets = false) {
  const count = Math.ceil(width / (pickets ? .26 : .31));
  for (const y of [height * .34, height * .79]) {
    box(parent, 'Continuous rail', [width, .062, .08], [0, y, .013], m.wood, color, .012);
  }
  for (let i = 0; i <= count; i++) {
    const end = i === 0 || i === count;
    const x = (i / count - .5) * width;
    box(parent, end ? 'Capped post' : 'Individual upright', [end ? .13 : pickets ? .155 : .045, height * (end ? 1.08 : 1), end ? .145 : .062], [x, height * .5, .013], m.wood, color, .024);
    if (end) pebble(parent, 'Rounded finial', [.09, .058, .09], [x, height * 1.07, .013], m.wood, color);
  }
}

export function tree(parent: T.Group, m: Materials, at: XYZ, height: number, palette: number[], seed: number, narrow = false) {
  const rng = random(seed);
  const group = fixture(parent, 'Forked, hand-shaped tree', at, rng() * 6);
  const r = height * (narrow ? .19 : .29);
  tube(group, 'Tapered trunk', [[0, 0, 0], [-.045, height * .22, 0], [.09, height * .49, -.08], [0, height * .75, 0]], height * .031, m.bark, 0x715039);
  pebble(group, 'Flared root collar', [height * .06, .20, height * .049], [0, .05, 0], m.bark, 0x78563d);
  const crown = new T.SphereGeometry(1, 20, 13);
  const vertices = crown.attributes.position;
  const paint = [];
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
    const d = 1 + Math.sin(9 * x + 7 * z) * Math.cos(6 * y + 4 * x) * .052;
    vertices.setXYZ(i, x * d, y * d, z * d);
    const shade = .79 + .17 * y + .055 * Math.sin(8 * z + x);
    paint.push(shade, shade, shade * 1.02);
  }
  crown.setAttribute('color', new T.Float32BufferAttribute(paint, 3));
  crown.computeVertexNormals();
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4;
    const x = Math.cos(a) * r * .59, z = Math.sin(a) * r * .54;
    const y = height * (.62 + rng() * .14);
    tube(group, 'Curving secondary branch', [[0, height * .32, 0], [x * .63, height * .49, z * .51], [x, y, z]], height * .014, m.bark, 0x775139);
    mesh(group, 'Irregular canopy lobe', crown, m.leaves, [x, y, z], palette[i % palette.length]).scale.set(r * (.55 + rng() * .23), height * (narrow ? .26 : .17), r * .67);
  }
  mesh(group, 'Sunlit crown', crown, m.leaves, [0, height * .83, -.08], palette[0]).scale.set(r * .86, height * .20, r * .76);
  return group;
}

export function bench(parent: T.Group, m: Materials, at: XYZ, yaw: number, color = 0x9e6043) {
  const g = fixture(parent, 'Slatted park bench', at, yaw);
  for (const x of [-.70, .70]) {
    box(g, 'Cast bench shoe', [.22, .095, .56], [x, .05, 0], m.iron, iron, .023);
    tube(g, 'Curving bench bracket', [[x, .10, .20], [x, .44, .21], [x, .47, -.24], [x, .96, -.32]], .04, m.iron, iron);
  }
  for (let i = 0; i < 4; i++) {
    box(g, 'Rounded seat slat', [1.81, .083, .105], [0, .45, -.17 + i * .123], m.wood, color, .025);
  }
  for (let i = 0; i < 3; i++) {
    box(g, 'Rounded back slat', [1.82, .122, .075], [0, .62 + i * .146, -.256 - i * .031], m.wood, color, .020);
  }
  return g;
}
