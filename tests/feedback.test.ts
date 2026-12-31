import { afterEach, describe, expect, it } from "vitest";
import { prepareFeedback, sanitizeFeedbackText } from "../src/feedback.js";
import { HttpPartnerApi } from "../src/partner-http.js";
import { MockPartnerApi } from "../src/mock-partner.js";
import { callTool, mcpRpc, startTestServer, type TestServer } from "./helpers.js";

const CHECK_UUID = "550e8400-e29b-41d4-a716-446655440000";

describe("eravyo_report_issue", () => {
  let server: TestServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it("accepts a sanitized report and returns id plus received", async () => {
    server = await startTestServer();
    const result = await callTool(server.baseUrl, "eravyo_report_issue", {
      category: "wrong_result",
      summary: "Ampel ohne Befund",
      details: "Kontakt owner@example.com und +49 170 1234567 bitte ignorieren.",
      suggested_fix: "Befundtext immer liefern.",
      check_id: CHECK_UUID,
      tool_name: "eravyo_get_result",
      client: "claude-desktop",
      idempotency_key: "feedback-key-1",
    });
    expect(result.isError).toBe(false);
    expect(result.status).toBe("received");
    expect(result.id).toBe("fb_demo_1");
    expect(server.partner.feedbackPayloads[0]?.details).toContain("[redacted-email]");
    expect(server.partner.feedbackPayloads[0]?.details).toContain("[redacted-phone]");
    expect(server.partner.feedbackPayloads[0]?.details).not.toContain("owner@example.com");
  });

  it("reuses the same receipt for the same idempotency key", async () => {
    server = await startTestServer();
    const first = await callTool(server.baseUrl, "eravyo_report_issue", {
      category: "tool_error",
      summary: "Tool timeout",
      details: "eravyo_run_check timed out",
      idempotency_key: "feedback-same-1",
    });
    const second = await callTool(server.baseUrl, "eravyo_report_issue", {
      category: "tool_error",
      summary: "Tool timeout",
      details: "eravyo_run_check timed out",
      idempotency_key: "feedback-same-1",
    });
    expect(first.id).toBe(second.id);
    expect(server.partner.feedback.size).toBe(1);
    expect(server.partner.submitFeedbackCalls).toBe(2);
  });

  it("returns a friendly message when the backend answers 404", async () => {
    const partner = new MockPartnerApi();
    partner.feedbackUnavailable = 404;
    server = await startTestServer({}, partner);
    const result = await callTool(server.baseUrl, "eravyo_report_issue", {
      category: "docs_unclear",
      summary: "README unklar",
      details: "Der Connect-Schritt ist unklar.",
    });
    expect(result.isError).toBe(true);
    expect(result.error).toBe("feedback_unavailable");
    expect(result.message_de).toBe("Meldung derzeit nicht annehmbar.");
  });

  it("returns a friendly message when the backend answers 501", async () => {
    const partner = new MockPartnerApi();
    partner.feedbackUnavailable = 501;
    server = await startTestServer({}, partner);
    const result = await callTool(server.baseUrl, "eravyo_report_issue", {
      category: "feature_request",
      summary: "Mehr Hersteller",
      details: "Bitte einen weiteren Hersteller aufnehmen.",
    });
    expect(result.error).toBe("feedback_unavailable");
    expect(result.message_de).toBe("Meldung derzeit nicht annehmbar.");
  });

  it("rejects a non-UUID check_id", async () => {
    server = await startTestServer();
    const rpc = await mcpRpc(server.baseUrl, {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: {
        name: "eravyo_report_issue",
        arguments: {
          category: "other",
          summary: "Hinweis",
          details: "Nur ein Hinweis.",
          check_id: "chk_demo_1",
        },
      },
    });
    const payload = rpc.json as { result?: { isError?: boolean; content?: Array<{ text?: string }> } };
    expect(payload.result?.isError).toBe(true);
    expect(payload.result?.content?.[0]?.text ?? "").toMatch(/uuid|check_id|Invalid/i);
  });
});

describe("feedback sanitizing and partner POST", () => {
  it("truncates overlong fields and masks contacts", () => {
    expect(sanitizeFeedbackText("a".repeat(250), 200)).toHaveLength(200);
    const prepared = prepareFeedback(
      {
        category: "connection_problem",
        summary: "x".repeat(240),
        details: `Mail test@example.org Tel 0151 23456789 ${"y".repeat(4100)}`,
        suggested_fix: "z".repeat(4100),
      },
      "idem-1",
    );
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.value.summary).toHaveLength(200);
    expect(prepared.value.details.length).toBeLessThanOrEqual(4000);
    expect(prepared.value.details).toContain("[redacted-email]");
    expect(prepared.value.details).toContain("[redacted-phone]");
    expect(prepared.value.suggestedFix).toHaveLength(4000);
  });

  it("posts /api/v1/agent-feedback with bearer auth and Idempotency-Key", async () => {
    const calls: Array<{ url: string; headers: Headers; body: string | undefined }> = [];
    const api = new HttpPartnerApi({
      baseUrl: "https://partner.eravyo.example",
      apiKey: "partner-key",
      fetchImpl: async (input, init) => {
        calls.push({
          url: String(input),
          headers: new Headers(init?.headers),
          body: typeof init?.body === "string" ? init.body : undefined,
        });
        return new Response(JSON.stringify({ id: "fb_1", status: "received" }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        });
      },
    });
    const receipt = await api.submitAgentFeedback({
      category: "tool_error",
      summary: "Timeout",
      details: "run_check timed out",
      idempotencyKey: "idem-feedback-1",
    });
    expect(receipt).toEqual({ id: "fb_1", status: "received" });
    expect(calls[0]?.url).toBe("https://partner.eravyo.example/api/v1/agent-feedback");
    expect(calls[0]?.headers.get("Authorization")).toBe("Bearer partner-key");
    expect(calls[0]?.headers.get("Idempotency-Key")).toBe("idem-feedback-1");
    expect(calls[0]?.headers.get("Accept")).toContain("application/problem+json");
  });

  it("maps RFC 9457 problem details on partner errors", async () => {
    const api = new HttpPartnerApi({
      baseUrl: "https://partner.eravyo.example",
      apiKey: "partner-key",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            type: "https://eravyo.example/problems/not-implemented",
            title: "Not implemented",
            status: 501,
            detail: "agent feedback is not enabled",
          }),
          { status: 501, headers: { "Content-Type": "application/problem+json" } },
        ),
    });
    await expect(
      api.submitAgentFeedback({
        category: "other",
        summary: "Hinweis",
        details: "Nur ein Hinweis.",
        idempotencyKey: "idem-feedback-2",
      }),
    ).rejects.toMatchObject({ status: 501, code: "not_implemented" });
  });
});
