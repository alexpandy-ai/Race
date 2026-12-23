import { fetchJson } from "../http";

export const PUNTERS_EDGE_BASE = "https://api.puntersedge.online";

export interface PeTrack {
  rail?: string | null;
  track_type?: string | null;
  track_condition?: string | null;
  going?: string | null;
  going_rating?: number | null;
  weather?: string | null;
}

export interface PeAcceptanceRunner {
  number?: number | null;
  barrier?: number | null;
  runner_name?: string | null;
  horse_ref?: string | null;
  runner_ref?: string | null;
  jockey?: string | null;
  trainer?: string | null;
  weight_kg?: number | null;
  last10?: string | null;
  hcp_rating?: number | null;
  emergency?: boolean | null;
  scratched?: boolean | null;
  claim_kg?: number | null;
  probable_weight_kg?: number | null;
  penalty_kg?: number | null;
  age?: number | null;
  sex?: string | null;
  colour?: string | null;
  sire?: string | null;
  dam?: string | null;
  gear_changes?: string | null;
  last_start_date?: string | null;
  last_start_rating?: number | null;
}

export interface PeAcceptanceRace {
  race_number?: number | null;
  race_id?: string | null;
  race_name?: string | null;
  start_time_local?: string | null;
  distance_m?: number | null;
  race_class?: string | null;
  conditions?: string | null;
  prize_total?: number | null;
  runner_count?: number | null;
  declared_remaining_count?: number | null;
  runner_set_status?: string | null;
  runner_set_note?: string | null;
  runners?: PeAcceptanceRunner[] | null;
}

export interface PeAcceptanceMeeting {
  venue?: string | null;
  venue_id?: string | null;
  venue_norm?: string | null;
  acceptances_published?: boolean | null;
  publication_note?: string | null;
  race_count?: number | null;
  runner_count?: number | null;
  track?: PeTrack | null;
  races?: PeAcceptanceRace[] | null;
}

export interface PeAcceptancesResponse {
  date?: string;
  date_status?: string;
  meeting_count?: number;
  race_count?: number;
  runner_count?: number;
  coverage_from?: string;
  meetings?: PeAcceptanceMeeting[];
  note?: string;
}

export interface PeEvent {
  race_id?: string | null;
  venue?: string | null;
  venue_id?: string | null;
  race_number?: number | null;
  category?: string | null;
  start_time?: string | null;
  country?: string | null;
  race_name?: string | null;
  distance_m?: number | null;
  track_condition?: string | null;
  race_class?: string | null;
  awaiting_result?: boolean | null;
}

export interface PeResultRunner {
  name?: string | null;
  number?: number | null;
  box?: number | null;
  position?: number | null;
  status?: string | null;
  jockey?: string | null;
  trainer?: string | null;
  sp?: number | null;
  margin?: string | number | null;
  time_s?: number | null;
  race_time_s?: number | null;
  weight_kg?: number | null;
  carried_kg?: number | null;
  horse_ref?: string | null;
  abnormal?: string | null;
}

export interface PeResult {
  race_id?: string | null;
  venue?: string | null;
  venue_id?: string | null;
  venue_canonical?: string | null;
  race_number?: number | null;
  category?: string | null;
  country?: string | null;
  start_time?: string | null;
  race_name?: string | null;
  distance_m?: number | null;
  track_condition?: string | null;
  going?: string | null;
  status?: string | null;
  race_class?: string | null;
  race_time_s?: number | null;
  runners?: PeResultRunner[] | null;
  placings?: Array<{ name?: string | null; number?: number | null; position?: number | null; sp?: number | null }> | null;
}

export interface PeFormRun {
  date?: string | null;
  venue?: string | null;
  race_number?: number | null;
  distance_m?: number | null;
  race_name?: string | null;
  track_condition?: string | null;
  position?: number | null;
  status?: string | null;
  margin?: string | null;
  time_s?: number | null;
  race_time_s?: number | null;
  sp?: number | null;
  jockey?: string | null;
  trainer?: string | null;
  field_size?: number | null;
  weight_kg?: number | null;
  carried_kg?: number | null;
  race_class?: string | null;
  horse_ref?: string | null;
  result_id?: string | null;
}

export interface PeFormRunner {
  number?: number | null;
  name?: string | null;
  horse_ref?: string | null;
  barrier?: number | null;
  jockey?: string | null;
  trainer?: string | null;
  weight_kg?: number | null;
  scratched?: boolean | null;
  runs?: PeFormRun[] | null;
}

export interface PeFormResponse {
  race_id?: string | null;
  venue?: string | null;
  race_number?: number | null;
  meeting_date?: string | null;
  runners?: PeFormRunner[] | null;
}

export interface PeHorseRunsResponse {
  horse?: string | null;
  horse_ref?: string | null;
  runs?: PeFormRun[] | null;
}

