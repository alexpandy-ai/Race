import { fetchText } from "../http";
import { provenance } from "../provenance";
import { metresFromDistance } from "../time";
import { stonesPoundsToKg } from "../weights";
import type { CountryCode, HorseHistory, Racecard } from "../types";
import { getHorseHistory, getRacecard, getSportingLifeRacePayload } from "../adapters";
import {
  cachedAustraliaHistory,
  getAustraliaRaceHistories,
  getAustraliaResultRecord,
  publishedAustraliaWinnerTime,
} from "../adapters/australia";
import {
  indiaOneResultUrl,
  parseIndiaOneRaceResult,
  parseIndiaRaceKey,
} from "../adapters/india-parse";
import { applyEstimatedTimes, participantTimeFromPublished } from "./timing";
import type { HistoricalRaceRecord } from "./types";

export class HistoricalRaceRepository {
  private readonly races = new Map<string, HistoricalRaceRecord | null>();
  private readonly histories = new Map<string, HorseHistory | null>();

  constructor(
    private readonly country: CountryCode,
    private readonly signal?: AbortSignal,
  ) {}

  async loadCard(date: string, courseId: string, raceNumber: number): Promise<Racecard | null> {
    const card = await getRacecard(this.country, date, courseId, raceNumber);
    if (card && this.country === "AU") {
      const histories = await getAustraliaRaceHistories(card, this.signal);
      for (const history of histories) {
        this.histories.set(history.horseId, history);
      }
    }
    return card;
  }

  async loadHistory(horseId: string, name: string): Promise<HorseHistory | null> {
    const cached = this.histories.get(horseId);
    if (cached !== undefined) return cached;
    if (this.signal?.aborted) return null;
    if (this.country === "AU") {
      const fromForm = cachedAustraliaHistory(horseId, name);
      if (fromForm?.runs.length) {
        this.histories.set(horseId, fromForm);
        return fromForm;
      }
    }
    const history = await getHorseHistory(this.country, horseId, name, { includeTrackwork: false, signal: this.signal });
    this.histories.set(horseId, history);
    return history;
  }

  loadedHistory(horseId: string): HorseHistory | null {
    return this.histories.get(horseId) ?? null;
  }

  async loadRace(raceId: string): Promise<HistoricalRaceRecord | null> {
    if (this.races.has(raceId)) return this.races.get(raceId) ?? null;
    if (this.signal?.aborted) return null;
    let record: HistoricalRaceRecord | null = null;
    switch (this.country) {
      case "IN":
        record = await this.loadIndiaRace(raceId);
        break;
      case "ZA":
      case "GB":
        record = await this.loadSportingLifeRace(raceId);
        break;
      case "AU":
        record = await this.loadAustraliaRace(raceId);
        break;
      default: {
        const exhaustive: never = this.country;
        throw new Error(`Unsupported country: ${exhaustive}`);
      }
    }
    const estimated = record ? applyEstimatedTimes(record) : null;
    this.races.set(raceId, estimated);
    return estimated;
  }

  raceCount(): number {
    return [...this.races.values()].filter(Boolean).length;
  }

  historyCount(): number {
    return [...this.histories.values()].filter(Boolean).length;
  }

  private async loadIndiaRace(raceId: string): Promise<HistoricalRaceRecord | null> {
    const parsed = parseIndiaRaceKey(raceId);
    if (!parsed) return null;
    const url = indiaOneResultUrl(parsed.venueId, parsed.date, parsed.raceNo);
    const page = await fetchText(url, { ttlMs: 30 * 60 * 1000, signal: this.signal });
    if (!page.ok) return null;
    const field = parseIndiaOneRaceResult(page.body, parsed.venueId, parsed.date, parsed.raceNo);
    if (!field) return null;
    return {
      raceId: field.raceId,
      date: field.date,
      course: field.course,
      distance: field.distance,
      distanceMetres: metresFromDistance(field.distance),
      raceClass: field.raceClass,
      going: field.going,
      participants: field.rows.map((row) => ({
        horseId: row.horseId,
        horseName: row.horseName,
        horseNumber: row.horseNumber,
        position: row.position,
        ...participantTimeFromPublished(row.time),
        margin: row.margin,
        weight: row.weight,
        weightKg: row.weight ? Number(row.weight) : null,
        jockey: row.jockey,
        trainer: row.trainer,
        draw: row.draw,
      })),
      provenance: provenance("IndiaRace", url, field.date, "verified"),
    };
  }

