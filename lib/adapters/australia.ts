import * as cheerio from "cheerio";
import { fetchText } from "../http";
import { provenance, unavailable } from "../provenance";
import { formatUtcInZone, todayInZone, zonedLocalToIst } from "../time";
import type {
  HorseHistory,
  MeetingsResponse,
  PastRun,
  RaceResult,
  RaceResultRow,
  RaceStatus,
  Racecard,
  Runner,
} from "../types";
import { netWeightKg } from "../weights";
import {
  australiaRaceKey,
  fetchAcceptances,
  fetchAustraliaEvents,
  fetchAustraliaResults,
  fetchHorseRuns,
  fetchRaceForm,
  parseAustraliaRaceKey,
  puntersEdgeKey,
  type PeAcceptanceMeeting,
  type PeAcceptanceRace,
  type PeAcceptanceRunner,
  type PeEvent,
  type PeFormRun,
  type PeResult,
  type PeResultRunner,
} from "./puntersedge";

const SCHEDULE_URL = "https://schedule.skyracing.com.au/schedule.php";
const ACCEPTANCES_URL = "https://api.puntersedge.online/v1/racing/acceptances";
const RESULTS_URL = "https://api.puntersedge.online/v1/racing/results";
const FORM_URL = "https://api.puntersedge.online/v1/racing/form";
const RUNS_URL = "https://api.puntersedge.online/v1/racing/horses/runs";

const STATE_TZ: Record<string, string> = {
  NSW: "Australia/Sydney",
  VIC: "Australia/Melbourne",
  QLD: "Australia/Brisbane",
  SA: "Australia/Adelaide",
  WA: "Australia/Perth",
  TAS: "Australia/Hobart",
};

const VENUE_TZ: Array<{ match: RegExp; timeZone: string }> = [
  { match: /\b(ascot|belmont|pinjarra|bunbury|kalgoorlie|northam|geraldton|york|albany|collie)\b/i, timeZone: "Australia/Perth" },
  { match: /\b(morphettville|murray bridge|gawler|strathalbyn|oakbank|port augusta|mount gambier|balaklava)\b/i, timeZone: "Australia/Adelaide" },
  { match: /\b(eagle farm|doomben|gold coast|sunshine coast|ipswich|toowoomba|townsville|cairns|rockhampton|mackay|bundall|aquis)\b/i, timeZone: "Australia/Brisbane" },
  { match: /\b(hobart|launceston|devonport|spreyton|tasmania)\b/i, timeZone: "Australia/Hobart" },
  { match: /\b(darwin|fannie bay|alice springs)\b/i, timeZone: "Australia/Darwin" },
  {
    match:
      /\b(flemington|caulfield|moonee valley|sandown|geelong|ballarat|bendigo|wangaratta|cranbourne|pakenham|sale|mornington|moe|stony creek|kilmore|horsham|wodonga|yarra valley|sportsbet sandown)\b/i,
    timeZone: "Australia/Melbourne",
  },
];

const formHistoryCache = new Map<string, HorseHistory>();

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

export function timezoneForAustraliaVenue(venue: string, venueId?: string | null): string {
  const haystack = `${venue} ${venueId ?? ""}`;
  for (const item of VENUE_TZ) {
    if (item.match.test(haystack)) return item.timeZone;
  }
  return "Australia/Sydney";
}

function kgLabel(value: number | null | undefined): string | null {
  return value == null ? null : `${value}kg`;
}

function distanceLabel(metres: number | null | undefined): string | null {
  return metres == null ? null : `${metres}m`;
}

function secondsToClock(value: number | null | undefined): { time: string | null; timeSeconds: number | null } {
  if (value == null || !Number.isFinite(value)) return { time: null, timeSeconds: null };
  const minutes = Math.floor(value / 60);
  const seconds = value - minutes * 60;
  return { time: `${minutes}:${seconds.toFixed(2).padStart(5, "0")}`, timeSeconds: value };
}

function marginText(value: string | number | null | undefined): string | null {
  if (value == null || value === "") return null;
  return String(value);
}

function daysBetween(from: string | null | undefined, to: string): number | null {
  if (!from) return null;
  const start = Date.parse(from);
  const end = Date.parse(to);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.round((end - start) / 86400000);
}

function cacheHistory(history: HorseHistory): void {
  formHistoryCache.set(history.horseId, history);
  formHistoryCache.set(history.name.toLowerCase(), history);
}

