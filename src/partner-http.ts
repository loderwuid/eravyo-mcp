import {
  PartnerApiError,
  type AgentFeedbackInput,
  type AgentFeedbackReceipt,
  type CheckRecord,
  type ConnectSession,
  type CreateCheckInput,
  type PartnerApi,
  type ReportPdf,
} from "./types.js";

export interface HttpPartnerOptions {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}

export class HttpPartnerApi implements PartnerApi {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpPartnerOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async createConnectSession(input: { manufacturerId: string }): Promise<ConnectSession> {
    const body = await this.requestJson("POST", "/api/v2/connect-sessions", {
      manufacturer_id: input.manufacturerId,
    });
    return parseConnectSession(body);
  }

  async getConnectSession(id: string): Promise<ConnectSession> {
    const body = await this.requestJson("GET", `/api/v2/connect-sessions/${encodeURIComponent(id)}`);
    return parseConnectSession(body);
  }

  async createCheck(input: CreateCheckInput): Promise<CheckRecord> {
    const payload: Record<string, unknown> = {
      connection_id: input.connectionId,
      package: input.packageId,
    };
    if (input.tariffEurPerKwh !== undefined) {
      payload.tariff_eur_per_kwh = input.tariffEurPerKwh;
    }
    const body = await this.requestJson("POST", "/api/v2/checks", payload, {
      "Idempotency-Key": input.idempotencyKey,
    });
    return parseCheck(body);
  }

  async getCheck(id: string): Promise<CheckRecord> {
    const body = await this.requestJson("GET", `/api/v2/checks/${encodeURIComponent(id)}`);
    return parseCheck(body);
  }

  async submitAgentFeedback(input: AgentFeedbackInput): Promise<AgentFeedbackReceipt> {
    const payload: Record<string, unknown> = {
      category: input.category,
      summary: input.summary,
      details: input.details,
    };
    if (input.suggestedFix !== undefined) payload.suggested_fix = input.suggestedFix;
    if (input.checkId !== undefined) payload.check_id = input.checkId;
    if (input.toolName !== undefined) payload.tool_name = input.toolName;
    if (input.client !== undefined) payload.client = input.client;

    const body = await this.requestJson("POST", "/api/v1/agent-feedback", payload, {
      "Idempotency-Key": input.idempotencyKey,
    });
    return parseFeedbackReceipt(body);
  }

  async getReportPdf(id: string): Promise<ReportPdf> {
    this.assertConfigured();
    const response = await this.fetchImpl(`${this.baseUrl}/api/v2/checks/${encodeURIComponent(id)}/report.pdf`, {
      method: "GET",
      headers: this.headers({ Accept: "application/pdf, application/json" }),
    });
    if (!response.ok) {
      throw await this.toError(response);
    }
    const contentType = response.headers.get("content-type") ?? "application/pdf";
    if (contentType.includes("application/json")) {
      const body = (await response.json()) as Record<string, unknown>;
      return {
        checkId: id,
        contentType,
        bytes: null,
        url: stringOrNull(body.url) ?? stringOrNull(body.report_url),
        pruefId: stringOrNull(body.pruef_id) ?? stringOrNull(body.pruefId),
      };
    }
    const buffer = new Uint8Array(await response.arrayBuffer());
    return {
      checkId: id,
      contentType,
      bytes: buffer,
      url: null,
      pruefId: response.headers.get("x-pruef-id"),
    };
  }

  private async requestJson(
    method: string,
    path: string,
    body?: Record<string, unknown>,
    extraHeaders?: Record<string, string>,
  ): Promise<unknown> {
    this.assertConfigured();
    const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
      method,
      headers: this.headers({
        Accept: "application/json, application/problem+json",
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...extraHeaders,
      }),
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) {
      throw await this.toError(response);
    }
    return response.json();
  }

  private headers(extra: Record<string, string>): Record<string, string> {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      ...extra,
    };
  }

  private assertConfigured(): void {
    if (this.baseUrl.length === 0 || this.apiKey.length === 0) {
      throw new PartnerApiError(503, "partner_unconfigured", "Partner API base URL or key is not configured");
    }
  }

  private async toError(response: Response): Promise<PartnerApiError> {
    let code = statusCode(response.status);
    let message = `Partner API returned ${response.status}`;
    try {
      const body = (await response.json()) as Record<string, unknown>;
      if (typeof body.error === "string") code = body.error;
      if (typeof body.message === "string") message = body.message;
      if (typeof body.detail === "string") message = body.detail;
      if (typeof body.title === "string" && typeof body.detail !== "string" && typeof body.message !== "string") {
        message = body.title;
      }
    } catch {
      // Keep the status-based fallback. Do not include response bodies that may hold plant data.
    }
    return new PartnerApiError(response.status, code, message);
  }
}

function parseFeedbackReceipt(raw: unknown): AgentFeedbackReceipt {
  const body = asRecord(raw);
  const status = body.status;
  if (status !== "received") {
    throw new PartnerApiError(502, "invalid_partner_payload", "Partner API returned an unexpected feedback status");
  }
  return {
    id: requiredString(body, "id"),
    status: "received",
  };
}