  private async loadSportingLifeRace(raceId: string): Promise<HistoricalRaceRecord | null> {
    const payload = await getSportingLifeRacePayload(raceId);
    if (!payload?.rides?.length) return null;
    const summary = payload.race_summary;
    const winning = summary?.winning_time ?? null;
    const url = `https://www.sportinglife.com/api/horse-racing/race/${raceId}`;
    return {
      raceId,
      date: summary?.date ?? "",
      course: summary?.course_name ?? "",
      distance: summary?.distance ?? null,
      distanceMetres: metresFromDistance(summary?.distance),
      raceClass: summary?.race_class || summary?.name || null,
      going: null,
      participants: payload.rides
        .filter((ride) => ride.horse?.name)
        .map((ride) => {
          const winnerTime = ride.finish_position === 1 ? winning : null;
          return {
            horseId: String(ride.horse?.horse_reference?.id ?? ride.horse?.name),
            horseName: ride.horse?.name ?? "Unknown",
            horseNumber: ride.cloth_number ?? null,
            position: ride.finish_position ?? null,
            ...participantTimeFromPublished(winnerTime),
            margin: null,
            weight: ride.handicap ?? null,
            weightKg: stonesPoundsToKg(ride.handicap),
            jockey: ride.jockey?.name ?? null,
            trainer: ride.trainer?.name ?? null,
            draw: ride.draw_number ?? null,
          };
        }),
      provenance: provenance("Sporting Life", url, summary?.date ?? null, winning ? "verified" : "unavailable"),
    };
  }

  private async loadAustraliaRace(raceId: string): Promise<HistoricalRaceRecord | null> {
    const payload = await getAustraliaResultRecord(raceId, this.signal);
    if (!payload?.result.runners?.length) return null;
    const winning = publishedAustraliaWinnerTime(payload.result);
    return {
      raceId: payload.raceKey,
      date: payload.date,
      course: payload.result.venue_canonical || payload.result.venue || "",
      distance: payload.result.distance_m != null ? `${payload.result.distance_m}m` : null,
      distanceMetres: payload.result.distance_m ?? null,
      raceClass: payload.result.race_class ?? payload.result.race_name ?? null,
      going: payload.result.going ?? payload.result.track_condition ?? null,
      participants: payload.result.runners
        .filter((runner) => runner.name && runner.status !== "scratched" && runner.status !== "late_scratching")
        .map((runner) => ({
          horseId: runner.horse_ref || runner.name || "unknown",
          horseName: runner.name ?? "Unknown",
          horseNumber: runner.number ?? null,
          position: runner.position ?? null,
          ...participantTimeFromPublished(runner.position === 1 ? winning : null),
          margin: runner.margin == null || runner.margin === "" ? null : String(runner.margin),
          weight: runner.carried_kg != null || runner.weight_kg != null ? `${runner.carried_kg ?? runner.weight_kg}kg` : null,
          weightKg: runner.carried_kg ?? runner.weight_kg ?? null,
          jockey: runner.jockey ?? null,
          trainer: runner.trainer ?? null,
          draw: runner.box ?? null,
        })),
      provenance: provenance(
        "PuntersEdge results",
        "https://api.puntersedge.online/v1/racing/results",
        payload.date || null,
        winning ? "verified" : "unavailable",
      ),
    };
  }
}