export function cachedAustraliaHistory(horseId: string, name: string): HorseHistory | null {
  return formHistoryCache.get(horseId) ?? formHistoryCache.get(name.toLowerCase()) ?? null;
}

export function australiaResultMatchesVenue(result: PeResult, venue: string): boolean {
  const names = [result.venue, result.venue_canonical, result.venue_id].filter(Boolean).map((value) => String(value).toLowerCase());
  const target = venue.toLowerCase();
  return names.some((name) => name === target || target.includes(name) || name.includes(target));
}

function raceStatusFromResult(result: PeResult | undefined): RaceStatus {
  if (!result) return "upcoming";
  if (result.status === "abandoned") return "abandoned";
  if (result.status === "final" || result.status === "interim") return "completed";
  return "unknown";
}

function findResult(results: PeResult[], race: PeAcceptanceRace, venue: string): PeResult | undefined {
  if (race.race_id) {
    const byId = results.find((item) => item.race_id === race.race_id);
    if (byId) return byId;
  }
  return results.find((item) => {
    if (item.race_number !== race.race_number) return false;
    const names = [item.venue, item.venue_canonical, item.venue_id].filter(Boolean).map((value) => String(value).toLowerCase());
    const target = venue.toLowerCase();
    return names.some((name) => name === target || target.includes(name) || name.includes(target));
  });
}

function findEvent(events: PeEvent[], race: PeAcceptanceRace, venue: string): PeEvent | undefined {
  if (race.race_id) {
    const byId = events.find((item) => item.race_id === race.race_id);
    if (byId) return byId;
  }
  return events.find(
    (item) =>
      item.race_number === race.race_number &&
      (item.venue ?? "").toLowerCase() !== "" &&
      venue.toLowerCase().includes((item.venue ?? "").toLowerCase()),
  );
}

function declaredRunners(race: PeAcceptanceRace): PeAcceptanceRunner[] {
  return (race.runners ?? []).filter((runner) => runner.runner_name && runner.emergency !== true);
}

export function mapAcceptanceRunner(
  runner: PeAcceptanceRunner,
  raceClass: string | null,
  date: string,
  sourceUrl: string,
): Runner | null {
  const name = runner.runner_name?.trim();
  if (!name) return null;
  const allottedKg = runner.weight_kg ?? null;
  const claimKg = runner.claim_kg ?? null;
  const net = runner.probable_weight_kg ?? netWeightKg(allottedKg, claimKg, 0);
  return {
    number: runner.number ?? 0,
    horseId: runner.horse_ref || name,
    name,
    age: runner.age ?? null,
    sex: runner.sex ?? null,
    colour: runner.colour ?? null,
    officialRating: runner.hcp_rating != null ? String(runner.hcp_rating) : null,
    previousRating: runner.last_start_rating != null ? String(runner.last_start_rating) : null,
    allottedWeight: kgLabel(allottedKg),
    allottedWeightKg: allottedKg,
    jockeyAllowance: kgLabel(claimKg),
    jockeyAllowanceKg: claimKg,
    declaredOverweightKg: null,
    netWeightKg: net,
    netWeightDisplay: kgLabel(net),
    draw: runner.barrier ?? null,
    jockey: runner.jockey ?? null,
    jockeyId: null,
    trainer: runner.trainer ?? null,
    trainerId: null,
    lastFive: runner.last10 ?? null,
    previousClass: null,
    currentClass: raceClass,
    daysSinceLastRun: daysBetween(runner.last_start_date, date),
    equipment: runner.gear_changes ?? null,
    whipRestriction: null,
    veterinary: null,
    odds: null,
    sire: runner.sire ?? null,
    dam: runner.dam ?? null,
    damsire: null,
    scratched: runner.scratched === true,
    provenance: provenance("PuntersEdge acceptances", sourceUrl, date, "verified"),
  };
}

export function mapFormRun(run: PeFormRun, sourceUrl: string): PastRun | null {
  if (!run.date || !run.venue) return null;
  if (run.status && run.status !== "ran") return null;
  const winnerSeconds = run.position === 1 ? (run.time_s ?? run.race_time_s ?? null) : null;
  const clock = secondsToClock(winnerSeconds);
  const weightKg = run.carried_kg ?? run.weight_kg ?? null;
  return {
    date: run.date,
    course: run.venue,
    distance: distanceLabel(run.distance_m),
    distanceMetres: run.distance_m ?? null,
    raceClass: run.race_class ?? null,
    raceNumber: run.race_number != null ? String(run.race_number) : null,
    raceId: run.race_number != null ? australiaRaceKey(run.date, run.venue, run.race_number) : run.result_id ?? null,
    raceName: run.race_name ?? null,
    position: run.position ?? null,
    fieldSize: run.field_size ?? null,
    jockey: run.jockey ?? null,
    weight: kgLabel(weightKg),
    weightKg,
    margin: run.margin ?? null,
    time: clock.time,
    timeSeconds: clock.timeSeconds,
    rating: null,
    odds: run.sp != null ? String(run.sp) : null,
    going: run.track_condition ?? null,
    provenance: provenance("PuntersEdge form", sourceUrl, run.date, "verified"),
  };
}

