"use client";

import type { ReactNode } from "react";
import type {
  ConnectionPath,
  ConnectionStep,
  DeepAnalysisReport,
  DeepRankingRow,
  HorseEvidenceReport,
  HorseTimingEvidence,
  PairReport,
} from "@/lib/deep/types";
import type { Runner } from "@/lib/types";

type Tone = "positive" | "negative" | "neutral";

export function DeepHorseReport({
  report,
  horse,
  comparePair,
  compareHorseId,
  onBack,
  onCompare,
  onOpenHorse,
}: {
  report: DeepAnalysisReport;
  horse: HorseEvidenceReport;
  comparePair: PairReport | null;
  compareHorseId: string | null;
  onBack: () => void;
  onCompare: (horseId: string | null) => void;
  onOpenHorse: (horseId: string) => void;
}) {
  const runner = report.racecard.runners.find((item) => item.horseId === horse.horseId);
  const rankingRow = report.ranking.find((item) => item.horseId === horse.horseId);
  const others = report.racecard.runners.filter((item) => !item.scratched && item.horseId !== horse.horseId);
  const timings = sortTimings([...horse.sameCourseTimings, ...horse.otherCourseExactTimings, ...horse.alternativeTimings]);

  return (
    <div className="deep-report">
      <div className="deep-report-toolbar">
        <button type="button" className="chip" onClick={onBack}>
          Back to top five
        </button>
        {horse.rank > 5 ? <span className="tone-unavailable">Shown for comparison; outside the displayed top five.</span> : null}
      </div>

      <header className="deep-report-header">
        <h3>
          #{horse.horseNumber} – {horse.horseName}
        </h3>
        <p>Rank {horse.rank}</p>
        <p>
          {na(report.racecard.courseName)} · {na(report.racecard.distance)} · {na(runner?.currentClass ?? report.racecard.raceClass)} ·{" "}
          {na(runner?.netWeightDisplay ?? (runner?.netWeightKg != null ? `${runner.netWeightKg} kg` : null))}
        </p>
        <p>
          Jockey: {na(horse.jockey)} · Trainer: {na(horse.trainer)}
        </p>
      </header>

      <ReportSection title="Performance summary" defaultOpen>
        <SummaryTable report={report} horse={horse} runner={runner} rankingRow={rankingRow} />
      </ReportSection>

      <ReportSection title="Historical timing" defaultOpen>
        <TimingTable rows={timings} />
      </ReportSection>

      <ReportSection title="Deep H2H connections" defaultOpen>
        <ConnectionTable horseId={horse.horseId} paths={horse.connections} todayDistance={report.racecard.distanceMetres} />
      </ReportSection>

      <ReportSection title="Ranking justification" defaultOpen>
        <RankingTable report={report} horse={horse} />
      </ReportSection>

      <ReportSection title="Compare against any runner">
        <div className="deep-report-chips">
          {others.map((item) => (
            <button
              key={item.horseId}
              type="button"
              className={`chip ${compareHorseId === item.horseId ? "chip-active" : ""}`}
              onClick={() => onCompare(compareHorseId === item.horseId ? null : item.horseId)}
            >
              {item.number}. {item.name}
            </button>
          ))}
        </div>
        {comparePair ? (
          <div className="deep-report-compare">
            <PairCompareTable pair={comparePair} horseId={horse.horseId} todayDistance={report.racecard.distanceMetres} />
            <button
              type="button"
              className="chip"
              onClick={() => onOpenHorse(comparePair.horseAId === horse.horseId ? comparePair.horseBId : comparePair.horseAId)}
            >
              Open the other runner&apos;s report
            </button>
          </div>
        ) : (
          <p className="tone-unavailable">Select any declared runner to compare.</p>
        )}
      </ReportSection>
    </div>
  );
}