function parseConnectSession(raw: unknown): ConnectSession {
  const body = asRecord(raw);
  return {
    id: requiredString(body, "id"),
    manufacturerId: requiredString(body, "manufacturer_id", "manufacturerId"),
    status: parseConnectStatus(body.status),
    connectUrl: requiredString(body, "connect_url", "connectUrl"),
    connectionId: stringOrNull(body.connection_id) ?? stringOrNull(body.connectionId),
    expiresAt: requiredString(body, "expires_at", "expiresAt"),
    access: "read_only",
  };
}

function parseCheck(raw: unknown): CheckRecord {
  const body = asRecord(raw);
  const weatherRaw = body.weather;
  const euroRaw = body.euro;
  return {
    id: requiredString(body, "id"),
    status: parseCheckStatus(body.status),
    packageId: parsePackage(body.package ?? body.package_id ?? body.packageId),
    connectionId: requiredString(body, "connection_id", "connectionId"),
    trafficLight: parseTraffic(body.traffic_light ?? body.trafficLight ?? body.ampel),
    findings: parseFindings(body.findings ?? body.befunde),
    period: parsePeriod(body.period ?? body.zeitraum),
    phases: parsePhases(body.phases ?? body.kwh_by_phase),
    weather:
      weatherRaw && typeof weatherRaw === "object"
        ? {
            summary: String((weatherRaw as Record<string, unknown>).summary ?? ""),
            separatedFromTechnicalLoss: true,
          }
        : null,
    euro: parseEuro(euroRaw),
    pruefId: stringOrNull(body.pruef_id) ?? stringOrNull(body.pruefId),
    reportAvailable: Boolean(body.report_available ?? body.reportAvailable ?? body.report_url ?? body.reportUrl),
    reportUrl: stringOrNull(body.report_url) ?? stringOrNull(body.reportUrl),
  };
}

function parseFindings(raw: unknown): CheckRecord["findings"] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, index) => {
    const row = asRecord(item);
    return {
      id: stringOrNull(row.id) ?? `finding-${index + 1}`,
      severity: parseSeverity(row.severity),
      title: String(row.title ?? row.titel ?? ""),
      detail: String(row.detail ?? row.text ?? ""),
    };
  });
}

function parsePhases(raw: unknown): CheckRecord["phases"] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const row = asRecord(item);
    return {
      phase: String(row.phase ?? row.name ?? ""),
      kwh: Number(row.kwh ?? 0),
      formula: String(row.formula ?? row.formel ?? ""),
    };
  });
}

function parsePeriod(raw: unknown): CheckRecord["period"] {
  if (raw === null || raw === undefined || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const from = stringOrNull(row.from) ?? stringOrNull(row.start);
  const to = stringOrNull(row.to) ?? stringOrNull(row.end);
  if (!from || !to) return null;
  return { from, to };
}

function parseEuro(raw: unknown): CheckRecord["euro"] {
  if (raw === null || raw === undefined || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const amount = Number(row.amount_eur ?? row.amountEur ?? row.amount);
  const tariff = Number(row.tariff_eur_per_kwh ?? row.tariffEurPerKwh);
  if (!Number.isFinite(amount) || !Number.isFinite(tariff)) return null;
  return { amountEur: amount, tariffEurPerKwh: tariff };
}

function parseConnectStatus(raw: unknown): ConnectSession["status"] {
  if (raw === "authorized" || raw === "expired" || raw === "failed" || raw === "pending") return raw;
  return "pending";
}

function parseCheckStatus(raw: unknown): CheckRecord["status"] {
  if (raw === "queued" || raw === "running" || raw === "completed" || raw === "failed") return raw;
  return "queued";
}

function parsePackage(raw: unknown): CheckRecord["packageId"] {
  if (raw === "neu_check" || raw === "schnell_check" || raw === "intensiv_check") return raw;
  throw new PartnerApiError(502, "invalid_partner_payload", "Partner API returned an unknown package");
}

function parseTraffic(raw: unknown): CheckRecord["trafficLight"] {
  if (raw === "green" || raw === "yellow" || raw === "red") return raw;
  if (raw === "gruen" || raw === "grün") return "green";
  if (raw === "gelb") return "yellow";
  if (raw === "rot") return "red";
  return null;
}

function parseSeverity(raw: unknown): CheckRecord["findings"][number]["severity"] {
  if (raw === "green" || raw === "yellow" || raw === "red" || raw === "info") return raw;
  return "info";
}

function asRecord(raw: unknown): Record<string, unknown> {
  if (raw === null || typeof raw !== "object") {
    throw new PartnerApiError(502, "invalid_partner_payload", "Partner API returned a non-object payload");
  }
  return raw as Record<string, unknown>;
}

function requiredString(body: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = body[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  throw new PartnerApiError(502, "invalid_partner_payload", `Partner API payload missing ${keys[0]}`);
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function statusCode(status: number): string {
  if (status === 401) return "partner_unauthorized";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 429) return "rate_limited";
  if (status === 501) return "not_implemented";
  if (status >= 500) return "partner_unavailable";
  return "partner_error";
}
