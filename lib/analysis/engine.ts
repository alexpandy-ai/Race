import { comparableDistance } from "../time";
import type {
  CollateralNote,
  EvidenceTone,
  FactorScore,
  HeadToHeadMeeting,
  HorseHistory,
  HorseRanking,
  PastRun,
  RaceAnalysis,
  Racecard,
  RaceResult,
  RaceSelections,
  RankingWeights,
  Runner,
  TimingRow,
  TrackworkEntry,
} from "../types";
import { DEFAULT_WEIGHTS } from "../types";

function courseKey(value: string): string {
  return value.replace(/[^a-z]/gi, "").slice(0, 3).toUpperCase();
}

function sameCourse(a: string, b: string): boolean {
  return courseKey(a) === courseKey(b) || a.toLowerCase() === b.toLowerCase();
}

function classRank(value: string | null): number | null {
  if (!value) return null;
  const india = value.match(/class\s*(\d+)/i);
  if (india) return Number(india[1]);
  const uk = value.match(/^(\d+)$/);
  if (uk) return Number(uk[1]);
  return null;
}

export function buildTimings(card: Racecard, histories: HorseHistory[]): TimingRow[] {
  const rows: TimingRow[] = [];
  for (const runner of card.runners) {
    const history = histories.find((item) => item.horseId === runner.horseId || item.name === runner.name);
    if (!history) continue;
    for (const run of history.runs) {
      if (!run.time) continue;
      let matchLevel: TimingRow["matchLevel"] | null = null;
      const sameDist = card.distanceMetres != null && run.distanceMetres != null && Math.abs(card.distanceMetres - run.distanceMetres) <= 50;
      if (sameCourse(run.course, card.courseName) && sameDist && run.raceClass && card.raceClass && run.raceClass === card.raceClass) {
        matchLevel = "course-distance-class";
      } else if (sameCourse(run.course, card.courseName) && sameDist) {
        matchLevel = "course-distance";
      } else if (sameDist) {
        matchLevel = "distance";
      } else if (comparableDistance(card.distanceMetres, run.distanceMetres)) {
        matchLevel = "comparable";
      }
      if (!matchLevel) continue;
      rows.push({
        horseNumber: runner.number,
        horseName: runner.name,
        date: run.date,
        course: run.course,
        distance: run.distance,
        raceClass: run.raceClass,
        time: run.time,
        timeSeconds: run.timeSeconds,
        previousWeight: run.weight,
        currentWeight: runner.netWeightDisplay,
        position: run.position,
        matchLevel,
        provenance: run.provenance,
      });
    }
  }
  return rows.sort((a, b) => (a.timeSeconds ?? 9999) - (b.timeSeconds ?? 9999));
}

export function buildHeadToHead(card: Racecard, histories: HorseHistory[]): HeadToHeadMeeting[] {
  const meetings = new Map<string, HeadToHeadMeeting>();
  const byHorse = new Map(card.runners.map((runner) => [runner.horseId, runner]));
  for (const history of histories) {
    const current = byHorse.get(history.horseId) ?? card.runners.find((runner) => runner.name === history.name);
    if (!current) continue;
    for (const run of history.runs) {
      const key = `${run.date}|${run.course}|${run.raceNumber ?? run.raceId ?? run.distance}`;
      const existing = meetings.get(key) ?? {
        date: run.date,
        course: run.course,
        distance: run.distance,
        raceClass: run.raceClass,
        raceId: run.raceId,
        sameCourseDistance:
          sameCourse(run.course, card.courseName) &&
          card.distanceMetres != null &&
          run.distanceMetres != null &&
          Math.abs(card.distanceMetres - run.distanceMetres) <= 50,
        runners: [],
        weightAdvantage: null,
        provenance: run.provenance,
      };
      existing.runners.push({
        horseNumber: current.number,
        horseName: current.name,
        position: run.position,
        time: run.time,
        margin: run.margin,
        previousWeight: run.weight,
        currentWeight: current.netWeightDisplay,
        previousJockey: run.jockey,
        currentJockey: current.jockey,
      });
      meetings.set(key, existing);
    }
  }
  return [...meetings.values()]
    .filter((item) => item.runners.length >= 2)
    .map((item) => {
      const weights = item.runners
        .map((runner) => Number(String(runner.previousWeight ?? "").replace(/[^\d.]/g, "")))
        .filter((value) => Number.isFinite(value) && value > 0);
      if (weights.length >= 2) {
        const min = Math.min(...weights);
        const favoured = item.runners.find(
          (runner) => Number(String(runner.previousWeight ?? "").replace(/[^\d.]/g, "")) === min,
        );
        item.weightAdvantage = favoured ? `${favoured.horseName} carried the lowest previous weight in this meeting.` : null;
      }
      return item;
    })
    .sort((a, b) => Number(b.sameCourseDistance) - Number(a.sameCourseDistance) || b.date.localeCompare(a.date));
}