export interface PeFetch<T> {
  ok: boolean;
  data: T | null;
  status: number;
  error?: string;
}

export function puntersEdgeKey(): string | null {
  const key = process.env.PUNTERS_EDGE_API_KEY?.trim();
  return key ? key : null;
}

export function australiaRaceKey(date: string, venue: string, raceNumber: number): string {
  return `AU:${date}:${encodeURIComponent(venue)}:${raceNumber}`;
}

export function parseAustraliaRaceKey(raceId: string): { date: string; venue: string; raceNumber: number } | null {
  const match = raceId.match(/^AU:(\d{4}-\d{2}-\d{2}):(.+):(\d+)$/);
  if (!match) return null;
  return { date: match[1], venue: decodeURIComponent(match[2]), raceNumber: Number(match[3]) };
}

function puntersEdgeError(status: number, bodyError: string | undefined): string {
  if (status === 401) return "PuntersEdge rejected the API key.";
  if (status === 402) return "PuntersEdge credits are exhausted.";
  if (status === 403) return "PuntersEdge refused this request for the current plan horizon.";
  if (status === 429) return "PuntersEdge rate limit was reached.";
  return bodyError ?? `PuntersEdge HTTP ${status}`;
}

export async function fetchPuntersEdge<T>(
  path: string,
  query: Record<string, string | number | boolean | undefined>,
  options: { ttlMs?: number; signal?: AbortSignal } = {},
): Promise<PeFetch<T>> {
  const key = puntersEdgeKey();
  if (!key) {
    return { ok: false, data: null, status: 0, error: "PuntersEdge API key is not configured." };
  }
  const url = new URL(path, PUNTERS_EDGE_BASE);
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined) continue;
    url.searchParams.set(name, String(value));
  }
  const result = await fetchJson<T>(url.toString(), options.ttlMs, options.signal, {
    "X-API-Key": key,
  });
  if (!result.ok) {
    return { ok: false, data: null, status: result.status, error: puntersEdgeError(result.status, result.error) };
  }
  return { ok: true, data: result.data, status: result.status };
}

export async function fetchAcceptances(date: string, signal?: AbortSignal): Promise<PeFetch<PeAcceptancesResponse>> {
  return fetchPuntersEdge<PeAcceptancesResponse>("/v1/racing/acceptances", { date }, { ttlMs: 15 * 60 * 1000, signal });
}

export async function fetchAustraliaEvents(date: string, signal?: AbortSignal): Promise<PeFetch<PeEvent[]>> {
  return fetchPuntersEdge<PeEvent[]>(
    "/v1/racing/events",
    { date, country: "AU", categories: "horse", include_unresolved: true, include_jumped: true },
    { ttlMs: 5 * 60 * 1000, signal },
  );
}

export async function fetchAustraliaResults(
  query: { date?: string; venue?: string; raceId?: string },
  options: { ttlMs?: number; signal?: AbortSignal } = {},
): Promise<PeFetch<PeResult[]>> {
  const rows: PeResult[] = [];
  let offset = 0;
  const limit = 200;
  for (let page = 0; page < 5; page += 1) {
    const result = await fetchPuntersEdge<PeResult[]>(
      "/v1/racing/results",
      {
        date: query.raceId ? undefined : query.date,
        venue: query.venue,
        race_id: query.raceId,
        country: query.raceId ? undefined : "AU",
        categories: "horse",
        limit,
        offset,
      },
      { ttlMs: options.ttlMs ?? 5 * 60 * 1000, signal: options.signal },
    );
    if (!result.ok || !result.data) return result.ok ? { ok: true, data: rows, status: result.status } : result;
    const batch = Array.isArray(result.data) ? result.data : [];
    rows.push(...batch);
    if (query.raceId || batch.length < limit) break;
    offset += limit;
  }
  return { ok: true, data: rows, status: 200 };
}

export async function fetchRaceForm(
  query: { raceId?: string | null; venue: string; date: string; raceNumber: number },
  signal?: AbortSignal,
): Promise<PeFetch<PeFormResponse>> {
  if (query.raceId) {
    const byId = await fetchPuntersEdge<PeFormResponse>(
      "/v1/racing/form",
      { race_id: query.raceId, runs: 10 },
      { ttlMs: 10 * 60 * 1000, signal },
    );
    if (byId.ok) return byId;
  }
  return fetchPuntersEdge<PeFormResponse>(
    "/v1/racing/form",
    { venue: query.venue, meeting_date: query.date, race_number: query.raceNumber, runs: 10 },
    { ttlMs: 10 * 60 * 1000, signal },
  );
}

export async function fetchHorseRuns(horse: string, signal?: AbortSignal): Promise<PeFetch<PeHorseRunsResponse>> {
  return fetchPuntersEdge<PeHorseRunsResponse>(
    "/v1/racing/horses/runs",
    { horse, limit: 20 },
    { ttlMs: 10 * 60 * 1000, signal },
  );
}
