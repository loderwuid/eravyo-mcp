#!/usr/bin/env node
import { createServer } from "node:http";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { createLogger } from "./log.js";

const config = loadConfig();
const logger = createLogger();

if (config.bearerTokens.length === 0) {
  logger.warn("auth_unconfigured", { hint: "Set MCP_BEARER_TOKENS before exposing /mcp" });
}

const created = createApp({ config, logger });
const server = createServer(created.app);

server.listen(config.port, "0.0.0.0", () => {
  logger.info("listening", { port: config.port, path: "/mcp" });
});

async function shutdown(signal: string): Promise<void> {
  logger.info("shutdown", { signal });
  server.close();
  await created.close();
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});
process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});
