import { afterEach, describe, expect, it } from "vitest";
import { callTool, startTestServer, type TestServer } from "./helpers.js";

describe("eravyo_run_check payment", () => {
  let server: TestServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it("returns payment_required and checkout_url null when no payment provider is configured", async () => {
    server = await startTestServer({ billingMode: "consumer", paymentProvider: "none" });
    const result = await callTool(server.baseUrl, "eravyo_run_check", {
      connection_id: "conn_demo_1",
      package: "schnell_check",
    });
    expect(result.status).toBe("payment_required");
    expect(result.checkout_url).toBeNull();
    expect(result.price_eur).toBe(7.99);
    expect(server.partner.createCheckCalls).toBe(0);
  });

  it("runs the check directly for partner keys in invoice mode", async () => {
    server = await startTestServer({ billingMode: "invoice" });
    const session = await callTool(server.baseUrl, "eravyo_connect_plant", { manufacturer_id: "sungrow" });
    server.partner.authorize(String(session.session_id));
    const result = await callTool(server.baseUrl, "eravyo_run_check", {
      connection_id: "conn_demo_1",
      package: "intensiv_check",
      idempotency_key: "invoice-run-1",
    });
    expect(result.status).toBe("completed");
    expect(result.check_id).toBe("chk_demo_1");
    expect(result.billing_mode).toBe("invoice");
    expect(server.partner.createCheckCalls).toBe(1);
  });
});
