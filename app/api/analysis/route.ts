import { NextRequest, NextResponse } from "next/server";
import { buildRaceAnalysis } from "@/lib/analysis/build";
import type { CountryCode } from "@/lib/types";

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const country = (request.nextUrl.searchParams.get("country") ?? "IN") as CountryCode;
  const date = request.nextUrl.searchParams.get("date");
  const courseId = request.nextUrl.searchParams.get("courseId");
  const raceNumber = Number(request.nextUrl.searchParams.get("raceNumber"));
  if (!date || !courseId || !raceNumber) {
    return NextResponse.json({ error: "date, courseId and raceNumber are required" }, { status: 400 });
  }
  const analysis = await buildRaceAnalysis(country, date, courseId, raceNumber);
  if (!analysis) {
    return NextResponse.json(
      {
        error: "Data Unavailable",
        reason: "Racecard could not be retrieved for this race. The Australian source may be rate-limited; retry in a minute.",
      },
      { status: 404 },
    );
  }
  return NextResponse.json(analysis);
}
