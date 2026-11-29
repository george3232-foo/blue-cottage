import * as T from 'three';
import { clayBlock } from './clay';
import { box, cylinder, ellipsoid, random, mesh, sweptBranch, type Surface, type XYZ, type Tint } from './geometry';
import type { Materials } from './materials';

export const facade = {
  left: -4.08, right: 4.34, front: 2.30, back: -3.12, eave: 4.37,
  gableX: .82, gableLeft: -1.25, gableRight: 2.83, gableFront: 3.18, gableTop: 7.765, gableEave: 5.48,
  dormerX: -2.78, dormerFront: 2.66, dormerTop: 6.15, dormerEave: 5.09,
};

const blue = [0x3184b9, 0x348abf, 0x318dc2, 0x3182b6, 0x3591c2, 0x2d82b6, 0x3387b6];
const eastBlue = [0x286a9b, 0x2d71a2, 0x2c73a5, 0x2b6b9d, 0x2e76a5, 0x296c9e];
const teal = [0x39797f, 0x3d817e, 0x386e75, 0x3b8183, 0x408489];
const blueTrim = 0x458eb1;
const walnut = 0x754631;
const darkWood = 0x4b302b;

function carvedTrim(group: T.Group, name: string, size: XYZ, at: XYZ, material: Surface, tint: Tint, roundness: number, bow: number, phase: number) {
  const horizontal = size[0] > size[1];
  return clayBlock(group, name, size, at, material, tint, roundness, horizontal ? [6, 1, 1] : [1, 6, 1], (p, x, y, z) => {
    const t = horizontal ? x : y;
    const cross = horizontal ? y : x;
    const belly = (1 - t * t) * Math.sin(t * 2.3 + phase);
    const wander = bow * (.67 * belly + .22 * t + .20 * cross * Math.sin(t * 4.5 + phase));
    if (horizontal) p.y += wander;
    else p.x += wander;
    p.z += bow * (.43 * (1 - t * t) * Math.cos(t * 2.2 + phase) + .17 * z * Math.sin(t * 5.4));
  });
}

type WallProfile = {
  left: number;
  right: number;
  bottom: number;
  top: number;
  color?: number[];
  peak?: { x: number; y: number };
  opening?: { left: number; right: number; head: number };
  sideInset?: number;
};

