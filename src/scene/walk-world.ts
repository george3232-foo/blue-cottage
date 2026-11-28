import * as T from 'three';
import { townGround } from './neighbourhood-streets';
import type { Footprint } from './vehicle-physics';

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
  return { bounds, localBounds, matrix, positions, index: geometry.index, step: tread || bounds.max.y <= .20, tread };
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
    body: (x: number, z: number, radius: number) => boolean;
    camera: (x: number, y: number, z: number) => boolean;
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
  const vehicleBox = new T.Box3();
  const vehicleTriangle = new T.Triangle();
  const carCandidates = new Set<Surface>();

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

  function ground(x: number, z: number, previous: number) {
    let y = townGround;
    const ceiling = previous + maxStep;
    groundRay.origin.set(x, ceiling, z);
    foot.set(x, 0, z);
    for (const surface of at(x, z)) {
      const { bounds } = surface;
      if (!surface.step || bounds.max.y <= y || bounds.min.y > ceiling || !overlapsXZ(bounds, x, z, surface.tread ? treadReach : 0)) continue;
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

  function blocksBody(x: number, floor: number, z: number, radius: number) {
    if (extra?.body(x, z, radius)) return true;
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

  function blocksVehicle(body: Footprint) {
    const { x, z, yaw, halfWidth, halfLength } = body;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const extentX = halfWidth * Math.abs(cos) + halfLength * Math.abs(sin);
    const extentZ = halfWidth * Math.abs(sin) + halfLength * Math.abs(cos);
    vehicleBox.min.set(-halfWidth, townGround + .215, -halfLength);
    vehicleBox.max.set(halfWidth, townGround + 1.48, halfLength);
    carCandidates.clear();
    for (let col = Math.floor((x - extentX) / cellSize); col <= Math.floor((x + extentX) / cellSize); col++) {
      for (let row = Math.floor((z - extentZ) / cellSize); row <= Math.floor((z + extentZ) / cellSize); row++) {
        for (const surface of cells.get(key(col, row)) ?? []) carCandidates.add(surface);
      }
    }
    for (const door of doors) carCandidates.add(door);
    for (const surface of carCandidates) {
      const { min, max } = surface.bounds;
      if (max.y <= vehicleBox.min.y || min.y >= vehicleBox.max.y || max.x < x - extentX || min.x > x + extentX || max.z < z - extentZ || min.z > z + extentZ) continue;
      if (someTriangle(surface, () => {
        for (const axis of ['a', 'b', 'c'] as const) {
          const vertex = triangle[axis];
          const dx = vertex.x - x, dz = vertex.z - z;
          vehicleTriangle[axis].set(dx * cos - dz * sin, vertex.y, dx * sin + dz * cos);
        }
        return vehicleBox.intersectsTriangle(vehicleTriangle);
      })) return true;
    }
    return false;
  }

  return {
    add, trackDoor, ground, blocksBody, blocksCamera, blocksVehicle,
    setExtraCollision(collision: typeof extra) { extra = collision; },
  };
}

export type WalkWorld = ReturnType<typeof createWalkWorld>;