export function buildCollateral(card: Racecard, histories: HorseHistory[]): CollateralNote[] {
  const notes: CollateralNote[] = [];
  for (let i = 0; i < card.runners.length; i += 1) {
    for (let j = i + 1; j < card.runners.length; j += 1) {
      const a = card.runners[i];
      const b = card.runners[j];
      const ha = histories.find((item) => item.horseId === a.horseId);
      const hb = histories.find((item) => item.horseId === b.horseId);
      if (!ha || !hb) continue;
      const opponentsA = new Set(ha.runs.map((run) => `${run.date}|${run.course}|${run.raceNumber ?? run.raceId}`));
      const shared: string[] = [];
      for (const run of hb.runs) {
        const key = `${run.date}|${run.course}|${run.raceNumber ?? run.raceId}`;
        if (opponentsA.has(key)) shared.push(`${run.date} ${run.course}`);
      }
      if (!shared.length) continue;
      const aBest = Math.min(...ha.runs.filter((run) => run.position != null).map((run) => run.position as number), 99);
      const bBest = Math.min(...hb.runs.filter((run) => run.position != null).map((run) => run.position as number), 99);
      const stronger = aBest === bBest ? null : aBest < bBest ? a.name : b.name;
      notes.push({
        horseA: a.name,
        horseB: b.name,
        commonOpponents: shared,
        strongerHorse: stronger,
        explanation: stronger
          ? `${stronger} has the stronger finishing record in races that also involved the other horse or the same race keys. Shared meetings: ${shared.join("; ")}.`
          : `${a.name} and ${b.name} share previous race keys (${shared.join("; ")}), with no clear finishing edge from the retrieved records.`,
      });
    }
  }
  return notes.slice(0, 40);
}

function recentScore(runs: PastRun[]): number | null {
  const recent = runs.slice(0, 5).filter((run) => run.position != null);
  if (!recent.length) return null;
  const avg = recent.reduce((sum, run) => sum + (run.position as number), 0) / recent.length;
  return Math.max(0, 100 - (avg - 1) * 12);
}

function timingScore(rows: TimingRow[], horseNumber: number): number | null {
  const mine = rows.filter((row) => row.horseNumber === horseNumber && row.timeSeconds != null);
  if (!mine.length) return null;
  const best = Math.min(...mine.map((row) => row.timeSeconds as number));
  const fieldBest = Math.min(...rows.filter((row) => row.timeSeconds != null).map((row) => row.timeSeconds as number));
  if (!Number.isFinite(best) || !Number.isFinite(fieldBest) || fieldBest <= 0) return null;
  return Math.max(0, 100 - ((best - fieldBest) / fieldBest) * 400);
}