function mapMeetingFromAcceptances(
  meeting: PeAcceptanceMeeting,
  date: string,
  events: PeEvent[],
  results: PeResult[],
): MeetingsResponse["meetings"][number] | null {
  const venue = meeting.venue?.trim();
  if (!venue) return null;
  const courseId = meeting.venue_id || venue.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const timeZone = timezoneForAustraliaVenue(venue, courseId);
  const races = [...(meeting.races ?? [])]
    .filter((race) => race.race_number != null)
    .sort((a, b) => (a.race_number ?? 0) - (b.race_number ?? 0))
    .map((race) => {
      const result = findResult(results, race, venue);
      const event = findEvent(events, race, venue);
      const utc = event?.start_time ?? result?.start_time ?? null;
      const localTime = race.start_time_local ?? formatUtcInZone(utc, timeZone);
      const istTime = utc ? formatUtcInZone(utc, "Asia/Kolkata") : zonedLocalToIst(date, localTime, timeZone);
      const remaining = race.declared_remaining_count ?? declaredRunners(race).filter((runner) => runner.scratched !== true).length;
      return {
        raceNumber: race.race_number ?? 0,
        raceId: race.race_id || australiaRaceKey(date, venue, race.race_number ?? 0),
        name: race.race_name || `Race ${race.race_number}`,
        raceClass: race.race_class ?? null,
        distance: distanceLabel(race.distance_m),
        distanceMetres: race.distance_m ?? null,
        localTime,
        istTime,
        status: raceStatusFromResult(result),
        runnerCount: remaining || null,
      };
    });
  const first = races[0];
  const last = races[races.length - 1];
  const completed = races.filter((race) => race.status === "completed").length;
  const notes = [
    "Australian thoroughbred acceptances from PuntersEdge, sourced from Racing Australia.",
    meeting.track?.rail ? `Rail: ${meeting.track.rail}` : null,
    meeting.acceptances_published === false ? meeting.publication_note || "Acceptances are not published for this meeting yet." : null,
  ].filter((item): item is string => Boolean(item));
  return {
    country: "AU",
    date,
    courseId,
    courseName: venue,
    raceCount: races.length,
    firstRaceLocal: first?.localTime ?? null,
    lastRaceLocal: last?.localTime ?? null,
    firstRaceIst: first?.istTime ?? null,
    lastRaceIst: last?.istTime ?? null,
    status: completed === 0 ? "Acceptances published" : completed === races.length ? "Completed" : "In progress",
    trackCondition: meeting.track?.track_condition ?? meeting.track?.going ?? null,
    surface: meeting.track?.track_type ?? null,
    timezone: timeZone,
    races,
    provenance: provenance("PuntersEdge acceptances", `${ACCEPTANCES_URL}?date=${date}`, date, "verified"),
    notes,
  };
}

async function listSkyRacingMeetings(date: string): Promise<MeetingsResponse> {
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
            notes: ["Race times and fields are Data Unavailable from the Sky Racing schedule."],
          });
        }
      });
    });
  }

  if (!page.ok) {
    unavailableItems.push(
      unavailable("Sky Racing schedule", SCHEDULE_URL, page.error ?? "Schedule could not be retrieved.", date),
    );
  }

  return { country: "AU", date, meetings, unavailable: unavailableItems, retrievedAt };
}

