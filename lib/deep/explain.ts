import { bestVerifiedExactTime } from "./timing";
import type {
  CommonOpponentEvidence,
  ConnectionPath,
  DeepRankingRow,
  DistanceTimingRow,
  HorseEvidenceReport,
  HorseTimingEvidence,
  PairReport,
} from "./types";
import type { HorseHistory, Racecard, TrackworkEntry } from "../types";

export function buildHorseReports(
  card: Racecard,
  ranking: DeepRankingRow[],
  timingsByHorse: Map<string, DistanceTimingRow[]>,
  pairs: PairReport[],
  histories: HorseHistory[],
  trackwork: Array<{ horseNumber: number; entries: TrackworkEntry[]; note: string }>,
): HorseEvidenceReport[] {
  return ranking.map((row) => {
    const runner = card.runners.find((item) => item.horseId === row.horseId);
    const timings = timingsByHorse.get(row.horseId) ?? [];
    const related = pairs.filter((pair) => pair.horseAId === row.horseId || pair.horseBId === row.horseId);
    const history = histories.find((item) => item.horseId === row.horseId);
    const work = trackwork.find((item) => item.horseNumber === row.horseNumber);
    const above = ranking.filter((item) => item.rank < row.rank);
    const below = ranking.filter((item) => item.rank > row.rank);
    const sameCourseTimings = toTimingEvidence(timings.filter((item) => item.matchLevel === "same-course-distance"));
    const otherCourseExactTimings = toTimingEvidence(timings.filter((item) => item.matchLevel === "exact-distance"));
    const alternativeTimings = toTimingEvidence(
      timings.filter((item) => item.matchLevel === "same-course-comparable" || item.matchLevel === "alternative-distance"),
    );
    const connections = collectConnections(row.horseId, related, card.distanceMetres);
    const supportingRaces = supportingRaceNotes(row, timings, related);
    const contradictingEvidence = contradictingNotes(row, ranking, timings, related, history, runner?.netWeightKg ?? null);
    const strengths = strengthNotes(row, timings, related, runner?.netWeightKg ?? null, history);
    const weaknesses = weaknessNotes(row, timings, related, runner?.netWeightKg ?? null, history);

    return {
      rank: row.rank,
      horseId: row.horseId,
      horseNumber: row.horseNumber,
      horseName: row.horseName,
      jockey: row.jockey,
      trainer: row.trainer,
      whyRank: whyRankNote(row, timings),
      whyAboveBelow: whyAboveBelowNote(row, below, timingsByHorse, pairs),
      whyBelowAbove: whyBelowAboveNote(row, above, timingsByHorse, pairs),
      supportingRaces,
      contradictingEvidence,
      reliability: reliabilityNote(row, timings, related),
      sameCourseTimings,
      otherCourseExactTimings,
      alternativeTimings,
      directH2H: related.filter((pair) => pair.directMeetings.length),
      connections,
      commonOpponents: commonOpponentNotes(row.horseId, related),
      weightComparison: weightNote(runner?.netWeightDisplay ?? (runner?.netWeightKg != null ? `${runner.netWeightKg} kg` : null), history),
      classChange: classChangeNote(runner?.currentClass ?? card.raceClass, history?.runs[0]?.raceClass ?? runner?.previousClass ?? null),
      trackwork: trackworkNotes(work),
      jockeyTrainerMerits: `Jockey ${row.jockey ?? "Data Unavailable"}; trainer ${row.trainer ?? "Data Unavailable"}. Published ride or strike-rate figures were not retrieved for this report, so merits are limited to the declared names and retrieved race records.`,
      strengths,
      weaknesses,
    };
  });
}

function whyRankNote(row: DeepRankingRow, timings: DistanceTimingRow[]): string {
  const same = bestVerifiedExactTime(timings, true);
  const exact = bestVerifiedExactTime(timings, false);
  const timing = same
    ? `First preference was given to the verified same-course, same-distance time ${same.time} at ${same.course} on ${same.date}.`
    : exact
      ? `No verified same-course, same-distance time was found. The best verified exact-distance time is ${exact.time} at ${exact.course} on ${exact.date}.`
      : "No verified individual time at today's distance was retrieved.";
  return `${row.horseName} is ranked ${row.rank} with evidence score ${row.score} and coverage ${Math.round(row.coverage * 100)}%. Ranking gives first preference to verified individual timings at today's course and distance, then verified exact-distance timings on other courses, then the remaining retrieved evidence. ${timing} ${row.reasons.join(" ")}`;
}

