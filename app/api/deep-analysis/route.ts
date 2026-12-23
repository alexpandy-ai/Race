import { NextRequest } from "next/server";
import { runDeepAnalysis } from "@/lib/deep/run";
import type { CountryCode } from "@/lib/types";

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  const body = (await request.json()) as {
    country?: CountryCode;
    date?: string;
    courseId?: string;
    raceNumber?: number;
    maxDepth?: number;
    maxRaces?: number;
  };
  if (!body.date || !body.courseId || !body.raceNumber) {
    return Response.json({ error: "date, courseId and raceNumber are required" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      try {
        const report = await runDeepAnalysis(body.country ?? "IN", body.date as string, body.courseId as string, Number(body.raceNumber), {
          signal: request.signal,
          limits: {
            maxDepth: body.maxDepth ?? 3,
            maxRaces: body.maxRaces ?? 48,
          },
          onProgress: (progress) => send({ type: "progress", ...progress }),
        });
        if (!report) {
          send({ type: "error", message: "Racecard could not be retrieved for this race." });
        } else {
          send({ type: "result", report });
        }
      } catch (error) {
        if (request.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
          send({ type: "cancelled", message: "Deep analysis cancelled." });
        } else {
          send({ type: "error", message: error instanceof Error ? error.message : "Deep analysis failed." });
        }
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
