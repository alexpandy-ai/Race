import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { indiaHorseUrl, parseIndiaHorseHistory, parseIndiaRacecardPage, parseIndiaSelections } from "../lib/adapters/india-parse";
import { netWeightKg } from "../lib/weights";
import { parseRaceTimeToSeconds } from "../lib/time";
import { answerRaceQuery } from "../lib/ask";
import type { RaceAnalysis } from "../lib/types";

const fixtures = path.join(process.cwd(), "tests", "fixtures");

describe("net weight", () => {
  it("subtracts allowance and adds overweight", () => {
    expect(netWeightKg(62, 3.5, 0.5)).toBe(59);
  });
});

describe("IndiaRace parsers", () => {
  it("parses the Mysore racecard without inventing runners", () => {
    const html = readFileSync(path.join(fixtures, "indiarace-mysore-card.html"), "utf8");
    const parsed = parseIndiaRacecardPage(html, "2026-12-23", "8", "https://www.indiarace.com/");
    expect(parsed).not.toBeNull();
    expect(parsed?.meeting.courseName.toUpperCase()).toContain("MYSORE");
    expect(parsed?.meeting.raceCount).toBe(7);
    const race1 = parsed?.cards[0];
    expect(race1?.name).toMatch(/Halebeedu/i);
    expect(race1?.runners.length).toBeGreaterThan(8);
    expect(race1?.runners.some((runner) => runner.name === "MOONLIGHT SPEED")).toBe(true);
    const moonlight = race1?.runners.find((runner) => runner.name === "MOONLIGHT SPEED");
    expect(moonlight?.jockey).toBeTruthy();
    expect(moonlight?.trainer).toBeTruthy();
    expect(moonlight?.netWeightKg).not.toBeNull();
  });

  it("requests IndiaRace horse history by stable ID so spaced names are not sent as %20", () => {
    expect(indiaHorseUrl("62929", "MOONLIGHT SPEED")).toBe("https://www.indiarace.com/Home/horseStatistics/62929");
    expect(indiaHorseUrl("62929", "MOONLIGHT SPEED")).not.toContain("%20");
  });

  it("parses published horse times and does not copy another horse's time", () => {
    const html = readFileSync(path.join(fixtures, "indiarace-horse.html"), "utf8");
    const history = parseIndiaHorseHistory(html, "62929", "https://www.indiarace.com/Home/horseStatistics/62929/MOONLIGHT SPEED");
    expect(history?.name).toMatch(/MOONLIGHT SPEED/);
    expect(history?.runs[0]?.time).toBe("1:29.08");
    expect(history?.runs[0]?.timeSeconds).toBe(parseRaceTimeToSeconds("1:29.08"));
  });

  it("parses IndiaRace selections", () => {
    const html = readFileSync(path.join(fixtures, "indiarace-mysore-sel.html"), "utf8");
    const selections = parseIndiaSelections(html, "2026-12-23", "8", "https://www.indiarace.com/");
    expect(selections[0]?.picks[0]?.horseName).toMatch(/MOONLIGHT SPEED/);
  });
});

describe("Ask AI", () => {
  it("refuses to invent a missing horse", () => {
    const analysis = {
      racecard: { runners: [{ number: 1, name: "REAL HORSE" }] },
      selections: { first: null },
      timings: [],
      trackwork: [],
      classNotes: [],
      weightNotes: [],
      headToHead: [],
      collateral: [],
      sameDay: { notes: [] },
      rankings: [],
      topTwoRankings: [],
      topThreeRankings: [],
    } as unknown as RaceAnalysis;
    const result = answerRaceQuery(analysis, "How is 9?");
    expect(result.answer).toMatch(/not on this racecard/);
  });
});
