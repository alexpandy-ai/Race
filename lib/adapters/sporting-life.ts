import { fetchJson } from "../http";
import { provenance } from "../provenance";
import { metresFromDistance, parseRaceTimeToSeconds, zonedLocalToIst } from "../time";
import type {
  CountryCode,
  HorseHistory,
  Meeting,
  MeetingsResponse,
  PastRun,
  RaceResult,
  RaceStatus,
  RaceSummary,
  Racecard,
  Runner,
} from "../types";
import { netWeightKg, stonesPoundsToKg } from "../weights";

const BASE = "https://www.sportinglife.com/api/horse-racing";

interface SlCountry {
  short_name?: string;
  long_name?: string;
}

interface SlRaceSummary {
  race_summary_reference?: { id?: number };
  name?: string;
  course_name?: string;
  distance?: string;
  date?: string;
  time?: string;
  ride_count?: number;
  race_stage?: string;
  race_class?: string;
  winning_time?: string;
  verdict?: string;
}

interface SlMeeting {
  meeting_summary?: {
    meeting_reference?: { id?: number };
    date?: string;
    status?: string;
    going?: string;
    surface_summary?: string;
    visible?: boolean;
    course?: { name?: string; country?: SlCountry };
  };
  races?: SlRaceSummary[];
}

interface SlRide {
  cloth_number?: number;
  draw_number?: number;
  finish_position?: number;
  ride_status?: string;
  handicap?: string;
  jockey_claim?: number;
  headgear?: Array<{ name?: string; symbol?: string }>;
  betting?: { current_odds?: string };
  horse?: {
    horse_reference?: { id?: number };
    name?: string;
    age?: number;
    last_ran_days?: number;
    sex?: { type?: string };
    formsummary?: { display_text?: string };
    previous_results?: Array<{
      race_id?: number;
      date?: string;
      course_name?: string;
      distance?: string;
      weight?: string;
      position?: number;
      runner_count?: number;
      race_class?: string;
      race_name?: string;
      going?: string;
      odds?: string;
    }>;
  };
  trainer?: { business_reference?: { id?: number }; name?: string };
  jockey?: { person_reference?: { id?: number }; name?: string };
}

interface SlRace {
  race_summary?: SlRaceSummary & { course_surface?: { surface?: string } };
  rides?: SlRide[];
  betting_forecast?: string;
}

const UK_CODES = new Set(["ENG", "SCO", "WAL", "NIR", "GB", "UK"]);

function countryMatches(code: CountryCode, shortName: string | undefined): boolean {
  if (!shortName) return false;
  if (code === "GB") return UK_CODES.has(shortName);
  if (code === "ZA") return shortName === "SAF" || shortName === "RSA" || shortName === "ZA";
  if (code === "AU") return shortName === "AUS" || shortName === "AU";
  return false;
}

function timezoneFor(code: CountryCode): string {
  if (code === "ZA") return "Africa/Johannesburg";
  if (code === "AU") return "Australia/Sydney";
  return "Europe/London";
}

function mapStatus(stage: string | undefined): RaceStatus {
  const value = (stage ?? "").toUpperCase();
  if (value.includes("WEIGH") || value.includes("RESULT") || value.includes("FINISHED")) return "completed";
  if (value.includes("ABANDON")) return "abandoned";
  if (value.includes("POSTPON")) return "postponed";
  if (value.includes("DORMANT") || value.includes("DECLARED") || value.includes("GOING")) return "upcoming";
  return "unknown";
}

function toRaceSummary(race: SlRaceSummary, date: string, tz: string, index: number): RaceSummary {
  const localTime = race.time ?? null;
  return {
    raceNumber: index + 1,
    raceId: String(race.race_summary_reference?.id ?? `${date}-${index + 1}`),
    name: race.name ?? `Race ${index + 1}`,
    raceClass: race.race_class || null,
    distance: race.distance ?? null,
    distanceMetres: metresFromDistance(race.distance),
    localTime,
    istTime: zonedLocalToIst(date, localTime, tz),
    status: mapStatus(race.race_stage),
    runnerCount: race.ride_count ?? null,
  };
}

