export function netWeightKg(
  allottedKg: number | null,
  allowanceKg: number | null,
  overweightKg: number | null,
): number | null {
  if (allottedKg == null) return null;
  const allowance = allowanceKg ?? 0;
  const overweight = overweightKg ?? 0;
  return Number((allottedKg - allowance + overweight).toFixed(2));
}

export function stonesPoundsToKg(value: string | null | undefined): number | null {
  if (!value) return null;
  const cleaned = value.trim();
  const metric = cleaned.match(/^(\d+(?:\.\d+)?)\s*(?:kg|kgs)?$/i);
  if (metric && !cleaned.includes("-")) {
    return Number(metric[1]);
  }
  const imperial = cleaned.match(/^(\d+)\s*[-st]+\s*(\d+(?:\.\d+)?)$/i);
  if (!imperial) {
    const asNumber = Number(cleaned);
    return Number.isFinite(asNumber) ? asNumber : null;
  }
  const stones = Number(imperial[1]);
  const pounds = Number(imperial[2]);
  const totalPounds = stones * 14 + pounds;
  return Number((totalPounds * 0.45359237).toFixed(2));
}

export function parseAllowanceKg(value: string | null | undefined): number | null {
  if (!value) return 0;
  const n = Number(String(value).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}