function whyAboveBelowNote(
  row: DeepRankingRow,
  below: DeepRankingRow[],
  timingsByHorse: Map<string, DistanceTimingRow[]>,
  pairs: PairReport[],
): string {
  if (!below.length) return `${row.horseName} is ranked last among the analysed field, so there is no horse below this rank.`;
  const notes = below.slice(0, 5).map((other) => compareHorses(row, other, timingsByHorse, pairs, "above"));
  const extra = below.length > 5 ? ` ${below.length - 5} further lower-ranked horses were also analysed.` : "";
  return `${row.horseName} is ranked above ${below.length} horse${below.length === 1 ? "" : "s"}. ${notes.join(" ")}${extra}`;
}

function whyBelowAboveNote(
  row: DeepRankingRow,
  above: DeepRankingRow[],
  timingsByHorse: Map<string, DistanceTimingRow[]>,
  pairs: PairReport[],
): string {
  if (!above.length) return `${row.horseName} is the highest-ranked horse in this analysis, so there is no horse above this rank.`;
  return `${row.horseName} is ranked below ${above.map((item) => `${item.rank}. ${item.horseName}`).join(", ")}. ${above
    .map((other) => compareHorses(other, row, timingsByHorse, pairs, "below"))
    .join(" ")}`;
}

function compareHorses(
  higher: DeepRankingRow,
  lower: DeepRankingRow,
  timingsByHorse: Map<string, DistanceTimingRow[]>,
  pairs: PairReport[],
  perspective: "above" | "below",
): string {
  const higherSame = bestVerifiedExactTime(timingsByHorse.get(higher.horseId) ?? [], true);
  const lowerSame = bestVerifiedExactTime(timingsByHorse.get(lower.horseId) ?? [], true);
  const higherExact = bestVerifiedExactTime(timingsByHorse.get(higher.horseId) ?? [], false);
  const lowerExact = bestVerifiedExactTime(timingsByHorse.get(lower.horseId) ?? [], false);
  const pair = pairs.find(
    (item) =>
      (item.horseAId === higher.horseId && item.horseBId === lower.horseId) ||
      (item.horseAId === lower.horseId && item.horseBId === higher.horseId),
  );
  const parts: string[] = [];
  if (higherSame?.timeSeconds != null && lowerSame?.timeSeconds != null) {
    parts.push(
      `${higher.horseName}'s verified same-course time ${higherSame.time} compares with ${lower.horseName}'s ${lowerSame.time}.`,
    );
  } else if (higherSame?.time && !lowerSame?.time) {
    parts.push(`${higher.horseName} has a verified same-course, same-distance time ${higherSame.time}, while ${lower.horseName} does not.`);
  } else if (!higherSame?.time && lowerSame?.time) {
    parts.push(`${lower.horseName} has a verified same-course time ${lowerSame.time}, but ${higher.horseName} ranks higher on the remaining retrieved evidence.`);
  } else if (higherExact?.time && lowerExact?.time) {
    parts.push(`${higher.horseName}'s best verified exact-distance time ${higherExact.time} compares with ${lower.horseName}'s ${lowerExact.time}.`);
  } else if (higherExact?.time && !lowerExact?.time) {
    parts.push(`${higher.horseName} has a verified exact-distance time ${higherExact.time}; ${lower.horseName}'s exact-distance time is Not Available.`);
  } else {
    parts.push(`Neither horse has a verified exact-distance time, so the rank uses the remaining retrieved evidence.`);
  }
  if (pair) {
    const supported =
      pair.verdict === "inconclusive"
        ? "inconclusive"
        : pair.verdict === "horseA"
          ? pair.horseAName
          : pair.horseBName;
    parts.push(`Pair verdict: ${supported} · confidence ${pair.confidence}.`);
  }
  parts.push(`Evidence scores: ${higher.horseName} ${higher.score}, ${lower.horseName} ${lower.score}.`);
  if (perspective === "above") {
    return `Above ${lower.rank}. ${lower.horseName}: ${parts.join(" ")}`;
  }
  return `Below ${higher.rank}. ${higher.horseName}: ${parts.join(" ")}`;
}

