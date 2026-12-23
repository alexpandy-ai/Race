import { AccuracyTable } from "@/components/AccuracyTable";

export default function AccuracyPage() {
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Accuracy History</h1>
      <AccuracyTable />
    </div>
  );
}
