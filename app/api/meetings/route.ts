import { NextRequest, NextResponse } from "next/server";
import { listMeetings } from "@/lib/adapters";
import type { CountryCode } from "@/lib/types";

export const maxDuration = 300;

const COUNTRIES = new Set(["IN", "AU", "ZA", "GB"]);

export async function GET(request: NextRequest) {
  const country = (request.nextUrl.searchParams.get("country") ?? "IN") as CountryCode;
  const date = request.nextUrl.searchParams.get("date");
  if (!COUNTRIES.has(country) || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "country and date are required" }, { status: 400 });
  }
  const payload = await listMeetings(country, date);
  return NextResponse.json(payload);
}