function siding(group: T.Group, m: Materials, profile: WallProfile, faceZ: number, axis = 0, axisX = 0) {
  const { left, right, bottom, top, peak, opening, sideInset = 0, color = blue } = profile;
  const rng = random(7463 + Math.round((axisX + faceZ) * 100));
  const wall = new T.Group();
  wall.rotation.y = axis;
  wall.position.set(axisX, 0, faceZ);
  const choose = () => color[Math.floor(rng() * color.length)];
  const draw = (a: number, b: number, h: number, y: number, tint: Tint, face: boolean, phase: number) => {
    if (b - a < .015) return;
    const center = (a + b) / 2;
    const contour = (p: T.Vector3) => {
      if (!peak || y + p.y <= top) return;
      const progress = T.MathUtils.clamp((y + p.y - top) / (peak.y - top), 0, 1);
      p.x = T.MathUtils.clamp(p.x, T.MathUtils.lerp(left, peak.x, progress) - center, T.MathUtils.lerp(right, peak.x, progress) - center);
      p.z -= sideInset * progress;
    };
    if (face) {
      const divisions = Math.max(3, Math.ceil((b - a) * 2.8));
      clayBlock(wall, 'Soft-edged lap board', [b - a, h, .074], [center, y, .015], m.wood, tint, .014 + rng() * .010, [divisions, 1, 1], (p, x, y) => {
        const fromCorner = p.x + center - left;
        const cup = 1 - x * x;
        const curl = .006 * Math.sin(fromCorner * 3.1 + phase) + .004 * Math.cos(fromCorner * 6.4 - phase);
        p.y += .010 * Math.sin(fromCorner * 1.5 + phase) + curl + .006 * y * cup * Math.sin(x * 2.9 + phase);
        p.z += -.013 * y + .009 * cup * Math.sin(fromCorner * 2.3 + phase) + curl * .61;
        p.x += .006 * x * Math.sin(y * 2 + phase);
        contour(p);
      });
    } else {
      const shade = new T.Color(tint).multiplyScalar(.62);
      const board = box(wall, 'Paint behind the lap joint', [b - a, h, .054], [center, y, -.041], m.wood, shade, .006);
      if (!peak || y + h / 2 <= top) return;
      const positions = board.geometry.attributes.position;
      const p = new T.Vector3();
      for (let i = 0; i < positions.count; i++) {
        p.fromBufferAttribute(positions, i);
        contour(p);
        positions.setXYZ(i, p.x, p.y, p.z);
      }
      board.geometry.computeVertexNormals();
    }
  };

  const limit = peak?.y ?? top;
  for (let y = bottom + .045; y < limit;) {
    const pitch = .209 + rng() * .036;
    const h = Math.min(pitch + .024, limit - y);
    if (h < .014) break;
    const mid = y + h / 2;
    const t = peak ? T.MathUtils.clamp((y - top) / (peak.y - top), 0, 1) : 0;
    const a = peak ? T.MathUtils.lerp(left, peak.x, t) : left;
    const b = peak ? T.MathUtils.lerp(right, peak.x, t) : right;
    const intervals = opening && y < opening.head ? [[a, opening.left - .02], [opening.right + .02, b]] : [[a, b]];
    const phase = rng() * 6.28;
    for (const [start, end] of intervals) {
      const joint = start + (end - start) * (.24 + rng() * .48);
      const tint = choose();
      draw(start, end, h, mid, tint, false, phase);
      if (end - start > 2.0 && rng() > .52 && !t) {
        draw(start, joint - .012, h - .012, mid, tint, true, phase);
        draw(joint + .012, end, h - .015, mid + .008 * Math.sin(phase), choose(), true, phase + .36);
      } else {
        draw(start, end, h - .010, mid, tint, true, phase);
      }
    }
    y += pitch;
  }
  wall.updateMatrix();
  for (const child of [...wall.children]) {
    child.applyMatrix4(wall.matrix);
    group.add(child);
  }
}

type WindowProfile = { columns?: number; rows?: number; trim?: number; pane?: number; };

function windowAt(group: T.Group, m: Materials, x: number, y: number, z: number, w: number, h: number, style: WindowProfile = {}) {
  const { columns = 2, rows = 2, trim = blueTrim, pane = 0xb9b0a1 } = style;
  const casing = .087;
  const zFrame = z + .09;
  const wGlass = w - casing * 2;
  const hGlass = h - casing * 2;
  const start = group.children.length;
  const phase = x * 7.3 + y * 6.91;
  box(group, 'Window recess', [w + .02, h + .02, .039], [x, y, z + .033], m.wood, 0x283c45, .012);
  for (const side of [-1, 1]) {
    carvedTrim(group, 'Painted window jamb', [casing * (1.46 + .06 * side), h + .15, .17], [x + side * (w / 2 + .043), y, zFrame - .004], m.wood, trim, .031, .019, phase + side);
    carvedTrim(group, 'Glazed sash side', [.054, h, .12], [x + side * (w / 2 - .045), y, zFrame + .012], m.wood, walnut, .015, .012, phase + side * 1.1);
    carvedTrim(group, 'Glazed sash rail', [w - .07, .058, .112], [x, y + side * (h / 2 - .047), zFrame + .025], m.wood, walnut, .013, .012, phase + side * 2.1);
  }
  carvedTrim(group, 'Window crown', [w + .24, .087, .19], [x, y + h / 2 + .055, zFrame - .02], m.wood, trim, .026, .023, phase);
  carvedTrim(group, 'Rounded projecting sill', [w + .29, .089, .235], [x, y - h / 2 - .051, zFrame + .018], m.wood, trim, .030, .023, phase + 2);
  const paneW = wGlass / columns;
  const paneH = hGlass / rows;
  for (let col = 0; col < columns; col++) {
    for (let row = 0; row < rows; row++) {
      const px = x - wGlass / 2 + paneW * (col + .5);
      const py = y - hGlass / 2 + paneH * (row + .5);
      const tone = new T.Color(pane).multiplyScalar(.92 + row / rows * .22 + col * .03);
      box(group, 'Glazing', [paneW - .011, paneH - .013, .016], [px, py, zFrame - .028], m.dwelling, tone, .005);
      box(group, 'Soft curtain reflection', [paneW * .16, paneH * .91, .004], [px - paneW * .28, py, zFrame - .016], m.dwelling, tone.clone().multiplyScalar(1.10), .002);
    }
  }
  for (let col = 1; col < columns; col++) {
    carvedTrim(group, 'Wood sash mullion', [.042, hGlass + .08, .097], [x - wGlass / 2 + paneW * col, y, zFrame + .015], m.wood, walnut, .013, .014, phase + col);
  }
  for (let row = 1; row < rows; row++) {
    carvedTrim(group, 'Wood sash crossbar', [wGlass + .085, .044, .10], [x, y - hGlass / 2 + paneH * row, zFrame + .019], m.wood, walnut, .012, .012, phase - row);
  }
  const center = new T.Vector3(x, y, z);
  const tilt = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), .014 * Math.sin(phase));
  for (const piece of group.children.slice(start)) {
    piece.position.sub(center).applyQuaternion(tilt).add(center);
    piece.quaternion.premultiply(tilt);
  }
}

