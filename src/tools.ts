import { randomUUID } from "node:crypto";
import * as z from "zod/v4";
import { isManufacturerId, isPackageId, listPackages, MANUFACTURERS, priceForPackage } from "./catalog.js";
import { paymentProviderReady, type McpConfig } from "./config.js";
import { prepareFeedback, type RawFeedbackInput } from "./feedback.js";
import {
  FEEDBACK_CATEGORIES,
  PACKAGE_IDS,
  PartnerApiError,
  type CheckRecord,
  type PartnerApi,
} from "./types.js";

export const TOOL_NAMES = [
  "eravyo_list_manufacturers",
  "eravyo_connect_plant",
  "eravyo_connection_status",
  "eravyo_packages",
  "eravyo_run_check",
  "eravyo_get_result",
  "eravyo_get_report_link",
  "eravyo_report_issue",
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

export interface ToolRuntime {
  config: McpConfig;
  partner: PartnerApi;
}

export const connectPlantSchema = z.object({
  manufacturer_id: z.string().min(1).describe("Manufacturer id from eravyo_list_manufacturers"),
});

export const connectionStatusSchema = z.object({
  session_id: z.string().min(1).describe("Connect session id returned by eravyo_connect_plant"),
});

export const runCheckSchema = z.object({
  connection_id: z.string().min(1).describe("Authorized read-only connection id"),
  package: z.enum(PACKAGE_IDS).describe("neu_check, schnell_check, or intensiv_check"),
  idempotency_key: z.string().min(8).max(128).optional().describe("Reuse to avoid a second billed run"),
  tariff_eur_per_kwh: z.number().positive().optional().describe("Required before any euro amount is returned"),
});

export const checkIdSchema = z.object({
  check_id: z.string().min(1).describe("Check id returned by eravyo_run_check"),
  tariff_eur_per_kwh: z.number().positive().optional().describe("Euro amounts appear only when a tariff is supplied"),
});

export const reportIssueSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES).describe("wrong_result, connection_problem, tool_error, docs_unclear, feature_request, or other"),
  summary: z.string().min(1).describe("Short summary, truncated to 200 characters"),
  details: z.string().min(1).describe("What happened, truncated to 4000 characters"),
  suggested_fix: z.string().optional().describe("Optional suggested fix, truncated to 4000 characters"),
  check_id: z.string().uuid().optional().describe("Optional check UUID. Do not send plant identifiers."),
  tool_name: z.string().optional().describe("Optional Eravyo tool name related to the issue"),
  client: z.string().optional().describe("Optional client label, e.g. claude-desktop"),
  idempotency_key: z.string().min(8).max(128).optional().describe("Reuse to avoid a duplicate report"),
});

export function toolText(payload: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload as Record<string, unknown>,
    isError,
  };
}

export async function listManufacturers() {
  return toolText({
    manufacturers: MANUFACTURERS,
    access: "read_only",
    note_en: "The plant owner authorizes read-only access at the manufacturer. Never paste passwords into chat.",
    note_de: "Der Anlagenbesitzer autorisiert den nur lesenden Zugriff beim Hersteller. Niemals Passwoerter in den Chat schreiben.",
  });
}

export async function connectPlant(runtime: ToolRuntime, manufacturerId: string) {
  if (!isManufacturerId(manufacturerId)) {
    return toolText(
      {
        error: "unknown_manufacturer",
        message_en: "Unknown manufacturer_id. Call eravyo_list_manufacturers first.",
        message_de: "Unbekannte manufacturer_id. Zuerst eravyo_list_manufacturers aufrufen.",
      },
      true,
    );
  }
  try {
    const session = await runtime.partner.createConnectSession({ manufacturerId });
    return toolText({
      session_id: session.id,
      manufacturer_id: session.manufacturerId,
      status: session.status,
      connect_url: session.connectUrl,
      expires_at: session.expiresAt,
      access: "read_only",
      instruction_en:
        "Open connect_url and authorize read-only access at the manufacturer. Do not type the manufacturer password into this chat.",
      instruction_de:
        "connect_url oeffnen und den nur lesenden Zugriff beim Hersteller selbst autorisieren. Das Hersteller-Passwort nicht in diesen Chat schreiben.",
    });
  } catch (error) {
    return partnerFailure(error);
  }
}

