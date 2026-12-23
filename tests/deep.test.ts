import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseIndiaHorseHistory, parseIndiaOneRaceResult } from "../lib/adapters/india-parse";
import { judgePair } from "../lib/deep/collateral";
import { buildHorseReports } from "../lib/deep/explain";
import { HorseConnectionGraph } from "../lib/deep/graph";
import { evidenceLimitationNote, rankDeepField, selectTopFive } from "../lib/deep/ranking";
import { findConnectionPaths, pairCount } from "../lib/deep/search";
import { applyEstimatedTimes, participantTimeFromPublished, prioritizeHistoricalRaceIds } from "../lib/deep/timing";
import type { HorseHistory, Racecard, Runner } from "../lib/types";
import type { DistanceTimingRow, HistoricalRaceRecord } from "../lib/deep/types";
import { provenance } from "../lib/provenance";

const fixtures = path.join(process.cwd(), "tests", "fixtures");

function race(
  raceId: string,
  horses: Array<{ id: string; name: string; position: number; time?: string | null; margin?: string | null }>,
  distanceMetres = 1400,
): HistoricalRaceRecord {
  return applyEstimatedTimes({
    raceId,
    date: "2026-01-01",
    course: "Mysore",
    distance: `${distanceMetres} M`,
    distanceMetres,
    raceClass: "Class 5",
    going: "Good",
    participants: horses.map((horse) => ({
      horseId: horse.id,
      horseName: horse.name,
      horseNumber: null,
      position: horse.position,
      ...participantTimeFromPublished(horse.time ?? null),
      margin: horse.margin ?? null,
      weight: "55",
      weightKg: 55,
      jockey: "J",
      trainer: "T",
      draw: 1,
    })),
    provenance: provenance("test", "https://example.test", "2026-01-01", "verified"),
  });
}

describe("IndiaRace historical results", () => {
  it("parses every runner's published individual time and does not copy the winner's time", () => {
    const html = readFileSync(path.join(fixtures, "indiarace-one-result.html"), "utf8");
    const parsed = parseIndiaOneRaceResult(html, "8", "2026-12-02", "9");
    expect(parsed?.rows.length).toBeGreaterThan(8);
    const winner = parsed?.rows.find((row) => row.position === 1);
    const moonlight = parsed?.rows.find((row) => row.horseName === "MOONLIGHT SPEED");
    expect(winner?.time).toBe("1:26.95");
    expect(moonlight?.time).toBe("1:29.08");
    expect(moonlight?.time).not.toBe(winner?.time);
    expect(moonlight?.horseId).toBe("62929");
  });

  it("stores a unique India race key from horse history links", () => {
    const html = readFileSync(path.join(fixtures, "indiarace-horse.html"), "utf8");
    const history = parseIndiaHorseHistory(html, "62929", "https://www.indiarace.com/Home/horseStatistics/62929/MOONLIGHT SPEED");
    expect(history?.runs[0]?.raceId).toBe("IN:8:2026-12-02:9");
    expect(history?.runs[0]?.time).toBe("1:29.08");
  });
});

describe("timing estimates", () => {
  it("labels estimated times separately and leaves missing times unavailable", () => {
    const estimated = applyEstimatedTimes(
      race("r1", [
        { id: "A", name: "A", position: 1, time: "1:26.00" },
        { id: "B", name: "B", position: 2, time: null, margin: "2" },
        { id: "C", name: "C", position: 3, time: null, margin: null },
      ]),
    );
    expect(estimated.participants[0]?.timeStatus).toBe("verified");
    expect(estimated.participants[1]?.timeStatus).toBe("estimated");
    expect(estimated.participants[1]?.estimateMethod).toMatch(/winner time/i);
    expect(estimated.participants[2]?.time).toBeNull();
    expect(estimated.participants[2]?.timeStatus).toBe("unavailable");
  });
});

