export const PACKAGE_IDS = ["neu_check", "schnell_check", "intensiv_check"] as const;
export type PackageId = (typeof PACKAGE_IDS)[number];

export const TRAFFIC_LIGHTS = ["green", "yellow", "red"] as const;
export type TrafficLight = (typeof TRAFFIC_LIGHTS)[number];

export const CONNECT_STATUSES = ["pending", "authorized", "expired", "failed"] as const;
export type ConnectStatus = (typeof CONNECT_STATUSES)[number];

export const CHECK_STATUSES = ["queued", "running", "completed", "failed"] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];

export interface Manufacturer {
  id: string;
  brand: string;
  appName: string;
  access: "read_only";
}

export interface PackagePoint {
  index: number;
  de: string;
  en: string;
}

export interface CheckPackage {
  id: PackageId;
  nameDe: string;
  nameEn: string;
  priceEur: number;
  currency: "EUR";
  billing: "pay_per_run";
  subscription: false;
  includedPoints: readonly number[];
  points: readonly PackagePoint[];
}

export interface ConnectSession {
  id: string;
  manufacturerId: string;
  status: ConnectStatus;
  connectUrl: string;
  connectionId: string | null;
  expiresAt: string;
  access: "read_only";
}

export interface Finding {
  id: string;
  severity: TrafficLight | "info";
  title: string;
  detail: string;
}

export interface PhaseKwh {
  phase: string;
  kwh: number;
  formula: string;
}

export interface WeatherNote {
  summary: string;
  separatedFromTechnicalLoss: true;
}

export interface EuroAmount {
  amountEur: number;
  tariffEurPerKwh: number;
}

export interface CheckRecord {
  id: string;
  status: CheckStatus;
  packageId: PackageId;
  connectionId: string;
  trafficLight: TrafficLight | null;
  findings: Finding[];
  period: { from: string; to: string } | null;
  phases: PhaseKwh[];
  weather: WeatherNote | null;
  euro: EuroAmount | null;
  pruefId: string | null;
  reportAvailable: boolean;
  reportUrl: string | null;
}

export interface CreateCheckInput {
  connectionId: string;
  packageId: PackageId;
  idempotencyKey: string;
  tariffEurPerKwh?: number;
}

export const FEEDBACK_CATEGORIES = [
  "wrong_result",
  "connection_problem",
  "tool_error",
  "docs_unclear",
  "feature_request",
  "other",
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export interface AgentFeedbackInput {
  category: FeedbackCategory;
  summary: string;
  details: string;
  suggestedFix?: string;
  checkId?: string;
  toolName?: string;
  client?: string;
  idempotencyKey: string;
}

export interface AgentFeedbackReceipt {
  id: string;
  status: "received";
}

export interface PartnerApi {
  createConnectSession(input: { manufacturerId: string }): Promise<ConnectSession>;
  getConnectSession(id: string): Promise<ConnectSession>;
  createCheck(input: CreateCheckInput): Promise<CheckRecord>;
  getCheck(id: string): Promise<CheckRecord>;
  getReportPdf(id: string): Promise<ReportPdf>;
  submitAgentFeedback(input: AgentFeedbackInput): Promise<AgentFeedbackReceipt>;
}

export interface ReportPdf {
  checkId: string;
  contentType: string;
  bytes: Uint8Array | null;
  url: string | null;
  pruefId: string | null;
}

export class PartnerApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "PartnerApiError";
    this.status = status;
    this.code = code;
  }
}