export async function connectionStatus(runtime: ToolRuntime, sessionId: string) {
  try {
    const session = await runtime.partner.getConnectSession(sessionId);
    return toolText({
      session_id: session.id,
      manufacturer_id: session.manufacturerId,
      status: session.status,
      connection_id: session.connectionId,
      expires_at: session.expiresAt,
      access: "read_only",
    });
  } catch (error) {
    return partnerFailure(error);
  }
}

export async function listCheckPackages(runtime: ToolRuntime) {
  return toolText({
    billing: "pay_per_run",
    subscription: false,
    packages: listPackages(runtime.config.prices),
    upgrade: {
      from: ["neu_check", "schnell_check"],
      to: "intensiv_check",
      price_eur: runtime.config.prices.upgradeEur,
      window_days: 14,
    },
    note_en: "One call per check. No subscription. Prices come from server config.",
    note_de: "Ein Aufruf pro Check. Kein Abo. Preise kommen aus der Server-Konfiguration.",
  });
}

export async function runCheck(
  runtime: ToolRuntime,
  input: {
    connection_id: string;
    package: string;
    idempotency_key?: string;
    tariff_eur_per_kwh?: number;
  },
) {
  if (!isPackageId(input.package)) {
    return toolText(
      {
        error: "unknown_package",
        message_en: "package must be neu_check, schnell_check, or intensiv_check.",
        message_de: "package muss neu_check, schnell_check oder intensiv_check sein.",
      },
      true,
    );
  }

  const invoiceMode = runtime.config.billingMode === "invoice";
  if (!invoiceMode) {
    return toolText({
      status: "payment_required",
      checkout_url: null,
      package: input.package,
      price_eur: priceForPackage(input.package, runtime.config.prices),
      currency: "EUR",
      payment_provider: paymentProviderReady(runtime.config) ? runtime.config.paymentProvider : "none",
      message_en:
        "A payment provider is not connected. checkout_url is null. Partner keys in invoice mode can run the check directly.",
      message_de:
        "Kein Zahlungsanbieter angebunden. checkout_url ist null. Partner-Schluessel im Rechnungsmodus starten den Check direkt.",
    });
  }

  const idempotencyKey = input.idempotency_key?.trim() || randomUUID();
  try {
    const check = await runtime.partner.createCheck({
      connectionId: input.connection_id,
      packageId: input.package,
      idempotencyKey,
      tariffEurPerKwh: input.tariff_eur_per_kwh,
    });
    return toolText({
      status: check.status,
      check_id: check.id,
      package: check.packageId,
      idempotency_key: idempotencyKey,
      pruef_id: check.pruefId,
      billing_mode: "invoice",
    });
  } catch (error) {
    return partnerFailure(error);
  }
}

export async function getResult(
  runtime: ToolRuntime,
  checkId: string,
  tariffEurPerKwh?: number,
) {
  try {
    const check = await runtime.partner.getCheck(checkId);
    return toolText(publicResult(check, tariffEurPerKwh));
  } catch (error) {
    return partnerFailure(error);
  }
}

export async function getReportLink(runtime: ToolRuntime, checkId: string) {
  try {
    const check = await runtime.partner.getCheck(checkId);
    if (!check.reportAvailable && check.status !== "completed") {
      return toolText(
        {
          error: "report_not_ready",
          check_id: check.id,
          status: check.status,
          message_en: "The signed report is not ready yet.",
          message_de: "Der signierte Bericht ist noch nicht fertig.",
        },
        true,
      );
    }
    const report = await runtime.partner.getReportPdf(checkId);
    const reportUrl =
      report.url ??
      check.reportUrl ??
      `${runtime.config.publicUrl}/reports/${encodeURIComponent(check.id)}.pdf`;
    return toolText({
      check_id: check.id,
      pruef_id: report.pruefId ?? check.pruefId,
      report_url: reportUrl,
      signed: true,
      message_en: "Open the signed PDF. The check ID (Pruef-ID) identifies this report.",
      message_de: "Signiertes PDF oeffnen. Die Pruef-ID kennzeichnet genau diesen Bericht.",
    });
  } catch (error) {
    return partnerFailure(error);
  }
}

