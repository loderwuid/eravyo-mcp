import type { IncomingMessage } from "node:http";
import {
  createMcpExpressApp,
  getOAuthProtectedResourceMetadataUrl,
  mcpAuthMetadataRouter,
  requireBearerAuth,
} from "@modelcontextprotocol/express";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import type { Express, NextFunction, Request, Response } from "express";
import { createBearerVerifier, oauthMetadata } from "./auth.js";
import type { McpConfig } from "./config.js";
import { createLogger, type Logger } from "./log.js";
import { createEravyoServer } from "./mcp-server.js";
import { HttpPartnerApi } from "./partner-http.js";
import { clientKey, RateLimiter } from "./rate-limit.js";
import type { PartnerApi } from "./types.js";

export interface AppDeps {
  config: McpConfig;
  partner?: PartnerApi;
  logger?: Logger;
  rateLimiter?: RateLimiter;
}

export interface CreatedApp {
  app: Express;
  close: () => Promise<void>;
}

export function createApp(deps: AppDeps): CreatedApp {
  const logger = deps.logger ?? createLogger();
  const partner =
    deps.partner ??
    new HttpPartnerApi({
      baseUrl: deps.config.apiBaseUrl,
      apiKey: deps.config.partnerApiKey,
    });
  const limiter =
    deps.rateLimiter ?? new RateLimiter(deps.config.rateLimitWindowMs, deps.config.rateLimitMax);

  const mcpServerUrl = new URL(`${deps.config.publicUrl}/mcp`);
  const handler = createMcpHandler(() => createEravyoServer({ config: deps.config, partner }));
  const node = toNodeHandler(handler);

  const host = "0.0.0.0";
  const app = createMcpExpressApp({
    host,
    allowedHosts: deps.config.allowedHosts,
  });

  app.use(
    mcpAuthMetadataRouter({
      oauthMetadata: oauthMetadata(deps.config),
      resourceServerUrl: mcpServerUrl,
    }),
  );

  app.get("/healthz", (_req, res) => {
    res.json({ status: "ok", service: "eravyo-mcp" });
  });

  app.use((req, res, next) => {
    const limit = limiter.take(clientKey(req.header("authorization"), clientIp(req)));
    res.setHeader("X-RateLimit-Remaining", String(limit.remaining));
    if (!limit.allowed) {
      logger.warn("rate_limited", { path: req.path });
      res.setHeader("Retry-After", String(limit.retryAfterSec));
      res.status(429).json({ error: "rate_limited" });
      return;
    }
    next();
  });

  const auth = requireBearerAuth({
    verifier: createBearerVerifier(deps.config),
    requiredScopes: ["mcp"],
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpServerUrl),
  });

  app.all("/mcp", auth, (req, res) => {
    logger.info("mcp_request", { method: req.method });
    void node(req, res, req.body);
  });

  app.get("/reports/:checkId.pdf", auth, async (req, res, next) => {
    try {
      const checkId = String(req.params.checkId ?? "");
      const report = await partner.getReportPdf(checkId);
      if (report.url) {
        res.redirect(302, report.url);
        return;
      }
      if (!report.bytes) {
        res.status(404).json({ error: "report_not_found" });
        return;
      }
      res.setHeader("Content-Type", report.contentType || "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="eravyo-check-${checkId}.pdf"`);
      if (report.pruefId) {
        res.setHeader("X-Pruef-Id", report.pruefId);
      }
      res.send(Buffer.from(report.bytes));
    } catch (error) {
      next(error);
    }
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    logger.error("request_failed", { name: error instanceof Error ? error.name : "unknown" });
    if (!res.headersSent) {
      res.status(500).json({ error: "internal_error" });
    }
  });

  return {
    app,
    close: async () => {
      await handler.close();
    },
  };
}

function clientIp(req: IncomingMessage): string | undefined {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0]?.trim();
  }
  return req.socket.remoteAddress;
}
