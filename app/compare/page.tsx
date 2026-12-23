import { MeetingsBoard } from "@/components/MeetingsBoard";

export default function ComparePage() {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Horse Comparison</h1>
      <p className="text-sm">Open a race, then use horse-number chips or Compare All.</p>
      <MeetingsBoard compact />
    </div>
  );
}
