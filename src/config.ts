import { DEFAULT_PRICES, type PriceConfig } from "./catalog.js";

export type BillingMode = "consumer" | "invoice";

export interface McpConfig {
  port: number;
  publicUrl: string;
  allowedHosts: string[];
  bearerTokens: string[];
  apiBaseUrl: string;
  partnerApiKey: string;
  billingMode: BillingMode;
  paymentProvider: string;
  prices: PriceConfig;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  oauthIssuer: string;
  oauthAuthorizationEndpoint: string;
  oauthTokenEndpoint: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): McpConfig {
  const publicUrl = trimSlash(env.MCP_PUBLIC_URL?.trim() || "http://127.0.0.1:8787");
  const issuer = env.MCP_OAUTH_ISSUER?.trim() || publicUrl;
  return {
    port: parsePositiveInt(env.PORT, 8787),
    publicUrl,
    allowedHosts: parseList(env.MCP_ALLOWED_HOSTS, ["localhost", "127.0.0.1"]),
    bearerTokens: parseList(env.MCP_BEARER_TOKENS, []),
    apiBaseUrl: trimSlash(env.ERAVYO_API_BASE_URL?.trim() || ""),
    partnerApiKey: readEnv(env, "ERAVYO_PARTNER_API_KEY"),
    billingMode: env.MCP_BILLING_MODE === "invoice" ? "invoice" : "consumer",
    paymentProvider: (env.MCP_PAYMENT_PROVIDER?.trim() || "none").toLowerCase(),
    prices: {
      neuEur: parseMoney(env.MCP_PRICE_NEU_EUR, DEFAULT_PRICES.neuEur),
      schnellEur: parseMoney(env.MCP_PRICE_SCHNELL_EUR, DEFAULT_PRICES.schnellEur),
      intensivEur: parseMoney(env.MCP_PRICE_INTENSIV_EUR, DEFAULT_PRICES.intensivEur),
      upgradeEur: parseMoney(env.MCP_PRICE_UPGRADE_EUR, DEFAULT_PRICES.upgradeEur),
    },
    rateLimitWindowMs: parsePositiveInt(env.MCP_RATE_LIMIT_WINDOW_MS, 60_000),
    rateLimitMax: parsePositiveInt(env.MCP_RATE_LIMIT_MAX, 60),
    oauthIssuer: issuer,
    oauthAuthorizationEndpoint: env.MCP_OAUTH_AUTHORIZATION_ENDPOINT?.trim() || `${issuer}/oauth/authorize`,
    oauthTokenEndpoint: env.MCP_OAUTH_TOKEN_ENDPOINT?.trim() || `${issuer}/oauth/token`,
  };
}

export function paymentProviderReady(config: McpConfig): boolean {
  return config.paymentProvider !== "" && config.paymentProvider !== "none";
}

function parseList(raw: string | undefined, fallback: string[]): string[] {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  return raw
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function parseMoney(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) / 100 : fallback;
}

function trimSlash(value: string): string {
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

function readEnv(env: NodeJS.ProcessEnv, name: string): string {
  return env[name]?.trim() ?? "";
}
