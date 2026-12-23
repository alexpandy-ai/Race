import { NextResponse } from "next/server";
import { listAccuracy } from "@/lib/store";

export async function GET() {
  return NextResponse.json({ records: await listAccuracy() });
}
