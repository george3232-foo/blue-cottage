import * as T from 'three';
import type { FleetModel } from './vehicle-catalog';
import { vehiclePaint } from './vehicle-parts';

export type VehicleDamage = { front: number; rear: number; left: number; right: number; steering: number };
type Region = 'front' | 'rear' | 'left' | 'right';
type Skin = { mesh: T.Mesh; clean: T.BufferGeometry; warped?: T.BufferGeometry; toRoot: T.Matrix4; toMesh: T.Matrix4 };
const crackMaterial = new T.LineBasicMaterial({ color: 0xdcf9ff, transparent: true, opacity: .76, depthWrite: false });

export function inspectDamage(root: T.Group) {
  const shell: Skin[] = [];
  const windows: T.Mesh[] = [];
  root.updateWorldMatrix(true, true);
  const inverse = root.matrixWorld.clone().invert();
  root.traverse(node => {
    if (!(node instanceof T.Mesh) || Array.isArray(node.material)) return;
    if (/pressed coachwork|crowned bonnet|rear deck|sculpted side|painted body|side panel|formed body shell/i.test(node.name) ||
      node.parent === root && node.material === vehiclePaint) {
      const toRoot = new T.Matrix4().multiplyMatrices(inverse, node.matrixWorld);
      shell.push({ mesh: node, clean: node.geometry, toRoot, toMesh: toRoot.clone().invert() });
    }
    if (/glass/i.test(node.material.name) && /windshield|windscreen|window|glazing|automotive glass/i.test(node.name)) windows.push(node);
  });

  let signature = '';
  const cracks = new Map<Region, T.LineSegments | undefined>();
  const vertex = new T.Vector3();
  const inverseRoot = new T.Matrix4();
  const ray = new T.Raycaster();
  const local = new T.Vector3(), direction = new T.Vector3(), launch = new T.Vector3();

  function shatter(model: FleetModel, region: Region) {
    if (!windows.length) return;
    root.updateWorldMatrix(true, true);
    inverseRoot.copy(root.matrixWorld).invert();
    const side = region === 'left' || region === 'right';
    const sign = region === 'left' || region === 'rear' ? -1 : 1;
    const across = Math.max(.15, model.width * .29), band = model.height * .27;
    let startY = model.height * .75;
    const n = side ? new T.Vector3(sign, 0, 0) : new T.Vector3(0, 0, sign);
    direction.copy(n).negate().transformDirection(root.matrixWorld);
    let pane: T.Object3D | undefined;
    function onGlass(horizontal: number, vertical: number) {
      const x = side ? sign * (model.width + .35) : horizontal;
      const z = side ? horizontal : n.z * (model.length / 2 + .5);
      launch.set(x, startY + vertical, z).applyMatrix4(root.matrixWorld);
      ray.set(launch, direction);
      const hit = ray.intersectObjects(windows, false)[0];
      if (!hit || (pane && pane !== hit.object)) return;
      if (hit.face && Math.abs(hit.face.normal.clone().transformDirection(hit.object.matrixWorld).dot(direction)) < .12) return;
      pane = hit.object;
      return local.copy(hit.point).applyMatrix4(inverseRoot).addScaledVector(n, .013).clone();
    }
    const points: number[] = [];
    const center = across * .32;
    let origin: T.Vector3 | undefined;
    for (const height of [.75, .83, .67, .59, .90]) {
      startY = model.height * height;
      origin = onGlass(center, 0);
      if (origin) break;
    }
    if (!origin) return;
    let last: T.Vector3 | undefined;
    for (let i = 0; i < 10; i++) {
      const angle = i * (Math.PI * 2 / 10), span = .56 + (i * 7 % 9) * .052;
      const dx = Math.cos(angle) * across, dy = Math.sin(angle) * band;
      const middle = onGlass(center + dx * .44, dy * .42);
      const end = onGlass(center + dx * span, dy * span);
      if (middle) {
        points.push(...origin.toArray(), ...middle.toArray());
        if (end) points.push(...middle.toArray(), ...end.toArray());
        if (last && i % 3) points.push(...last.toArray(), ...middle.toArray());
      }
      last = middle;
    }
    if (!points.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    const crack = new T.LineSegments(geometry, crackMaterial);
    crack.name = 'Cracked automotive glazing';
    crack.renderOrder = 2;
    root.add(crack);
    return crack;
  }

  function reset() {
    signature = '';
    for (const crack of cracks.values()) {
      crack?.removeFromParent();
      crack?.geometry.dispose();
    }
    cracks.clear();
    for (const item of shell) {
      if (!item.warped) continue;
      item.mesh.geometry = item.clean;
      item.warped.dispose();
      item.warped = undefined;
    }
  }

  return {
    reset,
    draw(damage: VehicleDamage, model: FleetModel, visible: boolean) {
      if (!visible) { if (signature) reset(); return; }
      const progress = (value: number) => Math.floor(value * 16) / 16;
      const front = progress(damage.front), rear = progress(damage.rear);
      const left = progress(damage.left), right = progress(damage.right);
      const next = `${front},${rear},${left},${right}`;
      if (next === signature || Math.max(front, rear, left, right) < .06) return;
      signature = next;
      const half = model.width / 2, end = model.length / 2;
      for (const item of shell) {
        const clean = item.clean.getAttribute('position');
        if (!item.warped) item.mesh.geometry = item.warped = item.clean.clone();
        const positions = item.warped.getAttribute('position');
        const cleanColor = item.clean.getAttribute('color'), color = item.warped.getAttribute('color');
        for (let i = 0; i < positions.count; i++) {
          vertex.fromBufferAttribute(clean, i).applyMatrix4(item.toRoot);
          const nose = T.MathUtils.smoothstep(vertex.z / end, .58, 1) * front;
          const tail = T.MathUtils.smoothstep(-vertex.z / end, .57, 1) * rear;
          const side = Math.sign(vertex.x);
          const flank = T.MathUtils.smoothstep(Math.abs(vertex.x / half), .68, 1.02) *
            (1 - T.MathUtils.smoothstep(Math.abs(vertex.z / end), .60, .88)) * (side > 0 ? right : left);
          const buckle = .57 + .43 * Math.sin(vertex.x * 7.8 + vertex.z * 12 + vertex.y * 8);
          vertex.z += (tail - nose) * (model.length > 4.8 ? .28 : .35) * buckle;
          vertex.y += (nose + tail) * .13 * Math.sin(vertex.x * 8 + vertex.z * 7.4);
          vertex.x -= side * flank * .16 * buckle;
          if (cleanColor && color) {
            const scuff = (nose + tail + flank) * Math.max(0, Math.sin(vertex.y * 182 + vertex.z * 17)) ** 8;
            color.setXYZ(i, cleanColor.getX(i) * (1 - scuff * .66), cleanColor.getY(i) * (1 - scuff * .63),
              cleanColor.getZ(i) * (1 - scuff * .59));
          }
          vertex.applyMatrix4(item.toMesh);
          positions.setXYZ(i, vertex.x, vertex.y, vertex.z);
        }
        positions.needsUpdate = true;
        if (color) color.needsUpdate = true;
        item.warped.computeVertexNormals();
        item.warped.computeBoundingSphere();
      }
      for (const region of ['front', 'rear', 'left', 'right'] as const) {
        if (damage[region] >= .375 && !cracks.has(region)) cracks.set(region, shatter(model, region));
      }
    },
  };
}