function turnColumn(group: T.Group, m: Materials, x: number, z: number, foot: number, head: number, size: number) {
  const height = head - foot;
  const profile = [[.92, 0], [.92, .045], [.74, .053], [.74, .086], [.56, .105], [.50, .145], [.43, .42], [.50, .67], [.64, .8], [.74, .85], [.64, .89], [.82, .93], [.86, .98], [.78, 1]];
  const ceramic = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r * size, y * height)), 20);
  const points = ceramic.attributes.position;
  const phase = x * 1.43 + z;
  for (let i = 0; i < points.count; i++) {
    const px = points.getX(i), py = points.getY(i), pz = points.getZ(i);
    const t = py / height;
    const radial = 1 + .046 * Math.sin(Math.atan2(pz, px) * 3 + t * 3 + phase);
    points.setXYZ(i, px * radial + .024 * Math.sin(t * Math.PI) * Math.sin(t * 4 + phase), py, pz * radial + .020 * Math.sin(t * Math.PI) * Math.cos(t * 3 + phase));
  }
  ceramic.computeVertexNormals();
  mesh(group, 'Turned porch post', ceramic, m.wood, [x, foot, z], 0x97674f);
  for (const [y, s] of [[foot + .04, 2.11], [head - .025, 1.97]]) {
    box(group, 'Squared post collar', [size * s, .085, size * s], [x, y, z], m.wood, 0x85523f, .015);
  }
}

export function buildShell(group: T.Group, m: Materials) {
  const { left, right, front, back, eave, gableLeft, gableRight, gableFront } = facade;
  const cx = (left + right) / 2;
  box(group, 'Foundation plinth', [right - left + .12, .42, front - back + .16], [cx, .20, (front + back) / 2], m.stone, 0x5e5c4f, .047);
  box(group, 'Timber core', [right - left - .07, eave - .44, front - back - .09], [cx, (eave + .44) / 2, (front + back) / 2], m.wood, 0x265870, 0);
  siding(group, m, { left, right: gableLeft + .12, bottom: .39, top: eave, color: teal }, front);
  siding(group, m, { left: gableRight - .07, right, bottom: .39, top: eave, color: eastBlue }, front);
  siding(group, m, { left: -right, right: -left, bottom: .39, top: eave }, back, Math.PI);
  const roofSidePeak = .45;
  siding(group, m, { left: -front, right: -back, bottom: .39, top: eave, peak: { x: roofSidePeak, y: 6.60 }, sideInset: .48 }, 0, Math.PI / 2, right);
  siding(group, m, { left: back, right: front, bottom: .39, top: eave, peak: { x: -roofSidePeak, y: 6.56 }, sideInset: .55, color: teal }, 0, -Math.PI / 2, left);
  siding(group, m, { left: gableLeft, right: gableRight, bottom: .44, top: 3.97, opening: { left: .28, right: 1.43, head: 2.88 } }, gableFront);
  for (const [x, z, color] of [[left, front, 0x408a8e], [right, front, 0x2e7797], [left, back, 0x3b8896], [right, back, 0x367d9b], [gableLeft, gableFront, 0x418da8], [gableRight, gableFront, 0x2c78a0]]) {
    carvedTrim(group, 'Rounded corner trim', [.144, 3.98, .106], [x, 2.40, z], m.wood, color, .031, .025, x * 2 + z);
  }
  for (const x of [gableLeft + .035, gableRight - .045]) {
    const wing = new T.Group();
    siding(wing, m, { left: -gableFront, right: -front, bottom: .45, top: eave }, 0, Math.PI / 2, x);
    group.add(...[...wing.children]);
  }
  box(group, 'Recessed hall backing', [1.16, 2.37, .045], [.855, 1.68, 2.355], m.wood, 0x283d49, .01);
  box(group, 'Hall floor', [1.22, .10, 1], [.855, .555, 2.82], m.wood, darkWood).userData.walkStep = true;
  box(group, 'Entry wall plate', [.24, .145, .035], [1.69, 1.37, 3.254], m.iron, 0x88765d, .013);
  box(group, 'Plate inlay', [.172, .082, .017], [1.69, 1.37, 3.277], m.plain, 0xa29b75, .008);
}

