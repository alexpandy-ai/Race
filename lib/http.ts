import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const hostDelayMs: Record<string, number> = {
  "www.indiarace.com": 3000,
  "indiarace.com": 3000,
  "www.racingpulse.in": 1500,
  "www.sportinglife.com": 400,
  "schedule.skyracing.com.au": 1000,
  "www.racing.com": 1500,
};

const lastRequestAt = new Map<string, number>();
const memoryCache = new Map<string, { expires: number; body: string; status: number }>();

function dataDir(): string {
  return process.env.DATA_DIR || path.join(process.cwd(), "data");
}

function cachePath(key: string): string {
  const safe = createHash("sha256").update(key).digest("hex");
  return path.join(dataDir(), "cache", `${safe}.json`);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function respectRateLimit(url: string): Promise<void> {
  const host = new URL(url).host;
  const delay = hostDelayMs[host] ?? 500;
  const last = lastRequestAt.get(host) ?? 0;
  const wait = last + delay - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt.set(host, Date.now());
}

export interface FetchResult {
  ok: boolean;
  status: number;
  body: string;
  url: string;
  fromCache: boolean;
  error?: string;
}

export async function fetchText(
  url: string,
  options: { ttlMs?: number; accept?: string; retries?: number } = {},
): Promise<FetchResult> {
  const ttlMs = options.ttlMs ?? 10 * 60 * 1000;
  const retries = options.retries ?? 2;
  const cached = memoryCache.get(url);
  if (cached && cached.expires > Date.now()) {
    return { ok: cached.status >= 200 && cached.status < 300, status: cached.status, body: cached.body, url, fromCache: true };
  }

  try {
    const disk = JSON.parse(await readFile(cachePath(url), "utf8")) as {
      expires: number;
      body: string;
      status: number;
    };
    if (disk.expires > Date.now()) {
      memoryCache.set(url, disk);
      return { ok: disk.status >= 200 && disk.status < 300, status: disk.status, body: disk.body, url, fromCache: true };
    }
  } catch {
    // Cache miss is expected.
  }

  let lastError = "Request failed";
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      await respectRateLimit(url);
      const response = await fetch(url, {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: options.accept ?? "text/html,application/json;q=0.9,*/*;q=0.8",
          "Accept-Language": "en-GB,en;q=0.9",
        },
        redirect: "follow",
        cache: "no-store",
      });
      const body = await response.text();
      const record = { expires: Date.now() + ttlMs, body, status: response.status };
      memoryCache.set(url, record);
      await mkdir(path.join(dataDir(), "cache"), { recursive: true });
      await writeFile(cachePath(url), JSON.stringify(record), "utf8");
      if (response.ok) {
        return { ok: true, status: response.status, body, url, fromCache: false };
      }
      lastError = `HTTP ${response.status}`;
      if (response.status === 403 || response.status === 401 || response.status === 404) {
        return { ok: false, status: response.status, body, url, fromCache: false, error: lastError };
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Network error";
    }
    await sleep(500 * (attempt + 1));
  }

  return { ok: false, status: 0, body: "", url, fromCache: false, error: lastError };
}

export async function fetchJson<T>(url: string, ttlMs?: number): Promise<{ ok: boolean; data: T | null; error?: string; status: number }> {
  const result = await fetchText(url, { ttlMs, accept: "application/json,text/plain,*/*" });
  if (!result.ok) {
    return { ok: false, data: null, error: result.error ?? `HTTP ${result.status}`, status: result.status };
  }
  try {
    return { ok: true, data: JSON.parse(result.body) as T, status: result.status };
  } catch {
    return { ok: false, data: null, error: "Response was not JSON", status: result.status };
  }
}
