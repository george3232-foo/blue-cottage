import * as T from 'three';
import { townGround } from './neighbourhood-streets';
import type { Contact, ContactMaterial, GroundSample, VehicleFootprint } from './vehicle-physics';
import type { PropObstacle } from './world-objects';

const maxStep = .25;
const cellSize = 3;
const treadReach = .16;

type Surface = {
  bounds: T.Box3;
  localBounds: T.Box3;
  matrix: T.Matrix4;
  positions: T.BufferAttribute | T.InterleavedBufferAttribute;
  index: T.BufferAttribute | null;
  step: boolean;
  tread: boolean;
  material: ContactMaterial;
  terrain?: GroundSample['surface'];
  worldPositions?: T.BufferAttribute;
};

function overlapsXZ(bounds: T.Box3, x: number, z: number, margin: number) {
  const dx = Math.max(bounds.min.x - x, x - bounds.max.x, 0);
  const dz = Math.max(bounds.min.z - z, z - bounds.max.z, 0);
  return dx * dx + dz * dz <= margin * margin;
}

function visitMeshes(group: T.Group, visitMesh: (mesh: T.Mesh) => void, omit: readonly T.Object3D[] = []) {
  group.updateWorldMatrix(true, true);
  function visit(node: T.Object3D) {
    if (!node.visible || node.userData.walkThrough || omit.includes(node)) return;
    if (node instanceof T.Mesh) {
      const materials: T.Material[] = Array.isArray(node.material) ? node.material : [node.material];
      if (materials.some(m => m.visible && (!m.transparent || m.opacity > 0))) visitMesh(node);
    }
    for (const child of node.children) visit(child);
  }
  visit(group);
}

function makeSurface(mesh: T.Mesh, stairs: boolean): Surface | undefined {
  const geometry: T.BufferGeometry = mesh.geometry;
  const positions = geometry.getAttribute('position');
  if (!positions?.count) return;
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const localBounds = geometry.boundingBox!;
  const matrix = mesh.matrixWorld.clone();
  const bounds = localBounds.clone().applyMatrix4(matrix);
  if (bounds.isEmpty() || bounds.max.y <= townGround + .001 || bounds.min.y >= 9) return;
  const tread = stairs || !!mesh.userData.walkStep;
  const name = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name;
  const material = name === 'painted wood' || name === 'bark' ? 'wood' : name === 'window glass' ? 'glass' :
    name === 'painted metal' || name === 'copper' ? 'metal' : 'stone';
  let terrain: GroundSample['surface'] | undefined;
  if (/asphalt/i.test(mesh.name)) terrain = 'asphalt';
  else if (/paving|curb stone|sidewalk/i.test(mesh.name)) terrain = 'stone';
  else if (/gravel/i.test(mesh.name)) terrain = 'gravel';
  else if (name === 'foliage' && bounds.max.y < .20 && bounds.max.x - bounds.min.x > 1.4) terrain = 'grass';
  return { bounds, localBounds, matrix, positions, index: geometry.index, step: tread || bounds.max.y <= .20, tread, material, terrain };
}

function clipHeight(input: T.Vector3[], count: number, output: T.Vector3[], height: number, keepAbove: boolean) {
  let size = 0;
  for (let i = 0; i < count; i++) {
    const a = input[(i + count - 1) % count], b = input[i];
    const aInside = keepAbove ? a.y >= height : a.y <= height;
    const bInside = keepAbove ? b.y >= height : b.y <= height;
    if (aInside !== bInside) output[size++].lerpVectors(a, b, (height - a.y) / (b.y - a.y));
    if (bInside) output[size++].copy(b);
  }
  return size;
}

function overlapsCircle(polygon: T.Vector3[], count: number, x: number, z: number, radius: number) {
  let positive = false, negative = false;
  for (let i = 0; i < count; i++) {
    const a = polygon[i], b = polygon[(i + 1) % count];
    const dx = b.x - a.x, dz = b.z - a.z;
    const ox = x - a.x, oz = z - a.z;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq > 0 ? T.MathUtils.clamp((ox * dx + oz * dz) / lengthSq, 0, 1) : 0;
    if ((ox - t * dx) ** 2 + (oz - t * dz) ** 2 <= radius ** 2) return true;
    const side = dx * oz - dz * ox;
    positive ||= side > 1e-9;
    negative ||= side < -1e-9;
  }
  // A projected polygon can collapse to a line (for example, a vertical wall).
  return positive !== negative;
}

