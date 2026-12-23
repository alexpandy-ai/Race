import type { CountryCode, HorseHistory, MeetingsResponse, RaceResult, Racecard } from "../types";
import {
  getAustraliaHorseHistory,
  getAustraliaMeetingResults,
  getAustraliaRacecard,
  getAustraliaRaceResult,
  listAustraliaMeetings,
} from "./australia";
import { getIndiaHorseHistory, getIndiaRacecard, getIndiaRaceTrackwork, getIndiaResults, listIndiaMeetings } from "./india";
import {
  enrichSportingLifeTimes,
  getSportingLifeHorseHistory,
  getSportingLifeRacePayload,
  getSportingLifeRacecard,
  getSportingLifeResult,
  listSportingLifeMeetings,
  sportingLifePreviousRunsFromCard,
} from "./sporting-life";

export async function listMeetings(country: CountryCode, date: string): Promise<MeetingsResponse> {
  switch (country) {
    case "IN":
      return listIndiaMeetings(date);
    case "AU":
      return listAustraliaMeetings(date);
    case "ZA":
      return listSportingLifeMeetings("ZA", date);
    case "GB":
      return listSportingLifeMeetings("GB", date);
    default: {
      const exhaustive: never = country;
      throw new Error(`Unsupported country: ${exhaustive}`);
    }
  }
}

export async function getRacecard(
  country: CountryCode,
  date: string,
  courseId: string,
  raceNumber: number,
): Promise<Racecard | null> {
  switch (country) {
    case "IN":
      return getIndiaRacecard(date, courseId, raceNumber);
    case "AU":
      return getAustraliaRacecard(date, courseId, raceNumber);
    case "ZA":
    case "GB":
      return getSportingLifeRacecard(country, date, courseId, raceNumber);
    default: {
      const exhaustive: never = country;
      throw new Error(`Unsupported country: ${exhaustive}`);
    }
  }
}

export async function getHorseHistory(
  country: CountryCode,
  horseId: string,
  name: string,
  options: { includeTrackwork?: boolean; signal?: AbortSignal } = {},
): Promise<HorseHistory | null> {
  switch (country) {
    case "IN":
      return getIndiaHorseHistory(horseId, name, options);
    case "AU":
      return getAustraliaHorseHistory(horseId, name, options.signal);
    case "ZA":
    case "GB": {
      const history = await getSportingLifeHorseHistory(horseId, name);
      return history ? enrichSportingLifeTimes(history) : null;
    }
    default: {
      const exhaustive: never = country;
      throw new Error(`Unsupported country: ${exhaustive}`);
    }
  }
}

export async function getRaceResult(
  country: CountryCode,
  date: string,
  courseId: string,
  raceNumber: number,
): Promise<RaceResult | null> {
  switch (country) {
    case "IN": {
      const results = await getIndiaResults(date, courseId);
      return results.find((item) => item.raceNumber === raceNumber) ?? null;
    }
    case "AU":
      return getAustraliaRaceResult(date, courseId, raceNumber);
    case "ZA":
    case "GB":
      return getSportingLifeResult(country, date, courseId, raceNumber);
    default: {
      const exhaustive: never = country;
      throw new Error(`Unsupported country: ${exhaustive}`);
    }
  }
}

export async function getMeetingResults(country: CountryCode, date: string, courseId: string): Promise<RaceResult[]> {
  switch (country) {
    case "IN":
      return getIndiaResults(date, courseId);
    case "AU":
      return getAustraliaMeetingResults(date, courseId);
    case "ZA":
    case "GB": {
      const meetings = await listMeetings(country, date);
      const meeting = meetings.meetings.find((item) => item.courseId === courseId);
      if (!meeting) return [];
      const results: RaceResult[] = [];
      for (const race of meeting.races) {
        const result = await getSportingLifeResult(country, date, courseId, race.raceNumber);
        if (result) results.push(result);
      }
      return results;
    }
    default: {
      const exhaustive: never = country;
      throw new Error(`Unsupported country: ${exhaustive}`);
    }
  }
}

export { getAustraliaRaceHistories } from "./australia";
export { getIndiaRaceTrackwork, getSportingLifeRacePayload, sportingLifePreviousRunsFromCard };
