import { FEEDBACK_CATEGORIES, type AgentFeedbackInput, type FeedbackCategory } from "./types.js";

export const SUMMARY_MAX = 200;
export const DETAILS_MAX = 4000;
export const SUGGESTED_FIX_MAX = 4000;
export const TOOL_NAME_MAX = 80;
export const CLIENT_MAX = 80;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE = /(?:\+|00)\d[\d\s()./-]{6,}\d|\b0\d{2,4}[\s/-]?\d{3,}[\d\s./-]{2,}\d\b/g;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface RawFeedbackInput {
  category: string;
  summary: string;
  details: string;
  suggested_fix?: string;
  check_id?: string;
  tool_name?: string;
  client?: string;
  idempotency_key?: string;
}

export function isFeedbackCategory(value: string): value is FeedbackCategory {
  return (FEEDBACK_CATEGORIES as readonly string[]).includes(value);
}

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export function sanitizeFeedbackText(value: string, max: number): string {
  return maskContacts(value).trim().slice(0, max);
}

export function maskContacts(value: string): string {
  return value.replace(EMAIL, "[redacted-email]").replace(PHONE, "[redacted-phone]");
}

export function prepareFeedback(
  raw: RawFeedbackInput,
  idempotencyKey: string,
): { ok: true; value: AgentFeedbackInput } | { ok: false; error: string; message_en: string; message_de: string } {
  if (!isFeedbackCategory(raw.category)) {
    return {
      ok: false,
      error: "invalid_category",
      message_en: "category must be one of the documented enum values.",
      message_de: "category muss einer der dokumentierten Enum-Werte sein.",
    };
  }

  const summary = sanitizeFeedbackText(raw.summary ?? "", SUMMARY_MAX);
  const details = sanitizeFeedbackText(raw.details ?? "", DETAILS_MAX);
  if (summary.length === 0 || details.length === 0) {
    return {
      ok: false,
      error: "invalid_feedback",
      message_en: "summary and details are required after sanitizing.",
      message_de: "summary und details sind nach der Bereinigung erforderlich.",
    };
  }

  const suggestedFix =
    raw.suggested_fix === undefined ? undefined : sanitizeFeedbackText(raw.suggested_fix, SUGGESTED_FIX_MAX);
  const toolName = raw.tool_name === undefined ? undefined : sanitizeFeedbackText(raw.tool_name, TOOL_NAME_MAX);
  const client = raw.client === undefined ? undefined : sanitizeFeedbackText(raw.client, CLIENT_MAX);

  let checkId: string | undefined;
  if (raw.check_id !== undefined && raw.check_id.trim() !== "") {
    const candidate = raw.check_id.trim();
    if (!isUuid(candidate)) {
      return {
        ok: false,
        error: "invalid_check_id",
        message_en: "check_id must be a UUID when provided.",
        message_de: "check_id muss eine UUID sein, falls angegeben.",
      };
    }
    checkId = candidate.toLowerCase();
  }

  return {
    ok: true,
    value: {
      category: raw.category,
      summary,
      details,
      suggestedFix: suggestedFix && suggestedFix.length > 0 ? suggestedFix : undefined,
      checkId,
      toolName: toolName && toolName.length > 0 ? toolName : undefined,
      client: client && client.length > 0 ? client : undefined,
      idempotencyKey,
    },
  };
}
