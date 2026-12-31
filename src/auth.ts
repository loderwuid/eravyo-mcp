import { timingSafeEqual } from "node:crypto";
import type { AuthInfo, OAuthMetadata } from "@modelcontextprotocol/server";
import { OAuthError, OAuthErrorCode } from "@modelcontextprotocol/server";
import type { McpConfig } from "./config.js";

const FAR_FUTURE_EXP = 4_102_444_800; // 2100-01-01, static bearer tokens have no JWT exp

export function createBearerVerifier(config: McpConfig) {
  return {
    async verifyAccessToken(token: string): Promise<AuthInfo> {
      if (!tokenMatches(token, config.bearerTokens)) {
        throw new OAuthError(OAuthErrorCode.InvalidToken, "Invalid bearer token");
      }
      return {
        token,
        clientId: "bearer",
        scopes: ["mcp"],
        expiresAt: FAR_FUTURE_EXP,
        resource: new URL(`${config.publicUrl}/mcp`),
      };
    },
  };
}

export function oauthMetadata(config: McpConfig): OAuthMetadata {
  return {
    issuer: config.oauthIssuer,
    authorization_endpoint: config.oauthAuthorizationEndpoint,
    token_endpoint: config.oauthTokenEndpoint,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp"],
  };
}

export function tokenMatches(candidate: string, allowed: readonly string[]): boolean {
  if (candidate.length === 0 || allowed.length === 0) {
    return false;
  }
  const candidateBuf = Buffer.from(candidate);
  let matched = false;
  for (const token of allowed) {
    const allowedBuf = Buffer.from(token);
    if (allowedBuf.length !== candidateBuf.length) {
      continue;
    }
    if (timingSafeEqual(allowedBuf, candidateBuf)) {
      matched = true;
    }
  }
  return matched;
}
