import { createServer, type Server } from "node:http";
import { createApp, type CreatedApp } from "../src/app.js";
import { loadConfig, type McpConfig } from "../src/config.js";
import { createLogger } from "../src/log.js";
import { MockPartnerApi } from "../src/mock-partner.js";
import { RateLimiter } from "../src/rate-limit.js";

export const TEST_TOKEN = "test-bearer-token-value";

export interface TestServer {
  baseUrl: string;
  partner: MockPartnerApi;
  config: McpConfig;
  close: () => Promise<void>;
}

export async function startTestServer(
  overrides: Partial<McpConfig> = {},
  partner = new MockPartnerApi(),
): Promise<TestServer> {
  const config: McpConfig = {
    ...loadConfig({
      PORT: "0",
      MCP_PUBLIC_URL: "http://127.0.0.1",
      MCP_ALLOWED_HOSTS: "127.0.0.1,localhost",
      MCP_BEARER_TOKENS: TEST_TOKEN,
      MCP_BILLING_MODE: "consumer",
      MCP_PAYMENT_PROVIDER: "none",
    }),
    ...overrides,
    bearerTokens: overrides.bearerTokens ?? [TEST_TOKEN],
    allowedHosts: overrides.allowedHosts ?? ["127.0.0.1", "localhost"],
  };

  const created: CreatedApp = createApp({
    config,
    partner,
    logger: createLogger(() => undefined),
    rateLimiter: new RateLimiter(config.rateLimitWindowMs, config.rateLimitMax),
  });

  const server: Server = createServer(created.app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("test server failed to bind");
  }
  const baseUrl = `http://127.0.0.1:${address.port}`;
  config.publicUrl = baseUrl;

  return {
    baseUrl,
    partner,
    config,
    close: async () => {
      await created.close();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

export async function mcpRpc(
  baseUrl: string,
  body: Record<string, unknown>,
  token: string | null = TEST_TOKEN,
): Promise<{ status: number; json: unknown; headers: Headers; text: string }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json, text/event-stream",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await response.text();
  return {
    status: response.status,
    json: parseMcpBody(text),
    headers: response.headers,
    text,
  };
}

export async function callTool(
  baseUrl: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<Record<string, unknown>> {
  const rpc = await mcpRpc(baseUrl, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name, arguments: args },
  });
  const payload = rpc.json as {
    result?: { structuredContent?: Record<string, unknown>; content?: Array<{ text?: string }>; isError?: boolean };
    error?: unknown;
  };
  if (payload.result?.structuredContent) {
    return { ...payload.result.structuredContent, isError: payload.result.isError === true };
  }
  const text = payload.result?.content?.[0]?.text;
  if (text) {
    return { ...(JSON.parse(text) as Record<string, unknown>), isError: payload.result?.isError === true };
  }
  throw new Error(`tool ${name} returned no payload: ${rpc.text}`);
}

function parseMcpBody(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed);
  }
  const dataLine = trimmed
    .split("\n")
    .map((line) => line.trim())
    .find((line) => line.startsWith("data:"));
  if (!dataLine) {
    throw new Error(`unparseable MCP body: ${text}`);
  }
  return JSON.parse(dataLine.slice(5).trim());
}
