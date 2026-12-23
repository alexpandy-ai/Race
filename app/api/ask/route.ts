import { NextRequest, NextResponse } from "next/server";
import { buildRaceAnalysis } from "@/lib/analysis/build";
import { answerRaceQuery } from "@/lib/ask";
import type { CountryCode } from "@/lib/types";

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    country?: CountryCode;
    date?: string;
    courseId?: string;
    raceNumber?: number;
    query?: string;
  };
  if (!body.date || !body.courseId || !body.raceNumber || !body.query) {
    return NextResponse.json({ error: "Race context and query are required" }, { status: 400 });
  }
  const analysis = await buildRaceAnalysis(body.country ?? "IN", body.date, body.courseId, body.raceNumber);
  if (!analysis) {
    return NextResponse.json({ answer: "Data Unavailable. The selected race could not be retrieved." });
  }
  return NextResponse.json(answerRaceQuery(analysis, body.query));
}
