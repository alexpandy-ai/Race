import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AccuracyRecord, RaceAnalysis, RankingWeights } from "./types";
import { DEFAULT_WEIGHTS } from "./types";

interface StoreShape {
  settings: { weights: RankingWeights; theme: "light" | "dark" };
  snapshots: Record<string, { savedAt: string; analysis: RaceAnalysis }>;
  accuracy: AccuracyRecord[];
}

function dataDir(): string {
  return process.env.DATA_DIR || path.join(process.cwd(), "data");
}

function storePath(): string {
  return path.join(dataDir(), "store.json");
}

const emptyStore = (): StoreShape => ({
  settings: { weights: { ...DEFAULT_WEIGHTS }, theme: "light" },
  snapshots: {},
  accuracy: [],
});

async function readStore(): Promise<StoreShape> {
  try {
    const raw = await readFile(storePath(), "utf8");
    return { ...emptyStore(), ...(JSON.parse(raw) as StoreShape) };
  } catch {
    return emptyStore();
  }
}

async function writeStore(store: StoreShape): Promise<void> {
  await mkdir(dataDir(), { recursive: true });
  await writeFile(storePath(), JSON.stringify(store, null, 2), "utf8");
}

export function snapshotKey(country: string, date: string, courseId: string, raceNumber: number): string {
  return `${country}:${date}:${courseId}:${raceNumber}`;
}

export async function getSettings(): Promise<StoreShape["settings"]> {
  return (await readStore()).settings;
}

export async function saveSettings(settings: Partial<StoreShape["settings"]>): Promise<StoreShape["settings"]> {
  const store = await readStore();
  store.settings = { ...store.settings, ...settings, weights: { ...store.settings.weights, ...settings.weights } };
  await writeStore(store);
  return store.settings;
}

export async function savePreRaceSnapshot(key: string, analysis: RaceAnalysis): Promise<string> {
  const store = await readStore();
  if (!store.snapshots[key]) {
    store.snapshots[key] = { savedAt: new Date().toISOString(), analysis };
    await writeStore(store);
  }
  return key;
}

export async function getPreRaceSnapshot(key: string): Promise<RaceAnalysis | null> {
  const store = await readStore();
  return store.snapshots[key]?.analysis ?? null;
}

export async function recordAccuracy(record: AccuracyRecord): Promise<void> {
  const store = await readStore();
  if (store.accuracy.some((item) => item.id === record.id)) return;
  store.accuracy.unshift(record);
  await writeStore(store);
}

export async function listAccuracy(): Promise<AccuracyRecord[]> {
  return (await readStore()).accuracy;
}
