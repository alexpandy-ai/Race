import { describe, expect, it } from "vitest";
import { raceDetailsHref } from "../lib/race-href";
import { australiaResultMatchesVenue, mapAcceptanceRunner, mapFormRun, timezoneForAustraliaVenue } from "../lib/adapters/australia";
import { australiaRaceKey, parseAustraliaRaceKey } from "../lib/adapters/puntersedge";
import { netWeightKg } from "../lib/weights";

describe("Australia PuntersEdge mapping", () => {
  it("maps a declared acceptance runner without inventing odds or overweight", () => {
    const runner = mapAcceptanceRunner(
      {
        number: 1,
        barrier: 4,
        runner_name: "Sweeter",
        horse_ref: "pe:sweeter",
        jockey: "Joey Azzopardi",
        trainer: "Kellie Grantham",
        weight_kg: 58,
        claim_kg: 1.5,
        last10: "8322",
        hcp_rating: 62,
        scratched: false,
        emergency: false,
        age: 5,
        sex: "mare",
        sire: "Example Sire",
        dam: "Example Dam",
        last_start_date: "2026-12-10",
      },
      "Maiden",
      "2026-12-23",
      "https://api.puntersedge.online/v1/racing/acceptances?date=2026-12-23",
    );
    expect(runner?.name).toBe("Sweeter");
    expect(runner?.horseId).toBe("pe:sweeter");
    expect(runner?.draw).toBe(4);
    expect(runner?.allottedWeightKg).toBe(58);
    expect(runner?.jockeyAllowanceKg).toBe(1.5);
    expect(runner?.declaredOverweightKg).toBeNull();
    expect(runner?.netWeightKg).toBe(netWeightKg(58, 1.5, 0));
    expect(runner?.odds).toBeNull();
    expect(runner?.daysSinceLastRun).toBe(13);
  });

  it("keeps a published winner time and leaves other runners' times empty", () => {
    const winner = mapFormRun(
      {
        date: "2026-12-20",
        venue: "Ascot",
        race_number: 3,
        distance_m: 1400,
        position: 1,
        status: "ran",
        time_s: 83.42,
        race_time_s: 83.42,
        margin: null,
        field_size: 10,
      },
      "https://api.puntersedge.online/v1/racing/form",
    );
    const beaten = mapFormRun(
      {
        date: "2026-12-20",
        venue: "Ascot",
        race_number: 3,
        distance_m: 1400,
        position: 4,
        status: "ran",
        time_s: null,
        race_time_s: 83.42,
        margin: "2.1L",
        field_size: 10,
      },
      "https://api.puntersedge.online/v1/racing/form",
    );
    expect(winner?.timeSeconds).toBe(83.42);
    expect(winner?.raceId).toBe("AU:2026-12-20:Ascot:3");
    expect(beaten?.time).toBeNull();
    expect(beaten?.timeSeconds).toBeNull();
    expect(beaten?.margin).toBe("2.1L");
  });

  it("round-trips Australian historical race keys and venue timezones", () => {
    const key = australiaRaceKey("2026-12-23", "Canterbury Park", 2);
    expect(parseAustraliaRaceKey(key)).toEqual({ date: "2026-12-23", venue: "Canterbury Park", raceNumber: 2 });
    expect(timezoneForAustraliaVenue("Ascot", "ascot")).toBe("Australia/Perth");
    expect(timezoneForAustraliaVenue("Sportsbet Sandown Lakeside", "sportsbet-sandown-lakeside")).toBe("Australia/Melbourne");
    expect(timezoneForAustraliaVenue("Hobart", "hobart")).toBe("Australia/Hobart");
    expect(australiaResultMatchesVenue({ venue: "Canterbury", venue_canonical: "Canterbury Park", race_number: 3 }, "Canterbury Park")).toBe(true);
    expect(australiaResultMatchesVenue({ venue: "Ascot", race_number: 1 }, "Canterbury Park")).toBe(false);
  });

  it("builds the same race-details route used by Indian meetings", () => {
    expect(raceDetailsHref("AU", "2026-12-23", "canterbury-park", 3)).toBe(
      "/race?country=AU&date=2026-12-23&courseId=canterbury-park&raceNumber=3",
    );
    expect(raceDetailsHref("AU", "2026-12-23", "sportsbet-sandown-lakeside", 1)).toContain("courseId=sportsbet-sandown-lakeside");
  });
});
