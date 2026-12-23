export type CountryCode = "IN" | "AU" | "ZA" | "GB";

export type RaceStatus = "upcoming" | "completed" | "abandoned" | "postponed" | "unknown";

export type VerificationStatus = "verified" | "estimated" | "unavailable";

export type EvidenceTone = "favourable" | "unfavourable" | "uncertain" | "unavailable";

export interface Provenance {
  source: string;
  sourceUrl: string;
  retrievedAt: string;
  originalRaceDate: string | null;
  status: VerificationStatus;
}

export interface Unavailable {
  available: false;
  reason: string;
  provenance: Provenance;
}

export interface Available<T> {
  available: true;
  value: T;
  provenance: Provenance;
}

export type Maybe<T> = Available<T> | Unavailable;

export interface CountryInfo {
  code: CountryCode;
  name: string;
  flag: string;
  defaultTimezone: string;
}

export interface RaceSummary {
  raceNumber: number;
  raceId: string;
  name: string;
  raceClass: string | null;
  distance: string | null;
  distanceMetres: number | null;
  localTime: string | null;
  istTime: string | null;
  status: RaceStatus;
  runnerCount: number | null;
}

export interface Meeting {
  country: CountryCode;
  date: string;
  courseId: string;
  courseName: string;
  raceCount: number;
  firstRaceLocal: string | null;
  lastRaceLocal: string | null;
  firstRaceIst: string | null;
  lastRaceIst: string | null;
  status: string;
  trackCondition: string | null;
  surface: string | null;
  timezone: string;
  races: RaceSummary[];
  provenance: Provenance;
  notes: string[];
}

export interface MeetingsResponse {
  country: CountryCode;
  date: string;
  meetings: Meeting[];
  unavailable: Unavailable[];
  retrievedAt: string;
}

export interface PastRun {
  date: string;
  course: string;
  distance: string | null;
  distanceMetres: number | null;
  raceClass: string | null;
  raceNumber: string | null;
  raceId: string | null;
  raceName: string | null;
  position: number | null;
  fieldSize: number | null;
  jockey: string | null;
  weight: string | null;
  weightKg: number | null;
  margin: string | null;
  time: string | null;
  timeSeconds: number | null;
  rating: string | null;
  odds: string | null;
  going: string | null;
  provenance: Provenance;
}

export interface TrackworkEntry {
  date: string;
  venue: string | null;
  distance: string | null;
  surface: string | null;
  comment: string | null;
  margin: string | null;
  companion: string | null;
  timings: {
    m1200: string | null;
    m1000: string | null;
    m800: string | null;
    m600: string | null;
    m400: string | null;
  };
  sourceLabel: string;
  provenance: Provenance;
}

export interface Runner {
  number: number;
  horseId: string;
  name: string;
  age: number | null;
  sex: string | null;
  colour: string | null;
  officialRating: string | null;
  previousRating: string | null;
  allottedWeight: string | null;
  allottedWeightKg: number | null;
  jockeyAllowance: string | null;
  jockeyAllowanceKg: number | null;
  declaredOverweightKg: number | null;
  netWeightKg: number | null;
  netWeightDisplay: string | null;
  draw: number | null;
  jockey: string | null;
  jockeyId: string | null;
  trainer: string | null;
  trainerId: string | null;
  lastFive: string | null;
  previousClass: string | null;
  currentClass: string | null;
  daysSinceLastRun: number | null;
  equipment: string | null;
  whipRestriction: string | null;
  veterinary: string | null;
  odds: string | null;
  sire: string | null;
  dam: string | null;
  damsire: string | null;
  scratched: boolean;
  provenance: Provenance;
}

export interface Racecard {
  country: CountryCode;
  date: string;
  courseId: string;
  courseName: string;
  raceNumber: number;
  raceId: string;
  name: string;
  raceClass: string | null;
  distance: string | null;
  distanceMetres: number | null;
  localTime: string | null;
  istTime: string | null;
  status: RaceStatus;
  trackCondition: string | null;
  runners: Runner[];
  expertSelections: ExpertSelection[];
  provenance: Provenance;
  notes: string[];
}

export interface ExpertSelection {
  source: string;
  sourceUrl: string;
  raceNumber: number;
  picks: Array<{ position: number; horseName: string; horseNumber: number | null }>;
  note: string | null;
}

export interface HorseHistory {
  horseId: string;
  name: string;
  sire: string | null;
  dam: string | null;
  damsire: string | null;
  rating: string | null;
  trainer: string | null;
  runs: PastRun[];
  trackwork: TrackworkEntry[];
  provenance: Provenance;
}

export interface PersonStats {
  id: string;
  name: string;
  role: "jockey" | "trainer";
  period: string | null;
  sampleSize: number | null;
  rides: number | null;
  wins: number | null;
  seconds: number | null;
  thirds: number | null;
  winPct: number | null;
  topThreePct: number | null;
  courseWins: number | null;
  courseRides: number | null;
  provenance: Provenance;
}

