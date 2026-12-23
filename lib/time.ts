const MONTHS: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  may: "05",
  jun: "06",
  jul: "07",
  aug: "08",
  sep: "09",
  oct: "10",
  nov: "11",
  dec: "12",
};

export function todayInIst(): string {
  return todayInZone("Asia/Kolkata");
}

export function todayInZone(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function formatUtcInZone(isoUtc: string | null | undefined, timeZone: string): string | null {
  if (!isoUtc) return null;
  const instant = new Date(isoUtc);
  if (Number.isNaN(instant.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(instant);
}

export function shiftDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d + days);
  return new Date(utc).toISOString().slice(0, 10);
}

export function formatDisplayDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

export function parseIndiaDate(value: string): string | null {
  const dmy = value.trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const named = value.trim().match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})$/);
  if (named) {
    const month = MONTHS[named[2].toLowerCase()];
    if (!month) return null;
    return `${named[3]}-${month}-${named[1].padStart(2, "0")}`;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return value.trim();
  return null;
}

export function parseClockToMinutes(value: string | null | undefined): number | null {
  if (!value) return null;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === "PM" && hours < 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

export function formatMinutes(total: number): string {
  const hours24 = Math.floor(total / 60) % 24;
  const minutes = total % 60;
  const suffix = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, "0")}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

export function zonedLocalToIst(
  isoDate: string,
  localTime: string | null,
  timeZone: string,
): string | null {
  if (!localTime) return null;
  const minutes = parseClockToMinutes(localTime);
  if (minutes == null) return localTime;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const guess = new Date(`${isoDate}T${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:00`);
  const utcGuess = zonedTimeToUtc(isoDate, hours, mins, timeZone);
  if (!utcGuess) return localTime;
  void guess;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(utcGuess);
}

function zonedTimeToUtc(isoDate: string, hours: number, minutes: number, timeZone: string): Date | null {
  const utc = Date.UTC(
    Number(isoDate.slice(0, 4)),
    Number(isoDate.slice(5, 7)) - 1,
    Number(isoDate.slice(8, 10)),
    hours,
    minutes,
    0,
  );
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  let instant = utc;
  for (let i = 0; i < 3; i += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map((p) => [p.type, p.value]));
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
    );
    instant += utc - asUtc;
  }
  return new Date(instant);
}

export function countdownLabel(isoDate: string, istTime: string | null): string | null {
  if (!istTime) return null;
  const minutes = parseClockToMinutes(istTime);
  if (minutes == null) return null;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const target = zonedTimeToUtc(isoDate, hours, mins, "Asia/Kolkata");
  if (!target) return null;
  const diff = target.getTime() - Date.now();
  if (diff <= 0) return "Started or completed";
  const totalMins = Math.round(diff / 60000);
  const h = Math.floor(totalMins / 60);
  const m = totalMins % 60;
  if (h <= 0) return `${m} min`;
  return `${h}h ${m}m`;
}

export function parseRaceTimeToSeconds(value: string | null | undefined): number | null {
  if (!value) return null;
  const cleaned = value.trim();
  const full = cleaned.match(/^(?:(\d+)m\s*)?(?:(\d+):)?(\d+(?:\.\d+)?)\s*s?$/i);
  if (cleaned.includes("m") && cleaned.includes("s")) {
    const m = cleaned.match(/(\d+)\s*m/);
    const s = cleaned.match(/(\d+(?:\.\d+)?)\s*s/);
    if (m && s) return Number(m[1]) * 60 + Number(s[1]);
  }
  const colon = cleaned.match(/^(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)$/);
  if (colon) {
    const hours = colon[1] ? Number(colon[1]) : 0;
    return hours * 3600 + Number(colon[2]) * 60 + Number(colon[3]);
  }
  const indian = cleaned.match(/^(\d+):(\d+(?:\.\d+)?)$/);
  if (indian) return Number(indian[1]) * 60 + Number(indian[2]);
  void full;
  return null;
}

export function metresFromDistance(value: string | null | undefined): number | null {
  if (!value) return null;
  const metric = value.match(/(\d{3,4})\s*m/i);
  if (metric) return Number(metric[1]);
  const miles = value.match(/(?:(\d+)\s*m(?:ile)?s?)?\s*(?:(\d+)\s*f)?\s*(?:(\d+)\s*y)?/i);
  if (!miles) return null;
  const m = miles[1] ? Number(miles[1]) : 0;
  const f = miles[2] ? Number(miles[2]) : 0;
  const y = miles[3] ? Number(miles[3]) : 0;
  if (m === 0 && f === 0 && y === 0) {
    const onlyNumber = value.match(/^(\d{3,4})$/);
    return onlyNumber ? Number(onlyNumber[1]) : null;
  }
  return Math.round(m * 1609.344 + f * 201.168 + y * 0.9144);
}

export function comparableDistance(a: number | null, b: number | null): boolean {
  if (a == null || b == null) return false;
  return Math.abs(a - b) <= 200;
}
