"use client";

import { useEffect, useState } from "react";
import { DEFAULT_WEIGHTS, type RankingWeights } from "@/lib/types";

const LABELS: Array<{ key: keyof RankingWeights; label: string }> = [
  { key: "courseDistance", label: "Actual course and distance performance" },
  { key: "headToHead", label: "Direct head-to-head and collateral form" },
  { key: "trackwork", label: "Trackwork" },
  { key: "classRating", label: "Class and rating" },
  { key: "weight", label: "Net weight and handicap" },
  { key: "recentForm", label: "Recent form" },
  { key: "jockey", label: "Jockey merits" },
  { key: "trainer", label: "Trainer merits" },
  { key: "drawAgePace", label: "Draw, age and pace" },
  { key: "pedigree", label: "Pedigree" },
];

export function SettingsForm() {
  const [weights, setWeights] = useState<RankingWeights>(DEFAULT_WEIGHTS);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void fetch("/api/settings")
      .then((response) => response.json())
      .then((payload: { weights: RankingWeights }) => setWeights(payload.weights ?? DEFAULT_WEIGHTS));
  }, []);

  const total = Object.values(weights).reduce((sum, value) => sum + Number(value), 0);

  async function save() {
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weights }),
    });
    setSaved(true);
  }

  return (
    <section className="panel space-y-2 p-3">
      {LABELS.map((item) => (
        <label key={item.key} className="flex items-center justify-between gap-2 text-sm">
          <span>{item.label}</span>
          <input
            className="chip w-20"
            type="number"
            value={weights[item.key]}
            onChange={(event) => setWeights({ ...weights, [item.key]: Number(event.target.value) })}
          />
        </label>
      ))}
      <p className="text-sm">Total: {total}% {total === 100 ? "" : "(must equal 100)"}</p>
      <button className="chip chip-active" type="button" onClick={() => void save()} disabled={total !== 100}>
        Save weights
      </button>
      {saved ? <p className="text-sm">Saved.</p> : null}
    </section>
  );
}
