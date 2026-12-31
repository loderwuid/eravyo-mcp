import { afterEach, describe, expect, it } from "vitest";
import { TOOL_NAMES } from "../src/tools.js";
import { mcpRpc, startTestServer, type TestServer } from "./helpers.js";

describe("MCP tool schemas", () => {
  let server: TestServer | undefined;

  afterEach(async () => {
    await server?.close();
    server = undefined;
  });

  it("lists the eight Eravyo tools with descriptions and input schemas", async () => {
    server = await startTestServer();
    const rpc = await mcpRpc(server.baseUrl, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    expect(rpc.status).toBe(200);
    const tools = (rpc.json as { result: { tools: Array<{ name: string; description?: string; inputSchema?: unknown }> } })
      .result.tools;
    expect(tools.map((tool) => tool.name).sort()).toEqual([...TOOL_NAMES].sort());
    for (const tool of tools) {
      expect(tool.description).toMatch(/EN:/);
      expect(tool.description).toMatch(/DE:/);
    }
    const runCheck = tools.find((tool) => tool.name === "eravyo_run_check");
    expect(runCheck?.inputSchema).toMatchObject({
      type: "object",
      required: expect.arrayContaining(["connection_id", "package"]),
    });
    const report = tools.find((tool) => tool.name === "eravyo_report_issue");
    expect(report?.description).toMatch(/names, addresses, logins, serial numbers/i);
    expect(report?.description).toMatch(/Namen, Adressen, Logins, Seriennummern/);
    expect(report?.inputSchema).toMatchObject({
      type: "object",
      required: expect.arrayContaining(["category", "summary", "details"]),
    });
  });

  it("returns manufacturers, packages in point order 1-9, and config prices", async () => {
    server = await startTestServer({
      prices: { neuEur: 7.99, schnellEur: 7.99, intensivEur: 24.99, upgradeEur: 16.99 },
    });
    const manufacturers = await mcpRpc(server.baseUrl, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "eravyo_list_manufacturers", arguments: {} },
    });
    const manufacturerPayload = structured(manufacturers.json);
    expect(manufacturerPayload.manufacturers).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "sungrow", access: "read_only" })]),
    );

    const packages = structured(
      (
        await mcpRpc(server.baseUrl, {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "eravyo_packages", arguments: {} },
        })
      ).json,
    );
    const listed = packages.packages as Array<{ id: string; priceEur: number; includedPoints: number[] }>;
    expect(listed.map((item) => item.id)).toEqual(["neu_check", "schnell_check", "intensiv_check"]);
    expect(listed[0]?.includedPoints).toEqual([1, 2, 3]);
    expect(listed[1]?.includedPoints).toEqual([1, 2, 3, 4, 5, 6]);
    expect(listed[2]?.includedPoints).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(listed[2]?.priceEur).toBe(24.99);
    expect(packages.subscription).toBe(false);
  });
});

function structured(json: unknown): Record<string, unknown> {
  const result = (json as { result?: { structuredContent?: Record<string, unknown>; content?: Array<{ text?: string }> } })
    .result;
  if (result?.structuredContent) return result.structuredContent;
  const text = result?.content?.[0]?.text;
  if (!text) throw new Error("missing tool payload");
  return JSON.parse(text) as Record<string, unknown>;
}