export async function listAustraliaMeetings(date: string): Promise<MeetingsResponse> {
  const retrievedAt = new Date().toISOString();
  if (!puntersEdgeKey()) {
    const fallback = await listSkyRacingMeetings(date);
    fallback.unavailable.unshift(
      unavailable("PuntersEdge", ACCEPTANCES_URL, "PuntersEdge API key is not configured in environment settings.", date),
    );
    return fallback;
  }

  const sydneyToday = todayInZone("Australia/Sydney");
  const acceptances = await fetchAcceptances(date);
  const events = date >= sydneyToday ? await fetchAustraliaEvents(date) : { ok: true, data: [] as PeEvent[], status: 200 };
  const results =
    date <= sydneyToday
      ? await fetchAustraliaResults({ date }, { ttlMs: date < sydneyToday ? 6 * 60 * 60 * 1000 : 5 * 60 * 1000 })
      : { ok: true, data: [] as PeResult[], status: 200 };

  const unavailableItems = [];
  if (!acceptances.ok) {
    unavailableItems.push(unavailable("PuntersEdge acceptances", `${ACCEPTANCES_URL}?date=${date}`, acceptances.error ?? "Acceptances could not be retrieved.", date));
  }
  if (!events.ok) {
    unavailableItems.push(unavailable("PuntersEdge events", "https://api.puntersedge.online/v1/racing/events", events.error ?? "Events could not be retrieved.", date));
  }
  if (!results.ok) {
    unavailableItems.push(unavailable("PuntersEdge results", `${RESULTS_URL}?date=${date}`, results.error ?? "Results could not be retrieved.", date));
  }

  const meetings = (acceptances.data?.meetings ?? [])
    .map((meeting) => mapMeetingFromAcceptances(meeting, date, events.data ?? [], results.data ?? []))
    .filter((item): item is NonNullable<typeof item> => item != null);

  if (meetings.length) {
    return { country: "AU", date, meetings, unavailable: unavailableItems, retrievedAt };
  }

  return { country: "AU", date, meetings: [], unavailable: unavailableItems, retrievedAt };
}

export async function getAustraliaRacecard(date: string, courseId: string, raceNumber: number): Promise<Racecard | null> {
  if (!puntersEdgeKey()) return null;
  const acceptances = await fetchAcceptances(date);
  const meeting = (acceptances.data?.meetings ?? []).find((item) => {
    const id = item.venue_id || item.venue?.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return id === courseId || item.venue === courseId;
  });
  const race = meeting?.races?.find((item) => item.race_number === raceNumber);
  if (!meeting?.venue || !race) return null;

  const sydneyToday = todayInZone("Australia/Sydney");
  const results =
    date <= sydneyToday
      ? await fetchAustraliaResults({ date }, { ttlMs: date < sydneyToday ? 6 * 60 * 60 * 1000 : 5 * 60 * 1000 })
      : { ok: true, data: [] as PeResult[], status: 200 };
  const result = findResult(results.data ?? [], race, meeting.venue);
  const timeZone = timezoneForAustraliaVenue(meeting.venue, meeting.venue_id);
  const events = date >= sydneyToday ? await fetchAustraliaEvents(date) : { ok: true, data: [] as PeEvent[], status: 200 };
  const event = findEvent(events.data ?? [], race, meeting.venue);
  const utc = event?.start_time ?? result?.start_time ?? null;
  const localTime = race.start_time_local ?? formatUtcInZone(utc, timeZone);
  const sourceUrl = `${ACCEPTANCES_URL}?date=${date}&venue=${encodeURIComponent(meeting.venue)}`;
  const emergencies = (race.runners ?? []).filter((runner) => runner.emergency === true && runner.runner_name);
  const notes = [
    "Fields, weights, jockeys and trainers are Racing Australia acceptances served by PuntersEdge.",
    race.conditions ?? null,
    race.runner_set_note ?? null,
    emergencies.length ? `Emergencies not treated as declared runners: ${emergencies.map((item) => item.runner_name).join(", ")}.` : null,
    "Starting prices are shown only after a result is published.",
  ].filter((item): item is string => Boolean(item));

  return {
    country: "AU",
    date,
    courseId: meeting.venue_id || courseId,
    courseName: meeting.venue,
    raceNumber,
    raceId: race.race_id || australiaRaceKey(date, meeting.venue, raceNumber),
    name: race.race_name || `Race ${raceNumber}`,
    raceClass: race.race_class ?? null,
    distance: distanceLabel(race.distance_m),
    distanceMetres: race.distance_m ?? null,
    localTime,
    istTime: utc ? formatUtcInZone(utc, "Asia/Kolkata") : zonedLocalToIst(date, localTime, timeZone),
    status: raceStatusFromResult(result),
    trackCondition: meeting.track?.track_condition ?? meeting.track?.going ?? result?.track_condition ?? null,
    runners: declaredRunners(race)
      .map((runner) => mapAcceptanceRunner(runner, race.race_class ?? null, date, sourceUrl))
      .filter((item): item is Runner => item != null)
      .sort((a, b) => a.number - b.number),
    expertSelections: [],
    provenance: provenance("PuntersEdge acceptances", sourceUrl, date, "verified"),
    notes,
  };
}

