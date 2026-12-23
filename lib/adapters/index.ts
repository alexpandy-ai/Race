import type { CountryCode, HorseHistory, MeetingsResponse, RaceResult, Racecard } from "../types";
import { getAustraliaRacecard, listAustraliaMeetings } from "./australia";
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
      return getAustraliaRacecard();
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
): Promise<HorseHistory | null> {
  switch (country) {
    case "IN":
      return getIndiaHorseHistory(horseId, name);
    case "AU":
      return null;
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
      return null;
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
      return [];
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

export { getIndiaRaceTrackwork, getSportingLifeRacePayload, sportingLifePreviousRunsFromCard };