function supportingRaceNotes(row: DeepRankingRow, timings: DistanceTimingRow[], related: PairReport[]): string[] {
  const notes: string[] = [];
  for (const timing of timings.filter((item) => item.timeStatus === "verified" && item.position != null && item.position <= 3).slice(0, 6)) {
    notes.push(
      `${timing.date} ${timing.course} ${timing.distance ?? ""}: finished ${timing.position}${timing.time ? ` in ${timing.time}` : ""}${timing.margin ? `, margin ${timing.margin}` : ""}${timing.weight ? `, weight ${timing.weight}` : ""}.`,
    );
  }
  for (const pair of related) {
    const won = pair.horseAId === row.horseId ? pair.verdict === "horseA" : pair.verdict === "horseB";
    if (!won) continue;
    for (const meeting of pair.directMeetings.slice(0, 2)) {
      notes.push(
        `Direct meeting ${meeting.date} ${meeting.course} ${meeting.distance ?? ""}: ${meeting.horse1Name} pos ${meeting.horse1Position ?? "n/a"}, ${meeting.horse2Name} pos ${meeting.horse2Position ?? "n/a"}.`,
      );
    }
  }
  return notes.length ? notes : ["No supporting historical race with a verified placing or connection was retrieved."];
}

function contradictingNotes(
  row: DeepRankingRow,
  ranking: DeepRankingRow[],
  timings: DistanceTimingRow[],
  related: PairReport[],
  history: HorseHistory | undefined,
  currentWeight: number | null,
): string[] {
  const notes: string[] = [];
  const same = bestVerifiedExactTime(timings, true);
  const faster = ranking
    .filter((item) => item.rank < row.rank)
    .map((item) => ({ item, time: item.bestTiming }))
    .filter((entry) => entry.time);
  if (same && faster.length) {
    notes.push(`Higher-ranked horses also have verified timings: ${faster.map((entry) => `${entry.item.horseName} ${entry.time}`).join("; ")}.`);
  }
  if (!same && !bestVerifiedExactTime(timings, false)) {
    notes.push("No verified individual time at today's distance was retrieved for this horse.");
  }
  for (const pair of related) {
    const lost = pair.horseAId === row.horseId ? pair.verdict === "horseB" : pair.verdict === "horseA";
    if (lost) {
      const other = pair.horseAId === row.horseId ? pair.horseBName : pair.horseAName;
      notes.push(`Retrieved connections currently support ${other} over ${row.horseName}.`);
    }
  }
  const last = history?.runs[0];
  if (currentWeight != null && last?.weightKg != null && currentWeight - last.weightKg >= 1.5) {
    notes.push(`Today's net weight is ${Number((currentWeight - last.weightKg).toFixed(1))} kg heavier than the last retrieved weight.`);
  }
  const recentPoor = history?.runs.slice(0, 3).filter((run) => run.position != null && run.position >= 6) ?? [];
  if (recentPoor.length) {
    notes.push(
      `Recent retrieved finishes include ${recentPoor.map((run) => `${run.date} ${run.course} pos ${run.position}`).join("; ")}.`,
    );
  }
  return notes.length ? notes : ["No contradicting verified race was retrieved within the search limits."];
}

function reliabilityNote(row: DeepRankingRow, timings: DistanceTimingRow[], related: PairReport[]): string {
  const verifiedExact = timings.filter(
    (item) => (item.matchLevel === "same-course-distance" || item.matchLevel === "exact-distance") && item.timeStatus === "verified",
  ).length;
  const estimated = timings.filter((item) => item.timeStatus === "estimated").length;
  const direct = related.filter((pair) => pair.directMeetings.length).length;
  const paths = related.reduce((sum, pair) => sum + pair.paths.length, 0);
  return `Evidence confidence is ${row.confidence}. Coverage ${Math.round(row.coverage * 100)}%. Verified exact-distance timings: ${verifiedExact}. Estimated timings, which are not treated as verified: ${estimated}. Direct meetings with today's field: ${direct}. Retrieved connection paths: ${paths}. ${
    row.sufficientEvidence ? "This horse meets the sufficient-evidence threshold." : "This horse does not meet the sufficient-evidence threshold."
  } Scores are evidence ranks, not winning probabilities.`;
}