export function buildGableFace(group: T.Group, m: Materials) {
  const { gableLeft, gableRight, gableX, gableFront, gableEave, gableTop } = facade;
  siding(group, m, { left: gableLeft, right: gableRight, bottom: 3.92, top: gableEave, peak: { x: gableX, y: gableTop } }, gableFront);
  for (const x of [gableLeft, gableRight]) {
    carvedTrim(group, 'Upper corner board', [.132, 1.21, .105], [x, 4.56, gableFront + .025], m.wood, blueTrim, .025, .026, x * 2);
  }
  box(group, 'Attic vent surround', [.36, .372, .06], [gableX, 6.48, gableFront + .065], m.wood, 0x3e4246, .016);
  for (let i = 0; i < 5; i++) {
    const slat = box(group, 'Attic louver', [.289, .037, .038], [gableX, 6.346 + i * .060, gableFront + .107], m.wood, i % 2 ? 0x554247 : 0x42333b, .006);
    slat.rotation.x = -.28;
  }
}

export function buildDormer(group: T.Group, m: Materials) {
  const { dormerX: x, dormerFront: z, dormerTop: top, dormerEave: eave } = facade;
  siding(group, m, { left: x - .62, right: x + .62, bottom: 4.50, top: eave, peak: { x, y: top } }, z);
  for (const side of [-1, 1]) {
    box(group, 'Inset dormer cheek', [.108, .51, 1.23], [x + side * .59, 4.83, z - .61], m.wood, blueTrim);
    box(group, 'Dormer casing edge', [.095, .67, .09], [x + side * .59, 4.86, z + .04], m.wood, blueTrim);
  }
  windowAt(group, m, x, 5.07, z + .035, .68, .71);
  box(group, 'Dormer sill apron', [1.39, .09, .13], [x, 4.54, z + .024], m.wood, 0x1c566d);
}

export function buildWindows(group: T.Group, m: Materials) {
  const { gableX, gableFront, front, back, left, right } = facade;
  windowAt(group, m, gableX, 5.38, gableFront + .04, .89, 1.32);
  for (const side of [-1, 1]) windowAt(group, m, gableX + side * .94, 5.21, gableFront + .04, .42, .95, { columns: 1, pane: 0xa4aca9 });
  windowAt(group, m, -3.02, 2.10, front + .04, .84, 1.07, { trim: 0x2c6d70, pane: 0x9e8165 });
  windowAt(group, m, -1.98, 2.10, front + .04, .78, 1.08, { trim: 0x306e73, pane: 0xb19576 });
  windowAt(group, m, -.19, 2.23, gableFront + .04, .53, 1.08, { trim: 0x407f94, pane: 0xa69584 });
  windowAt(group, m, 2.08, 2.28, gableFront + .04, .62, .99, { trim: 0x306e79, pane: 0x927b65 });
  windowAt(group, m, 3.32, 2.04, front + .04, .77, .96, { trim: 0x2b6d88, pane: 0xa29682 });

  for (const [x, z, angle] of [[left, -.94, -Math.PI / 2], [right, -.62, Math.PI / 2], [-2.01, back, Math.PI], [1.96, back, Math.PI]]) {
    const frame = new T.Group();
    windowAt(frame, m, 0, 2.32, .035, .87, 1.14, { pane: 0x99917e });
    windowAt(frame, m, 0, 4.07, .035, .66, .76, { pane: 0xa5aa9f });
    frame.position.set(x, 0, z);
    frame.rotation.y = angle;
    frame.updateMatrix();
    for (const child of [...frame.children]) {
      child.applyMatrix4(frame.matrix);
      group.add(child);
    }
  }
}

