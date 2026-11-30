import { atChunk, keyOf, northApproaches, planChunk, type ChunkPlan } from './city-layout';
import { lanePose, roadGraph, type Lane, type Point, type RoadNode } from './traffic-roads';

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

export function shortestLanes(start: RoadNode, finish: RoadNode, excluded?: string) {
  const pending = new Map([[start.id, start]]);
  const costs = new Map([[start.id, 0]]);
  const previous = new Map<string, Lane>();
  const visited = new Set<string>();
  while (pending.size) {
    let best = Infinity;
    let node = start;
    for (const candidate of pending.values()) {
      const estimate = costs.get(candidate.id)! + distance(candidate, finish);
      if (estimate < best) { node = candidate; best = estimate; }
    }
    if (node.id === finish.id) {
      const path: Lane[] = [];
      for (let edge = previous.get(node.id); edge; edge = previous.get(edge.from.id)) path.push(edge);
      return path.reverse();
    }
    pending.delete(node.id);
    visited.add(node.id);
    for (const edge of node.outgoing) {
      if (visited.has(edge.to.id) || edge.id === excluded) continue;
      const cost = costs.get(node.id)! + distance(node, edge.to);
      if (cost >= (costs.get(edge.to.id) ?? Infinity)) continue;
      costs.set(edge.to.id, cost);
      previous.set(edge.to.id, edge);
      pending.set(edge.to.id, edge.to);
    }
  }
}

export function nearestNode(nodes: Iterable<RoadNode>, point: Point) {
  let best: RoadNode | undefined;
  let closest = Infinity;
  for (const node of nodes) {
    const d = distance(node, point);
    if (d < closest) { best = node; closest = d; }
  }
  return best;
}

function connectHarbor(graph: ReturnType<typeof roadGraph>) {
  for (const [side, [points]] of northApproaches.entries()) {
    const highStreet = graph.nodes.get(keyOf(side, 0));
    const northRoad = graph.nodes.get(keyOf(side, -1));
    if (!highStreet || !northRoad) continue;
    const corner = side ? 38.96 : -38.60;
    const coordinates = [[corner, highStreet.z], [corner, points[0][1]], ...points];
    const between = coordinates.map(([x, z], i): RoadNode => ({
      ...highStreet, id: `harbor:${side}:${i}`, x, z, outgoing: [], signal: false,
    }));
    const path = [highStreet, ...between, northRoad];
    for (const node of between) graph.nodes.set(node.id, node);
    for (let i = 1; i < path.length; i++) {
      for (const [from, to] of [[path[i - 1], path[i]], [path[i], path[i - 1]]]) {
        const length = distance(from, to);
        const dx = (to.x - from.x) / length, dz = (to.z - from.z) / length;
        const lane = { id: `${from.id}>${to.id}`, from, to, start: from, end: to, length, dx, dz,
          yaw: Math.atan2(dx, dz), limit: 4, horizontal: Math.abs(dx) > .5, bays: [] };
        from.outgoing.push(lane);
        graph.lanes.set(lane.id, lane);
      }
    }
  }
}

function snap(lanes: Iterable<Lane>, point: Point) {
  let closest = Infinity;
  let result: { lane: Lane; point: Point } | undefined;
  for (const lane of lanes) {
    const { from, to, dx, dz } = lane;
    const length = distance(from, to);
    const along = Math.max(0, Math.min(length, (point.x - from.x) * dx + (point.z - from.z) * dz));
    const projected = { x: from.x + dx * along, z: from.z + dz * along };
    const d = distance(projected, point);
    if (d < closest) { result = { lane, point: projected }; closest = d; }
  }
  return result;
}

export function createCityNavigation() {
  const cached = new Map<string, ChunkPlan>();
  const maps = new Map<string, ReturnType<typeof region>>();

  function region(a: Point, b: Point, margin: number) {
    const start = atChunk(a.x, a.z), end = atChunk(b.x, b.z);
    const plans = new Map<string, ChunkPlan>();
    const minCol = Math.min(start.col, end.col), minRow = Math.min(start.row, end.row);
    for (let col = minCol - margin; col <= Math.max(start.col, end.col) + margin; col++) {
      for (let row = minRow - margin; row <= Math.max(start.row, end.row) + margin; row++) {
        const key = keyOf(col, row);
        let plan = cached.get(key);
        if (!plan) {
          plan = planChunk(col, row);
          if (cached.size >= 450) cached.delete(cached.keys().next().value!);
          cached.set(key, plan);
        }
        plans.set(key, plan);
      }
    }
    const graph = roadGraph(plans);
    connectHarbor(graph);
    return { ...graph, plans };
  }

  function mapArea(center: Point, radius: number) {
    const a = { x: center.x - radius, z: center.z - radius };
    const b = { x: center.x + radius, z: center.z + radius };
    const start = atChunk(a.x, a.z), end = atChunk(b.x, b.z);
    const key = `${start.col},${start.row}:${end.col},${end.row}`;
    let map = maps.get(key);
    if (!map) {
      map = region(a, b, 1);
      if (maps.size >= 4) maps.delete(maps.keys().next().value!);
      maps.set(key, map);
    }
    return map;
  }

  function route(from: Point, to: Point): Point[] {
    if (distance(from, to) > 1500) return [];
    const graph = region(from, to, 1);
    const start = snap(graph.lanes.values(), from), end = snap(graph.lanes.values(), to);
    if (!start || !end) return [];
    let best = Infinity, result: Point[] = [];
    if (start.lane.id === end.lane.id) {
      best = distance(start.point, end.point);
      result = [from, start.point, end.point, to];
    }
    for (const entry of [start.lane.from, start.lane.to]) {
      for (const exit of [end.lane.from, end.lane.to]) {
        const lanes = shortestLanes(entry, exit);
        if (!lanes) continue;
        const length = distance(start.point, entry) + distance(exit, end.point)
          + lanes.reduce((total, lane) => total + distance(lane.from, lane.to), 0);
        if (length >= best) continue;
        best = length;
        result = [from, start.point, entry, ...lanes.map(lane => lane.to), end.point, to];
      }
    }
    return result.filter((point, index) => !index || distance(result[index - 1], point) > .1);
  }

  return {
    mapArea, route,
    course(nodes: readonly string[]) {
      const graph = region({ x: 0, z: 0 }, { x: 0, z: 0 }, 2);
      return nodes.slice(1).map((node, index) => {
        const lane = graph.lanes.get(`${nodes[index]}>${node}`);
        if (!lane) throw new Error(`Missing course lane ${nodes[index]}>${node}`);
        return { lane: lane.id, start: lanePose(lane, 2), checkpoint: lanePose(lane, lane.length * .60) };
      });
    },
  };
}
