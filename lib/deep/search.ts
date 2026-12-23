import { edgeToStep, type HorseConnectionGraph } from "./graph";
import type { ConnectionPath, GraphEdge } from "./types";

interface QueueItem {
  horseId: string;
  path: string[];
  edges: GraphEdge[];
}

export function findConnectionPaths(
  graph: HorseConnectionGraph,
  startId: string,
  goalId: string,
  maxIntermediates: number,
  maxPaths: number,
  todayDistanceMetres: number | null = null,
): ConnectionPath[] {
  if (startId === goalId) return [];
  const found: ConnectionPath[] = [];
  const seenPathKeys = new Set<string>();
  const queue: QueueItem[] = [{ horseId: startId, path: [startId], edges: [] }];
  const bestDepth = new Map<string, number>([[startId, 0]]);

  while (queue.length && found.length < maxPaths) {
    const current = queue.shift();
    if (!current) break;
    const intermediates = current.path.length - 1;
    if (intermediates > maxIntermediates) continue;
    const neighbors = [...graph.neighbors(current.horseId)].sort(
      (left, right) => distancePriority(left.distanceMetres, todayDistanceMetres) - distancePriority(right.distanceMetres, todayDistanceMetres),
    );
    for (const edge of neighbors) {
      const nextId = edge.horseAId === current.horseId ? edge.horseBId : edge.horseAId;
      if (current.path.includes(nextId)) continue;
      const nextPath = [...current.path, nextId];
      const nextEdges = [...current.edges, edge];
      if (nextId === goalId) {
        const key = nextPath.join(">");
        const reverse = [...nextPath].reverse().join(">");
        if (seenPathKeys.has(key) || seenPathKeys.has(reverse)) continue;
        seenPathKeys.add(key);
        found.push({
          horseIds: nextPath,
          horseNames: nextPath.map((id) => graph.nodes.get(id)?.horseName ?? id),
          intermediates: nextPath.length - 2,
          steps: nextEdges.map((item, index) => edgeToStep(item, nextPath[index], graph)),
        });
        continue;
      }
      const nextIntermediates = nextPath.length - 1;
      if (nextIntermediates > maxIntermediates) continue;
      const previous = bestDepth.get(nextId);
      if (previous != null && previous < nextIntermediates) continue;
      bestDepth.set(nextId, nextIntermediates);
      queue.push({ horseId: nextId, path: nextPath, edges: nextEdges });
    }
  }

  return found.sort(
    (a, b) =>
      a.intermediates - b.intermediates ||
      pathDistancePriority(a, todayDistanceMetres) - pathDistancePriority(b, todayDistanceMetres),
  );
}

function distancePriority(distanceMetres: number | null, todayDistanceMetres: number | null): number {
  if (todayDistanceMetres == null || distanceMetres == null) return 2;
  if (Math.abs(distanceMetres - todayDistanceMetres) <= 50) return 0;
  if (Math.abs(distanceMetres - todayDistanceMetres) <= 200) return 1;
  return 2;
}

function pathDistancePriority(path: ConnectionPath, todayDistanceMetres: number | null): number {
  if (!path.steps.length) return 2;
  const ranks = path.steps.map((step) => distancePriority(step.distanceMetres, todayDistanceMetres));
  if (ranks.every((rank) => rank === 0)) return 0;
  if (ranks.some((rank) => rank === 0)) return 1;
  return 2;
}

export function pairCount(runnerCount: number): number {
  return (runnerCount * (runnerCount - 1)) / 2;
}