export interface TimingRow {
  horseNumber: number;
  horseName: string;
  date: string;
  course: string;
  distance: string | null;
  raceClass: string | null;
  time: string | null;
  timeSeconds: number | null;
  previousWeight: string | null;
  currentWeight: string | null;
  position: number | null;
  matchLevel: "course-distance-class" | "course-distance" | "distance" | "comparable";
  provenance: Provenance;
}

export interface HeadToHeadMeeting {
  date: string;
  course: string;
  distance: string | null;
  raceClass: string | null;
  raceId: string | null;
  sameCourseDistance: boolean;
  runners: Array<{
    horseNumber: number;
    horseName: string;
    position: number | null;
    time: string | null;
    margin: string | null;
    previousWeight: string | null;
    currentWeight: string | null;
    previousJockey: string | null;
    currentJockey: string | null;
  }>;
  weightAdvantage: string | null;
  provenance: Provenance;
}

export interface CollateralNote {
  horseA: string;
  horseB: string;
  commonOpponents: string[];
  explanation: string;
  strongerHorse: string | null;
}

export interface FactorScore {
  factor: string;
  weight: number;
  score: number | null;
  coverage: number;
  note: string;
}

export interface HorseRanking {
  horseNumber: number;
  horseName: string;
  winScore: number;
  topTwoScore: number;
  topThreeScore: number;
  coverage: number;
  factors: FactorScore[];
  reasons: string[];
  disadvantages: string[];
}

export interface RaceSelections {
  first: HorseRanking | null;
  second: HorseRanking | null;
  third: HorseRanking | null;
  alternative: HorseRanking | null;
  outsider: HorseRanking | null;
  strongestTiming: string | null;
  bestTrackwork: string | null;
  bestHeadToHead: string | null;
  bestHandicap: string | null;
  bestClass: string | null;
  bestJockey: string | null;
  confidence: "low" | "medium" | "high";
  coverage: number;
}

export interface RaceResultRow {
  position: number | null;
  horseNumber: number | null;
  horseName: string;
  jockey: string | null;
  trainer: string | null;
  weight: string | null;
  margin: string | null;
  time: string | null;
  odds: string | null;
  withdrawn: boolean;
}

export interface RaceResult {
  country: CountryCode;
  date: string;
  courseId: string;
  courseName: string;
  raceNumber: number;
  raceId: string;
  status: string;
  rows: RaceResultRow[];
  provenance: Provenance;
}

export interface RankingWeights {
  courseDistance: number;
  headToHead: number;
  trackwork: number;
  classRating: number;
  weight: number;
  recentForm: number;
  jockey: number;
  trainer: number;
  drawAgePace: number;
  pedigree: number;
}

export interface RaceAnalysis {
  racecard: Racecard;
  histories: HorseHistory[];
  timings: TimingRow[];
  headToHead: HeadToHeadMeeting[];
  collateral: CollateralNote[];
  trackwork: Array<{ horseNumber: number; horseName: string; entries: TrackworkEntry[]; note: string }>;
  classNotes: Array<{ horseNumber: number; horseName: string; note: string; tone: EvidenceTone }>;
  weightNotes: Array<{ horseNumber: number; horseName: string; note: string; tone: EvidenceTone }>;
  jockeyStats: PersonStats[];
  trainerStats: PersonStats[];
  pedigreeNotes: Array<{ horseNumber: number; horseName: string; note: string }>;
  drawPaceNotes: Array<{ horseNumber: number; horseName: string; note: string; tone: EvidenceTone }>;
  sameDay: {
    completedRaces: RaceResult[];
    notes: string[];
  };
  rankings: HorseRanking[];
  topTwoRankings: HorseRanking[];
  topThreeRankings: HorseRanking[];
  selections: RaceSelections;
  result: RaceResult | null;
  preRaceSnapshotId: string | null;
  unavailable: string[];
  retrievedAt: string;
}

export interface AccuracyRecord {
  id: string;
  country: CountryCode;
  date: string;
  courseName: string;
  distance: string | null;
  raceClass: string | null;
  raceNumber: number;
  predictedFirst: string | null;
  actualWinner: string | null;
  firstHit: boolean;
  topTwoHit: boolean;
  topThreeHit: boolean;
  recordedAt: string;
}

export const DEFAULT_WEIGHTS: RankingWeights = {
  courseDistance: 25,
  headToHead: 15,
  trackwork: 15,
  classRating: 10,
  weight: 10,
  recentForm: 10,
  jockey: 5,
  trainer: 4,
  drawAgePace: 4,
  pedigree: 2,
};

export const COUNTRIES: CountryInfo[] = [
  { code: "IN", name: "India", flag: "🇮🇳", defaultTimezone: "Asia/Kolkata" },
  { code: "AU", name: "Australia", flag: "🇦🇺", defaultTimezone: "Australia/Sydney" },
  { code: "ZA", name: "South Africa", flag: "🇿🇦", defaultTimezone: "Africa/Johannesburg" },
  { code: "GB", name: "United Kingdom", flag: "🇬🇧", defaultTimezone: "Europe/London" },
];
