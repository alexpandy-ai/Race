import type { ConnectionStep, GraphEdge, GraphNode, HistoricalRaceRecord } from "./types";

export class HorseConnectionGraph {
  readonly nodes = new Map<string, GraphNode>();
  readonly edges: GraphEdge[] = [];
  private readonly adjacency = new Map<string, GraphEdge[]>();
  private readonly edgeKeys = new Set<string>();

  addTodayRunner(horseId: string, horseName: string, todayNumber: number): void {
    this.nodes.set(horseId, { horseId, horseName, todayNumber, todayRunner: true });
  }

  addRace(race: HistoricalRaceRecord): void {
    for (const participant of race.participants) {
      if (!this.nodes.has(participant.horseId)) {
        this.nodes.set(participant.horseId, {
          horseId: participant.horseId,
          horseName: participant.horseName,
          todayNumber: null,
          todayRunner: false,
        });
      }
    }
    for (let i = 0; i < race.participants.length; i += 1) {
      for (let j = i + 1; j < race.participants.length; j += 1) {
        this.addEdge(race, race.participants[i], race.participants[j]);
      }
    }
  }

  neighbors(horseId: string): GraphEdge[] {
    return this.adjacency.get(horseId) ?? [];
  }

  snapshot(): { nodes: GraphNode[]; edges: GraphEdge[] } {
    return { nodes: [...this.nodes.values()], edges: this.edges };
  }

  private addEdge(
    race: HistoricalRaceRecord,
    a: HistoricalRaceRecord["participants"][number],
    b: HistoricalRaceRecord["participants"][number],
  ): void {
    const [horseAId, horseBId] = a.horseId < b.horseId ? [a.horseId, b.horseId] : [b.horseId, a.horseId];
    const key = `${race.raceId}|${horseAId}|${horseBId}`;
    if (this.edgeKeys.has(key)) return;
    this.edgeKeys.add(key);
    const left = a.horseId === horseAId ? a : b;
    const right = a.horseId === horseBId ? a : b;
    const edge: GraphEdge = {
      horseAId,
      horseBId,
      raceId: race.raceId,
      date: race.date,
      course: race.course,
      distance: race.distance,
      distanceMetres: race.distanceMetres,
      raceClass: race.raceClass,
      going: race.going,
      horseAPosition: left.position,
      horseBPosition: right.position,
      horseATime: left.time,
      horseBTime: right.time,
      horseATimeStatus: left.timeStatus,
      horseBTimeStatus: right.timeStatus,
      horseAMargin: left.margin,
      horseBMargin: right.margin,
      horseAWeight: left.weight,
      horseBWeight: right.weight,
      provenance: race.provenance,
    };
    this.edges.push(edge);
    this.pushAdj(horseAId, edge);
    this.pushAdj(horseBId, edge);
  }

  private pushAdj(horseId: string, edge: GraphEdge): void {
    const list = this.adjacency.get(horseId) ?? [];
    list.push(edge);
    this.adjacency.set(horseId, list);
  }
}

export function edgeToStep(edge: GraphEdge, fromId: string, graph: HorseConnectionGraph): ConnectionStep {
  const fromIsA = edge.horseAId === fromId;
  const horse1Id = fromId;
  const horse2Id = fromIsA ? edge.horseBId : edge.horseAId;
  return {
    raceId: edge.raceId,
    date: edge.date,
    course: edge.course,
    distance: edge.distance,
    distanceMetres: edge.distanceMetres,
    raceClass: edge.raceClass,
    going: edge.going,
    horse1Id,
    horse1Name: graph.nodes.get(horse1Id)?.horseName ?? horse1Id,
    horse1Position: fromIsA ? edge.horseAPosition : edge.horseBPosition,
    horse1Time: fromIsA ? edge.horseATime : edge.horseBTime,
    horse1TimeStatus: fromIsA ? edge.horseATimeStatus : edge.horseBTimeStatus,
    horse2Id,
    horse2Name: graph.nodes.get(horse2Id)?.horseName ?? horse2Id,
    horse2Position: fromIsA ? edge.horseBPosition : edge.horseAPosition,
    horse2Time: fromIsA ? edge.horseBTime : edge.horseATime,
    horse2TimeStatus: fromIsA ? edge.horseBTimeStatus : edge.horseATimeStatus,
    margin: fromIsA ? edge.horseBMargin : edge.horseAMargin,
    horse1Weight: fromIsA ? edge.horseAWeight : edge.horseBWeight,
    horse2Weight: fromIsA ? edge.horseBWeight : edge.horseAWeight,
    provenance: edge.provenance,
  };
}
