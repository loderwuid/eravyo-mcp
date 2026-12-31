import {
  PartnerApiError,
  type AgentFeedbackInput,
  type AgentFeedbackReceipt,
  type CheckRecord,
  type ConnectSession,
  type CreateCheckInput,
  type PackageId,
  type PartnerApi,
  type ReportPdf,
} from "./types.js";

export interface MockPartnerOptions {
  failWith?: PartnerApiError;
}

/** In-memory Partner API used by tests. Synthetic IDs only. */
export class MockPartnerApi implements PartnerApi {
  readonly sessions = new Map<string, ConnectSession>();
  readonly checks = new Map<string, CheckRecord>();
  readonly checksByIdempotency = new Map<string, string>();
  readonly feedback = new Map<string, AgentFeedbackReceipt>();
  readonly feedbackByIdempotency = new Map<string, string>();
  readonly feedbackPayloads: AgentFeedbackInput[] = [];
  createCheckCalls = 0;
  submitFeedbackCalls = 0;
  failWith: PartnerApiError | undefined;
  feedbackUnavailable: 404 | 501 | undefined;

  constructor(options: MockPartnerOptions = {}) {
    this.failWith = options.failWith;
  }

  async createConnectSession(input: { manufacturerId: string }): Promise<ConnectSession> {
    this.throwIfFailed();
    const id = `cs_demo_${this.sessions.size + 1}`;
    const session: ConnectSession = {
      id,
      manufacturerId: input.manufacturerId,
      status: "pending",
      connectUrl: `https://connect.eravyo.example/session/${id}`,
      connectionId: null,
      expiresAt: "2026-12-31T00:00:00.000Z",
      access: "read_only",
    };
    this.sessions.set(id, session);
    return session;
  }

  async getConnectSession(id: string): Promise<ConnectSession> {
    this.throwIfFailed();
    const session = this.sessions.get(id);
    if (!session) {
      throw new PartnerApiError(404, "not_found", "Connect session not found");
    }
    return session;
  }

  authorize(sessionId: string, connectionId = "conn_demo_1"): ConnectSession {
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new PartnerApiError(404, "not_found", "Connect session not found");
    }
    const next: ConnectSession = { ...session, status: "authorized", connectionId };
    this.sessions.set(sessionId, next);
    return next;
  }

  async createCheck(input: CreateCheckInput): Promise<CheckRecord> {
    this.throwIfFailed();
    this.createCheckCalls += 1;
    const existingId = this.checksByIdempotency.get(input.idempotencyKey);
    if (existingId) {
      const existing = this.checks.get(existingId);
      if (existing) return existing;
    }
    const id = `chk_demo_${this.checks.size + 1}`;
    const record = sampleCheck(id, input.connectionId, input.packageId, input.tariffEurPerKwh);
    this.checks.set(id, record);
    this.checksByIdempotency.set(input.idempotencyKey, id);
    return record;
  }

  async getCheck(id: string): Promise<CheckRecord> {
    this.throwIfFailed();
    const check = this.checks.get(id);
    if (!check) {
      throw new PartnerApiError(404, "not_found", "Check not found");
    }
    return check;
  }

  async submitAgentFeedback(input: AgentFeedbackInput): Promise<AgentFeedbackReceipt> {
    this.throwIfFailed();
    this.submitFeedbackCalls += 1;
    if (this.feedbackUnavailable !== undefined) {
      throw new PartnerApiError(
        this.feedbackUnavailable,
        this.feedbackUnavailable === 501 ? "not_implemented" : "not_found",
        "Agent feedback endpoint is not available",
      );
    }
    const existingId = this.feedbackByIdempotency.get(input.idempotencyKey);
    if (existingId) {
      const existing = this.feedback.get(existingId);
      if (existing) return existing;
    }
    const receipt: AgentFeedbackReceipt = {
      id: `fb_demo_${this.feedback.size + 1}`,
      status: "received",
    };
    this.feedback.set(receipt.id, receipt);
    this.feedbackByIdempotency.set(input.idempotencyKey, receipt.id);
    this.feedbackPayloads.push(input);
    return receipt;
  }

  async getReportPdf(id: string): Promise<ReportPdf> {
    const check = await this.getCheck(id);
    if (!check.reportAvailable) {
      throw new PartnerApiError(409, "report_not_ready", "Report is not ready");
    }
    return {
      checkId: id,
      contentType: "application/pdf",
      bytes: new TextEncoder().encode("%PDF-demo"),
      url: check.reportUrl,
      pruefId: check.pruefId,
    };
  }

  private throwIfFailed(): void {
    if (this.failWith) {
      throw this.failWith;
    }
  }
}

function sampleCheck(
  id: string,
  connectionId: string,
  packageId: PackageId,
  tariffEurPerKwh?: number,
): CheckRecord {
  const phases =
    packageId === "neu_check"
      ? []
      : [
          {
            phase: "inverter_outage",
            kwh: 12.4,
            formula: "expected 4.1 kWh/day × 3 days = 12.3 kWh",
          },
        ];
  return {
    id,
    status: "completed",
    packageId,
    connectionId,
    trafficLight: "yellow",
    findings: [
      {
        id: "mppt-watch",
        severity: "yellow",
        title: "MPPT2 below MPPT1",
        detail: "MPPT2 delivers 20 % of MPPT1.",
      },
    ],
    period: { from: "2026-01-01", to: "2026-12-29" },
    phases,
    weather:
      packageId === "neu_check"
        ? null
        : { summary: "Snow cover on 3 days, listed separately from technical loss.", separatedFromTechnicalLoss: true },
    euro:
      packageId !== "neu_check" && tariffEurPerKwh !== undefined
        ? { amountEur: Math.round(12.4 * tariffEurPerKwh * 100) / 100, tariffEurPerKwh }
        : null,
    pruefId: `PV-${id.slice(-6).toUpperCase()}`,
    reportAvailable: true,
    reportUrl: null,
  };
}
