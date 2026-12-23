import { Suspense } from "react";
import { RaceView } from "@/components/RaceView";

export default function RacePage() {
  return (
    <Suspense fallback={<p>Loading race…</p>}>
      <RaceView />
    </Suspense>
  );
}
