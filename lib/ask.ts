import type { RaceAnalysis } from "./types";

function horsesByNumbers(analysis: RaceAnalysis, numbers: number[]) {
  return analysis.racecard.runners.filter((runner) => numbers.includes(runner.number));
}

function extractNumbers(query: string): number[] {
  return [...query.matchAll(/\b(\d{1,2})\b/g)].map((match) => Number(match[1])).filter((n) => n > 0 && n < 30);
}

export function answerRaceQuery(analysis: RaceAnalysis, query: string): { answer: string; nextRace?: boolean; previousRace?: boolean } {
  const q = query.trim().toLowerCase();
  const numbers = extractNumbers(q);
  const card = analysis.racecard;

  if (!q) {
    return { answer: "Ask about a horse number, timings, trackwork, class, weight, jockeys or head-to-head using this race as context." };
  }
  if (q.includes("next race")) return { answer: "Move to the next race on this meeting.", nextRace: true };
  if (q.includes("previous race")) return { answer: "Move to the previous race on this meeting.", previousRace: true };

  if (q.includes("telegraph")) {
    return { answer: "Telegraph India trackwork and selections: Data Unavailable. The Telegraph site blocked automated retrieval, so no Telegraph figures are shown." };
  }

  if (q.includes("timing") || q.includes("this distance") || q.includes("course and distance")) {
    const rows = analysis.timings.filter((row) => (numbers.length ? numbers.includes(row.horseNumber) : true)).slice(0, 12);
    if (!rows.length) {
      return { answer: "Actual individual timings at this course and distance: Data Unavailable for the selected runners. Winner times are never copied onto other horses." };
    }
    return {
      answer: rows
        .map((row) => `${row.horseName}: ${row.time} at ${row.course} ${row.distance ?? ""} on ${row.date} (${row.provenance.status}).`)
        .join(" "),
    };
  }

  if (q.includes("trackwork") || q.includes("work")) {
    const rows = analysis.trackwork.filter((row) => (numbers.length ? numbers.includes(row.horseNumber) : true));
    const available = rows.filter((row) => row.entries.length);
    if (!available.length) return { answer: "Trackwork: Data Unavailable for the selected horses." };
    const best = available.sort((a, b) => b.entries.length - a.entries.length)[0];
    return {
      answer: `Most recently published trackwork among the retrieved records is for ${best.horseName}. ${available
        .map((row) => `${row.horseName}: ${row.entries[0]?.date ?? ""} ${row.entries[0]?.comment ?? row.note}`)
        .join(" ")}`,
    };
  }

  if (q.includes("class")) {
    const rows = analysis.classNotes.filter((row) => (numbers.length ? numbers.includes(row.horseNumber) : true));
    return { answer: rows.map((row) => `${row.horseName}: ${row.note}`).join(" ") };
  }

  if (q.includes("weight")) {
    const rows = analysis.weightNotes.filter((row) => (numbers.length ? numbers.includes(row.horseNumber) : true));
    return { answer: rows.map((row) => `${row.horseName}: ${row.note}`).join(" ") };
  }

  if (q.includes("jockey")) {
    const runners = numbers.length ? horsesByNumbers(analysis, numbers) : card.runners;
    return {
      answer: runners.map((runner) => `${runner.number}. ${runner.name}: jockey ${runner.jockey ?? "Data Unavailable"}`).join(" "),
    };
  }

  if (q.includes("age")) {
    const runners = numbers.length ? horsesByNumbers(analysis, numbers) : card.runners;
    return { answer: runners.map((runner) => `${runner.name}: age ${runner.age ?? "Data Unavailable"}`).join(" ") };
  }

  if (q.includes("head to head") || q.includes("h2h")) {
    const meetings = analysis.headToHead.filter((meeting) =>
      numbers.length ? meeting.runners.some((runner) => numbers.includes(runner.horseNumber)) : true,
    );
    if (!meetings.length) return { answer: "Direct head-to-head meetings between today's runners: Data Unavailable in the retrieved histories." };
    return {
      answer: meetings
        .slice(0, 6)
        .map(
          (meeting) =>
            `${meeting.date} ${meeting.course} ${meeting.distance ?? ""}: ${meeting.runners
              .map((runner) => `${runner.horseName} finished ${runner.position ?? "n/a"}`)
              .join(", ")}.`,
        )
        .join(" "),
    };
  }

  if (q.includes("collateral") || q.includes("common opponent")) {
    if (!analysis.collateral.length) return { answer: "Collateral form: Data Unavailable. No shared previous race keys were found in the retrieved histories." };
    return { answer: analysis.collateral.slice(0, 6).map((item) => item.explanation).join(" ") };
  }

  if (q.includes("today") && q.includes("collateral")) {
    return { answer: analysis.sameDay.notes.join(" ") };
  }

  if (q.includes("top-two") || q.includes("top two") || q.includes("top-three") || q.includes("top three")) {
    const list = q.includes("three") ? analysis.topThreeRankings : analysis.topTwoRankings;
    return {
      answer: `Evidence ranking for place potential, not a winning probability: ${list
        .slice(0, 3)
        .map((item, index) => `${index + 1}. ${item.horseName} (coverage ${Math.round(item.coverage * 100)}%)`)
        .join("; ")}.`,
    };
  }

  if (numbers.length === 1) {
    const runner = card.runners.find((item) => item.number === numbers[0]);
    if (!runner) return { answer: `Horse number ${numbers[0]} is not on this racecard.` };
    const rank = analysis.rankings.find((item) => item.horseNumber === runner.number);
    return {
      answer: `${runner.number}. ${runner.name}, jockey ${runner.jockey ?? "Data Unavailable"}, trainer ${runner.trainer ?? "Data Unavailable"}, net weight ${runner.netWeightDisplay ?? "Data Unavailable"}, last five ${runner.lastFive ?? "Data Unavailable"}. Ranking note: ${rank?.reasons.join(" ") || "Limited retrieved evidence."} Scores are evidence ranks, not winning probabilities.`,
    };
  }

  if (numbers.length >= 2 || q.includes("compar")) {
    const selected = numbers.length ? horsesByNumbers(analysis, numbers) : card.runners.slice(0, 4);
    if (!selected.length) return { answer: "None of those horse numbers are on this racecard." };
    return {
      answer: selected
        .map((runner) => {
          const rank = analysis.rankings.find((item) => item.horseNumber === runner.number);
          return `${runner.number}. ${runner.name}: rank score ${rank?.winScore ?? "n/a"}, coverage ${rank ? Math.round(rank.coverage * 100) : 0}%, jockey ${runner.jockey ?? "n/a"}.`;
        })
        .join(" "),
    };
  }

  if (analysis.selections.first) {
    return {
      answer: `First analytical choice on retrieved evidence is ${analysis.selections.first.horseName}. Second is ${analysis.selections.second?.horseName ?? "Data Unavailable"}. Confidence ${analysis.selections.confidence}. These are not winning probabilities.`,
    };
  }

  return { answer: "The query could not be matched to retrieved race data. Try a horse number, timings, trackwork, class, weight or head-to-head." };
}
