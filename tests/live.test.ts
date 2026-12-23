import { describe, expect, it } from "vitest";
import { listMeetings, getRacecard } from "../lib/adapters";

describe("live sources", () => {
  it("loads India meetings and a Mysore racecard", async () => {
    const meetings = await listMeetings("IN", "2026-12-23");
    expect(meetings.meetings.length).toBeGreaterThan(0);
    const mysore = meetings.meetings.find((item) => /mysore/i.test(item.courseName));
    expect(mysore).toBeTruthy();
    const card = await getRacecard("IN", "2026-12-23", mysore!.courseId, 1);
    expect(card?.runners.length).toBeGreaterThan(5);
    expect(card?.runners.every((runner) => runner.jockey && runner.trainer)).toBe(true);
  });

  it("loads a South African meeting from Sporting Life", async () => {
    const meetings = await listMeetings("ZA", "2026-12-23");
    expect(meetings.meetings.some((item) => /scottsville/i.test(item.courseName))).toBe(true);
    const scottsville = meetings.meetings.find((item) => /scottsville/i.test(item.courseName));
    const card = await getRacecard("ZA", "2026-12-23", scottsville!.courseId, 1);
    expect(card?.runners.length).toBeGreaterThan(5);
  });

  it("loads a United Kingdom meeting from a nearby racing day", async () => {
    const meetings = await listMeetings("GB", "2026-12-22");
    expect(meetings.meetings.length).toBeGreaterThan(0);
    const first = meetings.meetings[0];
    const card = await getRacecard("GB", "2026-12-22", first.courseId, 1);
    expect(card?.runners.length).toBeGreaterThan(0);
  });

  it("lists Australian meetings or reports unavailable sources", async () => {
    const meetings = await listMeetings("AU", "2026-12-23");
    expect(meetings.meetings.length).toBeGreaterThan(0);
    expect(meetings.meetings.some((item) => /canterbury|sandown|strathalbyn|ascot/i.test(item.courseName))).toBe(true);
  });
});