export function createWalkWorld() {
  const cells = new Map<string, Surface[]>();
  const doors: Surface[] = [];
  let extra: {
    body: (x: number, y: number, z: number, radius: number) => boolean;
    camera: (x: number, y: number, z: number) => boolean;
    support?: (x: number, z: number, ceiling: number, landing: boolean) => number | undefined;
    push?: (x: number, y: number, z: number, radius: number, dx: number, dz: number) => void;
  } | undefined;
  const key = (x: number, z: number) => `${x},${z}`;
  const at = (x: number, z: number) => cells.get(key(Math.floor(x / cellSize), Math.floor(z / cellSize))) ?? [];
  const triangle = new T.Triangle();
  const vertex = new T.Vector3();
  const groundRay = new T.Ray(new T.Vector3(), new T.Vector3(0, -1, 0));
  const hit = new T.Vector3();
  const foot = new T.Vector3();
  const treadProjection = new T.Triangle();
  const barycentric = new T.Vector3();
  const normal = new T.Vector3();
  const cameraPoint = new T.Vector3();
  const polygon = Array.from({ length: 5 }, () => new T.Vector3());
  const clipped = Array.from({ length: 5 }, () => new T.Vector3());
  const carCandidates = new Set<Surface>();
  const propObstacles = new WeakMap<Surface, PropObstacle>();

  // The cell and mesh bounds filter candidates; only nearby meshes need world-space triangles.
  function someTriangle(surface: Surface, test: () => boolean) {
    const { positions, matrix, index } = surface;
    if (!surface.worldPositions) {
      const world = new T.BufferAttribute(new Float32Array(positions.count * 3), 3);
      for (let i = 0; i < positions.count; i++) {
        vertex.fromBufferAttribute(positions, i).applyMatrix4(matrix);
        world.setXYZ(i, vertex.x, vertex.y, vertex.z);
      }
      surface.worldPositions = world;
    }
    const world = surface.worldPositions;
    const count = index?.count ?? world.count;
    for (let i = 0; i + 2 < count; i += 3) {
      triangle.a.fromBufferAttribute(world, index ? index.getX(i) : i);
      triangle.b.fromBufferAttribute(world, index ? index.getX(i + 1) : i + 1);
      triangle.c.fromBufferAttribute(world, index ? index.getX(i + 2) : i + 2);
      if (test()) return true;
    }
    return false;
  }

  function add(group: T.Group, stairs = false, omit: readonly T.Object3D[] = []) {
    visitMeshes(group, mesh => {
      const surface = makeSurface(mesh, stairs);
      if (!surface) return;
      const { bounds } = surface;
      // Pad each footprint so the body and camera can query a single cell.
      for (let x = Math.floor((bounds.min.x - .32) / cellSize); x <= Math.floor((bounds.max.x + .32) / cellSize); x++) {
        for (let z = Math.floor((bounds.min.z - .32) / cellSize); z <= Math.floor((bounds.max.z + .32) / cellSize); z++) {
          const id = key(x, z);
          const list = cells.get(id);
          if (list) list.push(surface);
          else cells.set(id, [surface]);
        }
      }
    }, omit);
  }

  function trackDoor(door: T.Group, sceneOffset: T.Vector3) {
    const entries: { mesh: T.Mesh; surface: Surface }[] = [];
    visitMeshes(door, mesh => {
      const surface = makeSurface(mesh, false);
      if (!surface) return;
      doors.push(surface);
      entries.push({ mesh, surface });
    });
    const logical = new T.Matrix4();
    const restoreOrigin = new T.Matrix4();
    return () => {
      door.updateWorldMatrix(true, true);
      restoreOrigin.makeTranslation(-sceneOffset.x, -sceneOffset.y, -sceneOffset.z);
      for (const { mesh, surface } of entries) {
        logical.multiplyMatrices(restoreOrigin, mesh.matrixWorld);
        if (surface.matrix.equals(logical)) continue;
        surface.matrix.copy(logical);
        surface.bounds.copy(surface.localBounds).applyMatrix4(surface.matrix);
        surface.worldPositions = undefined;
      }
    };
  }

  function ground(x: number, z: number, previous: number, landing = false) {
    const ceiling = previous + (landing ? .015 : maxStep);
    let y = extra?.support?.(x, z, ceiling, landing) ?? townGround;
    groundRay.origin.set(x, ceiling, z);
    foot.set(x, 0, z);
    for (const surface of at(x, z)) {
      const { bounds } = surface;
      if ((!surface.step && !landing) || bounds.max.y <= y || bounds.min.y > ceiling || !overlapsXZ(bounds, x, z, surface.tread ? treadReach : 0)) continue;
      someTriangle(surface, () => {
        const { a, b, c } = triangle;
        if (groundRay.intersectTriangle(a, b, c, true, hit)) {
          y = Math.max(y, hit.y);
        } else if (surface.tread && Math.max(a.y, b.y, c.y) > y && triangle.getNormal(normal).y > .25) {
          // Let the feet find the edge of a shallow tread before the center reaches it.
          treadProjection.a.set(a.x, 0, a.z);
          treadProjection.b.set(b.x, 0, b.z);
          treadProjection.c.set(c.x, 0, c.z);
          treadProjection.closestPointToPoint(foot, hit);
          if (hit.distanceToSquared(foot) <= treadReach ** 2 && treadProjection.getBarycoord(hit, barycentric)) {
            const height = a.y * barycentric.x + b.y * barycentric.y + c.y * barycentric.z;
            if (height <= ceiling) y = Math.max(y, height);
          }
        }
        return y >= Math.min(ceiling, bounds.max.y) - .00001;
      });
    }
    return y;
  }

  function terrain(x: number, z: number): GroundSample {
    let y = townGround, surface: GroundSample['surface'] = 'grass';
    groundRay.origin.set(x, y + .28, z);
    for (const item of at(x, z)) {
      if (!item.terrain || item.bounds.max.y <= y || !overlapsXZ(item.bounds, x, z, 0)) continue;
      someTriangle(item, () => {
        const { a, b, c } = triangle;
        if (groundRay.intersectTriangle(a, b, c, true, hit) && hit.y > y && hit.y < .13) {
          y = hit.y;
          surface = item.terrain!;
        }
        return y >= item.bounds.max.y - .0001;
      });
    }
    return { height: y, surface };
  }

  function obstaclesNear(x: number, z: number, reach: number) {
    const result = new Set<PropObstacle>();
    for (let i = Math.floor((x - reach) / cellSize); i <= Math.floor((x + reach) / cellSize); i++) {
      for (let j = Math.floor((z - reach) / cellSize); j <= Math.floor((z + reach) / cellSize); j++) {
        for (const item of cells.get(key(i, j)) ?? []) {
          const { min, max } = item.bounds;
          if (max.y < .22 || min.y > 2.75 || !overlapsXZ(item.bounds, x, z, reach)) continue;
          if (max.x - min.x < .04 || max.z - min.z < .04 || max.y - min.y < .08) continue;
          let obstacle = propObstacles.get(item);
          if (!obstacle) {
            obstacle = { x: (min.x + max.x) / 2, z: (min.z + max.z) / 2, yaw: 0, bottom: min.y, top: max.y,
              halfWidth: (max.x - min.x) / 2, halfLength: (max.z - min.z) / 2, material: item.material };
            propObstacles.set(item, obstacle);
          }
          result.add(obstacle);
        }
      }
    }
    return result;
  }

  function blocksScenery(x: number, floor: number, z: number, radius: number) {
    const top = floor + 1.62;
    function blocks(surface: Surface) {
      // Reachable steps may overlap the player's feet as they approach the riser.
      const bottom = floor + (surface.step ? maxStep : .045);
      const footprint = surface.tread ? Math.min(radius, treadReach) : radius;
      const { bounds } = surface;
      if (bounds.max.y <= bottom || bounds.min.y >= top || !overlapsXZ(bounds, x, z, footprint)) return false;
      return someTriangle(surface, () => {
        const { a, b, c } = triangle;
        if (Math.max(a.y, b.y, c.y) <= bottom || Math.min(a.y, b.y, c.y) >= top) return false;
        // Only project the part of the triangle between the player's feet and head.
        polygon[0].copy(a);
        polygon[1].copy(b);
        polygon[2].copy(c);
        const count = clipHeight(polygon, 3, clipped, bottom, true);
        return overlapsCircle(polygon, clipHeight(clipped, count, polygon, top, false), x, z, footprint);
      });
    }
    return doors.some(blocks) || at(x, z).some(blocks);
  }

  function blocksCamera(x: number, y: number, z: number) {
    if (extra?.camera(x, y, z)) return true;
    const radius = .18;
    cameraPoint.set(x, y, z);
    function blocks(surface: Surface) {
      if (surface.bounds.distanceToPoint(cameraPoint) > radius) return false;
      return someTriangle(surface, () => triangle.closestPointToPoint(cameraPoint, hit).distanceToSquared(cameraPoint) <= radius ** 2);
    }
    return doors.some(blocks) || at(x, z).some(blocks);
  }

  function vehicleContact(body: VehicleFootprint, firstHit = false): Contact | undefined {
    const { x, z, yaw, halfWidth, halfLength, bottom, top } = body;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const extentX = halfWidth * Math.abs(cos) + halfLength * Math.abs(sin);
    const extentZ = halfWidth * Math.abs(sin) + halfLength * Math.abs(cos);
    carCandidates.clear();
    for (let col = Math.floor((x - extentX) / cellSize); col <= Math.floor((x + extentX) / cellSize); col++) {
      for (let row = Math.floor((z - extentZ) / cellSize); row <= Math.floor((z + extentZ) / cellSize); row++) {
        for (const surface of cells.get(key(col, row)) ?? []) carCandidates.add(surface);
      }
    }
    for (const door of doors) carCandidates.add(door);
    let contact: Contact | undefined;
    for (const surface of carCandidates) {
      const { min, max } = surface.bounds;
      if (max.y <= bottom || min.y >= top || max.x < x - extentX || min.x > x + extentX || max.z < z - extentZ || min.z > z + extentZ) continue;
      if (someTriangle(surface, () => {
        const { a, b, c } = triangle;
        if (Math.max(a.y, b.y, c.y) <= bottom || Math.min(a.y, b.y, c.y) >= top) return false;
        polygon[0].copy(a);
        polygon[1].copy(b);
        polygon[2].copy(c);
        const count = clipHeight(clipped, clipHeight(polygon, 3, clipped, bottom, true), polygon, top, false);
        for (let i = 0; i < count; i++) {
          const vertex = polygon[i];
          const dx = vertex.x - x, dz = vertex.z - z;
          vertex.set(dx * cos - dz * sin, 0, dx * sin + dz * cos);
        }
        let depth = Infinity, nx = 0, nz = 0;
        // SAT between the chassis rectangle and the height-clipped triangle, in chassis space.
        for (let i = -2; i < count; i++) {
          let ax = Number(i === -2), az = Number(i === -1);
          if (i >= 0) {
            const a = polygon[i], b = polygon[(i + 1) % count];
            const length = Math.hypot(b.x - a.x, b.z - a.z);
            if (length < .00001) continue;
            ax = (b.z - a.z) / length;
            az = (a.x - b.x) / length;
          }
          let lo = Infinity, hi = -Infinity;
          for (let j = 0; j < count; j++) {
            const projection = polygon[j].x * ax + polygon[j].z * az;
            lo = Math.min(lo, projection);
            hi = Math.max(hi, projection);
          }
          const reach = Math.abs(ax) * halfWidth + Math.abs(az) * halfLength;
          const negative = reach - lo, positive = hi + reach;
          const overlap = Math.min(negative, positive);
          if (overlap <= 0) return false;
          if (overlap >= depth) continue;
          depth = overlap;
          nx = positive < negative ? ax : -ax;
          nz = positive < negative ? az : -az;
        }
        if (!contact || depth > contact.depth) {
          // Use a point on the chassis face nearest the obstacle, rather than its center of mass.
          let tangentLo = Infinity, tangentHi = -Infinity;
          for (let j = 0; j < count; j++) {
            const projection = polygon[j].x * nz - polygon[j].z * nx;
            tangentLo = Math.min(tangentLo, projection);
            tangentHi = Math.max(tangentHi, projection);
          }
          const offset = T.MathUtils.clamp(0, tangentLo, tangentHi);
          const distance = Math.abs(nx) * halfWidth + Math.abs(nz) * halfLength - depth / 2;
          const px = -distance * nx + offset * nz, pz = -distance * nz - offset * nx;
          contact = { nx: nx * cos + nz * sin, nz: nz * cos - nx * sin, depth, material: surface.material,
            point: { x: x + px * cos + pz * sin, z: z + pz * cos - px * sin } };
        }
        return firstHit;
      })) break;
    }
    return contact;
  }

  return {
    add, trackDoor, ground, terrain, obstaclesNear, blocksScenery, blocksCamera, vehicleContact,
    blocksBody(x: number, floor: number, z: number, radius: number) {
      return !!extra?.body(x, floor, z, radius) || blocksScenery(x, floor, z, radius);
    },
    push(x: number, y: number, z: number, radius: number, dx: number, dz: number) { extra?.push?.(x, y, z, radius, dx, dz); },
    blocksVehicle(body: VehicleFootprint) { return !!vehicleContact(body, true); },
    setExtraCollision(collision: typeof extra) { extra = collision; },
  };
}

export type WalkWorld = ReturnType<typeof createWalkWorld>;
