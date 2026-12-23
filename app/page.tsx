import { MeetingsBoard } from "@/components/MeetingsBoard";

export default function HomePage() {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Horse Racing Analytics</h1>
      <p className="text-sm" style={{ color: "var(--muted)" }}>
        Select a country, date, racecourse and race. Racecard evidence and analytical choices load automatically.
      </p>
      <MeetingsBoard />
    </div>
  );
}
