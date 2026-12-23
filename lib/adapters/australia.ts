import * as cheerio from "cheerio";
import { fetchText } from "../http";
import { provenance, unavailable } from "../provenance";
import type { MeetingsResponse, Racecard } from "../types";

const SCHEDULE_URL = "https://schedule.skyracing.com.au/schedule.php";

const STATE_TZ: Record<string, string> = {
  NSW: "Australia/Sydney",
  VIC: "Australia/Melbourne",
  QLD: "Australia/Brisbane",
  SA: "Australia/Adelaide",
  WA: "Australia/Perth",
  TAS: "Australia/Hobart",
};

function parseScheduleDate(label: string): string | null {
  const match = label.replace(/\s+/g, "").match(/(\d{2})\/(\d{2})\/(\d{2})/);
  if (!match) return null;
  return `20${match[3]}-${match[2]}-${match[1]}`;
}

function splitMeetings(cell: string): string[] {
  return cell
    .split(")")
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((item) => `${item})`);
}

export async function listAustraliaMeetings(date: string): Promise<MeetingsResponse> {
  const retrievedAt = new Date().toISOString();
  const page = await fetchText(SCHEDULE_URL, { ttlMs: 30 * 60 * 1000 });
  const meetings: MeetingsResponse["meetings"] = [];
  const unavailableItems = [];

  if (page.ok) {
    const $ = cheerio.load(page.body);
    $("tr").each((_, row) => {
      const cells = $(row)
        .find("td")
        .toArray()
        .map((cell) => $(cell).text().replace(/\s+/g, " ").trim());
      if (cells.length < 8) return;
      if (parseScheduleDate(cells[0] ?? "") !== date) return;
      const states = ["NSW", "VIC", "QLD", "SA", "WA", "TAS"] as const;
      states.forEach((state, index) => {
        const cell = cells[index + 1] ?? "";
        for (const meeting of splitMeetings(cell)) {
          const name = meeting.replace(/\s*\(.*\)\s*$/, "").trim();
          if (!name) continue;
          meetings.push({
            country: "AU",
            date,
            courseId: `${state}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
            courseName: `${name} (${state})`,
            raceCount: 0,
            firstRaceLocal: null,
            lastRaceLocal: null,
            firstRaceIst: null,
            lastRaceIst: null,
            status: "Meeting listed",
            trackCondition: null,
            surface: null,
            timezone: STATE_TZ[state] ?? "Australia/Sydney",
            races: [],
            provenance: provenance("Sky Racing schedule", SCHEDULE_URL, date, "verified"),
            notes: [
              "Race times and fields are Data Unavailable until an authorized Australian racecard source is configured.",
            ],
          });
        }
      });
    });
  }

  unavailableItems.push(
    unavailable(
      "Racing Australia",
      "https://www.racingaustralia.horse/",
      "Racing Australia returned HTTP 403 for automated retrieval.",
      date,
    ),
  );
  unavailableItems.push(
    unavailable(
      "Racing.com",
      "https://www.racing.com/form",
      "Racing.com form pages are a JavaScript application with no public racecard payload in the HTML. Internal GraphQL keys were not used.",
      date,
    ),
  );
  unavailableItems.push(
    unavailable(
      "Punters.com.au",
      "https://www.punters.com.au/",
      "Automated collection is not used. An authorized PuntersEdge key can be added in environment settings.",
      date,
    ),
  );
  if (!process.env.FORMFAV_API_KEY) {
    unavailableItems.push(unavailable("FormFav MCP", "", "FormFav MCP is not configured in this environment.", date));
  }
  if (!page.ok) {
    unavailableItems.push(
      unavailable("Sky Racing schedule", SCHEDULE_URL, page.error ?? "Schedule could not be retrieved.", date),
    );
  }

  return { country: "AU", date, meetings, unavailable: unavailableItems, retrievedAt };
}

export async function getAustraliaRacecard(): Promise<Racecard | null> {
  return null;
}
