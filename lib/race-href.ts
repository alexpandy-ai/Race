import type { CountryCode } from "./types";

export function raceDetailsHref(country: CountryCode, date: string, courseId: string, raceNumber: number): string {
  return `/race?country=${country}&date=${date}&courseId=${encodeURIComponent(courseId)}&raceNumber=${raceNumber}`;
}