function meetingFromPayload(payload: SlMeeting, country: CountryCode): Meeting | null {
  const summary = payload.meeting_summary;
  if (!summary?.date || !summary.course?.name) return null;
  if (!countryMatches(country, summary.course.country?.short_name)) return null;
  const tz = timezoneFor(country);
  const races = (payload.races ?? []).map((race, index) => toRaceSummary(race, summary.date as string, tz, index));
  const first = races[0];
  const last = races[races.length - 1];
  const meetingId = String(summary.meeting_reference?.id ?? summary.course.name);
  return {
    country,
    date: summary.date,
    courseId: meetingId,
    courseName: summary.course.name,
    raceCount: races.length,
    firstRaceLocal: first?.localTime ?? null,
    lastRaceLocal: last?.localTime ?? null,
    firstRaceIst: first?.istTime ?? null,
    lastRaceIst: last?.istTime ?? null,
    status: summary.status ?? "Listed",
    trackCondition: summary.going ?? null,
    surface: summary.surface_summary ?? null,
    timezone: tz,
    races,
    provenance: provenance(
      "Sporting Life",
      `${BASE}/meeting/${meetingId}`,
      summary.date,
      "verified",
    ),
    notes: summary.visible === false ? ["Meeting is published by Sporting Life but hidden from the daily racecards index."] : [],
  };
}

async function dailyCards(date: string): Promise<SlMeeting[]> {
  const url = `${BASE}/racing/racecards/${date}`;
  const result = await fetchJson<SlMeeting[]>(url, 5 * 60 * 1000);
  return result.ok && Array.isArray(result.data) ? result.data : [];
}

async function meetingById(id: number): Promise<SlMeeting | null> {
  const result = await fetchJson<SlMeeting>(`${BASE}/meeting/${id}`, 10 * 60 * 1000);
  return result.ok ? result.data : null;
}

async function discoverHiddenMeetings(date: string, country: CountryCode, visible: SlMeeting[]): Promise<SlMeeting[]> {
  if (country !== "ZA" && country !== "AU") return [];
  const ids = visible
    .map((item) => item.meeting_summary?.meeting_reference?.id)
    .filter((id): id is number => typeof id === "number");
  const maxId = ids.length ? Math.max(...ids) : 123360;
  const minId = ids.length ? Math.min(...ids) : maxId - 40;
  const found: SlMeeting[] = [];
  for (let id = minId - 40; id <= maxId + 20; id += 1) {
    if (ids.includes(id)) continue;
    const meeting = await meetingById(id);
    if (!meeting?.meeting_summary) continue;
    if (meeting.meeting_summary.date !== date) continue;
    if (!countryMatches(country, meeting.meeting_summary.course?.country?.short_name)) continue;
    found.push(meeting);
  }
  return found;
}

export async function listSportingLifeMeetings(country: CountryCode, date: string): Promise<MeetingsResponse> {
  const retrievedAt = new Date().toISOString();
  const visible = await dailyCards(date);
  const matched = visible.filter((item) => countryMatches(country, item.meeting_summary?.course?.country?.short_name));
  const hidden = await discoverHiddenMeetings(date, country, visible);
  const meetings = [...matched, ...hidden]
    .map((item) => meetingFromPayload(item, country))
    .filter((item): item is Meeting => item != null);

  const unavailable = [];
  if (!meetings.length) {
    unavailable.push({
      available: false as const,
      reason:
        country === "GB"
          ? `No United Kingdom meetings were published on Sporting Life for ${date}.`
          : country === "ZA"
            ? `No South African meetings were published on Sporting Life for ${date}.`
            : `Sporting Life did not publish Australian meetings for ${date}.`,
      provenance: provenance("Sporting Life", `${BASE}/racing/racecards/${date}`, date, "unavailable"),
    });
  }
  return { country, date, meetings, unavailable, retrievedAt };
}

function runnerFromRide(ride: SlRide, cardClass: string | null, sourceUrl: string, date: string): Runner | null {
  const name = ride.horse?.name;
  if (!name) return null;
  const allotted = ride.handicap ?? null;
  const allottedKg = stonesPoundsToKg(allotted);
  const claim = ride.jockey_claim ?? 0;
  const claimKg = claim ? Number((claim * 0.45359237).toFixed(2)) : 0;
  const net = netWeightKg(allottedKg, claimKg, 0);
  return {
    number: ride.cloth_number ?? 0,
    horseId: String(ride.horse?.horse_reference?.id ?? name),
    name,
    age: ride.horse?.age ?? null,
    sex: ride.horse?.sex?.type ?? null,
    colour: null,
    officialRating: null,
    previousRating: null,
    allottedWeight: allotted,
    allottedWeightKg: allottedKg,
    jockeyAllowance: claim ? String(claim) : null,
    jockeyAllowanceKg: claimKg,
    declaredOverweightKg: 0,
    netWeightKg: net,
    netWeightDisplay: allotted ? `${allotted}${claim ? ` claim ${claim}` : ""}` : null,
    draw: ride.draw_number ?? null,
    jockey: ride.jockey?.name ?? null,
    jockeyId: ride.jockey?.person_reference?.id ? String(ride.jockey.person_reference.id) : null,
    trainer: ride.trainer?.name ?? null,
    trainerId: ride.trainer?.business_reference?.id ? String(ride.trainer.business_reference.id) : null,
    lastFive: ride.horse?.formsummary?.display_text ?? null,
    previousClass: ride.horse?.previous_results?.[0]?.race_class || ride.horse?.previous_results?.[0]?.race_name || null,
    currentClass: cardClass,
    daysSinceLastRun: ride.horse?.last_ran_days ?? null,
    equipment: ride.headgear?.map((item) => item.name || item.symbol).filter(Boolean).join(", ") || null,
    whipRestriction: null,
    veterinary: null,
    odds: ride.betting?.current_odds ?? null,
    sire: null,
    dam: null,
    damsire: null,
    scratched: (ride.ride_status ?? "").toUpperCase().includes("NON"),
    provenance: provenance("Sporting Life", sourceUrl, date, "verified"),
  };
}