describe("connection graph", () => {
  it("finds a direct meeting", () => {
    const graph = new HorseConnectionGraph();
    graph.addTodayRunner("A", "Horse A", 1);
    graph.addTodayRunner("B", "Horse B", 2);
    graph.addRace(race("d1", [
      { id: "A", name: "Horse A", position: 1, time: "1:26.00" },
      { id: "B", name: "Horse B", position: 3, time: "1:27.00" },
    ]));
    const paths = findConnectionPaths(graph, "A", "B", 3, 5);
    expect(paths[0]?.intermediates).toBe(0);
    expect(paths[0]?.steps[0]?.raceId).toBe("d1");
  });

  it("finds one and two intermediate horses", () => {
    const graph = new HorseConnectionGraph();
    graph.addTodayRunner("A", "Horse A", 1);
    graph.addTodayRunner("B", "Horse B", 2);
    graph.addRace(race("r1", [
      { id: "A", name: "Horse A", position: 2 },
      { id: "X", name: "Horse X", position: 1 },
    ]));
    graph.addRace(race("r2", [
      { id: "X", name: "Horse X", position: 4 },
      { id: "Y", name: "Horse Y", position: 1 },
    ]));
    graph.addRace(race("r3", [
      { id: "Y", name: "Horse Y", position: 2 },
      { id: "B", name: "Horse B", position: 5 },
    ]));
    const paths = findConnectionPaths(graph, "A", "B", 3, 5);
    expect(paths.some((path) => path.horseNames.join(">") === "Horse A>Horse X>Horse Y>Horse B")).toBe(true);
    expect(paths[0]?.intermediates).toBe(2);
  });

  it("avoids cycles and duplicate race edges", () => {
    const graph = new HorseConnectionGraph();
    const first = race("c1", [
      { id: "A", name: "Horse A", position: 1 },
      { id: "X", name: "Horse X", position: 2 },
    ]);
    graph.addRace(first);
    graph.addRace(first);
    graph.addRace(race("c2", [
      { id: "X", name: "Horse X", position: 1 },
      { id: "Y", name: "Horse Y", position: 2 },
    ]));
    graph.addRace(race("c3", [
      { id: "Y", name: "Horse Y", position: 1 },
      { id: "A", name: "Horse A", position: 3 },
    ]));
    graph.addRace(race("c4", [
      { id: "A", name: "Horse A", position: 2 },
      { id: "B", name: "Horse B", position: 1 },
    ]));
    expect(graph.edges.filter((edge) => edge.raceId === "c1").length).toBe(1);
    const paths = findConnectionPaths(graph, "A", "B", 3, 5);
    expect(paths.every((path) => new Set(path.horseIds).size === path.horseIds.length)).toBe(true);
    expect(paths[0]?.intermediates).toBe(0);
  });

  it("examines every pair in a 12-runner field", () => {
    expect(pairCount(12)).toBe(66);
  });

  it("loads shared races and same-course exact-distance races before other history", () => {
    const histories: HorseHistory[] = [
      {
        horseId: "A",
        name: "Horse A",
        sire: null,
        dam: null,
        damsire: null,
        rating: null,
        trainer: null,
        trackwork: [],
        provenance: provenance("test", "https://example.test", "2026-01-01", "verified"),
        runs: [
          {
            date: "2026-07-08",
            course: "MYS",
            distance: "1400",
            distanceMetres: 1400,
            raceClass: "Class 4",
            raceNumber: "50",
            raceId: "shared-1400",
            raceName: null,
            position: 11,
            fieldSize: null,
            jockey: null,
            weight: "55",
            weightKg: 55,
            margin: null,
            time: "1:29.59",
            timeSeconds: 89.59,
            rating: null,
            odds: null,
            going: null,
            provenance: provenance("test", "https://example.test", "2026-07-08", "verified"),
          },
          {
            date: "2024-01-01",
            course: "CHE",
            distance: "1200",
            distanceMetres: 1200,
            raceClass: "Class 5",
            raceNumber: "1",
            raceId: "other",
            raceName: null,
            position: 4,
            fieldSize: null,
            jockey: null,
            weight: "55",
            weightKg: 55,
            margin: null,
            time: "1:14.00",
            timeSeconds: 74,
            rating: null,
            odds: null,
            going: null,
            provenance: provenance("test", "https://example.test", "2024-01-01", "verified"),
          },
        ],
      },
      {
        horseId: "B",
        name: "Horse B",
        sire: null,
        dam: null,
        damsire: null,
        rating: null,
        trainer: null,
        trackwork: [],
        provenance: provenance("test", "https://example.test", "2026-01-01", "verified"),
        runs: [
          {
            date: "2026-07-08",
            course: "MYS",
            distance: "1400",
            distanceMetres: 1400,
            raceClass: "Class 4",
            raceNumber: "50",
            raceId: "shared-1400",
            raceName: null,
            position: 2,
            fieldSize: null,
            jockey: null,
            weight: "56",
            weightKg: 56,
            margin: null,
            time: "1:28.69",
            timeSeconds: 88.69,
            rating: null,
            odds: null,
            going: null,
            provenance: provenance("test", "https://example.test", "2026-07-08", "verified"),
          },
        ],
      },
    ];
    expect(prioritizeHistoricalRaceIds(["other", "shared-1400"], histories, new Set(["A", "B"]), "MYSORE", 1400)[0]).toBe("shared-1400");
  });
});

