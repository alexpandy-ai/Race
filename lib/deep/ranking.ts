import type { DeepRankingRow, DistanceTimingRow, EvidenceConfidence, PairReport } from "./types";
import { bestVerifiedExactTime } from "./timing";
import type { HorseHistory, Racecard, TrackworkEntry } from "../types";

export function rankDeepField(
  card: Racecard,
  timingsByHorse: Map<string, DistanceTimingRow[]>,
  pairs: PairReport[],
  histories: HorseHistory[],
  trackwork: Array<{ horseNumber: number; entries: TrackworkEntry[]; note: string }> = [],
): DeepRankingRow[] {
  const rows = card.runners
    .filter((runner) => !runner.scratched)
    .map((runner) => {
      const reasons: string[] = [];
      let score = 0;
      let coverage = 0;
      const timings = timingsByHorse.get(runner.horseId) ?? [];
      const sameCourse = bestVerifiedExactTime(timings, true);
      const exact = bestVerifiedExactTime(timings, false);
      if (sameCourse?.timeSeconds != null) {
        coverage += 0.3;
        const fieldBest = Math.min(
          ...card.runners
            .map((item) => bestVerifiedExactTime(timingsByHorse.get(item.horseId) ?? [], true)?.timeSeconds)
            .filter((value): value is number => value != null),
        );
        const timingScore = Number.isFinite(fieldBest) ? Math.max(0, 100 - ((sameCourse.timeSeconds - fieldBest) / fieldBest) * 400) : 50;
        score += timingScore * 0.3;
        reasons.push(`Verified same-course, same-distance time ${sameCourse.time} at ${sameCourse.course} on ${sameCourse.date}.`);
      } else if (exact?.timeSeconds != null) {
        coverage += 0.22;
        score += 55 * 0.22;
        reasons.push(`Verified exact-distance time ${exact.time} at ${exact.course} on ${exact.date}.`);
      } else {
        reasons.push("Exact-distance verified individual time: Not Available.");
      }

      const related = pairs.filter((pair) => pair.horseAId === runner.horseId || pair.horseBId === runner.horseId);
      const wins = related.filter((pair) =>
        pair.horseAId === runner.horseId ? pair.verdict === "horseA" : pair.verdict === "horseB",
      ).length;
      const direct = related.filter((pair) => pair.directMeetings.length).length;
      if (related.length) {
        coverage += 0.2;
        score += Math.min(100, (wins / related.length) * 100) * 0.2;
        reasons.push(`Historical connections supported this horse in ${wins} of ${related.length} examined pairs, including ${direct} direct meetings.`);
      }

      const history = histories.find((item) => item.horseId === runner.horseId);
      const recent = history?.runs.slice(0, 5).filter((run) => run.position != null) ?? [];
      if (recent.length) {
        coverage += 0.15;
        const avg = recent.reduce((sum, run) => sum + (run.position as number), 0) / recent.length;
        score += Math.max(0, 100 - (avg - 1) * 12) * 0.15;
        reasons.push(`Recent retrieved form average finishing position ${avg.toFixed(1)}.`);
      }

      const lastRun = history?.runs[0];
      if (runner.netWeightKg != null) {
        coverage += 0.1;
        const previousWeight = lastRun?.weightKg;
        if (previousWeight != null) {
          const delta = Number((runner.netWeightKg - previousWeight).toFixed(1));
          score += Math.max(0, 70 - delta * 6) * 0.1;
          reasons.push(
            `Current net weight ${runner.netWeightDisplay ?? runner.netWeightKg}; last retrieved weight ${previousWeight} kg (${delta > 0 ? "+" : ""}${delta} kg).`,
          );
        } else {
          score += 50 * 0.1;
          reasons.push(`Current net weight ${runner.netWeightDisplay ?? runner.netWeightKg}.`);
        }
      }
      if (runner.currentClass || lastRun?.raceClass) {
        coverage += 0.05;
        score += 50 * 0.05;
        reasons.push(
          `Class: today ${runner.currentClass ?? "Data Unavailable"}; last retrieved ${lastRun?.raceClass ?? runner.previousClass ?? "Data Unavailable"}.`,
        );
      }
      const work = trackwork.find((item) => item.horseNumber === runner.number);
      if (work?.entries.length) {
        coverage += 0.08;
        score += 60 * 0.08;
        reasons.push(work.note);
      } else if (work) {
        reasons.push(work.note);
      }
      if (runner.jockey || runner.trainer) {
        coverage += 0.05;
        reasons.push(`Jockey ${runner.jockey ?? "Data Unavailable"}; trainer ${runner.trainer ?? "Data Unavailable"}.`);
      }

      const best = sameCourse ?? exact;
      const bestTimingStatus: DeepRankingRow["bestTimingStatus"] = best?.time ? "verified" : "unavailable";
      return {
        rank: 0,
        horseNumber: runner.number,
        horseName: runner.name,
        horseId: runner.horseId,
        jockey: runner.jockey,
        trainer: runner.trainer,
        bestTiming: best?.time ? `${best.time} · ${best.course} · ${best.date}` : null,
        bestTimingStatus,
        connectionStrength: related.length
          ? `Supported in ${wins} of ${related.length} pairs · ${direct} direct meeting${direct === 1 ? "" : "s"}`
          : "No verified historical connection within search limits",
        confidence: evidenceConfidence(coverage, sameCourse != null, exact != null, direct),
        shortReason: reasons[0] ?? "Evidence ranking from retrieved historical data.",
        sufficientEvidence: hasSufficientEvidence(coverage, sameCourse != null || exact != null, direct),
        score: Number((coverage ? score / coverage : 0).toFixed(1)),
        coverage: Number(coverage.toFixed(2)),
        reasons,
      };
    });

  return rows
    .sort((a, b) => compareRankingRows(a, b, timingsByHorse))
    .map((row, index) => ({ ...row, rank: index + 1 }));
}

