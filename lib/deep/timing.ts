import { comparableDistance, parseRaceTimeToSeconds } from "../time";
import type { HorseHistory } from "../types";
import type { DistanceTimingRow, HistoricalParticipant, HistoricalRaceRecord } from "./types";

const LENGTH_SECONDS = 0.16;

export function parseMarginLengths(margin: string | null): number | null {
  if (!margin) return null;
  const value = margin.trim().toLowerCase();
  if (!value || value === "-" || value === "—") return 0;
  if (value === "nse" || value === "nose") return 0.05;
  if (value === "shd" || value === "short head") return 0.1;
  if (value === "hd" || value === "head") return 0.2;
  if (value === "nk" || value === "neck") return 0.3;
  if (value === "dist" || value === "distance") return null;
  const mixed = value.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const fraction = value.match(/^(\d+)\/(\d+)$/);
  if (fraction) return Number(fraction[1]) / Number(fraction[2]);
  const numeric = value.match(/^(\d+(?:\.\d+)?)$/);
  if (numeric) return Number(numeric[1]);
  return null;
}

export function applyEstimatedTimes(race: HistoricalRaceRecord): HistoricalRaceRecord {
  const winner = race.participants.find((item) => item.position === 1 && item.timeSeconds != null);
  const winnerSeconds = winner?.timeSeconds;
  if (!winner || winnerSeconds == null) return race;
  return {
    ...race,
    participants: race.participants.map((participant) => {
      if (participant.timeSeconds != null) {
        return { ...participant, timeStatus: participant.timeStatus === "estimated" ? "estimated" : "verified" };
      }
      if (participant.position === 1) {
        return { ...participant, time: winner.time, timeSeconds: winnerSeconds, timeStatus: "verified", estimateMethod: null };
      }
      const lengths = parseMarginLengths(participant.margin);
      if (lengths == null) {
        return {
          ...participant,
          time: null,
          timeSeconds: null,
          timeStatus: "unavailable",
          estimateMethod: null,
        };
      }
      const seconds = Number((winnerSeconds + lengths * LENGTH_SECONDS).toFixed(2));
      return {
        ...participant,
        time: formatSeconds(seconds),
        timeSeconds: seconds,
        timeStatus: "estimated",
        estimateMethod: `Estimated from winner time ${winner.time} plus ${lengths} lengths × ${LENGTH_SECONDS}s. Not a published individual time.`,
      };
    }),
  };
}

export function formatSeconds(total: number): string {
  const minutes = Math.floor(total / 60);
  const seconds = total - minutes * 60;
  return `${minutes}:${seconds.toFixed(2).padStart(5, "0")}`;
}

export function classifyDistanceMatch(
  todayCourse: string,
  todayDistance: number | null,
  course: string,
  distanceMetres: number | null,
): DistanceTimingRow["matchLevel"] | null {
  if (todayDistance == null || distanceMetres == null) return "alternative-distance";
  const sameCourse = courseKey(course) === courseKey(todayCourse) || course.toLowerCase() === todayCourse.toLowerCase();
  const exact = Math.abs(todayDistance - distanceMetres) <= 50;
  if (sameCourse && exact) return "same-course-distance";
  if (exact) return "exact-distance";
  if (sameCourse && comparableDistance(todayDistance, distanceMetres)) return "same-course-comparable";
  if (comparableDistance(todayDistance, distanceMetres) || Math.abs(todayDistance - distanceMetres) <= 400) {
    return "alternative-distance";
  }
  return "alternative-distance";
}

export function timingRowsForHorse(
  horseId: string,
  horseNumber: number,
  horseName: string,
  races: HistoricalRaceRecord[],
  todayCourse: string,
  todayDistance: number | null,
): DistanceTimingRow[] {
  const rows: DistanceTimingRow[] = [];
  for (const race of races) {
    const participant = race.participants.find((item) => item.horseId === horseId);
    if (!participant) continue;
    const matchLevel = classifyDistanceMatch(todayCourse, todayDistance, race.course, race.distanceMetres);
    if (!matchLevel) continue;
    rows.push({
      horseId,
      horseNumber,
      horseName,
      date: race.date,
      course: race.course,
      distance: race.distance,
      distanceMetres: race.distanceMetres,
      raceClass: race.raceClass,
      going: race.going,
      time: participant.time,
      timeSeconds: participant.timeSeconds,
      timeStatus: participant.timeSeconds == null ? "unavailable" : participant.timeStatus,
      estimateMethod: participant.estimateMethod,
      position: participant.position,
      margin: participant.margin,
      weight: participant.weight,
      jockey: participant.jockey,
      trainer: participant.trainer,
      draw: participant.draw,
      matchLevel,
      provenance: race.provenance,
    });
  }
  return rows.sort((a, b) => matchRank(a.matchLevel) - matchRank(b.matchLevel) || (a.timeSeconds ?? 9999) - (b.timeSeconds ?? 9999));
}

