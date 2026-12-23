import { NextRequest, NextResponse } from "next/server";
import { getSettings, saveSettings } from "@/lib/store";

export async function GET() {
  return NextResponse.json(await getSettings());
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  return NextResponse.json(await saveSettings(body));
}
