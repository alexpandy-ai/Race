import type { ConnectionPath, PairReport, PairVerdict } from "./types";

export function judgePair(
  horseAName: string,
  horseBName: string,
  paths: ConnectionPath[],
): { verdict: PairVerdict; explanation: string; confidence: PairReport["confidence"] } {
  if (!paths.length) {
    return {
      verdict: "inconclusive",
      explanation: `${horseAName} and ${horseBName}: no verified historical connection was found within the search limits.`,
      confidence: "low",
    };
  }

  let aDirect = 0;
  let bDirect = 0;
  let aIndirect = 0;
  let bIndirect = 0;
  const notes: string[] = [];

  for (const path of paths) {
    if (path.intermediates === 0 && path.steps[0]) {
      const step = path.steps[0];
      if (step.horse1Position != null && step.horse2Position != null) {
        if (step.horse1Position < step.horse2Position) aDirect += 1;
        else if (step.horse2Position < step.horse1Position) bDirect += 1;
        notes.push(
          `Direct meeting ${step.date} ${step.course} ${step.distance ?? ""}: ${step.horse1Name} pos ${step.horse1Position}, ${step.horse2Name} pos ${step.horse2Position}.`,
        );
      }
      continue;
    }

    const first = path.steps[0];
    const last = path.steps[path.steps.length - 1];
    if (!first || !last) continue;
    const sameDistance =
      first.distanceMetres != null && last.distanceMetres != null && Math.abs(first.distanceMetres - last.distanceMetres) <= 50;
    if (first.horse1Position != null && last.horse2Position != null) {
      if (first.horse1Position < last.horse2Position) aIndirect += 1;
      else if (last.horse2Position < first.horse1Position) bIndirect += 1;
    }
    notes.push(
      `${path.horseNames.join(" → ")} via ${path.steps.map((step) => `${step.date} ${step.course} ${step.distance ?? ""}`).join("; ")}. ${
        sameDistance ? "Comparable distances." : "Distances differ, so this connection is lower confidence."
      } Beating a shared opponent does not by itself prove superiority.`,
    );
  }

  const hasDirect = aDirect + bDirect > 0;
  const aPoints = hasDirect ? aDirect : aIndirect;
  const bPoints = hasDirect ? bDirect : bIndirect;
  const confidence: PairReport["confidence"] = hasDirect && Math.abs(aDirect - bDirect) >= 1 ? "medium" : "low";

  if (aPoints === bPoints) {
    return {
      verdict: "inconclusive",
      explanation: `${horseAName} versus ${horseBName} is inconclusive. ${notes.join(" ")}`,
      confidence,
    };
  }
  if (aPoints > bPoints) {
    return {
      verdict: "horseA",
      explanation: `Retrieved connections currently support ${horseAName} over ${horseBName}. ${notes.join(" ")}`,
      confidence,
    };
  }
  return {
    verdict: "horseB",
    explanation: `Retrieved connections currently support ${horseBName} over ${horseAName}. ${notes.join(" ")}`,
    confidence,
  };
}