describe("collateral judgement", () => {
  it("does not let indirect paths reverse a verified direct meeting", () => {
    const graph = new HorseConnectionGraph();
    graph.addTodayRunner("A", "Horse A", 1);
    graph.addTodayRunner("B", "Horse B", 2);
    graph.addRace(race("direct", [
      { id: "A", name: "Horse A", position: 1 },
      { id: "B", name: "Horse B", position: 10 },
    ]));
    graph.addRace(race("xa", [
      { id: "A", name: "Horse A", position: 8 },
      { id: "X", name: "Horse X", position: 1 },
    ]));
    graph.addRace(race("xb", [
      { id: "B", name: "Horse B", position: 1 },
      { id: "X", name: "Horse X", position: 6 },
    ]));
    const paths = findConnectionPaths(graph, "A", "B", 3, 5);
    const judged = judgePair("Horse A", "Horse B", paths);
    expect(paths.some((path) => path.intermediates === 0)).toBe(true);
    expect(judged.verdict).toBe("horseA");
  });

  it("marks contradictory common-opponent evidence as inconclusive", () => {
    const graph = new HorseConnectionGraph();
    graph.addRace(race("p1", [
      { id: "A", name: "Horse A", position: 1 },
      { id: "X", name: "Horse X", position: 4 },
    ], 1400));
    graph.addRace(race("p2", [
      { id: "B", name: "Horse B", position: 1 },
      { id: "X", name: "Horse X", position: 5 },
    ], 1200));
    const paths = findConnectionPaths(graph, "A", "B", 3, 5);
    const judged = judgePair("Horse A", "Horse B", paths);
    expect(paths.length).toBeGreaterThan(0);
    expect(judged.explanation).toMatch(/does not by itself prove superiority|inconclusive|support/i);
  });
});

describe("top-five evidence ranking", () => {
  it("ranks the full field and selects only the five highest-ranked horses", () => {
    const card = sampleCard(6);
    const timingsByHorse = new Map<string, DistanceTimingRow[]>();
    card.runners.forEach((runner, index) => {
      timingsByHorse.set(runner.horseId, [sampleTiming(runner, 85 + index, "same-course-distance")]);
    });
    const ranking = rankDeepField(card, timingsByHorse, [], [], []);
    expect(ranking).toHaveLength(6);
    expect(ranking[0]?.horseName).toBe("HORSE 1");
    expect(ranking[0]?.rank).toBe(1);
    expect(ranking[0]?.bestTiming).toMatch(/1:25/);
    expect(ranking[1]?.horseName).toBe("HORSE 2");
    const topFive = selectTopFive(ranking);
    expect(topFive).toHaveLength(5);
    expect(topFive.map((row) => row.horseName)).not.toContain("HORSE 6");
  });

  it("gives first preference to a faster verified same-course time", () => {
    const card = sampleCard(2);
    const timingsByHorse = new Map<string, DistanceTimingRow[]>();
    timingsByHorse.set("H1", [sampleTiming(card.runners[0]!, 88, "same-course-distance")]);
    timingsByHorse.set("H2", [sampleTiming(card.runners[1]!, 85, "same-course-distance")]);
    const ranking = rankDeepField(card, timingsByHorse, [], [], []);
    expect(ranking[0]?.horseName).toBe("HORSE 2");
    expect(ranking[1]?.horseName).toBe("HORSE 1");
  });

  it("explains why a horse is ranked above and below neighbouring horses", () => {
    const card = sampleCard(3);
    const timingsByHorse = new Map<string, DistanceTimingRow[]>();
    card.runners.forEach((runner, index) => {
      timingsByHorse.set(runner.horseId, [sampleTiming(runner, 85 + index, "same-course-distance")]);
    });
    const ranking = rankDeepField(card, timingsByHorse, [], [], []);
    const reports = buildHorseReports(card, ranking, timingsByHorse, [], [], []);
    const second = reports.find((item) => item.rank === 2);
    expect(second?.whyRank).toMatch(/ranked 2/);
    expect(second?.whyAboveBelow).toMatch(/HORSE 3/);
    expect(second?.whyBelowAbove).toMatch(/HORSE 1/);
    expect(second?.reliability).toMatch(/not winning probabilities/);
    expect(second?.sameCourseTimings[0]?.time).toBeTruthy();
  });

  it("states a data limitation when fewer than five horses have sufficient evidence", () => {
    const card = sampleCard(6);
    const timingsByHorse = new Map<string, DistanceTimingRow[]>();
    card.runners.forEach((runner, index) => {
      timingsByHorse.set(
        runner.horseId,
        index < 2 ? [sampleTiming(runner, 85 + index, "same-course-distance")] : [],
      );
    });
    const ranking = rankDeepField(card, timingsByHorse, [], [], []);
    expect(ranking.filter((row) => row.sufficientEvidence).length).toBeLessThan(5);
    expect(evidenceLimitationNote(ranking)).toMatch(/Data limitation/);
  });

  it("prioritises exact-distance connection paths before alternative-distance paths of the same length", () => {
    const graph = new HorseConnectionGraph();
    graph.addTodayRunner("A", "Horse A", 1);
    graph.addTodayRunner("B", "Horse B", 2);
    graph.addRace(race("alt-a", [
      { id: "A", name: "Horse A", position: 1 },
      { id: "X", name: "Horse X", position: 2 },
    ], 1200));
    graph.addRace(race("alt-b", [
      { id: "X", name: "Horse X", position: 1 },
      { id: "B", name: "Horse B", position: 3 },
    ], 1200));
    graph.addRace(race("exact-a", [
      { id: "A", name: "Horse A", position: 2 },
      { id: "Y", name: "Horse Y", position: 1 },
    ], 1400));
    graph.addRace(race("exact-b", [
      { id: "Y", name: "Horse Y", position: 4 },
      { id: "B", name: "Horse B", position: 2 },
    ], 1400));
    const paths = findConnectionPaths(graph, "A", "B", 3, 5, 1400);
    expect(paths[0]?.horseNames.join(">")).toBe("Horse A>Horse Y>Horse B");
    expect(paths[0]?.steps.every((step) => step.distanceMetres === 1400)).toBe(true);
  });
});