function compareRankingRows(
  left: DeepRankingRow,
  right: DeepRankingRow,
  timingsByHorse: Map<string, DistanceTimingRow[]>,
): number {
  const leftKey = timingPreference(timingsByHorse.get(left.horseId) ?? []);
  const rightKey = timingPreference(timingsByHorse.get(right.horseId) ?? []);
  return (
    leftKey.tier - rightKey.tier ||
    leftKey.seconds - rightKey.seconds ||
    right.score - left.score ||
    left.horseNumber - right.horseNumber
  );
}

function timingPreference(timings: DistanceTimingRow[]): { tier: number; seconds: number } {
  const sameCourse = bestVerifiedExactTime(timings, true);
  if (sameCourse?.timeSeconds != null) return { tier: 0, seconds: sameCourse.timeSeconds };
  const exact = bestVerifiedExactTime(timings, false);
  if (exact?.timeSeconds != null) return { tier: 1, seconds: exact.timeSeconds };
  return { tier: 2, seconds: 9999 };
}

export function hasSufficientEvidence(coverage: number, verifiedExactTime: boolean, directMeetings: number): boolean {
  return verifiedExactTime || directMeetings > 0 || coverage >= 0.5;
}

export function evidenceConfidence(
  coverage: number,
  sameCourseVerified: boolean,
  exactVerified: boolean,
  directMeetings: number,
): EvidenceConfidence {
  if (sameCourseVerified && coverage >= 0.7) return "high";
  if (sameCourseVerified || exactVerified || directMeetings > 0 || coverage >= 0.5) return "medium";
  return "low";
}

export function selectTopFive(ranking: DeepRankingRow[]): DeepRankingRow[] {
  return ranking.slice(0, Math.min(5, ranking.length));
}

export function evidenceLimitationNote(ranking: DeepRankingRow[]): string | null {
  const sufficient = ranking.filter((row) => row.sufficientEvidence).length;
  if (ranking.length < 5) {
    return `Only ${ranking.length} declared runner${ranking.length === 1 ? "" : "s"} were available, so fewer than five horses can be displayed.`;
  }
  if (sufficient < 5) {
    return `Data limitation: only ${sufficient} of ${ranking.length} analysed horses have sufficient verified evidence. The five highest-ranked horses are shown, and confidence is reduced where timings or connections are missing.`;
  }
  return null;
}
