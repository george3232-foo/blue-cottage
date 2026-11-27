import * as T from 'three';
import { mesh, type Surface, type Tint, type XYZ } from './geometry';

type Sculpt = (vertex: T.Vector3, x: number, y: number, z: number) => void;
type Spine = (t: number) => T.Vector3;

// Leave subdivisions on the flat faces as well as the bevel, so a molded edge can bend
// between its ends. Each face keeps its UVs; the coincident edges share shading normals.
export function clayBlock(group: T.Group, name: string, size: XYZ, at: XYZ, material: Surface, tint: Tint, bevel: number, divisions: XYZ, sculpt: Sculpt) {
  const segments = divisions.map(division => division + 2) as XYZ;
  const geometry = new T.BoxGeometry(1, 1, 1, ...segments);
  const radius = Math.min(bevel, ...size.map(length => length * .46));
  const inner = size.map(length => length / 2 - radius);
  const vertices = geometry.attributes.position;
  const seams = new Map<number, number[]>();
  const vertex = new T.Vector3();
  const bulge = new T.Vector3();
  const remap = (i: number, axis: number) => T.MathUtils.lerp(-inner[axis], inner[axis], T.MathUtils.clamp((i - 1) / divisions[axis], 0, 1));
  const rim = (i: number, axis: number) => i === 0 ? -1 : i === segments[axis] ? 1 : 0;

  for (let i = 0; i < vertices.count; i++) {
    const x = Math.round((vertices.getX(i) + .5) * segments[0]);
    const y = Math.round((vertices.getY(i) + .5) * segments[1]);
    const z = Math.round((vertices.getZ(i) + .5) * segments[2]);
    vertex.set(remap(x, 0), remap(y, 1), remap(z, 2));
    bulge.set(rim(x, 0), rim(y, 1), rim(z, 2)).normalize();
    vertex.addScaledVector(bulge, radius);
    sculpt(vertex, vertex.x * 2 / size[0], vertex.y * 2 / size[1], vertex.z * 2 / size[2]);
    vertices.setXYZ(i, vertex.x, vertex.y, vertex.z);
    if (Math.abs(bulge.x) + Math.abs(bulge.y) + Math.abs(bulge.z) > 1.1) {
      const key = (x * (segments[1] + 1) + y) * (segments[2] + 1) + z;
      const duplicates = seams.get(key);
      if (duplicates) duplicates.push(i);
      else seams.set(key, [i]);
    }
  }

  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  for (const indices of seams.values()) {
    vertex.set(0, 0, 0);
    for (const i of indices) vertex.add(bulge.fromBufferAttribute(normals, i));
    vertex.normalize();
    for (const i of indices) normals.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  return mesh(group, name, geometry, material, at, tint);
}

export function moldedBeam(group: T.Group, name: string, spine: Spine, width: number, depth: number, material: Surface, tint: Tint, bevel: number, segments: number, phase: number) {
  const start = spine(0);
  const end = spine(1);
  const axis = end.clone().sub(start);
  const length = axis.length();
  const center = start.clone().lerp(end, .5);
  const orientation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize());
  const local = orientation.clone().invert();
  const crossSections = new Map<number, T.Vector3>();
  const object = clayBlock(group, name, [width, length, depth], center.toArray(), material, tint, bevel, [1, segments, 1], (p, x, y, z) => {
    const t = (y + 1) / 2;
    let offset = crossSections.get(t);
    if (!offset) {
      offset = spine(t).sub(start.clone().lerp(end, t)).applyQuaternion(local);
      crossSections.set(t, offset);
    }
    p.x += x * width * (.045 * Math.sin(t * 8 + phase) + .028 * Math.sin(t * 17 - phase));
    p.z += z * depth * (.073 * Math.sin(t * 10 + phase));
    p.add(offset);
  });
  object.quaternion.copy(orientation);
  return object;
}