export function rankHorses(
  card: Racecard,
  histories: HorseHistory[],
  timings: TimingRow[],
  h2h: HeadToHeadMeeting[],
  trackwork: RaceAnalysis["trackwork"],
  weights: RankingWeights = DEFAULT_WEIGHTS,
): HorseRanking[] {
  const currentClass = classRank(card.raceClass);
  return card.runners
    .filter((runner) => !runner.scratched)
    .map((runner) => {
      const history = histories.find((item) => item.horseId === runner.horseId || item.name === runner.name);
      const factors: FactorScore[] = [];
      const reasons: string[] = [];
      const disadvantages: string[] = [];

      const tScore = timingScore(timings, runner.number);
      factors.push({
        factor: "Actual course and distance performance",
        weight: weights.courseDistance,
        score: tScore,
        coverage: tScore == null ? 0 : 1,
        note: tScore == null ? "Data Unavailable" : "Verified published times only",
      });
      if (tScore != null && tScore >= 80) reasons.push("Has a competitive verified time at a relevant trip.");

      const h2hWins = h2h.filter((meeting) => {
        const mine = meeting.runners.find((item) => item.horseNumber === runner.number);
        if (!mine || mine.position == null) return false;
        return meeting.runners.some((other) => other.horseNumber !== runner.number && other.position != null && mine.position! < other.position);
      }).length;
      const h2hScore = h2h.length ? Math.min(100, h2hWins * 25) : null;
      factors.push({
        factor: "Direct head-to-head and collateral form",
        weight: weights.headToHead,
        score: h2hScore,
        coverage: h2hScore == null ? 0 : 1,
        note: h2hScore == null ? "Data Unavailable" : `${h2hWins} previous meetings ahead of today's rivals`,
      });
      if (h2hWins) reasons.push(`Previously finished ahead of today's rivals in ${h2hWins} retrieved meeting(s).`);

      const work = trackwork.find((item) => item.horseNumber === runner.number);
      const workScore = work?.entries.length ? Math.min(100, 40 + work.entries.length * 8) : null;
      factors.push({
        factor: "Trackwork",
        weight: weights.trackwork,
        score: workScore,
        coverage: workScore == null ? 0 : 1,
        note: workScore == null ? "Data Unavailable" : work?.note ?? "Recent published work",
      });

      const prevClass = classRank(history?.runs[0]?.raceClass ?? runner.previousClass);
      let classScore: number | null = null;
      if (currentClass != null && prevClass != null) {
        classScore = prevClass < currentClass ? 80 : prevClass === currentClass ? 60 : 45;
        if (prevClass < currentClass) reasons.push("Drops in class from the last retrieved run.");
        if (prevClass > currentClass) disadvantages.push("Rises in class from the last retrieved run.");
      }
      factors.push({
        factor: "Class and rating",
        weight: weights.classRating,
        score: classScore,
        coverage: classScore == null ? 0 : 1,
        note: classScore == null ? "Data Unavailable" : `Current ${card.raceClass ?? "class unpublished"}`,
      });

      const lastWeight = history?.runs[0]?.weightKg ?? null;
      let weightScore: number | null = null;
      if (runner.netWeightKg != null && lastWeight != null) {
        const delta = runner.netWeightKg - lastWeight;
        weightScore = Math.max(0, 70 - delta * 4);
        if (delta < 0) reasons.push(`Carries ${Math.abs(delta).toFixed(1)} kg less than last start.`);
        if (delta > 1) disadvantages.push(`Carries ${delta.toFixed(1)} kg more than last start.`);
      }
      factors.push({
        factor: "Net weight and handicap",
        weight: weights.weight,
        score: weightScore,
        coverage: weightScore == null ? 0 : 1,
        note: runner.netWeightDisplay ?? "Data Unavailable",
      });

      const form = recentScore(history?.runs ?? []);
      factors.push({
        factor: "Recent form",
        weight: weights.recentForm,
        score: form,
        coverage: form == null ? 0 : 1,
        note: runner.lastFive ?? "Data Unavailable",
      });

      factors.push({
        factor: "Jockey merits",
        weight: weights.jockey,
        score: runner.jockey ? 50 : null,
        coverage: runner.jockey ? 0.4 : 0,
        note: runner.jockey ?? "Data Unavailable",
      });
      factors.push({
        factor: "Trainer merits",
        weight: weights.trainer,
        score: runner.trainer ? 50 : null,
        coverage: runner.trainer ? 0.4 : 0,
        note: runner.trainer ?? "Data Unavailable",
      });

      const drawScore = runner.draw != null ? Math.max(20, 80 - runner.draw * 3) : null;
      factors.push({
        factor: "Draw, age and pace",
        weight: weights.drawAgePace,
        score: drawScore,
        coverage: drawScore == null ? 0 : 0.5,
        note: runner.draw != null ? `Draw ${runner.draw}` : "Data Unavailable",
      });
      factors.push({
        factor: "Pedigree",
        weight: weights.pedigree,
        score: runner.sire ? 50 : null,
        coverage: runner.sire ? 0.3 : 0,
        note: runner.sire ? `${runner.sire} / ${runner.dam ?? "dam unavailable"}` : "Actual race form is preferred to pedigree.",
      });

      const usable = factors.filter((factor) => factor.score != null);
      const weightSum = usable.reduce((sum, factor) => sum + factor.weight, 0);
      const winScore = weightSum
        ? usable.reduce((sum, factor) => sum + (factor.score as number) * factor.weight, 0) / weightSum
        : 0;
      const coverage = factors.reduce((sum, factor) => sum + factor.coverage * factor.weight, 0) / 100;
      return {
        horseNumber: runner.number,
        horseName: runner.name,
        winScore: Number(winScore.toFixed(1)),
        topTwoScore: Number(Math.min(100, winScore + 6).toFixed(1)),
        topThreeScore: Number(Math.min(100, winScore + 10).toFixed(1)),
        coverage: Number(coverage.toFixed(2)),
        factors,
        reasons,
        disadvantages,
      };
    })
    .sort((a, b) => b.winScore - a.winScore);
}