function historyFromRuns(horseId: string, name: string, runs: PeFormRun[], sourceUrl: string): HorseHistory {
  const mapped = runs.map((run) => mapFormRun(run, sourceUrl)).filter((item): item is PastRun => item != null);
  return {
    horseId,
    name,
    sire: null,
    dam: null,
    damsire: null,
    rating: null,
    trainer: runs.find((run) => !run.status || run.status === "ran")?.trainer ?? runs[0]?.trainer ?? null,
    runs: mapped,
    trackwork: [],
    provenance: provenance("PuntersEdge form", sourceUrl, mapped[0]?.date ?? null, mapped.length ? "verified" : "unavailable"),
  };
}

export async function getAustraliaRaceHistories(card: Racecard, signal?: AbortSignal): Promise<HorseHistory[]> {
  const form = await fetchRaceForm(
    { raceId: card.raceId.startsWith("AU:") ? null : card.raceId, venue: card.courseName, date: card.date, raceNumber: card.raceNumber },
    signal,
  );
  const histories: HorseHistory[] = [];
  if (form.ok && form.data?.runners?.length) {
    for (const runner of form.data.runners) {
      if (!runner.name) continue;
      const horseId = runner.horse_ref || runner.name;
      let history = historyFromRuns(horseId, runner.name, runner.runs ?? [], `${FORM_URL}?venue=${encodeURIComponent(card.courseName)}`);
      if (!history.runs.length && runner.scratched !== true) {
        const fallback = await getAustraliaHorseHistory(horseId, runner.name, signal);
        if (fallback?.runs.length) history = fallback;
      }
      cacheHistory(history);
      histories.push(history);
    }
    return histories;
  }
  for (const runner of card.runners.filter((item) => !item.scratched)) {
    const history = await getAustraliaHorseHistory(runner.horseId, runner.name, signal);
    if (history) histories.push(history);
  }
  return histories;
}

export async function getAustraliaHorseHistory(
  horseId: string,
  name: string,
  signal?: AbortSignal,
): Promise<HorseHistory | null> {
  const cached = cachedAustraliaHistory(horseId, name);
  if (cached?.runs.length) return cached;
  if (!puntersEdgeKey()) return cached;
  const query = horseId.startsWith("pe:") ? horseId : name || horseId;
  let payload = await fetchHorseRuns(query, signal);
  if ((!payload.ok || !payload.data?.runs?.length) && name && query !== name) {
    payload = await fetchHorseRuns(name, signal);
  }
  if (!payload.ok || !payload.data) return cached;
  const history = historyFromRuns(payload.data.horse_ref || horseId, payload.data.horse || name, payload.data.runs ?? [], `${RUNS_URL}?horse=${encodeURIComponent(query)}`);
  cacheHistory(history);
  return history.runs.length ? history : cached ?? history;
}

function resultRows(result: PeResult): RaceResultRow[] {
  const runners = result.runners ?? [];
  if (runners.length) {
    return runners
      .filter((runner) => runner.name)
      .map((runner) => mapResultRow(runner, result))
      .sort((a, b) => (a.position ?? 99) - (b.position ?? 99) || (a.horseNumber ?? 99) - (b.horseNumber ?? 99));
  }
  return (result.placings ?? [])
    .filter((item) => item.name)
    .map((item) => ({
      position: item.position ?? null,
      horseNumber: item.number ?? null,
      horseName: item.name ?? "Unknown",
      jockey: null,
      trainer: null,
      weight: null,
      margin: null,
      time: null,
      odds: item.sp != null ? String(item.sp) : null,
      withdrawn: false,
    }));
}

function mapResultRow(runner: PeResultRunner, result: PeResult): RaceResultRow {
  const winnerSeconds = runner.position === 1 ? (runner.time_s ?? runner.race_time_s ?? result.race_time_s ?? null) : null;
  const clock = secondsToClock(winnerSeconds);
  const withdrawn = runner.status === "scratched" || runner.status === "late_scratching" || runner.status === "reserve";
  return {
    position: withdrawn ? null : runner.position ?? null,
    horseNumber: runner.number ?? null,
    horseName: runner.name ?? "Unknown",
    jockey: runner.jockey ?? null,
    trainer: runner.trainer ?? null,
    weight: kgLabel(runner.carried_kg ?? runner.weight_kg),
    margin: marginText(runner.margin),
    time: clock.time,
    odds: runner.sp != null ? String(runner.sp) : null,
    withdrawn,
  };
}

