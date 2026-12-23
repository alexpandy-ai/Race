import { NextRequest, NextResponse } from "next/server";
import { getHorseHistory } from "@/lib/adapters";
import type { CountryCode } from "@/lib/types";

export const maxDuration = 300;

export async function GET(request: NextRequest) {
  const country = (request.nextUrl.searchParams.get("country") ?? "IN") as CountryCode;
  const horseId = request.nextUrl.searchParams.get("horseId");
  const name = request.nextUrl.searchParams.get("name") ?? "";
  if (!horseId) return NextResponse.json({ error: "horseId is required" }, { status: 400 });
  const history = await getHorseHistory(country, horseId, name);
  if (!history) return NextResponse.json({ error: "Data Unavailable" }, { status: 404 });
  return NextResponse.json(history);
}
