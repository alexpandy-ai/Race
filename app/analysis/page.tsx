import { MeetingsBoard } from "@/components/MeetingsBoard";

export default function AnalysisPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Race Analysis</h1>
      <p className="text-sm">Choose a meeting and race. Analysis starts automatically.</p>
      <MeetingsBoard compact />
    </div>
  );
}