export function buildDoor(frame: T.Group, door: T.Group, m: Materials) {
  const x = .845;
  const z = facade.gableFront + .09;
  const w = 1.00;
  const bottom = .565;
  const h = 2.24;
  const y = bottom + h / 2;
  const color = 0x777889;
  carvedTrim(frame, 'Oak floor threshold', [1.25, .072, .42], [x, bottom - .025, z + .02], m.wood, 0x685046, .025, .014, 2).userData.walkStep = true;
  for (const side of [-1, 1]) {
    carvedTrim(frame, 'Recessed entry jamb', [.138, h + .115, .201], [x + side * .573, y + .02, z + .004], m.wood, 0x2f7189, .023, .024, side * 1.8);
    box(frame, 'Door stop', [.048, h + .03, .083], [x + side * .51, y + .013, z + .074], m.wood, 0x413b4c, .01);
  }
  carvedTrim(frame, 'Slightly bowed door lintel', [1.28, .146, .24], [x, bottom + h + .055, z], m.wood, 0x3c7187, .029, .027, .8);
  door.position.set(x - w / 2, bottom, z + .045);
  box(door, 'Hinged door slab', [w, h, .115], [w / 2, h / 2, 0], m.wood, 0x696775, .015);
  for (const [yl, ph] of [[.48, .72], [1.23, .48], [1.82, .48]]) {
    for (const side of [-1, 1]) {
      const xp = w / 2 + side * .19;
      const phase = side * 5.2 + yl * 7.4;
      carvedTrim(door, 'Raised panel frame', [.355, ph, .04], [xp, yl, .064], m.wood, 0x575768, .020, .009, phase);
      const panel = carvedTrim(door, 'Rounded panel field', [.252, ph - .093, .048], [xp, yl + .005, .080], m.wood, color, .026, .011, phase);
      panel.rotation.z = .012 * Math.sin(phase);
    }
  }
  for (const t of [.18, 1.92]) box(door, 'Bronze hinge', [.08, .128, .025], [.036, t, .075], m.iron, 0x65514a, .008);
  box(door, 'Mail slot surround', [.51, .059, .026], [.51, 1.05, .079], m.iron, 0x816c60, .012);
  box(door, 'Mail slot', [.40, .021, .016], [.51, 1.05, .095], m.plain, 0x3f3731, .003);
  box(door, 'Handle backplate', [.072, .161, .029], [.85, 1.02, .075], m.iron, 0x8b6d51, .013);
  ellipsoid(door, 'Bronze door knob', [.068, .045, .046], [.825, 1.048, .12], m.iron, 0x9d7b53);
}

