import * as cheerio from "cheerio";
import { cleanText, parseNumber, provenance } from "../provenance";
import { metresFromDistance, parseIndiaDate, parseRaceTimeToSeconds, zonedLocalToIst } from "../time";
import type {
  ExpertSelection,
  HorseHistory,
  Meeting,
  PastRun,
  RaceResult,
  RaceResultRow,
  RaceStatus,
  RaceSummary,
  Racecard,
  Runner,
  TrackworkEntry,
} from "../types";
import { netWeightKg, parseAllowanceKg } from "../weights";

export const INDIA_VENUES: Record<string, { id: string; name: string }> = {
  "1": { id: "1", name: "Kolkata" },
  "2": { id: "2", name: "Mumbai" },
  "3": { id: "3", name: "Bangalore" },
  "4": { id: "4", name: "Chennai" },
  "7": { id: "7", name: "Delhi" },
  "8": { id: "8", name: "Mysore" },
  "9": { id: "9", name: "Ooty" },
  "10": { id: "10", name: "Pune" },
  "11": { id: "11", name: "Hyderabad" },
};

export function indiaRacecardUrl(date: string, venueId: string): string {
  return `https://www.indiarace.com/Home/racingCenterEvent?event_date=${date}&race_type=RACECARD&venueId=${venueId}`;
}

export function indiaSelectionsUrl(date: string, venueId: string): string {
  return `https://www.indiarace.com/Home/racingCenterEvent?event_date=${date}&race_type=SELECTIONS&venueId=${venueId}`;
}

export function indiaResultsUrl(date: string, venueId: string): string {
  return `https://www.indiarace.com/Home/racingCenterEvent?event_date=${date}&race_type=RESULTS&venueId=${venueId}`;
}

export function indiaTrackworkUrl(raceId: string): string {
  return `https://www.indiarace.com/Home/trackworkHistoryByRace/${raceId}/racecard`;
}

export function indiaHorseUrl(horseId: string, name = ""): string {
  // IndiaRace serves the statistics page from the horse ID. A path slug with
  // spaces is requested as %20 and the host answers HTTP 403, so the ID-only
  // URL is used for every horse.
  void name;
  return `https://www.indiarace.com/Home/horseStatistics/${encodeURIComponent(horseId)}`;
}

export function indiaOneResultUrl(venueId: string, date: string, raceNo: string): string {
  return `https://www.indiarace.com/Home/oneResultByRaceNo?venueId=${venueId}&event_date=${date}&race_no=${raceNo}`;
}

export function indiaRaceKey(venueId: string, date: string, raceNo: string): string {
  return `IN:${venueId}:${date}:${raceNo}`;
}

export function parseIndiaRaceKey(raceId: string): { venueId: string; date: string; raceNo: string } | null {
  const match = raceId.match(/^IN:(\d+):(\d{4}-\d{2}-\d{2}):(\d+)$/);
  if (!match) return null;
  return { venueId: match[1], date: match[2], raceNo: match[3] };
}

function raceStatusFromPage(hasResultsHint: boolean, localTime: string | null, date: string): RaceStatus {
  if (hasResultsHint) return "completed";
  if (!localTime) return "upcoming";
  const ist = zonedLocalToIst(date, localTime, "Asia/Kolkata");
  if (!ist) return "upcoming";
  return "upcoming";
}

export function parseIndiaMeetingsFromHome(html: string, date: string): Array<{ venueId: string; courseName: string }> {
  const $ = cheerio.load(html);
  const found = new Map<string, string>();
  $("a").each((_, el) => {
    const href = $(el).attr("href") ?? "";
    const match = href.match(/racingCenterEvent\?venueId=(\d+)&event_date=(\d{4}-\d{2}-\d{2})&race_type=RACECARD/i);
    if (match && match[2] === date) {
      const venueId = match[1];
      found.set(venueId, INDIA_VENUES[venueId]?.name ?? `Venue ${venueId}`);
    }
  });
  return [...found.entries()].map(([venueId, courseName]) => ({ venueId, courseName }));
}