export function timingRowsFromHistory(
  history: HorseHistory,
  horseNumber: number,
  todayCourse: string,
  todayDistance: number | null,
): DistanceTimingRow[] {
  const rows: DistanceTimingRow[] = [];
  for (const run of history.runs) {
    const matchLevel = classifyDistanceMatch(todayCourse, todayDistance, run.course, run.distanceMetres);
    if (!matchLevel) continue;
    const published = participantTimeFromPublished(run.time);
    rows.push({
      horseId: history.horseId,
      horseNumber,
      horseName: history.name,
      date: run.date,
      course: run.course,
      distance: run.distance,
      distanceMetres: run.distanceMetres,
      raceClass: run.raceClass,
      going: run.going,
      time: published.time,
      timeSeconds: published.timeSeconds,
      timeStatus: published.timeSeconds == null ? "unavailable" : "verified",
      estimateMethod: null,
      position: run.position,
      margin: run.margin,
      weight: run.weight,
      jockey: run.jockey,
      trainer: history.trainer,
      draw: null,
      matchLevel,
      provenance: run.provenance,
    });
  }
  return rows;
}

export function mergeTimingRows(primary: DistanceTimingRow[], fallback: DistanceTimingRow[]): DistanceTimingRow[] {
  const seen = new Set(primary.map((row) => timingRowKey(row)));
  const extra = fallback.filter((row) => !seen.has(timingRowKey(row)));
  return [...primary, ...extra].sort(
    (a, b) => matchRank(a.matchLevel) - matchRank(b.matchLevel) || (a.timeSeconds ?? 9999) - (b.timeSeconds ?? 9999),
  );
}

export function prioritizeHistoricalRaceIds(
  raceIds: Iterable<string>,
  histories: HorseHistory[],
  todayHorseIds: Set<string>,
  todayCourse: string,
  todayDistance: number | null,
): string[] {
  const todayRunnersByRace = new Map<string, Set<string>>();
  const meta = new Map<string, { course: string; distanceMetres: number | null }>();
  for (const history of histories) {
    for (const run of history.runs) {
      if (!run.raceId) continue;
      if (!meta.has(run.raceId)) meta.set(run.raceId, { course: run.course, distanceMetres: run.distanceMetres });
      if (!todayHorseIds.has(history.horseId)) continue;
      const runners = todayRunnersByRace.get(run.raceId) ?? new Set<string>();
      runners.add(history.horseId);
      todayRunnersByRace.set(run.raceId, runners);
    }
  }

  return [...raceIds].sort((left, right) => raceLoadRank(left) - raceLoadRank(right) || left.localeCompare(right));

  function raceLoadRank(raceId: string): number {
    const shared = (todayRunnersByRace.get(raceId)?.size ?? 0) >= 2;
    const info = meta.get(raceId);
    const match = info ? classifyDistanceMatch(todayCourse, todayDistance, info.course, info.distanceMetres) : null;
    if (shared) return 0;
    if (match === "same-course-distance") return 1;
    if (match === "exact-distance") return 2;
    if (match === "same-course-comparable") return 3;
    return 4;
  }
}

export function verifiedExactDistanceRows(rows: DistanceTimingRow[]): DistanceTimingRow[] {
  return rows.filter(
    (row) =>
      (row.matchLevel === "same-course-distance" || row.matchLevel === "exact-distance") &&
      row.timeStatus === "verified" &&
      row.timeSeconds != null,
  );
}

export function bestVerifiedExactTime(rows: DistanceTimingRow[], preferSameCourse: boolean): DistanceTimingRow | null {
  const pool = verifiedExactDistanceRows(rows).filter((row) => (preferSameCourse ? row.matchLevel === "same-course-distance" : true));
  if (!pool.length) return null;
  return [...pool].sort((a, b) => (a.timeSeconds ?? 9999) - (b.timeSeconds ?? 9999))[0] ?? null;
}

function matchRank(level: DistanceTimingRow["matchLevel"]): number {
  switch (level) {
    case "same-course-distance":
      return 0;
    case "exact-distance":
      return 1;
    case "same-course-comparable":
      return 2;
    case "alternative-distance":
      return 3;
    default: {
      const exhaustive: never = level;
      return exhaustive;
    }
  }
}

function courseKey(value: string): string {
  return value.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase();
}

function timingRowKey(row: DistanceTimingRow): string {
  return `${row.horseId}|${row.date}|${courseKey(row.course)}|${row.distanceMetres ?? row.distance ?? ""}`;
}

export function participantTimeFromPublished(time: string | null): Pick<HistoricalParticipant, "time" | "timeSeconds" | "timeStatus" | "estimateMethod"> {
  const seconds = parseRaceTimeToSeconds(time);
  if (time && seconds != null) {
    return { time, timeSeconds: seconds, timeStatus: "verified", estimateMethod: null };
  }
  return { time: null, timeSeconds: null, timeStatus: "unavailable", estimateMethod: null };
}