export function buildSelections(rankings: HorseRanking[], timings: TimingRow[], trackwork: RaceAnalysis["trackwork"], h2h: HeadToHeadMeeting[]): RaceSelections {
  const first = rankings[0] ?? null;
  const second = rankings[1] ?? null;
  const third = rankings[2] ?? null;
  const coverage = rankings.length ? rankings.reduce((sum, item) => sum + item.coverage, 0) / rankings.length : 0;
  const fastest = timings.find((row) => row.timeSeconds != null);
  const bestWork = [...trackwork].sort((a, b) => b.entries.length - a.entries.length)[0];
  return {
    first,
    second,
    third,
    alternative: rankings[3] ?? null,
    outsider: rankings.length > 4 ? rankings[rankings.length - 1] : null,
    strongestTiming: fastest ? `${fastest.horseName} ${fastest.time} at ${fastest.course} on ${fastest.date}` : null,
    bestTrackwork: bestWork?.entries.length ? bestWork.horseName : null,
    bestHeadToHead: h2h[0]?.runners.slice().sort((a, b) => (a.position ?? 99) - (b.position ?? 99))[0]?.horseName ?? null,
    bestHandicap: [...rankings].sort((a, b) => (b.factors.find((f) => f.factor.startsWith("Net weight"))?.score ?? 0) - (a.factors.find((f) => f.factor.startsWith("Net weight"))?.score ?? 0))[0]?.horseName ?? null,
    bestClass: [...rankings].sort((a, b) => (b.factors.find((f) => f.factor.startsWith("Class"))?.score ?? 0) - (a.factors.find((f) => f.factor.startsWith("Class"))?.score ?? 0))[0]?.horseName ?? null,
    bestJockey: first?.horseName ?? null,
    confidence: coverage >= 0.7 ? "high" : coverage >= 0.4 ? "medium" : "low",
    coverage: Number(coverage.toFixed(2)),
  };
}

export function classNotes(card: Racecard, histories: HorseHistory[]): RaceAnalysis["classNotes"] {
  return card.runners.map((runner) => {
    const history = histories.find((item) => item.horseId === runner.horseId);
    const previous = history?.runs[0]?.raceClass ?? runner.previousClass;
    const current = classRank(card.raceClass);
    const prev = classRank(previous);
    let tone: EvidenceTone = "uncertain";
    let note = "Class comparison: Data Unavailable";
    if (current != null && prev != null) {
      if (prev < current) {
        tone = "favourable";
        note = `Drops from ${previous} to ${card.raceClass}.`;
      } else if (prev > current) {
        tone = "unfavourable";
        note = `Rises from ${previous} to ${card.raceClass}.`;
      } else {
        tone = "uncertain";
        note = `Same class band as last start (${previous}).`;
      }
    }
    return { horseNumber: runner.number, horseName: runner.name, note, tone };
  });
}

export function weightNotes(card: Racecard, histories: HorseHistory[]): RaceAnalysis["weightNotes"] {
  return card.runners.map((runner) => {
    const last = histories.find((item) => item.horseId === runner.horseId)?.runs[0];
    if (runner.netWeightKg == null || last?.weightKg == null) {
      return {
        horseNumber: runner.number,
        horseName: runner.name,
        note: "Weight comparison: Data Unavailable",
        tone: "unavailable" as const,
      };
    }
    const delta = runner.netWeightKg - last.weightKg;
    return {
      horseNumber: runner.number,
      horseName: runner.name,
      note: `Today ${runner.netWeightKg} kg vs last start ${last.weightKg} kg (${delta >= 0 ? "+" : ""}${delta.toFixed(1)} kg). Allowance ${runner.jockeyAllowance ?? "0"}.`,
      tone: delta < 0 ? "favourable" : delta > 1 ? "unfavourable" : "uncertain",
    };
  });
}

export function drawNotes(card: Racecard): RaceAnalysis["drawPaceNotes"] {
  return card.runners.map((runner) => ({
    horseNumber: runner.number,
    horseName: runner.name,
    note: [
      runner.draw != null ? `Draw ${runner.draw} of ${card.runners.length}` : "Draw: Data Unavailable",
      runner.age != null ? `Age ${runner.age}` : "Age: Data Unavailable",
      runner.daysSinceLastRun != null ? `${runner.daysSinceLastRun} days since last run` : null,
      card.trackCondition ? `Track ${card.trackCondition}` : "Track condition: Data Unavailable",
      runner.veterinary ? `Vet: ${runner.veterinary}` : null,
    ]
      .filter(Boolean)
      .join(". "),
    tone: runner.daysSinceLastRun != null && runner.daysSinceLastRun > 90 ? "unfavourable" : "uncertain",
  }));
}