export async function getSportingLifeRacecard(
  country: CountryCode,
  date: string,
  courseId: string,
  raceNumber: number,
): Promise<Racecard | null> {
  const meetings = await listSportingLifeMeetings(country, date);
  const meeting = meetings.meetings.find((item) => item.courseId === courseId);
  const race = meeting?.races.find((item) => item.raceNumber === raceNumber);
  if (!meeting || !race) return null;
  const url = `${BASE}/race/${race.raceId}`;
  const payload = await fetchJson<SlRace>(url, 5 * 60 * 1000);
  if (!payload.ok || !payload.data) return null;
  const runners = (payload.data.rides ?? [])
    .map((ride) => runnerFromRide(ride, race.raceClass, url, date))
    .filter((item): item is Runner => item != null)
    .sort((a, b) => a.number - b.number);
  return {
    country,
    date,
    courseId,
    courseName: meeting.courseName,
    raceNumber,
    raceId: race.raceId,
    name: race.name,
    raceClass: race.raceClass,
    distance: race.distance,
    distanceMetres: race.distanceMetres,
    localTime: race.localTime,
    istTime: race.istTime,
    status: race.status,
    trackCondition: meeting.trackCondition,
    runners,
    expertSelections: parseVerdict(payload.data.race_summary?.verdict, race.raceNumber, url),
    provenance: provenance("Sporting Life", url, date, "verified"),
    notes: [
      "Racing Post, At The Races and Sporting Life HTML pages were not used where they blocked automated retrieval. Sporting Life public JSON is the available source.",
    ],
  };
}

export async function getSportingLifeHorseHistory(horseId: string, name: string): Promise<HorseHistory | null> {
  const url = `${BASE}/horse/${horseId}`;
  const payload = await fetchJson<{
    horse?: { name?: string; previous_results?: SlRide["horse"] extends infer H ? (H extends { previous_results?: infer P } ? P : never) : never };
    previous_results?: Array<{
      race_id?: number;
      date?: string;
      course_name?: string;
      distance?: string;
      weight?: string;
      position?: number;
      runner_count?: number;
      race_class?: string;
      race_name?: string;
      going?: string;
      odds?: string;
    }>;
    name?: string;
  }>(url, 30 * 60 * 1000);

  const previous =
    payload.data?.previous_results ??
    payload.data?.horse?.previous_results ??
    [];
  if (!payload.ok) return null;
  const runs: PastRun[] = (previous ?? []).map((run) => ({
    date: run.date ?? "",
    course: run.course_name ?? "",
    distance: run.distance ?? null,
    distanceMetres: metresFromDistance(run.distance),
    raceClass: run.race_class || run.race_name || null,
    raceNumber: null,
    raceId: run.race_id ? String(run.race_id) : null,
    raceName: run.race_name ?? null,
    position: run.position ?? null,
    fieldSize: run.runner_count ?? null,
    jockey: null,
    weight: run.weight ?? null,
    weightKg: stonesPoundsToKg(run.weight),
    margin: null,
    time: null,
    timeSeconds: null,
    rating: null,
    odds: run.odds ?? null,
    going: run.going ?? null,
    provenance: provenance("Sporting Life", url, run.date ?? null, "verified"),
  }));
  return {
    horseId,
    name: payload.data?.horse?.name ?? payload.data?.name ?? name,
    sire: null,
    dam: null,
    damsire: null,
    rating: null,
    trainer: null,
    runs,
    trackwork: [],
    provenance: provenance("Sporting Life", url, runs[0]?.date ?? null, "verified"),
  };
}