function mapRaceResult(result: PeResult, date: string, courseId: string): RaceResult | null {
  if (result.race_number == null || !result.venue) return null;
  return {
    country: "AU",
    date,
    courseId,
    courseName: result.venue_canonical || result.venue,
    raceNumber: result.race_number,
    raceId: result.race_id || australiaRaceKey(date, result.venue, result.race_number),
    status: result.status ?? "unknown",
    rows: resultRows(result),
    provenance: provenance("PuntersEdge results", `${RESULTS_URL}?date=${date}`, date, result.status === "final" ? "verified" : "estimated"),
  };
}

async function courseVenue(date: string, courseId: string): Promise<{ venue: string; courseId: string } | null> {
  const acceptances = await fetchAcceptances(date);
  const meeting = (acceptances.data?.meetings ?? []).find((item) => {
    const id = item.venue_id || item.venue?.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    return id === courseId || item.venue === courseId;
  });
  if (meeting?.venue) return { venue: meeting.venue, courseId: meeting.venue_id || courseId };
  return { venue: courseId, courseId };
}

export async function getAustraliaRaceResult(
  date: string,
  courseId: string,
  raceNumber: number,
): Promise<RaceResult | null> {
  if (!puntersEdgeKey()) return null;
  const course = await courseVenue(date, courseId);
  if (!course) return null;
  const results = await fetchAustraliaResults({ date }, { ttlMs: 5 * 60 * 1000 });
  const match = (results.data ?? []).find((item) => {
    if (item.race_number !== raceNumber) return false;
    const names = [item.venue, item.venue_canonical, item.venue_id].filter(Boolean).map((value) => String(value).toLowerCase());
    const targets = [course.venue, course.courseId, courseId].map((value) => value.toLowerCase());
    return names.some((name) => targets.some((target) => name === target || target.includes(name) || name.includes(target)));
  });
  return match ? mapRaceResult(match, date, course.courseId) : null;
}

export async function getAustraliaMeetingResults(date: string, courseId: string): Promise<RaceResult[]> {
  if (!puntersEdgeKey()) return [];
  const course = await courseVenue(date, courseId);
  if (!course) return [];
  const results = await fetchAustraliaResults({ date }, { ttlMs: 5 * 60 * 1000 });
  return (results.data ?? [])
    .filter((item) => {
      const names = [item.venue, item.venue_canonical, item.venue_id].filter(Boolean).map((value) => String(value).toLowerCase());
      const targets = [course.venue, course.courseId, courseId].map((value) => value.toLowerCase());
      return names.some((name) => targets.some((target) => name === target || target.includes(name) || name.includes(target)));
    })
    .map((item) => mapRaceResult(item, date, course.courseId))
    .filter((item): item is RaceResult => item != null)
    .sort((a, b) => a.raceNumber - b.raceNumber);
}

export async function getAustraliaResultRecord(
  raceId: string,
  signal?: AbortSignal,
): Promise<{ result: PeResult; date: string; raceKey: string } | null> {
  if (!puntersEdgeKey()) return null;
  const parsed = parseAustraliaRaceKey(raceId);
  let result: PeResult | undefined;
  if (parsed) {
    const day = await fetchAustraliaResults({ date: parsed.date }, { ttlMs: 6 * 60 * 60 * 1000, signal });
    result = (day.data ?? []).find((item) => item.race_number === parsed.raceNumber && australiaResultMatchesVenue(item, parsed.venue));
  } else {
    const payload = await fetchAustraliaResults({ raceId }, { ttlMs: 6 * 60 * 60 * 1000, signal });
    result = (payload.data ?? [])[0];
  }
  if (!result?.venue || result.race_number == null) return null;
  const date = parsed?.date ?? (result.start_time ? result.start_time.slice(0, 10) : "");
  return {
    result,
    date,
    raceKey: parsed ? raceId : australiaRaceKey(date, result.venue, result.race_number),
  };
}

export function publishedAustraliaWinnerTime(result: PeResult): string | null {
  const winner = (result.runners ?? []).find((runner) => runner.position === 1);
  return secondsToClock(winner?.time_s ?? winner?.race_time_s ?? result.race_time_s ?? null).time;
}