export function pedigreeNotes(card: Racecard): RaceAnalysis["pedigreeNotes"] {
  return card.runners.map((runner) => ({
    horseNumber: runner.number,
    horseName: runner.name,
    note: runner.sire
      ? `Sire ${runner.sire}; dam ${runner.dam ?? "Data Unavailable"}; damsire ${runner.damsire ?? "Data Unavailable"}. Actual race form is used ahead of theoretical suitability.`
      : "Pedigree: Data Unavailable",
  }));
}

export function attachTrackwork(card: Racecard, histories: HorseHistory[], raceWork: TrackworkEntry[]): RaceAnalysis["trackwork"] {
  return card.runners.map((runner) => {
    const history = histories.find((item) => item.horseId === runner.horseId);
    const fromRace = raceWork.filter((entry) => (entry.comment ?? "").toLowerCase().includes(runner.name.toLowerCase()));
    const entries = [...(history?.trackwork ?? []), ...fromRace];
    const surfaces = new Set(entries.map((entry) => (entry.surface ?? "").toLowerCase()).filter(Boolean));
    const mixed = [...surfaces].some((item) => item.includes("sand")) && [...surfaces].some((item) => item.includes("grass") || item.includes("turf"));
    return {
      horseNumber: runner.number,
      horseName: runner.name,
      entries: entries.slice(0, 8),
      note: entries.length
        ? mixed
          ? "Grass and sand workouts are listed separately and are not compared directly."
          : "Recent published trackwork."
        : "Trackwork: Data Unavailable",
    };
  });
}

export function sameDayNotes(results: RaceResult[]): string[] {
  if (!results.length) return ["No completed races from this meeting are available yet."];
  return results.map((result) => {
    const winner = result.rows.find((row) => row.position === 1);
    return winner
      ? `Race ${result.raceNumber} winner ${winner.horseName}${winner.time ? ` in ${winner.time}` : ""}. Earlier success is context only and does not guarantee another win.`
      : `Race ${result.raceNumber} result retrieved.`;
  });
}

export function applyHistoryToCard(card: Racecard, histories: HorseHistory[]): Racecard {
  return {
    ...card,
    runners: card.runners.map((runner) => {
      const history = histories.find((item) => item.horseId === runner.horseId || item.name === runner.name);
      const last = history?.runs[0];
      return {
        ...runner,
        previousClass: last?.raceClass ?? runner.previousClass,
        daysSinceLastRun:
          runner.daysSinceLastRun ??
          (last?.date ? Math.round((Date.parse(card.date) - Date.parse(last.date)) / 86400000) : null),
        sire: runner.sire ?? history?.sire ?? null,
        dam: runner.dam ?? history?.dam ?? null,
      };
    }),
  };
}

export function historiesFromSportingLifeCard(card: Racecard, payload: { rides?: Array<{ horse?: { horse_reference?: { id?: number }; name?: string; previous_results?: Array<{ race_id?: number; date?: string; course_name?: string; distance?: string; weight?: string; position?: number; runner_count?: number; race_class?: string; race_name?: string; going?: string; odds?: string }> } }> } | null): HorseHistory[] {
  if (!payload?.rides) return [];
  return card.runners.map((runner) => {
    const ride = payload.rides?.find((item) => String(item.horse?.horse_reference?.id) === runner.horseId);
    const runs: PastRun[] = (ride?.horse?.previous_results ?? []).map((run) => ({
      date: run.date ?? "",
      course: run.course_name ?? "",
      distance: run.distance ?? null,
      distanceMetres: null,
      raceClass: run.race_class || run.race_name || null,
      raceNumber: null,
      raceId: run.race_id ? String(run.race_id) : null,
      raceName: run.race_name ?? null,
      position: run.position ?? null,
      fieldSize: run.runner_count ?? null,
      jockey: null,
      weight: run.weight ?? null,
      weightKg: null,
      margin: null,
      time: null,
      timeSeconds: null,
      rating: null,
      odds: run.odds ?? null,
      going: run.going ?? null,
      provenance: runner.provenance,
    }));
    return {
      horseId: runner.horseId,
      name: runner.name,
      sire: null,
      dam: null,
      damsire: null,
      rating: null,
      trainer: runner.trainer,
      runs,
      trackwork: [],
      provenance: runner.provenance,
    };
  });
}

export function unusedRunnerGuard(runner: Runner): Runner {
  return runner;
}
