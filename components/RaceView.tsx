"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { raceDetailsHref } from "@/lib/race-href";
import type { CountryCode, HorseHistory, RaceAnalysis } from "@/lib/types";
import { DeepAnalysisPanel } from "./DeepAnalysisPanel";

const TABS = [
  "Choices",
  "Racecard",
  "Timings",
  "Head-to-Head",
  "Trackwork",
  "Class & Weight",
  "Jockey & Trainer",
  "Collateral",
  "Pedigree",
  "Results",
  "Ask AI",
] as const;

type Tab = (typeof TABS)[number];

export function RaceView() {
  const params = useSearchParams();
  const country = (params.get("country") ?? "IN") as CountryCode;
  const date = params.get("date") ?? "";
  const courseId = params.get("courseId") ?? "";
  const raceNumber = Number(params.get("raceNumber") ?? "1");
  const [analysis, setAnalysis] = useState<RaceAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("Choices");
  const [selected, setSelected] = useState<number[]>([]);
  const [expand, setExpand] = useState(false);
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState("");
  const [history, setHistory] = useState<HorseHistory | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(
          `/api/analysis?country=${country}&date=${date}&courseId=${encodeURIComponent(courseId)}&raceNumber=${raceNumber}`,
        );
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.reason ?? payload.error ?? "Data Unavailable");
        if (!cancelled) setAnalysis(payload as RaceAnalysis);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Data Unavailable");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    if (date && courseId && raceNumber) {
      void load();
    } else {
      setLoading(false);
      setError("Race details need a date, racecourse and race number.");
    }
    return () => {
      cancelled = true;
    };
  }, [country, date, courseId, raceNumber]);

  const compareHorses = useMemo(() => {
    if (!analysis) return [];
    const numbers = selected.length ? selected : analysis.racecard.runners.map((runner) => runner.number);
    return analysis.racecard.runners.filter((runner) => numbers.includes(runner.number));
  }, [analysis, selected]);

  async function ask() {
    const response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ country, date, courseId, raceNumber, query }),
    });
    const payload = await response.json();
    setAnswer(payload.answer ?? "Data Unavailable");
    if (payload.nextRace) {
      window.location.href = `/race?country=${country}&date=${date}&courseId=${encodeURIComponent(courseId)}&raceNumber=${raceNumber + 1}`;
    }
    if (payload.previousRace && raceNumber > 1) {
      window.location.href = `/race?country=${country}&date=${date}&courseId=${encodeURIComponent(courseId)}&raceNumber=${raceNumber - 1}`;
    }
  }

  async function openHorse(horseId: string, name: string) {
    const response = await fetch(`/api/horse?country=${country}&horseId=${encodeURIComponent(horseId)}&name=${encodeURIComponent(name)}`);
    if (!response.ok) {
      setHistory(null);
      setAnswer("Horse history: Data Unavailable");
      return;
    }
    setHistory((await response.json()) as HorseHistory);
  }

  if (loading) return <p>Loading racecard and automatic analysis…</p>;
  if (error || !analysis) return <p className="tone-unavailable">{error ?? "Data Unavailable"}</p>;

  const card = analysis.racecard;
  const first = analysis.selections.first;
  const second = analysis.selections.second;
  const third = analysis.selections.third;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link className="chip" href="/">Home</Link>
        <Link className="chip" href="/meetings">Meetings</Link>
        <span>{card.courseName} · {card.date}</span>
        <span>Race {card.raceNumber}: {card.name}</span>
        <span>{card.distance ?? "Distance Data Unavailable"} · {card.raceClass ?? "Class Data Unavailable"}</span>
        <span>Local {card.localTime ?? "Data Unavailable"} · IST {card.istTime ?? "Data Unavailable"}</span>
        <span>Track: {card.trackCondition ?? "Data Unavailable"}</span>
        {card.raceNumber > 1 ? (
          <Link className="chip" href={raceDetailsHref(country, date, courseId, card.raceNumber - 1)}>
            Previous race
          </Link>
        ) : null}
        <Link className="chip" href={raceDetailsHref(country, date, courseId, card.raceNumber + 1)}>
          Next race
        </Link>
      </div>

      <section className="grid gap-2 md:grid-cols-3">
        <ChoiceCard label="First choice" ranking={first} />
        <ChoiceCard label="Second choice" ranking={second} />
        <ChoiceCard label="Third choice" ranking={third} />
      </section>

      <DeepAnalysisPanel country={country} date={date} courseId={courseId} raceNumber={raceNumber} />

      <div className="flex flex-wrap gap-1">
        {card.runners.map((runner) => (
          <button
            key={runner.number}
            type="button"
            className={`chip ${selected.includes(runner.number) ? "chip-active" : ""}`}
            onClick={() =>
              setSelected((current) =>
                current.includes(runner.number) ? current.filter((n) => n !== runner.number) : [...current, runner.number],
              )
            }
          >
            {runner.number}
          </button>
        ))}
        <button className="chip" type="button" onClick={() => setSelected(card.runners.map((runner) => runner.number))}>
          Compare All
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {TABS.map((item) => (
          <button key={item} type="button" className={`chip ${tab === item ? "chip-active" : ""}`} onClick={() => setTab(item)}>
            {item}
          </button>
        ))}
      </div>

      {tab === "Choices" ? (
        <section className="panel p-3 text-sm space-y-2">
          <p>These scores are evidence ranks, not winning probabilities. Coverage {Math.round(analysis.selections.coverage * 100)}%. Confidence {analysis.selections.confidence}.</p>
          <p>Strongest actual timing: {analysis.selections.strongestTiming ?? "Data Unavailable"}</p>
          <p>Best trackwork: {analysis.selections.bestTrackwork ?? "Data Unavailable"}</p>
          <p>Best head-to-head: {analysis.selections.bestHeadToHead ?? "Data Unavailable"}</p>
          <p>Best handicap advantage: {analysis.selections.bestHandicap ?? "Data Unavailable"}</p>
          <p>Best class performance: {analysis.selections.bestClass ?? "Data Unavailable"}</p>
          <p>Best jockey: {analysis.selections.bestJockey ?? "Data Unavailable"}</p>
          <button className="chip" type="button" onClick={() => setExpand((value) => !value)}>{expand ? "Hide full ranking" : "Expand complete ranking"}</button>
          {(expand ? analysis.rankings : analysis.rankings.slice(0, 2)).map((item, index) => (
            <div key={item.horseNumber} className="border-t pt-2" style={{ borderColor: "var(--line)" }}>
              <strong>{index + 1}. {item.horseNumber}. {item.horseName}</strong> · win rank {item.winScore} · top-two {item.topTwoScore} · top-three {item.topThreeScore}
              <p>{item.reasons.join(" ") || "Limited retrieved evidence."}</p>
              <p className="tone-unfavourable">{item.disadvantages.join(" ")}</p>
            </div>
          ))}
          <div>
            <h3 className="font-semibold">Published expert selections</h3>
            {card.expertSelections.length ? card.expertSelections.map((item) => (
              <p key={item.source}>
                {item.source}: {item.picks.map((pick) => `${pick.position}. ${pick.horseName}`).join(", ")}{" "}
                <a className="underline" href={item.sourceUrl} target="_blank" rel="noreferrer">Source</a>
              </p>
            )) : <p className="tone-unavailable">Expert selections: Data Unavailable</p>}
          </div>
        </section>
      ) : null}

      {tab === "Racecard" ? (
        <div className="table-wrap panel">
          <table className="data">
            <thead>
              <tr>
                <th className="sticky-no">No</th>
                <th>Horse</th>
                <th>Age/Sex</th>
                <th>OR</th>
                <th>Wt</th>
                <th>Al</th>
                <th>Net</th>
                <th>Draw</th>
                <th>Jockey</th>
                <th>Trainer</th>
                <th>Last 5</th>
                <th>Prev class</th>
                <th>Class</th>
                <th>Days</th>
                <th>Eq</th>
                <th>Whip</th>
                <th>Vet</th>
                <th>Odds</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {card.runners.map((runner) => (
                <tr key={runner.number} className={runner.scratched ? "runner-scratched" : ""}>
                  <td className="sticky-no">{runner.number}</td>
                  <td>
                    <button className="underline" type="button" onClick={() => void openHorse(runner.horseId, runner.name)}>
                      {runner.name}
                    </button>
                  </td>
                  <td>{runner.age ?? "—"} {runner.sex ?? ""}</td>
                  <td>{runner.officialRating ?? "Data Unavailable"}</td>
                  <td>{runner.allottedWeight ?? "Data Unavailable"}</td>
                  <td>{runner.jockeyAllowance ?? "—"}</td>
                  <td>{runner.netWeightDisplay ?? "Data Unavailable"}</td>
                  <td>{runner.draw ?? "Data Unavailable"}</td>
                  <td>{runner.jockey ?? "Data Unavailable"}</td>
                  <td>{runner.trainer ?? "Data Unavailable"}</td>
                  <td>{runner.lastFive ?? "Data Unavailable"}</td>
                  <td>{runner.previousClass ?? "Data Unavailable"}</td>
                  <td>{runner.currentClass ?? "Data Unavailable"}</td>
                  <td>{runner.daysSinceLastRun ?? "Data Unavailable"}</td>
                  <td>{runner.equipment ?? "—"}</td>
                  <td>{runner.whipRestriction ?? "—"}</td>
                  <td>{runner.veterinary ?? "Data Unavailable"}</td>
                  <td>{runner.odds ?? "Data Unavailable"}</td>
                  <td>{runner.scratched ? "Scratched" : "Declared"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {analysis.histories.length ? (
            <section className="p-3 text-sm space-y-2">
              <h3 className="font-semibold">Previous race performances</h3>
              {card.runners.filter((runner) => !runner.scratched).map((runner) => {
                const history = analysis.histories.find((item) => item.horseId === runner.horseId || item.name === runner.name);
                return (
                  <div key={runner.horseId}>
                    <button className="underline" type="button" onClick={() => void openHorse(runner.horseId, runner.name)}>
                      {runner.number}. {runner.name}
                    </button>
                    {history?.runs.length ? (
                      history.runs.slice(0, 5).map((run) => (
                        <p key={`${runner.horseId}-${run.date}-${run.course}-${run.raceNumber}`}>
                          {run.date} {run.course} {run.distance ?? ""} pos {run.position ?? "n/a"} time {run.time ?? "Data Unavailable"} wt {run.weight ?? "n/a"}
                        </p>
                      ))
                    ) : (
                      <p className="tone-unavailable">Previous performances: Data Unavailable</p>
                    )}
                  </div>
                );
              })}
            </section>
          ) : (
            <p className="p-3 text-sm tone-unavailable">Previous race performances: Data Unavailable</p>
          )}
        </div>
      ) : null}

      {tab === "Timings" ? (
        <div className="table-wrap panel">
          <table className="data">
            <thead>
              <tr>
                <th className="sticky-no">No</th>
                <th>Horse</th>
                <th>Date</th>
                <th>Course</th>
                <th>Distance</th>
                <th>Class</th>
                <th>Individual timing</th>
                <th>Prev wt</th>
                <th>Current wt</th>
                <th>Pos</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {analysis.timings.length ? analysis.timings.map((row, index) => (
                <tr key={`${row.horseNumber}-${row.date}-${index}`} className={index === 0 ? "tone-favourable" : ""}>
                  <td className="sticky-no">{row.horseNumber}</td>
                  <td>{row.horseName}</td>
                  <td>{row.date}</td>
                  <td>{row.course}</td>
                  <td>{row.distance}</td>
                  <td>{row.raceClass}</td>
                  <td>{row.time}</td>
                  <td>{row.previousWeight}</td>
                  <td>{row.currentWeight}</td>
                  <td>{row.position}</td>
                  <td>{row.provenance.status}</td>
                </tr>
              )) : (
                <tr><td colSpan={11} className="tone-unavailable">Actual individual timings: Data Unavailable. Winner times are not assigned to other horses.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === "Head-to-Head" ? (
        <section className="panel p-3 text-sm space-y-2">
          {analysis.headToHead.length ? analysis.headToHead.map((meeting) => (
            <div key={`${meeting.date}-${meeting.course}-${meeting.raceId}`}>
              <strong>{meeting.date} {meeting.course} {meeting.distance} {meeting.raceClass}</strong>
              {meeting.sameCourseDistance ? <span className="tone-favourable"> · same course and distance</span> : null}
              <p>{meeting.runners.map((runner) => `${runner.horseName} pos ${runner.position ?? "n/a"} time ${runner.time ?? "Data Unavailable"} wt ${runner.previousWeight ?? "n/a"} jockey ${runner.previousJockey ?? "n/a"}`).join(" · ")}</p>
              <p>{meeting.weightAdvantage}</p>
            </div>
          )) : <p className="tone-unavailable">Direct head-to-head: Data Unavailable</p>}
        </section>
      ) : null}

      {tab === "Trackwork" ? (
        <section className="panel p-3 text-sm space-y-2">
          {analysis.trackwork.map((row) => (
            <div key={row.horseNumber}>
              <strong>{row.horseNumber}. {row.horseName}</strong>
              <p className={row.entries.length ? "" : "tone-unavailable"}>{row.note}</p>
              {row.entries.slice(0, 3).map((entry) => (
                <p key={`${entry.date}-${entry.comment}`}>{entry.date} {entry.surface} {entry.distance} {entry.comment} {entry.sourceLabel}</p>
              ))}
            </div>
          ))}
        </section>
      ) : null}

      {tab === "Class & Weight" ? (
        <section className="panel p-3 text-sm space-y-1">
          {analysis.classNotes.map((note) => (
            <p key={`c-${note.horseNumber}`} className={`tone-${note.tone}`}>{note.horseName}: {note.note}</p>
          ))}
          {analysis.weightNotes.map((note) => (
            <p key={`w-${note.horseNumber}`} className={`tone-${note.tone}`}>{note.horseName}: {note.note}</p>
          ))}
        </section>
      ) : null}

      {tab === "Jockey & Trainer" ? (
        <section className="panel p-3 text-sm space-y-1">
          {card.runners.map((runner) => (
            <p key={runner.number}>{runner.number}. {runner.name}: jockey {runner.jockey ?? "Data Unavailable"} · trainer {runner.trainer ?? "Data Unavailable"}</p>
          ))}
          <p className="tone-unavailable">Season strike rates: Data Unavailable unless a statistics page is retrieved. Sample size is shown when available.</p>
        </section>
      ) : null}

      {tab === "Collateral" ? (
        <section className="panel p-3 text-sm space-y-2">
          {analysis.collateral.length ? analysis.collateral.map((item) => <p key={`${item.horseA}-${item.horseB}`}>{item.explanation}</p>) : <p className="tone-unavailable">Collateral form: Data Unavailable</p>}
          <h3 className="font-semibold">Same-day collateral</h3>
          {analysis.sameDay.notes.map((note) => <p key={note}>{note}</p>)}
        </section>
      ) : null}

      {tab === "Pedigree" ? (
        <section className="panel p-3 text-sm space-y-1">
          {analysis.pedigreeNotes.map((note) => <p key={note.horseNumber}>{note.horseName}: {note.note}</p>)}
          {analysis.drawPaceNotes.map((note) => <p key={`d-${note.horseNumber}`} className={`tone-${note.tone}`}>{note.horseName}: {note.note}</p>)}
        </section>
      ) : null}

      {tab === "Results" ? (
        <section className="panel p-3 text-sm">
          {analysis.result ? (
            <div className="table-wrap">
              <table className="data">
                <thead>
                  <tr>
                    <th>Pl</th><th>No</th><th>Horse</th><th>Jockey</th><th>Trainer</th><th>Wt</th><th>Margin</th><th>Time</th>
                  </tr>
                </thead>
                <tbody>
                  {analysis.result.rows.map((row) => (
                    <tr key={`${row.horseName}-${row.position}`}>
                      <td>{row.position}</td><td>{row.horseNumber}</td><td>{row.horseName}</td><td>{row.jockey}</td><td>{row.trainer}</td><td>{row.weight}</td><td>{row.margin}</td><td>{row.time ?? (row.position === 1 ? "Data Unavailable" : "Data Unavailable")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2">Original pre-race first choice: {analysis.selections.first?.horseName ?? "Data Unavailable"}. Pre-race snapshot {analysis.preRaceSnapshotId ?? "not stored"}.</p>
            </div>
          ) : <p className="tone-unavailable">Official result: Data Unavailable</p>}
        </section>
      ) : null}

      {tab === "Ask AI" ? (
        <section className="panel p-3 space-y-2">
          <p className="text-sm">Ask about this race. Answers use retrieved data only.</p>
          <div className="flex gap-2">
            <input className="chip flex-1" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="How is 3 comparing with 5?" />
            <button className="chip chip-active" type="button" onClick={() => void ask()}>Ask</button>
          </div>
          {answer ? <p className="text-sm">{answer}</p> : null}
        </section>
      ) : null}

      {selected.length ? (
        <section className="panel p-3 text-sm">
          <h3 className="font-semibold">Comparison</h3>
          {compareHorses.map((runner) => {
            const rank = analysis.rankings.find((item) => item.horseNumber === runner.number);
            return <p key={runner.number}>{runner.number}. {runner.name}: score {rank?.winScore ?? "n/a"}, jockey {runner.jockey}, trainer {runner.trainer}, net {runner.netWeightDisplay}</p>;
          })}
        </section>
      ) : null}

      {history ? (
        <section className="panel p-3 text-sm">
          <h3 className="font-semibold">{history.name} history</h3>
          {history.runs.length ? history.runs.slice(0, 12).map((run) => (
            <p key={`${run.date}-${run.course}-${run.raceNumber}`}>{run.date} {run.course} {run.distance} {run.raceClass} pos {run.position ?? "n/a"} time {run.time ?? "Data Unavailable"} wt {run.weight}</p>
          )) : <p className="tone-unavailable">Horse history: Data Unavailable</p>}
        </section>
      ) : null}

      <section className="panel p-3 text-xs" style={{ color: "var(--muted)" }}>
        Source {card.provenance.source} · {card.provenance.sourceUrl} · retrieved {card.provenance.retrievedAt} · {card.provenance.status}
        {analysis.unavailable.map((note) => <p key={note}>{note}</p>)}
      </section>
    </div>
  );
}

function ChoiceCard({ label, ranking }: { label: string; ranking: RaceAnalysis["selections"]["first"] }) {
  return (
    <div className="panel p-3">
      <p className="text-xs uppercase tracking-wide" style={{ color: "var(--muted)" }}>{label}</p>
      <p className="text-2xl font-semibold">{ranking ? `${ranking.horseNumber}. ${ranking.horseName}` : "—"}</p>
      <p className="text-sm">{ranking ? ranking.reasons[0] ?? "Evidence ranking from retrieved data." : "Awaiting data"}</p>
    </div>
  );
}