export function parseIndiaRacecardPage(
  html: string,
  date: string,
  venueId: string,
  sourceUrl: string,
): { meeting: Meeting; cards: Racecard[] } | null {
  const $ = cheerio.load(html);
  const heading = cleanText($("h3.border_bottom").first().text());
  const headingMatch = heading.match(/Race Card\s*-\s*(.+?)\s*-\s*(.+)$/i);
  if (!headingMatch && !$("[id^=race-]").length) return null;
  const courseName = headingMatch?.[1] ?? INDIA_VENUES[venueId]?.name ?? `Venue ${venueId}`;
  const cards: Racecard[] = [];
  const races: RaceSummary[] = [];

  $("[id^=race-]").each((_, block) => {
    const root = $(block);
    const raceNumber = Number(cleanText(root.find(".side_num h1").first().text()));
    if (!Number.isFinite(raceNumber) || raceNumber <= 0) return;
    const raceIdMatch = cleanText(root.find(".side_num h5").first().text()).match(/\((\d+)\)/);
    const trackworkHref = root.find("a[href*='trackworkHistoryByRace']").attr("href") ?? "";
    const trackId = trackworkHref.match(/trackworkHistoryByRace\/(\d+)/)?.[1];
    const raceId = trackId ?? raceIdMatch?.[1] ?? `${venueId}-${date}-${raceNumber}`;
    const name = cleanText(root.find(".center_heading h2").first().text()) || `Race ${raceNumber}`;
    const raceClass = cleanText(root.find(".center_heading h3").first().text()) || null;
    const timeBits = root
      .find(".archive_time h4")
      .toArray()
      .map((el) => cleanText($(el).text()));
    const distance = timeBits.find((t) => /m/i.test(t)) ?? null;
    const localTime = timeBits.find((t) => /\d{1,2}:\d{2}/.test(t)) ?? null;
    const whipRestriction = raceClass && /whip/i.test(raceClass) ? raceClass : null;
    const runners: Runner[] = [];

    root.find("table.race_card_tab tbody tr").each((__, row) => {
      const cells = $(row).find("td");
      if (cells.length < 8) return;
      const numberText = cleanText($(cells[0]).clone().children().remove().end().text());
      const number = Number(numberText);
      if (!Number.isFinite(number)) return;
      const drawText = cleanText($(cells[0]).find("span").first().text()).replace(/[()]/g, "");
      const horseLink = $(cells[2]).find("a[href*='horseStatistics']").first();
      const href = horseLink.attr("href") ?? "";
      const horseMatch = href.match(/horseStatistics\/(\d+)\/([^/?#]+)/i);
      const horseName = cleanText(horseLink.text());
      if (!horseName) return;
      const pedigree = $(cells[2]).find("h6 a");
      const sire = cleanText(pedigree.eq(0).text()) || null;
      const dam = cleanText(pedigree.eq(1).text()) || null;
      const lastFive = cleanText($(cells[2]).find(".last-five-runs-lable").text()).replace(/\s*-\s*/g, "-") || null;
      const desc = cleanText($(cells[3]).text());
      const descMatch = desc.match(/(\d+)\s*y\s+([a-z]+)?\s*([cgfmh])/i);
      const trainerLink = $(cells[5]).find("a").first();
      const jockeyLink = $(cells[6]).find("a").first();
      const trainerHref = trainerLink.attr("href") ?? "";
      const jockeyHref = jockeyLink.attr("href") ?? "";
      const allotted = cleanText($(cells[7]).text()) || null;
      const allowance = cells.length > 8 ? cleanText($(cells[8]).text()) || null : null;
      const shoe = cells.length > 9 ? cleanText($(cells[9]).text()) || null : null;
      const equipment = cells.length > 10 ? cleanText($(cells[10]).text()) || null : null;
      const ratingCell = cells.length > 11 ? $(cells[11]) : null;
      const previousRating = ratingCell ? cleanText(ratingCell.find("sup").text()) || null : null;
      const officialRating = ratingCell
        ? cleanText(ratingCell.clone().find("sup").remove().end().text()) || null
        : null;
      const allottedKg = parseNumber(allotted);
      const allowanceKg = parseAllowanceKg(allowance);
      const net = netWeightKg(allottedKg, allowanceKg, 0);
      runners.push({
        number,
        horseId: horseMatch?.[1] ?? horseName,
        name: horseName,
        age: descMatch ? Number(descMatch[1]) : parseNumber(desc),
        sex: descMatch?.[3]?.toLowerCase() ?? null,
        colour: descMatch?.[2] ?? null,
        officialRating,
        previousRating,
        allottedWeight: allotted,
        allottedWeightKg: allottedKg,
        jockeyAllowance: allowance,
        jockeyAllowanceKg: allowanceKg,
        declaredOverweightKg: 0,
        netWeightKg: net,
        netWeightDisplay: net != null ? `${net} kg` : allotted,
        draw: parseNumber(drawText),
        jockey: cleanText(jockeyLink.text()) || null,
        jockeyId: jockeyHref.match(/jokeyStatisticsdata\/(\d+)/)?.[1] ?? null,
        trainer: cleanText(trainerLink.text()) || null,
        trainerId: trainerHref.match(/trainerStatisticsdata\/(\d+)/)?.[1] ?? null,
        lastFive,
        previousClass: null,
        currentClass: raceClass,
        daysSinceLastRun: null,
        equipment: [equipment, shoe].filter(Boolean).join(" ") || null,
        whipRestriction,
        veterinary: null,
        odds: null,
        sire,
        dam,
        damsire: null,
        scratched: false,
        provenance: provenance("IndiaRace", sourceUrl, date, "verified"),
      });
    });

    const istTime = zonedLocalToIst(date, localTime, "Asia/Kolkata");
    const status = raceStatusFromPage(false, localTime, date);
    races.push({
      raceNumber,
      raceId,
      name,
      raceClass,
      distance,
      distanceMetres: metresFromDistance(distance),
      localTime,
      istTime,
      status,
      runnerCount: runners.length,
    });
    cards.push({
      country: "IN",
      date,
      courseId: venueId,
      courseName,
      raceNumber,
      raceId,
      name,
      raceClass,
      distance,
      distanceMetres: metresFromDistance(distance),
      localTime,
      istTime,
      status,
      trackCondition: null,
      runners,
      expertSelections: [],
      provenance: provenance("IndiaRace", sourceUrl, date, "verified"),
      notes: [],
    });
  });

  if (!cards.length) return null;
  const first = races[0];
  const last = races[races.length - 1];
  return {
    meeting: {
      country: "IN",
      date,
      courseId: venueId,
      courseName,
      raceCount: races.length,
      firstRaceLocal: first?.localTime ?? null,
      lastRaceLocal: last?.localTime ?? null,
      firstRaceIst: first?.istTime ?? null,
      lastRaceIst: last?.istTime ?? null,
      status: "Racecard published",
      trackCondition: null,
      surface: "Turf",
      timezone: "Asia/Kolkata",
      races,
      provenance: provenance("IndiaRace", sourceUrl, date, "verified"),
      notes: [],
    },
    cards,
  };
}

export function parseIndiaSelections(html: string, date: string, venueId: string, sourceUrl: string): ExpertSelection[] {
  const $ = cheerio.load(html);
  const selections: ExpertSelection[] = [];
  $("table.serach-table-sire tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 3) return;
    const raceNumber = parseNumber(cleanText($(cells[0]).text()));
    if (!raceNumber) return;
    const picks: ExpertSelection["picks"] = [];
    cells.slice(2).each((index, cell) => {
      const text = cleanText($(cell).find("p").first().text());
      const match = text.match(/(\d+)\.\s*(.+?)\s*\((\d+)\)/);
      if (match) {
        picks.push({
          position: Number(match[1]),
          horseName: match[2].trim(),
          horseNumber: Number(match[3]),
        });
      } else if (text) {
        picks.push({ position: index + 1, horseName: text, horseNumber: null });
      }
    });
    if (picks.length) {
      selections.push({
        source: "IndiaRace",
        sourceUrl,
        raceNumber,
        picks,
        note: cleanText($(".selection_title").text()) || null,
      });
    }
  });
  void date;
  void venueId;
  return selections;
}

export function parseIndiaHorseHistory(html: string, horseId: string, sourceUrl: string): HorseHistory | null {
  const $ = cheerio.load(html);
  const name = cleanText($(".detail-left-sire h4").first().text());
  if (!name) return null;
  const pedigree = cleanText($(".horseStatistics-table h6").first().text());
  const [sire, dam] = pedigree.split("/").map((part) => cleanText(part));
  const rating = cleanText($(".right-serispan").first().text()) || null;
  const trainer = cleanText($(".left-serispan:contains('Trainer')").parent().next().text()) || null;
  const runs: PastRun[] = [];
  $("#siretable tbody tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 10) return;
    const date = parseIndiaDate(cleanText($(cells[1]).text()));
    if (!date) return;
    const raceLink = $(cells[5]).find("a").attr("href") ?? "";
    const time = cleanText($(cells[9]).text()) || null;
    const venueId = raceLink.match(/venueId=(\d+)/)?.[1];
    const eventDate = raceLink.match(/event_date=(\d{4}-\d{2}-\d{2})/)?.[1] ?? date;
    const raceNo = raceLink.match(/race_no=(\d+)/)?.[1] ?? cleanText($(cells[5]).text()).match(/^(\d+)/)?.[1] ?? null;
    runs.push({
      date,
      course: cleanText($(cells[2]).text()),
      distance: cleanText($(cells[3]).text()) || null,
      distanceMetres: metresFromDistance(cleanText($(cells[3]).text())),
      raceClass: cleanText($(cells[4]).text()) || null,
      raceNumber: raceNo,
      raceId: venueId && raceNo ? indiaRaceKey(venueId, eventDate, raceNo) : raceNo,
      raceName: null,
      position: parseNumber(cleanText($(cells[5]).text()).match(/\((\d+)\)/)?.[1] ?? null),
      fieldSize: null,
      jockey: cleanText($(cells[6]).text()) || null,
      weight: cleanText($(cells[7]).text()) || null,
      weightKg: parseNumber(cleanText($(cells[7]).text())),
      margin: cleanText($(cells[8]).text()) || null,
      time,
      timeSeconds: parseRaceTimeToSeconds(time),
      rating: cleanText($(cells[10]).text()) || null,
      odds: null,
      going: null,
      provenance: provenance("IndiaRace", sourceUrl, date, time ? "verified" : "unavailable"),
    });
  });
  return {
    horseId,
    name,
    sire: sire || null,
    dam: dam || null,
    damsire: null,
    rating,
    trainer,
    runs,
    trackwork: [],
    provenance: provenance("IndiaRace", sourceUrl, runs[0]?.date ?? null, "verified"),
  };
}

export function parseIndiaTrackwork(html: string, sourceUrl: string, sourceLabel: string): TrackworkEntry[] {
  const $ = cheerio.load(html);
  const entries: TrackworkEntry[] = [];
  $("table tbody tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 5) return;
    const date = parseIndiaDate(cleanText($(cells[0]).text()));
    if (!date) return;
    const comment = cleanText($(cells[2]).text());
    const companion = comment.match(/^([A-Za-z0-9 .'-]+)/)?.[1] ?? null;
    entries.push({
      date,
      venue: cleanText($(cells[1]).text()) || null,
      distance: cleanText($(cells[4]).text()) || null,
      surface: cleanText($(cells[5]).text()) || null,
      comment: comment || null,
      margin: cleanText($(cells[3]).text()) || null,
      companion,
      timings: extractSectionals(comment),
      sourceLabel,
      provenance: provenance(sourceLabel, sourceUrl, date, "verified"),
    });
  });
  return entries;
}

function extractSectionals(comment: string): TrackworkEntry["timings"] {
  const pick = (pattern: RegExp): string | null => comment.match(pattern)?.[1] ?? null;
  return {
    m1200: pick(/1200[^\d]{0,6}(\d{1,2}[:.]\d{2}(?:\.\d+)?)/i),
    m1000: pick(/1000[^\d]{0,6}(\d{1,2}[:.]\d{2}(?:\.\d+)?)/i),
    m800: pick(/800[^\d/]{0,4}(\d{2}(?:\.\d+)?)/i),
    m600: pick(/600[^\d/]{0,4}(\d{2}(?:\.\d+)?)/i),
    m400: pick(/400[^\d/]{0,4}(\d{2}(?:\.\d+)?)/i),
  };
}

export interface IndiaRaceResultField {
  raceId: string;
  date: string;
  course: string;
  distance: string | null;
  raceClass: string | null;
  going: string | null;
  rows: Array<{
    horseId: string;
    horseName: string;
    horseNumber: number | null;
    position: number | null;
    time: string | null;
    margin: string | null;
    weight: string | null;
    jockey: string | null;
    trainer: string | null;
    draw: number | null;
  }>;
}

export function parseIndiaOneRaceResult(
  html: string,
  venueId: string,
  date: string,
  raceNo: string,
): IndiaRaceResultField | null {
  const $ = cheerio.load(html);
  const heading = cleanText($("h3, h2, .center_heading h2").first().text());
  const course =
    cleanText($("h3.border_bottom, h2").filter((_, el) => /RESULTS/i.test($(el).text())).first().text()).match(
      /RESULTS\s*-\s*(.+?)\s*-/i,
    )?.[1] ??
    INDIA_VENUES[venueId]?.name ??
    venueId;
  const distance = cleanText($("h4, .archive_time h4").filter((_, el) => /\d+\s*M/i.test($(el).text())).first().text()) || null;
  const raceClass = cleanText($("h3").filter((_, el) => /class/i.test($(el).text())).first().text()) || heading || null;
  const rows: IndiaRaceResultField["rows"] = [];
  $("table.result-table-new1 tbody tr").each((_, row) => {
    const cells = $(row).find("td");
    if (cells.length < 8) return;
    const horseLink = $(cells[2]).find("a[href*='horseStatistics']").first();
    const href = horseLink.attr("href") ?? "";
    const horseMatch = href.match(/horseStatistics\/(\d+)\/([^/?#]+)/i);
    const horseName = cleanText(horseLink.text() || $(cells[2]).find("h5").text());
    if (!horseName) return;
    const time = cleanText($(cells[cells.length - 1]).text()) || null;
    rows.push({
      horseId: horseMatch?.[1] ?? horseName,
      horseName,
      horseNumber: parseNumber(cleanText($(cells[1]).text())),
      position: parseNumber(cleanText($(cells[0]).text())),
      time: time && /\d/.test(time) ? time : null,
      margin: cleanText($(cells[11]).text()) || cleanText($(cells[10]).text()) || null,
      weight: cleanText($(cells[6]).text()) || null,
      jockey: cleanText($(cells[5]).text()) || null,
      trainer: cleanText($(cells[4]).text()) || null,
      draw: parseNumber(cleanText($(cells[8]).text())),
    });
  });
  if (!rows.length) return null;
  return {
    raceId: indiaRaceKey(venueId, date, raceNo),
    date,
    course,
    distance,
    raceClass,
    going: null,
    rows,
  };
}

export function parseIndiaResults(html: string, date: string, venueId: string, sourceUrl: string): RaceResult[] {
  const $ = cheerio.load(html);
  const results: RaceResult[] = [];
  $("[id^=race-]").each((_, block) => {
    const root = $(block);
    const raceNumber = Number(cleanText(root.find(".side_num h1").first().text()));
    if (!raceNumber) return;
    const rows: RaceResultRow[] = [];
    root.find("table.result-table-new1 tbody tr, table.racingCenterEvent-table tbody tr").each((__, row) => {
      const cells = $(row).find("td");
      if (cells.length < 8) return;
      const horseName = cleanText($(cells[2]).find("a").first().text() || $(cells[2]).text());
      if (!horseName) return;
      rows.push({
        position: parseNumber(cleanText($(cells[0]).text())),
        horseNumber: parseNumber(cleanText($(cells[1]).text())),
        horseName,
        trainer: cleanText($(cells[4]).text()) || null,
        jockey: cleanText($(cells[5]).text()) || null,
        weight: cleanText($(cells[6]).text()) || null,
        margin: cleanText($(cells[10]).text()) || cleanText($(cells[9]).text()) || null,
        time: cleanText($(cells[cells.length - 1]).text()) || null,
        odds: cells.length > 13 ? cleanText($(cells[13]).text()) || null : null,
        withdrawn: /wd|withdrawn/i.test(cleanText($(cells[0]).text())),
      });
    });
    if (!rows.length) return;
    results.push({
      country: "IN",
      date,
      courseId: venueId,
      courseName: INDIA_VENUES[venueId]?.name ?? venueId,
      raceNumber,
      raceId: `${venueId}-${date}-${raceNumber}`,
      status: "Official",
      rows,
      provenance: provenance("IndiaRace", sourceUrl, date, "verified"),
    });
  });
  return results;
}
