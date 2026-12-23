"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { raceDetailsHref } from "@/lib/race-href";
import { COUNTRIES, type CountryCode, type Meeting, type MeetingsResponse, type RaceStatus } from "@/lib/types";
import { countdownLabel, formatDisplayDate, shiftDate, todayInIst } from "@/lib/time";

function statusClass(status: RaceStatus | string): string {
  if (status === "completed") return "status-completed";
  if (status === "abandoned") return "status-abandoned";
  if (status === "postponed") return "status-postponed";
  return "status-upcoming";
}

export function MeetingsBoard({ compact = false }: { compact?: boolean }) {
  const today = todayInIst();
  const [country, setCountry] = useState<CountryCode>("IN");
  const [date, setDate] = useState(today);
  const [data, setData] = useState<MeetingsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openCourse, setOpenCourse] = useState<string | null>(null);
  const selectedRacesRef = useRef<HTMLElement | null>(null);

  async function load(nextCountry = country, nextDate = date) {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/meetings?country=${nextCountry}&date=${nextDate}`);
      const payload = (await response.json()) as MeetingsResponse & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Meetings could not be loaded.");
      }
      setData(payload);
      setOpenCourse(payload.meetings[0]?.courseId ?? null);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : "Meetings could not be loaded.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(country, date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [country, date]);

  const selected = useMemo(
    () => data?.meetings.find((meeting) => meeting.courseId === openCourse) ?? data?.meetings[0] ?? null,
    [data, openCourse],
  );

  function openMeeting(courseId: string) {
    setOpenCourse(courseId);
    window.requestAnimationFrame(() => {
      selectedRacesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }

  return (
    <div className="space-y-3">
      <section className="panel p-3">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {COUNTRIES.map((item) => (
            <button
              key={item.code}
              type="button"
              className={`chip ${country === item.code ? "chip-active" : ""}`}
              onClick={() => setCountry(item.code)}
            >
              {item.flag} {item.name}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Selected country: <strong>{COUNTRIES.find((item) => item.code === country)?.name}</strong></span>
          <button className="chip" type="button" onClick={() => setDate(shiftDate(today, -1))}>Yesterday</button>
          <button className="chip" type="button" onClick={() => setDate(today)}>Today</button>
          <button className="chip" type="button" onClick={() => setDate(shiftDate(today, 1))}>Tomorrow</button>
          <input className="chip" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <span>Meeting date: <strong>{formatDisplayDate(date)}</strong></span>
          <button className="chip" type="button" onClick={() => void load()}>Refresh</button>
        </div>
      </section>

      {loading ? <p className="text-sm">Loading meetings…</p> : null}
      {error ? <p className="text-sm tone-unfavourable">{error}</p> : null}

      <section className="grid gap-2 md:grid-cols-2">
        {(data?.meetings ?? []).map((meeting) => (
          <MeetingCard
            key={meeting.courseId}
            meeting={meeting}
            country={country}
            date={date}
            active={selected?.courseId === meeting.courseId}
            onOpen={() => openMeeting(meeting.courseId)}
          />
        ))}
      </section>

      {!loading && data && data.meetings.length === 0 ? (
        <p className="panel p-3 text-sm">No meetings were published for this country and date.</p>
      ) : null}

      {selected ? (
        <section className="panel p-3" ref={selectedRacesRef}>
          <h2 className="mb-2 text-sm font-semibold">{selected.courseName} races</h2>
          <RaceNumberLinks country={country} date={date} meeting={selected} />
        </section>
      ) : null}

      {!compact && data?.unavailable.length ? (
        <section className="panel p-3 text-sm">
          <h2 className="mb-1 font-semibold">Source notes</h2>
          <ul className="space-y-1">
            {data.unavailable.map((item) => (
              <li key={`${item.provenance.source}-${item.reason}`} className="tone-unavailable">
                {item.provenance.source}: {item.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function RaceNumberLinks({
  country,
  date,
  meeting,
}: {
  country: CountryCode;
  date: string;
  meeting: Meeting;
}) {
  if (!meeting.races.length) {
    return <p className="text-sm tone-unavailable">Race numbers: Data Unavailable for this meeting from the current source.</p>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {meeting.races.map((race) => (
        <Link
          key={`${meeting.courseId}-${race.raceNumber}`}
          href={raceDetailsHref(country, date, meeting.courseId, race.raceNumber)}
          className={`chip ${statusClass(race.status)}`}
        >
          R{race.raceNumber}
        </Link>
      ))}
    </div>
  );
}

function MeetingCard({
  meeting,
  country,
  date,
  active,
  onOpen,
}: {
  meeting: Meeting;
  country: CountryCode;
  date: string;
  active: boolean;
  onOpen: () => void;
}) {
  const nextRace = meeting.races.find((race) => race.status === "upcoming") ?? meeting.races[0];
  return (
    <article className={`panel p-3 text-left ${active ? "ring-2 ring-emerald-700" : ""}`}>
      <button type="button" onClick={onOpen} className="meeting-card-select">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold">{meeting.courseName}</h3>
          <span className="chip">{meeting.status}</span>
        </div>
        <p className="mt-1 text-sm">{meeting.raceCount || meeting.races.length || "?"} races</p>
        <p className="text-sm">Local: {meeting.firstRaceLocal ?? "Data Unavailable"} – {meeting.lastRaceLocal ?? "Data Unavailable"}</p>
        <p className="text-sm">IST: {meeting.firstRaceIst ?? "Data Unavailable"} – {meeting.lastRaceIst ?? "Data Unavailable"}</p>
        <p className="text-sm">Track: {meeting.trackCondition ?? "Data Unavailable"}</p>
        <p className="text-sm">Next race: {countdownLabel(meeting.date, nextRace?.istTime ?? meeting.firstRaceIst) ?? "Data Unavailable"}</p>
      </button>
      <div className="mt-2">
        <p className="mb-1 text-xs" style={{ color: "var(--muted)" }}>Open a race</p>
        <RaceNumberLinks country={country} date={date} meeting={meeting} />
      </div>
    </article>
  );
}
