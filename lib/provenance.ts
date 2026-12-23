import type { Provenance, Unavailable, VerificationStatus } from "./types";

export function nowIso(): string {
  return new Date().toISOString();
}

export function provenance(
  source: string,
  sourceUrl: string,
  originalRaceDate: string | null,
  status: VerificationStatus,
): Provenance {
  return {
    source,
    sourceUrl,
    retrievedAt: nowIso(),
    originalRaceDate,
    status,
  };
}

export function unavailable(
  source: string,
  sourceUrl: string,
  reason: string,
  originalRaceDate: string | null = null,
): Unavailable {
  return {
    available: false,
    reason,
    provenance: provenance(source, sourceUrl, originalRaceDate, "unavailable"),
  };
}

export function cleanText(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

export function parseNumber(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = value.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  if (!match) return null;
  const n = Number(match[0]);
  return Number.isFinite(n) ? n : null;
}
