"use client";

import { useMemo, useRef, useState } from "react";
import type { CountryCode } from "@/lib/types";
import type { DeepAnalysisReport, DeepProgress, DeepRankingRow } from "@/lib/deep/types";
import { DeepHorseReport } from "./DeepHorseReport";

export function DeepAnalysisPanel({
  country,
  date,
  courseId,
  raceNumber,
}: {
  country: CountryCode;
  date: string;
  courseId: string;
  raceNumber: number;
}) {
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState<DeepProgress | null>(null);
  const [report, setReport] = useState<DeepAnalysisReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedHorseId, setSelectedHorseId] = useState<string | null>(null);
  const [compareHorseId, setCompareHorseId] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const selectedReport = useMemo(() => {
    if (!report || !selectedHorseId) return null;
    return report.horseReports.find((item) => item.horseId === selectedHorseId) ?? null;
  }, [report, selectedHorseId]);

  const comparePair = useMemo(() => {
    if (!report || !selectedHorseId || !compareHorseId) return null;
    return (
      report.pairs.find(
        (pair) =>
          (pair.horseAId === selectedHorseId && pair.horseBId === compareHorseId) ||
          (pair.horseBId === selectedHorseId && pair.horseAId === compareHorseId),
      ) ?? null
    );
  }, [compareHorseId, report, selectedHorseId]);

  async function start() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setOpen(true);
    setError(null);
    setReport(null);
    setSelectedHorseId(null);
    setCompareHorseId(null);
    setProgress({ stage: "start", message: "Starting deep analysis", pct: 1 });
    try {
      const response = await fetch("/api/deep-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, date, courseId, raceNumber }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string; reason?: string } | null;
        throw new Error(payload?.reason ?? payload?.error ?? "Deep analysis could not be started.");
      }
      if (!response.body) throw new Error("Deep analysis stream was empty.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const payload = JSON.parse(line) as { type: string; report?: DeepAnalysisReport; message?: string; stage?: string; pct?: number };
          if (payload.type === "progress") {
            setProgress({ stage: payload.stage ?? "", message: payload.message ?? "", pct: payload.pct ?? 0 });
          } else if (payload.type === "result" && payload.report) {
            setReport(payload.report);
          } else if (payload.type === "cancelled") {
            setError(payload.message ?? "Deep analysis cancelled.");
          } else if (payload.type === "error") {
            setError(payload.message ?? "Deep analysis failed.");
          }
        }
      }
    } catch (err) {
      if (controller.signal.aborted) setError("Deep analysis cancelled.");
      else setError(err instanceof Error ? err.message : "Deep analysis failed.");
    }
  }

  function cancel() {
    abortRef.current?.abort();
  }

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button className="chip chip-active" type="button" onClick={() => void start()}>
          Deep H2H & Collateral Analysis
        </button>
        {open && !report ? (
          <button className="chip" type="button" onClick={cancel}>
            Cancel
          </button>
        ) : null}
      </div>
      {open ? (
        <div className="panel p-3 text-sm space-y-3">
          {progress && !report ? (
            <p>
              {progress.message} · {progress.pct}%
            </p>
          ) : null}
          {error ? <p className="tone-unavailable">{error}</p> : null}
          {report && selectedReport ? (
            <DeepHorseReport
              report={report}
              horse={selectedReport}
              comparePair={comparePair}
              compareHorseId={compareHorseId}
              onBack={() => {
                setSelectedHorseId(null);
                setCompareHorseId(null);
              }}
              onCompare={setCompareHorseId}
              onOpenHorse={(horseId) => {
                setSelectedHorseId(horseId);
                setCompareHorseId(null);
              }}
            />
          ) : null}
          {report && !selectedReport ? <TopFiveView report={report} onSelect={setSelectedHorseId} /> : null}
        </div>
      ) : null}
    </section>
  );
}

function TopFiveView({ report, onSelect }: { report: DeepAnalysisReport; onSelect: (horseId: string) => void }) {
  return (
    <div className="space-y-3">
      <p>
        Analysed all {report.ranking.length} declared runners and {report.pairsExamined} of {report.pairCount} pairs. Loaded{" "}
        {report.racesLoaded} historical races and {report.horsesLoaded} horse records. The five highest-ranked horses are shown.
        Scores are evidence ranks, not winning probabilities.
      </p>
      {report.evidenceLimitation ? <p className="tone-uncertain">{report.evidenceLimitation}</p> : null}
      <div className="horse-card-grid">
        {report.topFive.map((row) => (
          <HorseCard key={row.horseId} row={row} onSelect={onSelect} />
        ))}
      </div>
      {report.limitations
        .filter((note) => note !== report.evidenceLimitation)
        .map((note) => (
          <p key={note} className="tone-unavailable">
            {note}
          </p>
        ))}
    </div>
  );
}

function HorseCard({ row, onSelect }: { row: DeepRankingRow; onSelect: (horseId: string) => void }) {
  return (
    <button type="button" className="horse-card" onClick={() => onSelect(row.horseId)}>
      <span className="horse-card-rank">Rank {row.rank}</span>
      <strong>
        {row.horseNumber}. {row.horseName}
      </strong>
      <span>
        Jockey {row.jockey ?? "Data Unavailable"} · Trainer {row.trainer ?? "Data Unavailable"}
      </span>
      <span>Best verified timing at today&apos;s distance: {row.bestTiming ?? "Not Available"}</span>
      <span>Historical connection strength: {row.connectionStrength}</span>
      <span>Confidence: {row.confidence}</span>
      <span className="horse-card-reason">{row.shortReason}</span>
    </button>
  );
}
