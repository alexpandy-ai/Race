import { MeetingsBoard } from "@/components/MeetingsBoard";

export default function ResultsPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Results</h1>
      <p className="text-sm">Open a completed race to compare the original pre-race ranking with the official result.</p>
      <MeetingsBoard compact />
    </div>
  );
}