export async function enrichSportingLifeTimes(history: HorseHistory): Promise<HorseHistory> {
  const updated = { ...history, runs: [...history.runs] };
  for (const run of updated.runs.slice(0, 6)) {
    if (!run.raceId || run.time) continue;
    const url = `${BASE}/race/${run.raceId}`;
    const payload = await fetchJson<SlRace>(url, 30 * 60 * 1000);
    const ride = payload.data?.rides?.find((item) => String(item.horse?.horse_reference?.id) === history.horseId);
    const winning = payload.data?.race_summary?.winning_time ?? null;
    if (ride?.finish_position === 1 && winning) {
      run.time = winning;
      run.timeSeconds = parseRaceTimeToSeconds(winning);
      run.provenance = provenance("Sporting Life", url, run.date, "verified");
    } else if (ride && ride.finish_position && ride.finish_position > 1) {
      run.time = null;
      run.timeSeconds = null;
      run.provenance = provenance(
        "Sporting Life",
        url,
        run.date,
        "unavailable",
      );
    }
  }
  return updated;
}

export async function getSportingLifeResult(country: CountryCode, date: string, courseId: string, raceNumber: number): Promise<RaceResult | null> {
  const card = await getSportingLifeRacecard(country, date, courseId, raceNumber);
  if (!card) return null;
  const url = `${BASE}/race/${card.raceId}`;
  const payload = await fetchJson<SlRace>(url, 2 * 60 * 1000);
  if (!payload.ok || !payload.data?.rides) return null;
  const finished = payload.data.rides.filter((ride) => (ride.finish_position ?? 0) > 0);
  if (!finished.length) return null;
  return {
    country,
    date,
    courseId,
    courseName: card.courseName,
    raceNumber,
    raceId: card.raceId,
    status: payload.data.race_summary?.race_stage ?? "Result",
    rows: finished
      .map((ride) => ({
        position: ride.finish_position ?? null,
        horseNumber: ride.cloth_number ?? null,
        horseName: ride.horse?.name ?? "Unknown",
        jockey: ride.jockey?.name ?? null,
        trainer: ride.trainer?.name ?? null,
        weight: ride.handicap ?? null,
        margin: null,
        time: ride.finish_position === 1 ? payload.data?.race_summary?.winning_time ?? null : null,
        odds: ride.betting?.current_odds ?? null,
        withdrawn: false,
      }))
      .sort((a, b) => (a.position ?? 99) - (b.position ?? 99)),
    provenance: provenance("Sporting Life", url, date, "verified"),
  };
}

export function sportingLifePreviousRunsFromCard(card: Racecard, rides: SlRide[]): Map<string, PastRun[]> {
  const map = new Map<string, PastRun[]>();
  for (const ride of rides) {
    const id = String(ride.horse?.horse_reference?.id ?? "");
    const runs: PastRun[] = (ride.horse?.previous_results ?? []).map((run) => ({
      date: run.date ?? "",
      course: run.course_name ?? "",
      distance: run.distance ?? null,
      distanceMetres: metresFromDistance(run.distance),
      raceClass: run.race_class || run.race_name || null,
      raceNumber: null,
      raceId: run.race_id ? String(run.race_id) : null,
      raceName: run.race_name ?? null,
      position: run.position ?? null,
      fieldSize: run.runner_count ?? null,
      jockey: null,
      weight: run.weight ?? null,
      weightKg: stonesPoundsToKg(run.weight),
      margin: null,
      time: null,
      timeSeconds: null,
      rating: null,
      odds: run.odds ?? null,
      going: run.going ?? null,
      provenance: provenance("Sporting Life", card.provenance.sourceUrl, run.date ?? null, "verified"),
    }));
    map.set(id, runs);
  }
  return map;
}

function parseVerdict(verdict: string | undefined, raceNumber: number, sourceUrl: string) {
  if (!verdict) return [];
  const names = [...verdict.matchAll(/<li>\s*<b>(.*?)<\/b>/gi)].map((match) => match[1].replace(/\s*\([A-Z]+\)\s*$/, "").trim());
  if (!names.length) return [];
  return [
    {
      source: "Sporting Life",
      sourceUrl,
      raceNumber,
      picks: names.map((horseName, index) => ({ position: index + 1, horseName, horseNumber: null })),
      note: null,
    },
  ];
}

export async function getSportingLifeRacePayload(raceId: string): Promise<SlRace | null> {
  const payload = await fetchJson<SlRace>(`${BASE}/race/${raceId}`, 5 * 60 * 1000);
  return payload.ok ? payload.data : null;
}
