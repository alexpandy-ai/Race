import { MeetingsBoard } from "@/components/MeetingsBoard";

export default function MeetingsPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Race Meetings</h1>
      <MeetingsBoard />
    </div>
  );
}
