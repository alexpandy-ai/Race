import { getHorseHistory, getIndiaRaceTrackwork, getMeetingResults, getRaceResult, getRacecard, getSportingLifeRacePayload } from "../adapters";
import { getAustraliaRaceHistories } from "../adapters/australia";
import { metresFromDistance } from "../time";
import { stonesPoundsToKg } from "../weights";
import type { CountryCode, HorseHistory, RaceAnalysis } from "../types";
import { DEFAULT_WEIGHTS } from "../types";
import { getPreRaceSnapshot, getSettings, recordAccuracy, savePreRaceSnapshot, snapshotKey } from "../store";
import {
  applyHistoryToCard,
  attachTrackwork,
  buildCollateral,
  buildHeadToHead,
  buildSelections,
  buildTimings,
  classNotes,
  drawNotes,
  historiesFromSportingLifeCard,
  pedigreeNotes,
  rankHorses,
  sameDayNotes,
  weightNotes,
} from "./engine";

async function loadHistories(cardCountry: CountryCode, card: NonNullable<Awaited<ReturnType<typeof getRacecard>>>): Promise<HorseHistory[]> {
  if (cardCountry === "AU") {
    return getAustraliaRaceHistories(card);
  }
  if (cardCountry === "ZA" || cardCountry === "GB") {
    const payload = await getSportingLifeRacePayload(card.raceId);
    const histories = historiesFromSportingLifeCard(card, payload);
    return histories.map((history) => ({
      ...history,
      runs: history.runs.map((run) => ({
        ...run,
        distanceMetres: metresFromDistance(run.distance),
        weightKg: stonesPoundsToKg(run.weight),
      })),
    }));
  }
  const histories: HorseHistory[] = [];
  for (const runner of card.runners) {
    const history = await getHorseHistory(cardCountry, runner.horseId, runner.name, { includeTrackwork: false });
    if (history) histories.push(history);
  }
  return histories;
}

export async function buildRaceAnalysis(
  country: CountryCode,
  date: string,
  courseId: string,
  raceNumber: number,
): Promise<RaceAnalysis | null> {
  const card = await getRacecard(country, date, courseId, raceNumber);
  if (!card) return null;
  const settings = await getSettings();
  const histories = await loadHistories(country, card);
  const hydrated = applyHistoryToCard(card, histories);
  const raceWork = country === "IN" ? await getIndiaRaceTrackwork(card.raceId) : [];
  const timings = buildTimings(hydrated, histories);
  const headToHead = buildHeadToHead(hydrated, histories);
  const collateral = buildCollateral(hydrated, histories);
  const trackwork = attachTrackwork(hydrated, histories, raceWork);
  const rankings = rankHorses(hydrated, histories, timings, headToHead, trackwork, settings.weights ?? DEFAULT_WEIGHTS);
  const meetingResults = await getMeetingResults(country, date, courseId);
  const earlier = meetingResults.filter((item) => item.raceNumber < raceNumber);
  const result = meetingResults.find((item) => item.raceNumber === raceNumber) ?? (await getRaceResult(country, date, courseId, raceNumber));
  const key = snapshotKey(country, date, courseId, raceNumber);
  const analysis: RaceAnalysis = {
    racecard: hydrated,
    histories,
    timings,
    headToHead,
    collateral,
    trackwork,
    classNotes: classNotes(hydrated, histories),
    weightNotes: weightNotes(hydrated, histories),
    jockeyStats: [],
    trainerStats: [],
    pedigreeNotes: pedigreeNotes(hydrated),
    drawPaceNotes: drawNotes(hydrated),
    sameDay: { completedRaces: earlier, notes: sameDayNotes(earlier) },
    rankings,
    topTwoRankings: [...rankings].sort((a, b) => b.topTwoScore - a.topTwoScore),
    topThreeRankings: [...rankings].sort((a, b) => b.topThreeScore - a.topThreeScore),
    selections: buildSelections(rankings, timings, trackwork, headToHead),
    result,
    preRaceSnapshotId: null,
    unavailable: [
      ...hydrated.notes,
      country === "IN" ? "Jockey and trainer seasonal percentages: Data Unavailable unless the statistics page can be parsed on a later refresh." : "Jockey and trainer strike rates: Data Unavailable from the current public payload.",
    ],
    retrievedAt: new Date().toISOString(),
  };

  if (!result) {
    analysis.preRaceSnapshotId = await savePreRaceSnapshot(key, analysis);
  } else {
    const snapshot = await getPreRaceSnapshot(key);
    analysis.preRaceSnapshotId = snapshot ? key : null;
    const winner = result.rows.find((row) => row.position === 1)?.horseName ?? null;
    const predicted = snapshot?.selections.first?.horseName ?? analysis.selections.first?.horseName ?? null;
    const topTwo = (snapshot?.rankings ?? rankings).slice(0, 2).map((item) => item.horseName);
    const topThree = (snapshot?.rankings ?? rankings).slice(0, 3).map((item) => item.horseName);
    if (winner) {
      await recordAccuracy({
        id: key,
        country,
        date,
        courseName: hydrated.courseName,
        distance: hydrated.distance,
        raceClass: hydrated.raceClass,
        raceNumber,
        predictedFirst: predicted,
        actualWinner: winner,
        firstHit: predicted === winner,
        topTwoHit: winner != null && topTwo.includes(winner),
        topThreeHit: winner != null && topThree.includes(winner),
        recordedAt: new Date().toISOString(),
      });
    }
  }
  return analysis;
}