function sampleCard(count: number): Racecard {
  return {
    country: "IN",
    date: "2026-12-23",
    courseId: "8",
    courseName: "MYSORE",
    raceNumber: 1,
    raceId: "test",
    name: "Test race",
    raceClass: "Class 4",
    distance: "1400 M",
    distanceMetres: 1400,
    localTime: null,
    istTime: null,
    status: "upcoming",
    trackCondition: null,
    runners: Array.from({ length: count }, (_, index) => sampleRunner(index + 1)),
    expertSelections: [],
    provenance: provenance("test", "https://example.test", "2026-12-23", "verified"),
    notes: [],
  };
}

function sampleRunner(number: number): Runner {
  return {
    number,
    horseId: `H${number}`,
    name: `HORSE ${number}`,
    age: 4,
    sex: null,
    colour: null,
    officialRating: null,
    previousRating: null,
    allottedWeight: "56",
    allottedWeightKg: 56,
    jockeyAllowance: null,
    jockeyAllowanceKg: null,
    declaredOverweightKg: null,
    netWeightKg: 56,
    netWeightDisplay: "56",
    draw: number,
    jockey: `Jockey ${number}`,
    jockeyId: null,
    trainer: `Trainer ${number}`,
    trainerId: null,
    lastFive: null,
    previousClass: "Class 4",
    currentClass: "Class 4",
    daysSinceLastRun: null,
    equipment: null,
    whipRestriction: null,
    veterinary: null,
    odds: null,
    sire: null,
    dam: null,
    damsire: null,
    scratched: false,
    provenance: provenance("test", "https://example.test", "2026-12-23", "verified"),
  };
}

function sampleTiming(runner: Runner, seconds: number, matchLevel: DistanceTimingRow["matchLevel"]): DistanceTimingRow {
  const minutes = Math.floor(seconds / 60);
  const rest = (seconds - minutes * 60).toFixed(2).padStart(5, "0");
  return {
    horseId: runner.horseId,
    horseNumber: runner.number,
    horseName: runner.name,
    date: "2026-08-05",
    course: "MYSORE",
    distance: "1400 M",
    distanceMetres: 1400,
    raceClass: "Class 4",
    going: "Good",
    time: `${minutes}:${rest}`,
    timeSeconds: seconds,
    timeStatus: "verified",
    estimateMethod: null,
    position: 1,
    margin: null,
    weight: "56",
    jockey: runner.jockey,
    trainer: runner.trainer,
    draw: runner.draw,
    matchLevel,
    provenance: provenance("test", "https://example.test", "2026-08-05", "verified"),
  };
}
