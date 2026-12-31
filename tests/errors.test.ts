import { afterEach, describe, expect, it } from "vitest";
import { PartnerApiError } from "../src/types.js";
import { MockPartnerApi } from "../src/mock-partner.js";
import { callTool, mcpRpc, startTestServer, TEST_TOKEN, type TestServer } from "./helpers.js";

describe("MCP errors, auth, and result honesty", () => {
  let server: TestServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it("rejects /mcp without a bearer token and advertises resource metadata", async () => {
    server = await startTestServer();
    const rpc = await mcpRpc(
      server.baseUrl,
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      null,
    );
    expect(rpc.status).toBe(401);
    expect(rpc.headers.get("www-authenticate") ?? "").toMatch(/Bearer/i);
    expect(rpc.headers.get("www-authenticate") ?? "").toMatch(/resource_metadata=/);
  });

  it("serves healthz and OAuth protected-resource metadata", async () => {
    server = await startTestServer();
    const health = await fetch(`${server.baseUrl}/healthz`);
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok", service: "eravyo-mcp" });

    const metadata = await fetch(`${server.baseUrl}/.well-known/oauth-protected-resource/mcp`);
    expect(metadata.status).toBe(200);
    const body = (await metadata.json()) as { resource?: string; authorization_servers?: string[] };
    expect(body.resource).toContain("/mcp");
    expect(body.authorization_servers?.length).toBeGreaterThan(0);
  });

  it("maps partner 404 to a tool error without leaking internals", async () => {
    server = await startTestServer({ billingMode: "invoice" });
    const result = await callTool(server.baseUrl, "eravyo_get_result", { check_id: "missing" });
    expect(result.isError).toBe(true);
    expect(result.error).toBe("not_found");
    expect(String(result.message_en)).not.toMatch(/backend|stack|ERAVYO_PARTNER/i);
  });

  it("maps partner 503 to partner_unavailable", async () => {
    const partner = new MockPartnerApi({
      failWith: new PartnerApiError(503, "partner_unavailable", "upstream down"),
    });
    server = await startTestServer({ billingMode: "invoice" }, partner);
    const result = await callTool(server.baseUrl, "eravyo_connect_plant", { manufacturer_id: "sma" });
    expect(result.isError).toBe(true);
    expect(result.error).toBe("partner_unavailable");
  });

  it("returns kWh formulas, separates weather, and omits euro without a tariff", async () => {
    server = await startTestServer({ billingMode: "invoice" });
    const run = await callTool(server.baseUrl, "eravyo_run_check", {
      connection_id: "conn_demo_1",
      package: "schnell_check",
      idempotency_key: "result-shape-1",
      tariff_eur_per_kwh: 0.32,
    });
    const withoutTariff = await callTool(server.baseUrl, "eravyo_get_result", {
      check_id: run.check_id,
    });
    expect(withoutTariff.traffic_light).toBe("yellow");
    expect(withoutTariff.euro).toBeNull();
    expect(withoutTariff.weather).toMatchObject({ separated_from_technical_loss: true });
    expect(withoutTariff.kwh_by_phase).toEqual([
      expect.objectContaining({ formula: expect.stringContaining("kWh") }),
    ]);

    const withTariff = await callTool(server.baseUrl, "eravyo_get_result", {
      check_id: run.check_id,
      tariff_eur_per_kwh: 0.32,
    });
    expect(withTariff.euro).toMatchObject({ tariff_eur_per_kwh: 0.32 });
  });

  it("returns a signed report link with Pruef-ID", async () => {
    server = await startTestServer({ billingMode: "invoice" });
    const run = await callTool(server.baseUrl, "eravyo_run_check", {
      connection_id: "conn_demo_1",
      package: "intensiv_check",
      idempotency_key: "report-link-1",
    });
    const link = await callTool(server.baseUrl, "eravyo_get_report_link", { check_id: run.check_id });
    expect(link.signed).toBe(true);
    expect(String(link.pruef_id)).toMatch(/^PV-/);
    expect(String(link.report_url)).toContain(`/reports/${String(run.check_id)}.pdf`);

    const pdf = await fetch(String(link.report_url), {
      headers: { Authorization: `Bearer ${TEST_TOKEN}` },
    });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get("content-type")).toContain("pdf");
  });

  it("connect_plant returns a connect_url and never asks for a password", async () => {
    server = await startTestServer();
    const result = await callTool(server.baseUrl, "eravyo_connect_plant", { manufacturer_id: "sungrow" });
    expect(String(result.connect_url)).toMatch(/^https:\/\//);
    expect(String(result.instruction_en)).toMatch(/Do not type the manufacturer password/);
    expect(result).not.toHaveProperty("password");
    const status = await callTool(server.baseUrl, "eravyo_connection_status", {
      session_id: result.session_id,
    });
    expect(status.status).toBe("pending");
  });
});