function ReportSection({ title, defaultOpen = false, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  return (
    <details className="deep-report-section" open={defaultOpen}>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

function SummaryTable({
  report,
  horse,
  runner,
  rankingRow,
}: {
  report: DeepAnalysisReport;
  horse: HorseEvidenceReport;
  runner: Runner | undefined;
  rankingRow: DeepRankingRow | undefined;
}) {
  const rows = summaryRows(report, horse, runner, rankingRow);
  return (
    <div className="table-wrap">
      <table className="data report-table">
        <thead>
          <tr>
            <th>Analysis Factor</th>
            <th>Historical Record</th>
            <th>Comparison</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.factor}>
              <td>{row.factor}</td>
              <td>{row.record}</td>
              <td>{row.comparison}</td>
              <td className={toneClass(row.tone)}>{row.remarks}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TimingTable({ rows }: { rows: HorseTimingEvidence[] }) {
  return (
    <div className="table-wrap">
      <table className="data report-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Course</th>
            <th>Distance</th>
            <th>Class</th>
            <th>Weight</th>
            <th>Position</th>
            <th>Actual Time</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {rows.length ? (
            rows.map((row, index) => {
              const tone = timingTone(row);
              return (
                <tr key={`${row.date}-${row.course}-${row.distance}-${index}`}>
                  <td>{na(row.date)}</td>
                  <td>{na(row.course)}</td>
                  <td>{na(row.distance)}</td>
                  <td>{na(row.raceClass)}</td>
                  <td>{na(row.weight)}</td>
                  <td>{row.position ?? "N/A"}</td>
                  <td>{verifiedTime(row)}</td>
                  <td className={toneClass(tone)}>{timingRemark(row)}</td>
                </tr>
              );
            })
          ) : (
            <tr>
              <td colSpan={8} className="tone-unavailable">
                N/A
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function ConnectionTable({
  horseId,
  paths,
  todayDistance,
}: {
  horseId: string;
  paths: ConnectionPath[];
  todayDistance: number | null;
}) {
  if (!paths.length) {
    return (
      <div className="table-wrap">
        <table className="data report-table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Connection Path</th>
              <th>Race Date</th>
              <th>Course</th>
              <th>Distance</th>
              <th>Positions</th>
              <th>Timings</th>
              <th>Margin</th>
              <th>Weight</th>
              <th>Remarks</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td colSpan={10} className="tone-unavailable">
                N/A
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table className="data report-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Connection Path</th>
            <th>Race Date</th>
            <th>Course</th>
            <th>Distance</th>
            <th>Positions</th>
            <th>Timings</th>
            <th>Margin</th>
            <th>Weight</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {paths.flatMap((path, pathIndex) =>
            path.steps.map((step, stepIndex) => {
              const tone = connectionTone(path, todayDistance);
              return (
                <tr key={`${path.horseIds.join("-")}-${step.raceId}-${stepIndex}`}>
                  {stepIndex === 0 ? <td rowSpan={path.steps.length}>C{pathIndex + 1}</td> : null}
                  {stepIndex === 0 ? <td rowSpan={path.steps.length}>{path.horseNames.join(" → ")}</td> : null}
                  <td>{na(step.date)}</td>
                  <td>{na(step.course)}</td>
                  <td>{na(step.distance)}</td>
                  <td>
                    {step.horse1Name} {step.horse1Position ?? "N/A"} / {step.horse2Name} {step.horse2Position ?? "N/A"}
                  </td>
                  <td>
                    {na(step.horse1Time)} / {na(step.horse2Time)}
                  </td>
                  <td>{na(step.margin)}</td>
                  <td>
                    {na(step.horse1Weight)} / {na(step.horse2Weight)}
                  </td>
                  <td className={toneClass(tone)}>{connectionRemark(path, step, horseId, todayDistance)}</td>
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
    </div>
  );
}

function RankingTable({ report, horse }: { report: DeepAnalysisReport; horse: HorseEvidenceReport }) {
  const selected = report.ranking.find((item) => item.horseId === horse.horseId);
  const selectedRunner = report.racecard.runners.find((item) => item.horseId === horse.horseId);
  const others = report.ranking.filter((item) => item.horseId !== horse.horseId);

  return (
    <div className="table-wrap">
      <table className="data report-table">
        <thead>
          <tr>
            <th>Compared Horse</th>
            <th>Timing Advantage</th>
            <th>H2H Advantage</th>
            <th>Class & Weight</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {others.map((other) => {
            const otherRunner = report.racecard.runners.find((item) => item.horseId === other.horseId);
            const pair = findPair(report.pairs, horse.horseId, other.horseId);
            const rankedAbove = (selected?.rank ?? horse.rank) < other.rank;
            const timing = timingAdvantage(selected, other);
            const h2h = h2hAdvantage(pair, horse.horseId, horse.horseName);
            const classWeight = classWeightCompare(selectedRunner, otherRunner);
            const tone: Tone = rankedAbove ? "positive" : "negative";
            return (
              <tr key={other.horseId}>
                <td>
                  #{other.horseNumber} {other.horseName}
                </td>
                <td className={toneClass(timing.tone)}>{timing.text}</td>
                <td className={toneClass(h2h.tone)}>{h2h.text}</td>
                <td className={toneClass(classWeight.tone)}>{classWeight.text}</td>
                <td className={toneClass(tone)}>
                  {rankedAbove
                    ? `Ranked above: ${rankReason(selected, other)}`
                    : `Ranked below: ${rankReason(other, selected)}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PairCompareTable({
  pair,
  horseId,
  todayDistance,
}: {
  pair: PairReport;
  horseId: string;
  todayDistance: number | null;
}) {
  const verdict =
    pair.verdict === "inconclusive" ? "Inconclusive" : pair.verdict === "horseA" ? pair.horseAName : pair.horseBName;
  const tone: Tone = pair.verdict === "inconclusive" ? "neutral" : (pair.verdict === "horseA" ? pair.horseAId : pair.horseBId) === horseId ? "positive" : "negative";
  return (
    <div className="table-wrap">
      <table className="data report-table">
        <thead>
          <tr>
            <th>Compared Horse</th>
            <th>H2H Advantage</th>
            <th>Direct meetings</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              {pair.horseAName} vs {pair.horseBName}
            </td>
            <td className={toneClass(tone)}>{verdict}</td>
            <td>{pair.directMeetings.length || "N/A"}</td>
            <td className={toneClass(tone)}>Confidence {pair.confidence}</td>
          </tr>
        </tbody>
      </table>
      <ConnectionTable horseId={horseId} paths={pair.paths} todayDistance={todayDistance} />
    </div>
  );
}

function summaryRows(
  report: DeepAnalysisReport,
  horse: HorseEvidenceReport,
  runner: Runner | undefined,
  rankingRow: DeepRankingRow | undefined,
): Array<{ factor: string; record: string; comparison: string; remarks: string; tone: Tone }> {
  const sameBest = bestVerified(horse.sameCourseTimings);
  const exactBest = bestVerified(horse.otherCourseExactTimings);
  const altBest = bestVerified(horse.alternativeTimings);
  const fieldSame = report.ranking
    .map((row) => ({ row, time: verifiedSeconds(report.horseReports.find((item) => item.horseId === row.horseId)?.sameCourseTimings ?? []) }))
    .filter((item) => item.time != null)
    .sort((a, b) => (a.time ?? 9999) - (b.time ?? 9999));
  const fieldBest = fieldSame[0];
  const direct = directRecord(horse);
  const classInfo = classCompare(runner, horse);
  const weightInfo = weightCompare(horse.weightComparison, runner);
  const work = horse.trackwork.filter((note) => !/^Trackwork:/i.test(note) && !/^Recent published/i.test(note) && !/^Grass and sand/i.test(note));
  const otherWork = report.horseReports.filter((item) => item.horseId !== horse.horseId && item.trackwork.some((note) => /\d{4}-\d{2}-\d{2}/.test(note))).length;

  return [
    {
      factor: "Same course and distance",
      record: sameBest ? `${sameBest.time} · ${sameBest.date}` : "N/A",
      comparison: fieldBest ? `Field best ${fieldBest.row.bestTiming ?? "N/A"}` : "N/A",
      remarks: sameBest
        ? fieldBest?.row.horseId === horse.horseId
          ? "Fastest verified timing"
          : `Compared with ${fieldBest?.row.horseName ?? "other runners"}`
        : "No verified same-course time",
      tone: sameBest ? (fieldBest?.row.horseId === horse.horseId ? "positive" : "neutral") : "neutral",
    },
    {
      factor: "Same distance",
      record: exactBest ? `${exactBest.time} · ${exactBest.course}` : "N/A",
      comparison: exactBest ? exactBest.course : "Other racecourses N/A",
      remarks: exactBest ? "Exact-distance timing on another course" : "No other-course exact-distance time",
      tone: exactBest ? "positive" : "neutral",
    },
    {
      factor: "Other distances",
      record: altBest ? `${altBest.time} · ${altBest.distance ?? "N/A"}` : horse.alternativeTimings.length ? "Timing N/A" : "N/A",
      comparison: horse.sameCourseTimings.length || horse.otherCourseExactTimings.length ? "Exact-distance records available" : "Used only if exact distance is missing",
      remarks: horse.alternativeTimings.length ? `${horse.alternativeTimings.length} comparable runs` : "N/A",
      tone: horse.alternativeTimings.length ? "neutral" : "neutral",
    },
    {
      factor: "Direct H2H",
      record: direct.record,
      comparison: direct.comparison,
      remarks: direct.remarks,
      tone: direct.tone,
    },
    {
      factor: "Deep H2H",
      record: horse.connections.length ? `${horse.connections.length} paths` : "N/A",
      comparison: horse.commonOpponents.length ? `${horse.commonOpponents.length} common-opponent links` : "N/A",
      remarks: rankingRow?.connectionStrength ?? "N/A",
      tone: horse.connections.length ? "positive" : "neutral",
    },
    {
      factor: "Class",
      record: classInfo.previous,
      comparison: classInfo.current,
      remarks: classInfo.remarks,
      tone: classInfo.tone,
    },
    {
      factor: "Weight",
      record: weightInfo.previous,
      comparison: weightInfo.current,
      remarks: weightInfo.remarks,
      tone: weightInfo.tone,
    },
    {
      factor: "Trackwork",
      record: work[0] ? work[0].slice(0, 72) : "N/A",
      comparison: otherWork ? `${otherWork} other runners have published work` : "N/A",
      remarks: work.length ? `${work.length} recent entries` : "N/A",
      tone: work.length ? "neutral" : "neutral",
    },
    {
      factor: "Jockey",
      record: "N/A",
      comparison: na(horse.jockey),
      remarks: "Performance record N/A",
      tone: "neutral",
    },
    {
      factor: "Trainer",
      record: "N/A",
      comparison: na(horse.trainer),
      remarks: "Performance record N/A",
      tone: "neutral",
    },
    {
      factor: "Ranking",
      record: String(horse.rank),
      comparison: rankingRow ? `Score ${rankingRow.score}` : "N/A",
      remarks: rankingRow?.shortReason ?? "N/A",
      tone: horse.rank <= 5 ? "positive" : "neutral",
    },
  ];
}

function sortTimings(rows: HorseTimingEvidence[]): HorseTimingEvidence[] {
  return [...rows].sort((a, b) => matchRank(a.matchLevel) - matchRank(b.matchLevel) || b.date.localeCompare(a.date));
}

function matchRank(level: HorseTimingEvidence["matchLevel"]): number {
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

function bestVerified(rows: HorseTimingEvidence[]): HorseTimingEvidence | null {
  const verified = rows.filter((row) => row.time && row.timeStatus === "verified");
  if (!verified.length) return null;
  return [...verified].sort((a, b) => timeSeconds(a.time) - timeSeconds(b.time))[0] ?? null;
}

function verifiedSeconds(rows: HorseTimingEvidence[]): number | null {
  const best = bestVerified(rows);
  return best?.time ? timeSeconds(best.time) : null;
}

function timeSeconds(value: string | null): number {
  if (!value) return 9999;
  const match = value.match(/^(\d+):(\d+(?:\.\d+)?)$/);
  if (!match) return 9999;
  return Number(match[1]) * 60 + Number(match[2]);
}

function verifiedTime(row: HorseTimingEvidence): string {
  if (!row.time) return "N/A";
  if (row.timeStatus === "verified") return row.time;
  return `${row.time} (${row.timeStatus})`;
}

function timingTone(row: HorseTimingEvidence): Tone {
  if (row.timeStatus !== "verified" || !row.time) return "neutral";
  if (row.position != null && row.position <= 3) return "positive";
  if (row.position != null && row.position >= 8) return "negative";
  return "neutral";
}

function timingRemark(row: HorseTimingEvidence): string {
  const match = matchLabel(row.matchLevel);
  if (!row.time) return `${match}; time N/A`;
  if (row.timeStatus !== "verified") return `${match}; ${row.timeStatus}`;
  if (row.position != null && row.position <= 3) return `${match}; placed`;
  if (row.position != null && row.position >= 8) return `${match}; unplaced`;
  return match;
}

function matchLabel(level: HorseTimingEvidence["matchLevel"]): string {
  switch (level) {
    case "same-course-distance":
      return "Same course and distance";
    case "exact-distance":
      return "Same distance";
    case "same-course-comparable":
      return "Same course, comparable distance";
    case "alternative-distance":
      return "Other distance";
    default: {
      const exhaustive: never = level;
      return exhaustive;
    }
  }
}

function directRecord(horse: HorseEvidenceReport): { record: string; comparison: string; remarks: string; tone: Tone } {
  if (!horse.directH2H.length) {
    return { record: "N/A", comparison: "N/A", remarks: "No direct meetings retrieved", tone: "neutral" };
  }
  let wins = 0;
  let losses = 0;
  for (const pair of horse.directH2H) {
    for (const meeting of pair.directMeetings) {
      const self = meeting.horse1Id === horse.horseId ? meeting.horse1Position : meeting.horse2Id === horse.horseId ? meeting.horse2Position : null;
      const other = meeting.horse1Id === horse.horseId ? meeting.horse2Position : meeting.horse1Position;
      if (self == null || other == null) continue;
      if (self < other) wins += 1;
      else if (self > other) losses += 1;
    }
  }
  const tone: Tone = wins > losses ? "positive" : losses > wins ? "negative" : "neutral";
  return {
    record: `${horse.directH2H.length} opponents`,
    comparison: `${wins} wins · ${losses} defeats`,
    remarks: wins === losses ? "Even direct record" : wins > losses ? "Direct H2H advantage" : "Direct H2H disadvantage",
    tone,
  };
}

function classCompare(runner: Runner | undefined, horse: HorseEvidenceReport): { previous: string; current: string; remarks: string; tone: Tone } {
  const current = runner?.currentClass ?? null;
  const previous =
    runner?.previousClass ??
    horse.classChange.match(/last retrieved ([^.]+)/i)?.[1]?.trim() ??
    (/same class/i.test(horse.classChange) ? current : null);
  const remarks = concise(horse.classChange);
  const tone: Tone = /drop|easier/i.test(horse.classChange) ? "positive" : /rise|harder/i.test(horse.classChange) ? "negative" : "neutral";
  return { previous: na(previous), current: na(current), remarks, tone };
}

function weightCompare(text: string, runner: Runner | undefined): { previous: string; current: string; remarks: string; tone: Tone } {
  const previous = text.match(/Last retrieved weight (.+?)(?: on |\()/i)?.[1]?.trim() ?? "N/A";
  const current = runner?.netWeightDisplay ?? (runner?.netWeightKg != null ? `${runner.netWeightKg} kg` : "N/A");
  const delta = text.match(/\(([+-]?\d+(?:\.\d+)?) kg\)/);
  const change = delta ? Number(delta[1]) : null;
  const tone: Tone = change == null ? "neutral" : change < 0 ? "positive" : change > 0 ? "negative" : "neutral";
  const remarks = change == null ? concise(text) : change < 0 ? `${Math.abs(change)} kg lighter` : change > 0 ? `${change} kg heavier` : "Same weight";
  return { previous: na(previous), current: na(current), remarks, tone };
}

function connectionTone(path: ConnectionPath, todayDistance: number | null): Tone {
  if (todayDistance == null) return "neutral";
  const exact = path.steps.every((step) => step.distanceMetres != null && Math.abs(step.distanceMetres - todayDistance) <= 50);
  return exact ? "positive" : "neutral";
}

function connectionRemark(path: ConnectionPath, step: ConnectionStep, horseId: string, todayDistance: number | null): string {
  const exact = todayDistance != null && step.distanceMetres != null && Math.abs(step.distanceMetres - todayDistance) <= 50;
  const selfPos = step.horse1Id === horseId ? step.horse1Position : step.horse2Id === horseId ? step.horse2Position : null;
  const otherPos = step.horse1Id === horseId ? step.horse2Position : step.horse2Id === horseId ? step.horse1Position : null;
  const parts = [
    path.intermediates === 0 ? "Direct" : `${path.intermediates} intermediate`,
    exact ? "exact distance" : "other distance",
  ];
  if (selfPos != null && otherPos != null) {
    parts.push(selfPos < otherPos ? "finished ahead" : selfPos > otherPos ? "finished behind" : "dead heat");
  }
  return parts.join(" · ");
}

function findPair(pairs: PairReport[], horseAId: string, horseBId: string): PairReport | null {
  return pairs.find((pair) => (pair.horseAId === horseAId && pair.horseBId === horseBId) || (pair.horseAId === horseBId && pair.horseBId === horseAId)) ?? null;
}

function timingAdvantage(selected: DeepRankingRow | undefined, other: DeepRankingRow): { text: string; tone: Tone } {
  if (!selected?.bestTiming && !other.bestTiming) return { text: "N/A", tone: "neutral" };
  if (selected?.bestTiming && !other.bestTiming) return { text: `${selected.bestTiming} vs N/A`, tone: "positive" };
  if (!selected?.bestTiming && other.bestTiming) return { text: `N/A vs ${other.bestTiming}`, tone: "negative" };
  const selectedTime = timeSeconds(selected?.bestTiming?.split("·")[0]?.trim() ?? null);
  const otherTime = timeSeconds(other.bestTiming?.split("·")[0]?.trim() ?? null);
  if (selectedTime === otherTime) return { text: `${selected?.bestTiming} = ${other.bestTiming}`, tone: "neutral" };
  if (selectedTime < otherTime) return { text: `${selected?.bestTiming} faster than ${other.bestTiming}`, tone: "positive" };
  return { text: `${selected?.bestTiming} slower than ${other.bestTiming}`, tone: "negative" };
}

function h2hAdvantage(pair: PairReport | null, horseId: string, horseName: string): { text: string; tone: Tone } {
  if (!pair) return { text: "N/A", tone: "neutral" };
  if (pair.verdict === "inconclusive") return { text: "Inconclusive", tone: "neutral" };
  const winnerId = pair.verdict === "horseA" ? pair.horseAId : pair.horseBId;
  return winnerId === horseId ? { text: `${horseName} favoured`, tone: "positive" } : { text: `${winnerId === pair.horseAId ? pair.horseAName : pair.horseBName} favoured`, tone: "negative" };
}

function classWeightCompare(selected: Runner | undefined, other: Runner | undefined): { text: string; tone: Tone } {
  const selectedWeight = selected?.netWeightKg;
  const otherWeight = other?.netWeightKg;
  const weightText =
    selectedWeight != null && otherWeight != null
      ? `${selectedWeight} kg vs ${otherWeight} kg`
      : "Weight N/A";
  const classText = `${na(selected?.currentClass)} vs ${na(other?.currentClass)}`;
  const tone: Tone =
    selectedWeight != null && otherWeight != null ? (selectedWeight < otherWeight ? "positive" : selectedWeight > otherWeight ? "negative" : "neutral") : "neutral";
  return { text: `${classText}; ${weightText}`, tone };
}

function rankReason(higher: DeepRankingRow | undefined, lower: DeepRankingRow | undefined): string {
  if (!higher || !lower) return "N/A";
  if (higher.bestTiming && lower.bestTiming) {
    const higherTime = timeSeconds(higher.bestTiming.split("·")[0]?.trim() ?? null);
    const lowerTime = timeSeconds(lower.bestTiming.split("·")[0]?.trim() ?? null);
    if (higherTime < lowerTime) return `faster verified timing ${higher.bestTiming.split("·")[0]?.trim()} vs ${lower.bestTiming.split("·")[0]?.trim()}`;
  }
  if (higher.bestTiming && !lower.bestTiming) return "verified timing available";
  return `higher evidence rank ${higher.rank} vs ${lower.rank}`;
}

function concise(value: string): string {
  return value.replace(/\s+/g, " ").trim() || "N/A";
}

function na(value: string | number | null | undefined): string {
  if (value == null) return "N/A";
  const text = String(value).trim();
  if (!text || text === "—" || text === "-" || /data unavailable|not available/i.test(text)) return "N/A";
  return text;
}

function toneClass(tone: Tone): string {
  switch (tone) {
    case "positive":
      return "tone-favourable";
    case "negative":
      return "tone-unfavourable";
    case "neutral":
      return "tone-unavailable";
    default: {
      const exhaustive: never = tone;
      return exhaustive;
    }
  }
}
