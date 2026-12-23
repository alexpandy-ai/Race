import { getIndiaRaceTrackwork } from "../adapters";
import { attachTrackwork } from "../analysis/engine";
import type { CountryCode, HorseHistory } from "../types";
import type { HistoricalRaceRecord } from "./types";
import { judgePair } from "./collateral";
import { HorseConnectionGraph } from "./graph";
import { buildHorseReports } from "./explain";
import { evidenceLimitationNote, rankDeepField, selectTopFive } from "./ranking";
import { HistoricalRaceRepository } from "./repository";
import { findConnectionPaths, pairCount } from "./search";
import { mergeTimingRows, prioritizeHistoricalRaceIds, timingRowsForHorse, timingRowsFromHistory } from "./timing";
import {
  DEFAULT_DEEP_LIMITS,
  type DeepAnalysisReport,
  type DeepProgress,
  type DeepSearchLimits,
  type DistanceTimingRow,
  type PairReport,
} from "./types";

export async function runDeepAnalysis(
  country: CountryCode,
  date: string,
  courseId: string,
  raceNumber: number,
  options: {
    limits?: Partial<DeepSearchLimits>;
    signal?: AbortSignal;
    onProgress?: (progress: DeepProgress) => void;
    repository?: HistoricalRaceRepository;
  } = {},
): Promise<DeepAnalysisReport | null> {
  const limits = { ...DEFAULT_DEEP_LIMITS, ...options.limits };
  const reportProgress = (stage: string, message: string, pct: number) => {
    options.onProgress?.({ stage, message, pct });
  };
  const repository = options.repository ?? new HistoricalRaceRepository(country, options.signal);
  reportProgress("card", "Loading racecard", 4);
  const card = await repository.loadCard(date, courseId, raceNumber);
  if (!card) return null;

  const limitations: string[] = [];
  if (country === "AU") {
    limitations.push("Racing Australia publishes one winning time per race. Other horses' individual times stay Not Available unless a verified time is present.");
  }
  if (country === "GB" || country === "ZA") {
    limitations.push("Sporting Life publishes winner times. Other horses' individual times stay Not Available unless a verified time is present.");
  }

  const graph = new HorseConnectionGraph();
  const histories: HorseHistory[] = [];
  const runners = card.runners.filter((runner) => !runner.scratched);
  for (const runner of runners) {
    graph.addTodayRunner(runner.horseId, runner.name, runner.number);
  }

  reportProgress("histories", "Loading declared runners' historical performances", 12);
  const raceIds = new Set<string>();
  for (const [index, runner] of runners.entries()) {
    throwIfCancelled(options.signal);
    const history = await repository.loadHistory(runner.horseId, runner.name);
    if (history) {
      histories.push(history);
      for (const run of history.runs) {
        if (run.raceId) raceIds.add(run.raceId);
      }
    } else {
      limitations.push(`${runner.name}: historical performances Data Unavailable.`);
    }
    reportProgress("histories", `Loaded history for ${runner.name}`, 12 + Math.round(((index + 1) / runners.length) * 18));
  }

  const loadedRaces: HistoricalRaceRecord[] = [];
  const pendingHorses = new Map<string, string>();
  const idsByName = new Map<string, string>();
  for (const runner of runners) {
    idsByName.set(normalizeHorseName(runner.name), runner.horseId);
  }
  let depth = 0;
  while (depth <= limits.maxDepth && loadedRaces.length < limits.maxRaces) {
    throwIfCancelled(options.signal);
    const todayHorseIds = new Set(runners.map((runner) => runner.horseId));
    const batch = prioritizeHistoricalRaceIds(raceIds, histories, todayHorseIds, card.courseName, card.distanceMetres)
      .filter((raceId) => loadedRaces.every((race) => race.raceId !== raceId))
      .slice(0, limits.maxRaces - loadedRaces.length);
    if (!batch.length && depth === 0) break;
    reportProgress("races", `Loading historical race fields at depth ${depth}`, 32 + depth * 12);
    for (const [index, raceId] of batch.entries()) {
      throwIfCancelled(options.signal);
      const loaded = await repository.loadRace(raceId);
      const race = loaded ? alignHistoricalRaceIds(loaded, idsByName) : null;
      reportProgress(
        "races",
        `Loaded historical race ${Math.min(loadedRaces.length + 1, limits.maxRaces)} of ${Math.min(batch.length, limits.maxRaces)} at depth ${depth}`,
        32 + depth * 12 + Math.round(((index + 1) / Math.max(batch.length, 1)) * 10),
      );
      if (!race) continue;
      loadedRaces.push(race);
      graph.addRace(race);
      for (const participant of race.participants) {
        if (!runners.some((runner) => runner.horseId === participant.horseId)) {
          pendingHorses.set(participant.horseId, participant.horseName);
        }
      }
      if (loadedRaces.length >= limits.maxRaces) break;
    }

    if (depth === limits.maxDepth) break;
    const nextRaceIds = new Set<string>();
    let horsesFetched = 0;
    for (const [horseId, horseName] of pendingHorses) {
      throwIfCancelled(options.signal);
      if (repository.historyCount() >= limits.maxHorses) {
        limitations.push(`Horse-history search stopped at the configured limit of ${limits.maxHorses} horses.`);
        break;
      }
      const history = await repository.loadHistory(horseId, horseName);
      horsesFetched += 1;
      if (!history) continue;
      histories.push(history);
      for (const run of history.runs) {
        if (run.raceId) nextRaceIds.add(run.raceId);
      }
      reportProgress("expand", `Checked intermediate horse ${horseName}`, 50 + Math.min(20, horsesFetched));
    }
    for (const raceId of nextRaceIds) raceIds.add(raceId);
    pendingHorses.clear();
    depth += 1;
    if (![...raceIds].some((raceId) => loadedRaces.every((race) => race.raceId !== raceId))) break;
  }

  reportProgress("pairs", "Examining every runner pair", 78);
  const timings: DistanceTimingRow[] = [];
  const alternativeTimings: DistanceTimingRow[] = [];
  const timingsByHorse = new Map<string, DistanceTimingRow[]>();
  for (const runner of runners) {
    const history = histories.find((item) => item.horseId === runner.horseId);
    const rows = mergeTimingRows(
      timingRowsForHorse(runner.horseId, runner.number, runner.name, loadedRaces, card.courseName, card.distanceMetres),
      history ? timingRowsFromHistory(history, runner.number, card.courseName, card.distanceMetres) : [],
    );
    timingsByHorse.set(runner.horseId, rows);
    timings.push(...rows.filter((row) => row.matchLevel === "same-course-distance" || row.matchLevel === "exact-distance"));
    alternativeTimings.push(...rows.filter((row) => row.matchLevel === "same-course-comparable" || row.matchLevel === "alternative-distance"));
  }

  const pairs: PairReport[] = [];
  for (let i = 0; i < runners.length; i += 1) {
    for (let j = i + 1; j < runners.length; j += 1) {
      throwIfCancelled(options.signal);
      const a = runners[i];
      const b = runners[j];
      const paths = findConnectionPaths(graph, a.horseId, b.horseId, limits.maxDepth, limits.maxPathsPerPair, card.distanceMetres);
      const judged = judgePair(a.name, b.name, paths);
      pairs.push({
        horseAId: a.horseId,
        horseBId: b.horseId,
        horseAName: a.name,
        horseBName: b.name,
        horseANumber: a.number,
        horseBNumber: b.number,
        examined: true,
        directMeetings: paths.filter((path) => path.intermediates === 0).flatMap((path) => path.steps),
        paths,
        verdict: judged.verdict,
        explanation: judged.explanation,
        confidence: judged.confidence,
      });
    }
  }

  reportProgress("rank", "Building evidence ranking", 92);
  const raceWork = country === "IN" ? await getIndiaRaceTrackwork(card.raceId) : [];
  if (country !== "IN" && !histories.some((history) => history.trackwork.length)) {
    limitations.push("Recent trackwork: Data Unavailable from the current public payload.");
  }
  const trackwork = attachTrackwork(card, histories, raceWork);
  const ranking = rankDeepField(card, timingsByHorse, pairs, histories, trackwork);
  const topFive = selectTopFive(ranking);
  const horseReports = buildHorseReports(card, ranking, timingsByHorse, pairs, histories, trackwork);
  const evidenceLimitation = evidenceLimitationNote(ranking);
  if (evidenceLimitation) limitations.push(evidenceLimitation);
  const strongestTiming = [...timings]
    .filter((row) => row.timeStatus === "verified" && row.timeSeconds != null)
    .sort((a, b) => (a.timeSeconds ?? 9999) - (b.timeSeconds ?? 9999))[0];
  const connectionLeader = [...ranking].sort((a, b) => {
    const aWins = pairs.filter((pair) => (pair.horseAId === a.horseId ? pair.verdict === "horseA" : pair.horseBId === a.horseId && pair.verdict === "horseB")).length;
    const bWins = pairs.filter((pair) => (pair.horseAId === b.horseId ? pair.verdict === "horseA" : pair.horseBId === b.horseId && pair.verdict === "horseB")).length;
    return bWins - aWins;
  })[0];

  reportProgress("done", "Deep analysis complete", 100);
  return {
    country,
    date,
    courseId,
    raceNumber,
    racecard: card,
    limits,
    pairCount: pairCount(runners.length),
    pairsExamined: pairs.length,
    racesLoaded: loadedRaces.length,
    horsesLoaded: repository.historyCount(),
    timings,
    alternativeTimings,
    pairs,
    graph: graph.snapshot(),
    ranking,
    topFive,
    topTwo: ranking.slice(0, 2),
    topThree: ranking.slice(0, 3),
    horseReports,
    sufficientEvidenceCount: ranking.filter((row) => row.sufficientEvidence).length,
    evidenceLimitation,
    strongestTiming: strongestTiming ? `${strongestTiming.horseName} ${strongestTiming.time} at ${strongestTiming.course} on ${strongestTiming.date}` : null,
    strongestConnection: connectionLeader ? `${connectionLeader.horseNumber}. ${connectionLeader.horseName}` : null,
    outsider: ranking.length > 3 ? `${ranking[ranking.length - 1].horseNumber}. ${ranking[ranking.length - 1].horseName}` : null,
    jockeyTrainer: runners.map((runner) => ({
      horseNumber: runner.number,
      horseName: runner.name,
      jockey: runner.jockey,
      trainer: runner.trainer,
    })),
    limitations,
    cancelled: false,
    retrievedAt: new Date().toISOString(),
  };
}

function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error("Cancelled");
    error.name = "AbortError";
    throw error;
  }
}

function normalizeHorseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function alignHistoricalRaceIds(race: HistoricalRaceRecord, idsByName: Map<string, string>): HistoricalRaceRecord {
  return {
    ...race,
    participants: race.participants.map((participant) => {
      const key = normalizeHorseName(participant.horseName);
      const known = idsByName.get(key);
      if (known) return { ...participant, horseId: known };
      idsByName.set(key, participant.horseId);
      return participant;
    }),
  };
}
