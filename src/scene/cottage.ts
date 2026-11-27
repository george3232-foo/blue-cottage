import * as T from 'three';
import { batch, type XYZ } from './geometry';
import { makeMaterials } from './materials';
import { buildDoor, buildDormer, buildGableFace, buildPorch, buildShell, buildWindows } from './architecture';
import { buildCanopies, buildChimney, buildCrossRoof, buildDormerRoof, buildMainRoof } from './roof';
import { buildBollard, buildDog, buildGarden, buildHydrant, buildStreetscape, buildTree } from './landscape';
import { buildCafe, cafeCenter, cafeLot } from './cafe';
import type { WalkWorld } from './walk-world';

export type ScenePart = {
  id: string;
  label: string;
  category: string;
  description: string;
  group: T.Group;
  rest: T.Vector3;
  offset: T.Vector3;
};

export type DoorId = 'door' | 'cafe-door';

export function createCottage(walkWorld: WalkWorld) {
  const root = new T.Group();
  root.name = 'Blue Cottage streetscape';
  const m = makeMaterials();
  const parts: ScenePart[] = [];

  function part(id: string, label: string, category: string, description: string, position: XYZ = [0, 0, 0], explode = 1, parent = root) {
    const group = new T.Group();
    group.name = label;
    group.position.set(...position);
    const entry: ScenePart = { id, label, category, description, group, rest: group.position.clone(), offset: new T.Vector3(explode, 0, 0) };
    group.userData.part = entry;
    parent.add(group);
    parts.push(entry);
    return group;
  }

  const street = part('pavement', 'The streetscape', 'Grounds', 'Rounded curb stones, staggered sidewalk joints and narrow strips of grass frame the front of the property.', [0, 0, 0], 0);
  const backdrop = buildStreetscape(street, m);
  batch(backdrop);
  const shell = part('shell', 'Blue clapboard', 'Architecture', 'Overlapping painted boards wrap the cottage. The recessed entry bay has its own corner trim and timber casing.');
  buildShell(shell, m);
  const roof = part('roof', 'Terracotta roof', 'Architecture', 'Each staggered row has individual beveled shingles. Olive moss collects along the ridge and below the chimney.');
  buildMainRoof(roof, m);
  const gable = part('gable', 'The front gable', 'Architecture', 'The large cross-gable projects over a trio of sash windows. A tiny louvered vent sits above them.');
  buildGableFace(gable, m);
  const rake = part('gable-roof', 'Cross-gable roof', 'Architecture', 'The projecting roof has deep rakes layered over its clay-colored drip edges.');
  buildCrossRoof(rake, m);
  const dormer = part('dormer', 'West dormer', 'Architecture', 'A small four-pane sash and blue timber face interrupt the western slope.');
  buildDormer(dormer, m);
  buildDormerRoof(dormer, m);
  const chimney = part('chimney', 'Brick chimney', 'Architecture', 'Staggered clay bricks rise out of a dark apron and end in a slightly overhanging cap.');
  buildChimney(chimney, m);
  const windows = part('windows', 'Sash windows', 'Architecture', 'Inset glazing, warm wooden mullions and painted sills give the windows their depth.');
  buildWindows(windows, m);
  const porch = part('veranda', 'Timber veranda', 'Architecture', 'Turned posts support the canopy, with squared balusters and a little red planter ring on the west side.');
  const stairs = part('stoop', 'Front steps', 'Architecture', 'Five shallow treads connect the paved walk to the recessed front door.');
  buildPorch(porch, stairs, m);
  const westCanopy = part('veranda-roof', 'Veranda roof', 'Architecture', 'Thin, weathered copper pans meet at raised standing seams.');
  const entry = part('awning', 'Entry canopy', 'Architecture', 'A shallow copper hip projects from the façade over the front steps.');
  buildCanopies(westCanopy, entry, m);
  const jamb = part('door-frame', 'Entry casing', 'Architecture', 'The blue jambs and projecting threshold frame the violet-gray door.');
  const door = part('door', 'The front door', 'Architecture', 'Six recessed panels, a brass-colored handle and a small mail slot. The slab moves on its hinge.');
  buildDoor(jamb, door, m);

  const treeInfo = [
    { id: 'west', label: 'West', location: [-5.96, 0, 1.54] as XYZ, east: false },
    { id: 'east', label: 'East', location: [6.14, 0, 1.81] as XYZ, east: true },
  ];
  for (const { id, label, location, east } of treeInfo) {
    const trunk = part(`trunk-${id}`, `${label} tree trunk`, 'Landscape', 'Swept branches and shallow flared roots support the rounded crown.', location, .46);
    const crown = part(`crown-${id}`, `${label} tree canopy`, 'Landscape', 'The layered crown has rounded lobes and finely textured olive-green foliage.', location, .60);
    buildTree(trunk, crown, m, east);
  }
  const garden = part('garden', 'Front planting beds', 'Landscape', 'Tall shrubs flank the stairs. Low olive and rust-red plantings soften the veranda and the sidewalk.', [0, 0, 0], .60);
  buildGarden(garden, m);
  const hydrant = part('hydrant', 'Ochre hydrant', 'Street details', 'An ochre cast-iron barrel with a rust-red bonnet, flanged base and two hose couplings.', [0, .49, 0]);
  buildHydrant(hydrant, m);
  const bollard = part('bollard', 'Concrete bollard', 'Street details', 'A small cylindrical post with a beveled cap stands beside the foot of the steps.');
  buildBollard(bollard, m);
  const dog = part('dog', 'The porch pup', 'Street details', 'A cream-colored puppy peers out from the left side of the steps, with its tail raised.', [-.15, .63, 4.91]);
  buildDog(dog, m);

  const cafe = new T.Group();
  cafe.name = 'Coffee Shop';
  cafe.position.set(...cafeLot);
  root.add(cafe);
  const cafeDoor = buildCafe((id, label, category, description, position, explode) => part(id, label, category, description, position, explode, cafe), m);

  const center = new T.Vector3(.3, 3.24, .65);
  const cafeWorldCenter = new T.Vector3(...cafeCenter).add(cafe.position);
  for (const part of parts) {
    if (part.group !== door && part.group !== cafeDoor) walkWorld.add(part.group, part.group === stairs, [backdrop]);
    const isCafe = part.group.parent === cafe;
    if (isCafe) part.group.traverse(child => { if (child instanceof T.Group) batch(child); });
    else batch(part.group);
    part.group.updateWorldMatrix(true, true);
    part.rest.copy(part.group.position);
    const separation = part.offset.x;
    const bounds = new T.Box3().setFromObject(part.group);
    const assemblyCenter = isCafe ? cafeWorldCenter : center;
    part.offset.copy(bounds.getCenter(new T.Vector3())).sub(assemblyCenter).multiplyScalar(separation * .38);
    if (separation > 0) part.offset.y = Math.max(part.offset.y, .024 - bounds.min.y);
    part.group.userData.sculptRuntime = { componentId: part.id, pivot: part.group.getWorldPosition(new T.Vector3()).toArray(), collider: bounds.getSize(new T.Vector3()).toArray() };
  }
  const doors: Record<DoorId, T.Group> = { door, 'cafe-door': cafeDoor };
  root.userData.sculptRuntime = { units: 'metres', parts: parts.map(({ id, group }) => ({ id, ...group.userData.sculptRuntime })), hinges: Object.keys(doors) };
  return { root, parts, doors, materials: m, backdrop };
}
