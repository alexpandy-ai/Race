import type { CountryCode, Provenance, Racecard, VerificationStatus } from "../types";

export interface DeepSearchLimits {
  maxDepth: number;
  maxRaces: number;
  maxHorses: number;
  maxPathsPerPair: number;
  concurrency: number;
}

export const DEFAULT_DEEP_LIMITS: DeepSearchLimits = {
  maxDepth: 3,
  maxRaces: 48,
  maxHorses: 72,
  maxPathsPerPair: 5,
  concurrency: 1,
};

export interface HistoricalParticipant {
  horseId: string;
  horseName: string;
  horseNumber: number | null;
  position: number | null;
  time: string | null;
  timeSeconds: number | null;
  timeStatus: VerificationStatus;
  estimateMethod: string | null;
  margin: string | null;
  weight: string | null;
  weightKg: number | null;
  jockey: string | null;
  trainer: string | null;
  draw: number | null;
}

export interface HistoricalRaceRecord {
  raceId: string;
  date: string;
  course: string;
  distance: string | null;
  distanceMetres: number | null;
  raceClass: string | null;
  going: string | null;
  participants: HistoricalParticipant[];
  provenance: Provenance;
}

export interface GraphNode {
  horseId: string;
  horseName: string;
  todayNumber: number | null;
  todayRunner: boolean;
}

export interface GraphEdge {
  horseAId: string;
  horseBId: string;
  raceId: string;
  date: string;
  course: string;
  distance: string | null;
  distanceMetres: number | null;
  raceClass: string | null;
  going: string | null;
  horseAPosition: number | null;
  horseBPosition: number | null;
  horseATime: string | null;
  horseBTime: string | null;
  horseATimeStatus: VerificationStatus;
  horseBTimeStatus: VerificationStatus;
  horseAMargin: string | null;
  horseBMargin: string | null;
  horseAWeight: string | null;
  horseBWeight: string | null;
  provenance: Provenance;
}

export interface ConnectionStep {
  raceId: string;
  date: string;
  course: string;
  distance: string | null;
  distanceMetres: number | null;
  raceClass: string | null;
  going: string | null;
  horse1Id: string;
  horse1Name: string;
  horse1Position: number | null;
  horse1Time: string | null;
  horse1TimeStatus: VerificationStatus;
  horse2Id: string;
  horse2Name: string;
  horse2Position: number | null;
  horse2Time: string | null;
  horse2TimeStatus: VerificationStatus;
  margin: string | null;
  horse1Weight: string | null;
  horse2Weight: string | null;
  provenance: Provenance;
}

export interface ConnectionPath {
  horseIds: string[];
  horseNames: string[];
  intermediates: number;
  steps: ConnectionStep[];
}

export type PairVerdict = "horseA" | "horseB" | "inconclusive";

export interface PairReport {
  horseAId: string;
  horseBId: string;
  horseAName: string;
  horseBName: string;
  horseANumber: number;
  horseBNumber: number;
  examined: true;
  directMeetings: ConnectionStep[];
  paths: ConnectionPath[];
  verdict: PairVerdict;
  explanation: string;
  confidence: "low" | "medium" | "high";
}

export interface DistanceTimingRow {
  horseId: string;
  horseNumber: number;
  horseName: string;
  date: string;
  course: string;
  distance: string | null;
  distanceMetres: number | null;
  raceClass: string | null;
  going: string | null;
  time: string | null;
  timeSeconds: number | null;
  timeStatus: VerificationStatus | "unavailable";
  estimateMethod: string | null;
  position: number | null;
  margin: string | null;
  weight: string | null;
  jockey: string | null;
  trainer: string | null;
  draw: number | null;
  matchLevel: "same-course-distance" | "exact-distance" | "same-course-comparable" | "alternative-distance";
  provenance: Provenance;
}

export type EvidenceConfidence = "low" | "medium" | "high";

export interface DeepRankingRow {
  rank: number;
  horseNumber: number;
  horseName: string;
  horseId: string;
  jockey: string | null;
  trainer: string | null;
  bestTiming: string | null;
  bestTimingStatus: "verified" | "unavailable";
  connectionStrength: string;
  confidence: EvidenceConfidence;
  shortReason: string;
  sufficientEvidence: boolean;
  score: number;
  coverage: number;
  reasons: string[];
}

export interface HorseTimingEvidence {
  date: string;
  course: string;
  distance: string | null;
  raceClass: string | null;
  going: string | null;
  time: string | null;
  timeStatus: string;
  estimateMethod: string | null;
  position: number | null;
  margin: string | null;
  weight: string | null;
  matchLevel: DistanceTimingRow["matchLevel"];
}

export interface CommonOpponentEvidence {
  opponentId: string;
  opponentName: string;
  todayHorse: ConnectionStep;
  otherHorse: ConnectionStep;
  otherHorseId: string;
  otherHorseName: string;
}

export interface HorseEvidenceReport {
  rank: number;
  horseId: string;
  horseNumber: number;
  horseName: string;
  jockey: string | null;
  trainer: string | null;
  whyRank: string;
  whyAboveBelow: string;
  whyBelowAbove: string;
  supportingRaces: string[];
  contradictingEvidence: string[];
  reliability: string;
  sameCourseTimings: HorseTimingEvidence[];
  otherCourseExactTimings: HorseTimingEvidence[];
  alternativeTimings: HorseTimingEvidence[];
  directH2H: PairReport[];
  connections: ConnectionPath[];
  commonOpponents: CommonOpponentEvidence[];
  weightComparison: string;
  classChange: string;
  trackwork: string[];
  jockeyTrainerMerits: string;
  strengths: string[];
  weaknesses: string[];
}

export interface DeepAnalysisReport {
  country: CountryCode;
  date: string;
  courseId: string;
  raceNumber: number;
  racecard: Racecard;
  limits: DeepSearchLimits;
  pairCount: number;
  pairsExamined: number;
  racesLoaded: number;
  horsesLoaded: number;
  timings: DistanceTimingRow[];
  alternativeTimings: DistanceTimingRow[];
  pairs: PairReport[];
  graph: { nodes: GraphNode[]; edges: GraphEdge[] };
  ranking: DeepRankingRow[];
  topFive: DeepRankingRow[];
  topTwo: DeepRankingRow[];
  topThree: DeepRankingRow[];
  horseReports: HorseEvidenceReport[];
  sufficientEvidenceCount: number;
  evidenceLimitation: string | null;
  strongestTiming: string | null;
  strongestConnection: string | null;
  outsider: string | null;
  jockeyTrainer: Array<{ horseNumber: number; horseName: string; jockey: string | null; trainer: string | null }>;
  limitations: string[];
  cancelled: boolean;
  retrievedAt: string;
}

export interface DeepProgress {
  stage: string;
  message: string;
  pct: number;
}
