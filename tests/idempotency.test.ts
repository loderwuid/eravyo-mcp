import { afterEach, describe, expect, it } from "vitest";
import { callTool, startTestServer, type TestServer } from "./helpers.js";

describe("eravyo_run_check idempotency", () => {
  let server: TestServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it("returns the same check when the same Idempotency-Key is reused", async () => {
    server = await startTestServer({ billingMode: "invoice" });
    const first = await callTool(server.baseUrl, "eravyo_run_check", {
      connection_id: "conn_demo_1",
      package: "schnell_check",
      idempotency_key: "same-key-001",
    });
    const second = await callTool(server.baseUrl, "eravyo_run_check", {
      connection_id: "conn_demo_1",
      package: "schnell_check",
      idempotency_key: "same-key-001",
    });
    expect(first.check_id).toBe(second.check_id);
    expect(server.partner.checks.size).toBe(1);
    expect(server.partner.createCheckCalls).toBe(2);
  });

  it("creates a new check for a different Idempotency-Key", async () => {
    server = await startTestServer({ billingMode: "invoice" });
    const first = await callTool(server.baseUrl, "eravyo_run_check", {
      connection_id: "conn_demo_1",
      package: "neu_check",
      idempotency_key: "key-aaa-111",
    });
    const second = await callTool(server.baseUrl, "eravyo_run_check", {
      connection_id: "conn_demo_1",
      package: "neu_check",
      idempotency_key: "key-bbb-222",
    });
    expect(first.check_id).not.toBe(second.check_id);
    expect(server.partner.checks.size).toBe(2);
  });
});
