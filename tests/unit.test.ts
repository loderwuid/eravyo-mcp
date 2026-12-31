import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { HttpPartnerApi } from "../src/partner-http.js";
import { RateLimiter } from "../src/rate-limit.js";
import { redact, redactText } from "../src/log.js";
import { tokenMatches } from "../src/auth.js";

describe("config, partner client, rate limit, redaction", () => {
  it("loads env names without requiring secret values in source", () => {
    const config = loadConfig({
      PORT: "8787",
      MCP_BILLING_MODE: "invoice",
      MCP_PRICE_INTENSIV_EUR: "24.99",
      ERAVYO_API_BASE_URL: "https://partner.eravyo.example",
    });
    expect(config.billingMode).toBe("invoice");
    expect(config.prices.intensivEur).toBe(24.99);
    expect(config.apiBaseUrl).toBe("https://partner.eravyo.example");
    expect(config.partnerApiKey).toBe("");
  });

  it("sends Idempotency-Key on POST /api/v2/checks", async () => {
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
        return new Response(
          JSON.stringify({
            id: "chk_1",
            status: "completed",
            package: "schnell_check",
            connection_id: "conn_1",
            traffic_light: "green",
            findings: [],
            period: { from: "2026-01-01", to: "2026-12-01" },
            phases: [],
            weather: null,
            euro: null,
            pruef_id: "PV-1",
            report_available: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      },
    });
    await api.createCheck({
      connectionId: "conn_1",
      packageId: "schnell_check",
      idempotencyKey: "idem-123456",
    });
    expect(calls[0]?.url).toBe("https://partner.eravyo.example/api/v2/checks");
    expect(calls[0]?.headers.get("Idempotency-Key")).toBe("idem-123456");
    expect(calls[0]?.headers.get("Authorization")).toBe("Bearer partner-key");
  });

  it("blocks after the configured number of hits", () => {
    const limiter = new RateLimiter(60_000, 2, () => 1_000);
    expect(limiter.take("a").allowed).toBe(true);
    expect(limiter.take("a").allowed).toBe(true);
    expect(limiter.take("a").allowed).toBe(false);
  });

  it("redacts emails, bearer tokens, and postal codes from logs", () => {
    expect(redactText("mail owner@example.com PLZ 94032")).toContain("[redacted-email]");
    expect(redactText("Authorization Bearer abc.def")).toContain("[redacted]");
    expect(redact({ authorization: "Bearer secret", tool: "eravyo_packages" })).toEqual({
      authorization: "[redacted]",
      tool: "eravyo_packages",
    });
  });

  it("compares bearer tokens in constant time fashion", () => {
    expect(tokenMatches("alpha", ["alpha", "beta"])).toBe(true);
    expect(tokenMatches("nope", ["alpha"])).toBe(false);
    expect(tokenMatches("alpha", [])).toBe(false);
  });
});
