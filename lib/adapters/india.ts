import { fetchText } from "../http";
import { unavailable } from "../provenance";
import type { HorseHistory, Meeting, MeetingsResponse, RaceResult, Racecard, TrackworkEntry } from "../types";
import {
  INDIA_VENUES,
  indiaHorseUrl,
  indiaRacecardUrl,
  indiaResultsUrl,
  indiaSelectionsUrl,
  indiaTrackworkUrl,
  parseIndiaHorseHistory,
  parseIndiaMeetingsFromHome,
  parseIndiaRacecardPage,
  parseIndiaResults,
  parseIndiaSelections,
  parseIndiaTrackwork,
} from "./india-parse";

const HOME = "https://www.indiarace.com/";

async function loadRacecardPage(date: string, venueId: string) {
  const url = indiaRacecardUrl(date, venueId);
  const page = await fetchText(url, { ttlMs: 5 * 60 * 1000 });
  if (!page.ok) return { url, parsed: null, error: page.error ?? `HTTP ${page.status}` };
  return { url, parsed: parseIndiaRacecardPage(page.body, date, venueId, url), error: null };
}

export async function listIndiaMeetings(date: string): Promise<MeetingsResponse> {
  const retrievedAt = new Date().toISOString();
  const unavailableItems = [];
  const meetings: Meeting[] = [];
  const home = await fetchText(HOME, { ttlMs: 5 * 60 * 1000 });
  const hinted = home.ok ? parseIndiaMeetingsFromHome(home.body, date) : [];
  const venueIds = hinted.length ? hinted.map((item) => item.venueId) : Object.keys(INDIA_VENUES);

  for (const venueId of venueIds) {
    const loaded = await loadRacecardPage(date, venueId);
    if (loaded.parsed) {
      meetings.push(loaded.parsed.meeting);
    }
  }

  if (!meetings.length) {
    unavailableItems.push(
      unavailable(
        "IndiaRace",
        HOME,
        home.ok
          ? `No IndiaRace racecards were published for ${date}.`
          : `IndiaRace could not be retrieved (${home.error ?? "unavailable"}).`,
        date,
      ),
    );
  }

  return { country: "IN", date, meetings, unavailable: unavailableItems, retrievedAt };
}

export async function getIndiaRacecard(date: string, courseId: string, raceNumber: number): Promise<Racecard | null> {
  const loaded = await loadRacecardPage(date, courseId);
  const card = loaded.parsed?.cards.find((item) => item.raceNumber === raceNumber) ?? null;
  if (!card) return null;
  const selectionsUrl = indiaSelectionsUrl(date, courseId);
  const selectionsPage = await fetchText(selectionsUrl, { ttlMs: 10 * 60 * 1000 });
  if (selectionsPage.ok) {
    card.expertSelections = parseIndiaSelections(selectionsPage.body, date, courseId, selectionsUrl).filter(
      (item) => item.raceNumber === raceNumber,
    );
  } else {
    card.notes.push("IndiaRace selections: Data Unavailable");
  }
  card.notes.push("Telegraph India: Data Unavailable (source blocked automated retrieval).");
  card.notes.push("RacingPulse selections: Data Unavailable until a race-level page is published for this meeting.");
  return card;
}

export async function getIndiaHorseHistory(
  horseId: string,
  name: string,
  options: { includeTrackwork?: boolean; signal?: AbortSignal } = {},
): Promise<HorseHistory | null> {
  const url = indiaHorseUrl(horseId, name);
  const page = await fetchText(url, { ttlMs: 30 * 60 * 1000, signal: options.signal });
  if (!page.ok) return null;
  const history = parseIndiaHorseHistory(page.body, horseId, url);
  if (!history) return null;
  if (options.includeTrackwork === false) return history;
  const workUrl = `https://www.indiarace.com/Home/getTrackWorkByHorseName/${encodeURIComponent(name)}`;
  const workPage = await fetchText(workUrl, { ttlMs: 30 * 60 * 1000, signal: options.signal });
  if (workPage.ok) {
    history.trackwork = parseIndiaTrackwork(workPage.body, workUrl, "IndiaRace");
  }
  return history;
}

export async function getIndiaRaceTrackwork(raceId: string): Promise<TrackworkEntry[]> {
  const url = indiaTrackworkUrl(raceId);
  const page = await fetchText(url, { ttlMs: 15 * 60 * 1000 });
  if (!page.ok) return [];
  return parseIndiaTrackwork(page.body, url, "IndiaRace");
}

export async function getIndiaResults(date: string, courseId: string): Promise<RaceResult[]> {
  const url = indiaResultsUrl(date, courseId);
  const page = await fetchText(url, { ttlMs: 2 * 60 * 1000 });
  if (!page.ok) return [];
  return parseIndiaResults(page.body, date, courseId, url);
}