function strengthNotes(
  row: DeepRankingRow,
  timings: DistanceTimingRow[],
  related: PairReport[],
  currentWeight: number | null,
  history: HorseHistory | undefined,
): string[] {
  const notes: string[] = [];
  const same = bestVerifiedExactTime(timings, true);
  const exact = bestVerifiedExactTime(timings, false);
  if (same) notes.push(`Verified same-course, same-distance time ${same.time} on ${same.date}.`);
  else if (exact) notes.push(`Verified exact-distance time ${exact.time} at ${exact.course} on ${exact.date}.`);
  const wins = related.filter((pair) => (pair.horseAId === row.horseId ? pair.verdict === "horseA" : pair.verdict === "horseB")).length;
  if (wins) notes.push(`Historical connections supported this horse in ${wins} examined pair${wins === 1 ? "" : "s"}.`);
  const last = history?.runs[0];
  if (currentWeight != null && last?.weightKg != null && last.weightKg - currentWeight >= 1) {
    notes.push(`Today's net weight is ${Number((last.weightKg - currentWeight).toFixed(1))} kg lighter than the last retrieved weight.`);
  }
  const recentWins = history?.runs.slice(0, 5).filter((run) => run.position === 1) ?? [];
  if (recentWins.length) notes.push(`Recent retrieved wins: ${recentWins.map((run) => `${run.date} ${run.course}`).join("; ")}.`);
  return notes.length ? notes : ["No clear strength was established from the retrieved evidence."];
}

function weaknessNotes(
  row: DeepRankingRow,
  timings: DistanceTimingRow[],
  related: PairReport[],
  currentWeight: number | null,
  history: HorseHistory | undefined,
): string[] {
  const notes: string[] = [];
  if (!bestVerifiedExactTime(timings, false)) notes.push("Verified individual time at today's distance: Not Available.");
  const losses = related.filter((pair) => (pair.horseAId === row.horseId ? pair.verdict === "horseB" : pair.verdict === "horseA")).length;
  if (losses) notes.push(`Historical connections currently favour the other horse in ${losses} examined pair${losses === 1 ? "" : "s"}.`);
  const last = history?.runs[0];
  if (currentWeight != null && last?.weightKg != null && currentWeight - last.weightKg >= 1.5) {
    notes.push("Carrying more weight than on the last retrieved run.");
  }
  if (row.confidence === "low") notes.push("Evidence confidence is low because verified timings or connections are limited.");
  return notes.length ? notes : ["No clear weakness was established from the retrieved evidence."];
}

function collectConnections(horseId: string, related: PairReport[], todayDistanceMetres: number | null): ConnectionPath[] {
  const seen = new Set<string>();
  const paths: ConnectionPath[] = [];
  for (const pair of related) {
    for (const path of pair.paths) {
      const key = path.horseIds.join(">");
      const reverse = [...path.horseIds].reverse().join(">");
      if (seen.has(key) || seen.has(reverse)) continue;
      seen.add(key);
      paths.push(path);
    }
  }
  return paths.sort(
    (a, b) => pathExactRank(a, todayDistanceMetres) - pathExactRank(b, todayDistanceMetres) || a.intermediates - b.intermediates,
  );
}

function pathExactRank(path: ConnectionPath, todayDistanceMetres: number | null): number {
  if (!path.steps.length || todayDistanceMetres == null) return 2;
  const ranks = path.steps.map((step) => {
    if (step.distanceMetres == null) return 2;
    if (Math.abs(step.distanceMetres - todayDistanceMetres) <= 50) return 0;
    return 2;
  });
  if (ranks.every((rank) => rank === 0)) return 0;
  if (ranks.some((rank) => rank === 0)) return 1;
  return 2;
}

