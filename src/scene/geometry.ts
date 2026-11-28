import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type XYZ = [number, number, number];
export type Tint = T.ColorRepresentation | T.Color;
export type Surface = T.MeshStandardMaterial;

export function random(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export const point = ([x, y, z]: XYZ) => new T.Vector3(x, y, z);
const white = new T.Color(0xffffff);
const plainCube = new T.BoxGeometry();
const oval = new T.SphereGeometry(1, 20, 14);
const contactPlane = new T.PlaneGeometry(1, 1);
const contactShade = new T.ShaderMaterial({
  transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `varying vec2 vUv;
    void main() { float r = length(vUv * 2. - 1.); gl_FragColor = vec4(.16, .13, .11, .32 * (1. - smoothstep(.13, 1., r))); }`,
});

export function contactShadow(width: number, length: number, y: number) {
  const shade = new T.Mesh(contactPlane, contactShade);
  shade.name = 'Soft contact shadow';
  shade.scale.set(width, length, 1);
  shade.position.y = y;
  shade.rotation.x = -Math.PI / 2;
  shade.raycast = () => {};
  return shade;
}

export function mesh(group: T.Group, name: string, geometry: T.BufferGeometry, material: Surface, at: XYZ = [0, 0, 0], tint: Tint = white) {
  const object = new T.Mesh(geometry, material);
  object.name = name;
  object.position.set(...at);
  object.castShadow = object.receiveShadow = true;
  object.userData.surfaceTint = new T.Color(tint);
  group.add(object);
  return object;
}

export function box(group: T.Group, name: string, size: XYZ, at: XYZ, material: Surface, tint: Tint = white, bevel = 0.018) {
  if (bevel === 0) {
    const item = mesh(group, name, plainCube, material, at, tint);
    item.scale.set(...size);
    return item;
  }
  const radius = Math.min(bevel, ...size.map(value => value * 0.48));
  return mesh(group, name, new RoundedBoxGeometry(...size, 1, radius), material, at, tint);
}

export function ellipsoid(group: T.Group, name: string, size: XYZ, at: XYZ, material: Surface, tint: Tint = white) {
  const item = mesh(group, name, oval, material, at, tint);
  item.scale.set(...size);
  return item;
}

export function cylinder(group: T.Group, name: string, bottom: number, top: number, height: number, at: XYZ, material: Surface, tint: Tint = white, sides = 18) {
  return mesh(group, name, new T.CylinderGeometry(top, bottom, height, sides), material, at, tint);
}

export function surfacePatch(columns: number, rows: number, sample: (u: number, v: number) => XYZ) {
  const positions: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const u = column / columns, v = row / rows;
      positions.push(...sample(u, v));
      uv.push(u, v);
      if (column === columns || row === rows) continue;
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function sweptBranch(group: T.Group, name: string, points: XYZ[], radii: number[], material: Surface, tint: Tint) {
  const curve = new T.CatmullRomCurve3(points.map(point));
  const samples = points.length * 5;
  const sides = 12;
  const frames = curve.computeFrenetFrames(samples, false);
  const vertices: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= samples; row++) {
    const t = row / samples;
    const center = curve.getPointAt(t);
    const step = t * (radii.length - 1);
    const radius = T.MathUtils.lerp(radii[Math.floor(step)], radii[Math.min(radii.length - 1, Math.ceil(step))], step % 1);
    for (let edge = 0; edge <= sides; edge++) {
      const fraction = edge / sides;
      const angle = fraction * Math.PI * 2;
      const ridge = 1 + Math.cos(angle * 5 + t * 5) * (.08 + .16 * (1 - t)) + Math.sin(angle * 3) * .08;
      const vertex = center.clone().addScaledVector(frames.normals[row], Math.cos(angle) * radius * ridge)
        .addScaledVector(frames.binormals[row], Math.sin(angle) * radius * ridge);
      vertices.push(...vertex.toArray());
      uv.push(fraction, t);
      if (row < samples && edge < sides) {
        const a = row * (sides + 1) + edge;
        const b = a + sides + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return mesh(group, name, geometry, material, [0, 0, 0], tint);
}

// Consolidate paint and trim per selectable assembly, preserving UVs, colors and hinge pivots.
export function batch(group: T.Group, indexed = false) {
  const buckets = new Map<Surface, { geometry: T.BufferGeometry; source: T.Mesh }[]>();
  for (const child of group.children) {
    if (!(child instanceof T.Mesh) || !(child.material instanceof T.MeshStandardMaterial) || child.material.transparent) continue;
    child.updateMatrix();
    const geometry = child.geometry.index && !indexed ? child.geometry.toNonIndexed() : child.geometry.clone();
    if (indexed && !geometry.index) {
      const length = geometry.attributes.position.count;
      const index = length > 65535 ? new Uint32Array(length) : new Uint16Array(length);
      for (let i = 0; i < length; i++) index[i] = i;
      geometry.setIndex(new T.BufferAttribute(index, 1));
    }
    geometry.applyMatrix4(child.matrix);
    const tint: T.Color = child.userData.surfaceTint ?? white;
    const color = new Float32Array(geometry.attributes.position.count * 3);
    const detail = geometry.getAttribute('color');
    for (let i = 0; i < color.length; i += 3) {
      const vertex = i / 3;
      color[i] = tint.r * (detail?.getX(vertex) ?? 1);
      color[i + 1] = tint.g * (detail?.getY(vertex) ?? 1);
      color[i + 2] = tint.b * (detail?.getZ(vertex) ?? 1);
    }
    geometry.setAttribute('color', new T.BufferAttribute(color, 3));
    const bucket = buckets.get(child.material) ?? [];
    bucket.push({ geometry, source: child });
    buckets.set(child.material, bucket);
  }

  for (const [material, entries] of buckets) {
    const geometry = mergeGeometries(entries.map(entry => entry.geometry));
    if (!geometry) throw new Error(`Could not batch ${group.name} / ${material.name}`);
    group.remove(...entries.map(entry => entry.source));
    for (const entry of entries) entry.geometry.dispose();
    mesh(group, `${group.name} · ${material.name}`, geometry, material);
  }
}