export function buildPorch(porch: T.Group, steps: T.Group, m: Materials) {
  const rng = random(135);
  const deckY = .625;
  const planks = [0x6e5443, 0x7f5e48, 0x755745, 0x8d6d52, 0x6b5346];
  box(porch, 'Veranda foundation', [3.68, .41, 2.16], [-2.73, .246, 3.33], m.wood, 0x51473b, .024);
  for (let n = 0; n < 17; n++) {
    const plank = box(porch, 'Veranda deck plank', [.211, .114, 2.15 + rng() * .07], [-4.43 + n * .217 + (rng() - .5) * .015, deckY - .052 + (rng() - .5) * .016, 3.39], m.wood, planks[n % planks.length], .018);
    plank.rotation.y = (rng() - .5) * .018;
  }
  for (let n = 0; n < 3; n++) {
    carvedTrim(porch, 'Veranda face boards', [3.63, .13, .082], [-2.76, .16 + n * .139, 4.491], m.wood, planks[n + 1], .022, .042, n * 1.8);
  }
  box(porch, 'Entry deck slab', [3.48, .21, 1.93], [.99, .511, 3.93], m.stone, 0x8d7560, .026).userData.walkStep = true;
  for (const x of [-.58, 2.59]) {
    box(porch, 'Entry column plinth', [.43, 1.055, .47], [x, 1.096, 4.46], m.stone, 0x53707b, .031);
    carvedTrim(porch, 'Painted column seat', [.47, .12, .52], [x, 1.68, 4.46], m.wood, 0x346f7f, .026, .018, x);
    turnColumn(porch, m, x, 4.46, 1.706, 3.52, .16);
    sweptBranch(porch, 'Curved post brace', [[x, 3.24, 4.45], [x + .02, 3.41, 4.34], [x + .024, 3.51, 4.18], [x, 3.54, 4.01]], [.043, .054, .051, .042], m.wood, walnut);
  }
  turnColumn(porch, m, -4.52, 4.35, .62, 3.55, .185);
  turnColumn(porch, m, -4.52, 2.60, .62, 3.76, .127);
  carvedTrim(porch, 'Long veranda lintel', [3.46, .19, .18], [-2.84, 3.53, 4.27], m.wood, 0x644334, .033, .047, 1.1);
  carvedTrim(porch, 'Entry canopy lintel', [3.52, .197, .194], [.98, 3.55, 4.44], m.wood, 0x5d3930, .028, .043, 1.7);
  for (const [x, y, z] of [[-3.58, 1.56, 4.454], [-1.825, 1.56, 4.454]]) {
    carvedTrim(porch, 'Bowed top porch rail', [1.79, .135, .152], [x, y + .115, z], m.wood, 0x9d7664, .037, .028, 4 + x);
    carvedTrim(porch, 'Bottom porch rail', [1.78, .107, .119], [x, .726, z], m.wood, 0x79553d, .026, .024, 2 + x);
  }
  for (let n = 0; n < 13; n++) {
    const x = -4.36 + n * .263 + (rng() - .5) * .033;
    const baluster = carvedTrim(porch, 'Rounded wood baluster', [.091 + rng() * .030, .94, .112], [x, 1.191, 4.452 + (rng() - .5) * .015], m.wood, planks[Math.floor(rng() * planks.length)], .023, .013, n * 2.3);
    baluster.rotation.z = (rng() - .5) * .052;
  }
  carvedTrim(porch, 'Newel', [.191, 1.11, .177], [-3.15, 1.149, 4.462], m.wood, 0x9e7565, .029, .021, 3.2).rotation.z = .019;

  const planter = mesh(porch, 'Rust-red hanging planter ring', new T.TorusGeometry(.24, .023, 8, 38), m.iron, [-4.68, 1.85, 4.48], 0xd84b32);
  planter.rotation.z = -.13;
  cylinder(porch, 'Small terracotta pot', .10, .163, .115, [-4.68, 1.695, 4.48], m.tile, 0xc47944);
  ellipsoid(porch, 'Planter leaves', [.152, .055, .123], [-4.68, 1.761, 4.48], m.leaves, 0x718137);
  for (let i = 0; i < 5; i++) {
    const y = .601 - i * .118 + .008 * Math.sin(i * 2.1);
    const front = 4.78 + i * .152;
    carvedTrim(steps, 'Stoop riser', [2.66 + i * .018, .137, .62], [.879, y - .066, front - .23], m.stone, i % 2 ? 0x856e65 : 0x7b665f, .026, .015, i * 1.43);
    carvedTrim(steps, 'Soft molded tread edge', [2.72 + i * .016, .067, .245], [.879, y + .002, front], m.stone, 0x937a71, .023, .027, i * 1.43);
  }
  for (const [x, z] of [[-4.54, 4.41], [.32, 4.46], [3.22, 4.38]]) {
    sweptBranch(porch, 'Bent metal hook', [[x, 3.53, z], [x, 3.36, z + .01], [x + .047, 3.31, z + .028], [x + .082, 3.37, z + .031]], [.026, .018, .014, .008], m.iron, 0x957b55);
  }
}