function commonOpponentNotes(horseId: string, related: PairReport[]): CommonOpponentEvidence[] {
  const notes: CommonOpponentEvidence[] = [];
  const seen = new Set<string>();
  for (const pair of related) {
    const otherId = pair.horseAId === horseId ? pair.horseBId : pair.horseAId;
    const otherName = pair.horseAId === horseId ? pair.horseBName : pair.horseAName;
    for (const path of pair.paths.filter((item) => item.intermediates === 1)) {
      const first = path.steps[0];
      const second = path.steps[1];
      if (!first || !second) continue;
      const opponentId = path.horseIds[1];
      const opponentName = path.horseNames[1];
      if (!opponentId || !opponentName) continue;
      const key = `${opponentId}|${otherId}|${first.raceId}|${second.raceId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const todayHorse = first.horse1Id === horseId || first.horse2Id === horseId ? first : second;
      const otherHorse = first.horse1Id === otherId || first.horse2Id === otherId ? first : second;
      notes.push({
        opponentId,
        opponentName,
        todayHorse,
        otherHorse,
        otherHorseId: otherId,
        otherHorseName: otherName,
      });
    }
  }
  return notes;
}

function toTimingEvidence(rows: DistanceTimingRow[]): HorseTimingEvidence[] {
  return rows.map((row) => ({
    date: row.date,
    course: row.course,
    distance: row.distance,
    raceClass: row.raceClass,
    going: row.going,
    time: row.time,
    timeStatus: row.timeStatus === "unavailable" ? "Not Available" : row.timeStatus,
    estimateMethod: row.estimateMethod,
    position: row.position,
    margin: row.margin,
    weight: row.weight,
    matchLevel: row.matchLevel,
  }));
}

function weightNote(current: string | null, history: HorseHistory | undefined): string {
  const last = history?.runs[0];
  if (!current && last?.weight == null && last?.weightKg == null) {
    return "Current and historical net weight: Data Unavailable.";
  }
  const previous = last?.weightKg != null ? `${last.weightKg} kg` : last?.weight ?? "Data Unavailable";
  const previousDate = last?.date ? ` on ${last.date}` : "";
  if (current && last?.weightKg != null) {
    const currentKg = Number(String(current).replace(/[^\d.]/g, ""));
    if (Number.isFinite(currentKg)) {
      const delta = Number((currentKg - last.weightKg).toFixed(1));
      return `Current net weight ${current}. Last retrieved weight ${previous}${previousDate} (${delta > 0 ? "+" : ""}${delta} kg).`;
    }
  }
  return `Current net weight ${current ?? "Data Unavailable"}. Last retrieved weight ${previous}${previousDate}.`;
}

function classChangeNote(today: string | null, last: string | null): string {
  const todayRank = classRank(today);
  const lastRank = classRank(last);
  if (todayRank != null && lastRank != null) {
    if (todayRank > lastRank) return `Class drop from ${last} to ${today}. A higher class number is an easier grade.`;
    if (todayRank < lastRank) return `Class rise from ${last} to ${today}. A lower class number is a harder grade.`;
    return `Same class ${today}.`;
  }
  return `Class: today ${today ?? "Data Unavailable"}; last retrieved ${last ?? "Data Unavailable"}.`;
}

function classRank(value: string | null): number | null {
  if (!value) return null;
  const india = value.match(/class\s*(\d+)/i);
  if (india) return Number(india[1]);
  const numeric = value.match(/^(\d+)$/);
  if (numeric) return Number(numeric[1]);
  return null;
}

function trackworkNotes(work: { entries: TrackworkEntry[]; note: string } | undefined): string[] {
  if (!work?.entries.length) return [work?.note ?? "Trackwork: Data Unavailable"];
  return [
    work.note,
    ...work.entries.map((entry) => {
      const splits = [entry.timings.m1200, entry.timings.m1000, entry.timings.m800, entry.timings.m600, entry.timings.m400]
        .filter(Boolean)
        .join(" / ");
      return `${entry.date}${entry.venue ? ` ${entry.venue}` : ""}${entry.distance ? ` ${entry.distance}` : ""}${entry.surface ? ` ${entry.surface}` : ""}${
        splits ? ` · ${splits}` : ""
      }${entry.comment ? ` · ${entry.comment}` : ""}`;
    }),
  ];
}