export async function reportIssue(runtime: ToolRuntime, raw: RawFeedbackInput) {
  const idempotencyKey = raw.idempotency_key?.trim() || randomUUID();
  const prepared = prepareFeedback(raw, idempotencyKey);
  if (!prepared.ok) {
    return toolText(
      {
        error: prepared.error,
        message_en: prepared.message_en,
        message_de: prepared.message_de,
      },
      true,
    );
  }

  try {
    const receipt = await runtime.partner.submitAgentFeedback(prepared.value);
    return toolText({
      id: receipt.id,
      status: receipt.status,
      idempotency_key: idempotencyKey,
      message_en: "Report received. Do not include names, addresses, logins, or serial numbers.",
      message_de: "Meldung empfangen. Keine Namen, Adressen, Logins oder Seriennummern mitschicken.",
    });
  } catch (error) {
    if (error instanceof PartnerApiError && (error.status === 404 || error.status === 501)) {
      return toolText(
        {
          error: "feedback_unavailable",
          status: error.status,
          message_en: "Reports cannot be accepted right now.",
          message_de: "Meldung derzeit nicht annehmbar.",
        },
        true,
      );
    }
    return partnerFailure(error);
  }
}

export function publicResult(check: CheckRecord, tariffEurPerKwh?: number) {
  const euro =
    tariffEurPerKwh !== undefined && check.packageId !== "neu_check" && check.euro
      ? { amount_eur: check.euro.amountEur, tariff_eur_per_kwh: check.euro.tariffEurPerKwh }
      : null;
  return {
    check_id: check.id,
    status: check.status,
    package: check.packageId,
    traffic_light: check.trafficLight,
    findings: check.findings,
    period: check.period,
    kwh_by_phase: check.phases.map((phase) => ({
      phase: phase.phase,
      kwh: phase.kwh,
      formula: phase.formula,
    })),
    weather: check.weather
      ? {
          summary: check.weather.summary,
          separated_from_technical_loss: true,
        }
      : null,
    euro,
    pruef_id: check.pruefId,
    limits_en:
      "Read-only findings from the partner API. Weather is listed separately. Euro appears only with a tariff. This server does not recompute kWh.",
    limits_de:
      "Nur lesende Befunde der Partner-API. Wetter steht getrennt. Euro nur mit Tarif. Dieser Server rechnet kWh nicht neu.",
  };
}

function partnerFailure(error: unknown) {
  if (error instanceof PartnerApiError) {
    return toolText(
      {
        error: error.code,
        status: error.status,
        message_en: safePartnerMessage(error),
        message_de: safePartnerMessageDe(error),
      },
      true,
    );
  }
  return toolText(
    {
      error: "partner_unreachable",
      message_en: "The partner API could not be reached.",
      message_de: "Die Partner-API war nicht erreichbar.",
    },
    true,
  );
}

function safePartnerMessage(error: PartnerApiError): string {
  if (error.status === 404) return "The requested session, check, or report was not found.";
  if (error.status === 401) return "The partner API rejected the configured credentials.";
  if (error.status === 429) return "The partner API rate limit was reached. Retry later.";
  if (error.status >= 500) return "The partner API is temporarily unavailable.";
  return "The partner API rejected the request.";
}

function safePartnerMessageDe(error: PartnerApiError): string {
  if (error.status === 404) return "Sitzung, Check oder Bericht wurde nicht gefunden.";
  if (error.status === 401) return "Die Partner-API hat die konfigurierten Zugangsdaten abgelehnt.";
  if (error.status === 429) return "Das Rate-Limit der Partner-API ist erreicht. Spaeter erneut versuchen.";
  if (error.status >= 500) return "Die Partner-API ist voruebergehend nicht verfuegbar.";
  return "Die Partner-API hat die Anfrage abgelehnt.";
}
