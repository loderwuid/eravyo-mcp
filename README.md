# Eravyo MCP

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP-blue.svg)](https://modelcontextprotocol.io)
[![Node](https://img.shields.io/badge/Node.js-22%2B-green.svg)](https://nodejs.org)

Remote MCP server so assistants (ChatGPT, Claude, Grok, Cursor, and others) can run an Eravyo PV check for a plant owner.

**Eravyo** is the independent PV check for your solar plant (“der unabhängige PV-Check für deine Solaranlage”). This repository is the public, thin client of Partner API v2. Diagnostic evaluation stays on the Eravyo backend.

**Early access / in preparation.** The Partner API and the MCP server are still in preparation and are not publicly live. Payment is not publicly live either. Until a live API base URL and partner key are issued, tool calls that need the backend will fail or return `payment_required` with `checkout_url=null`. OAuth 2.1 token issuance is prepared in metadata and is not live. This package is not published on the npm registry yet.

Deutsche Fassung: [README.de.md](README.de.md)

## What this server does

- Lists supported manufacturers for read-only access
- Starts a manufacturer authorization (`connect_url`); passwords stay at the manufacturer
- Runs one check package per `eravyo_run_check` call
- Returns traffic light, findings, period, and kWh per loss phase with the formula from the partner API
- Returns a signed PDF link and check ID (`Pruef-ID`) when the backend provides them
- Accepts agent feedback through `eravyo_report_issue`

Limits that follow from the code: the server does not write to the plant, does not recompute diagnostics locally, and returns euro amounts only when a tariff is supplied.

## Endpoint

- MCP: `POST /mcp` (Streamable HTTP)
- Health: `GET /healthz`
- OAuth discovery: `GET /.well-known/oauth-protected-resource/mcp`

Default port: `8787`. Placeholder public host: `mcp.eravyo.example`.

## Tools

| Tool | Purpose |
| --- | --- |
| `eravyo_list_manufacturers` | Supported manufacturers, read-only |
| `eravyo_connect_plant` | Returns `connect_url`; the owner authorizes at the manufacturer |
| `eravyo_connection_status` | Session status and `connection_id` |
| `eravyo_packages` | Neu / Quick / Intensive, points 1–9, prices from config |
| `eravyo_run_check` | One check. Without a payment provider: `payment_required`, `checkout_url=null`. Invoice-mode partner keys run directly |
| `eravyo_get_result` | Traffic light, findings, period, kWh per phase with formula, weather separate, euro only with a tariff |
| `eravyo_get_report_link` | Signed PDF link and `Pruef-ID` |
| `eravyo_report_issue` | Report a bug or suggestion. No names, addresses, logins, or serial numbers |

## Agent feedback

Assistants can call `eravyo_report_issue` with `category`, `summary`, and `details`. Optional: `suggested_fix`, `check_id` (UUID), `tool_name`, `client`.

The tool description asks callers to omit names, addresses, logins, and serial numbers. The client truncates overlong text and masks obvious emails and phone numbers, then `POST`s `{ERAVYO_API_BASE_URL}/api/v1/agent-feedback` with the partner API key and an `Idempotency-Key`. Success is `{ "id", "status": "received" }`. If the backend is not ready yet (`404` or `501`), the tool returns `Meldung derzeit nicht annehmbar`.

The backend contract, including RFC 9457 errors, is in [`docs/agent-feedback.md`](docs/agent-feedback.md).

## Installation

Node.js 22 or newer.

### npx (from this Git repository)

The package is not on the npm registry yet. Build a local checkout, then run the binary with npx:

```bash
git clone https://github.com/loderwuid/eravyo-mcp.git
cd eravyo-mcp
npm ci
npm run build
npx .
```

`npx .` starts the Streamable HTTP server (`node dist/index.js`). Set the environment variables below before starting.

### Docker

```bash
docker build -t eravyo-mcp .
docker run --rm -p 8787:8787 --env-file .env eravyo-mcp
```

Copy `.env.example` to `.env` locally and fill in values. Do not commit `.env`.

### Local Node

```bash
cp .env.example .env
npm ci
npm run build
npm start
```

## Configuration

Values come from the environment. Names:

| Variable | Role |
| --- | --- |
| `ERAVYO_API_BASE_URL` | Partner API base URL. Placeholder until a public host exists: `https://api.eravyo.example` |
| `ERAVYO_PARTNER_API_KEY` | Partner API key. Keep it in the environment, never in chat or git |
| `PORT` | HTTP port, default `8787` |
| `MCP_PUBLIC_URL` | Public origin of this MCP server |
| `MCP_ALLOWED_HOSTS` | Accepted `Host` headers |
| `MCP_BEARER_TOKENS` | Bearer tokens accepted on `/mcp` until OAuth token issuance is live |
| `MCP_BILLING_MODE` | `consumer` or `invoice` |
| `MCP_PAYMENT_PROVIDER` | `none` until a payment provider is connected |
| `MCP_PRICE_NEU_EUR`, `MCP_PRICE_SCHNELL_EUR`, `MCP_PRICE_INTENSIV_EUR`, `MCP_PRICE_UPGRADE_EUR` | Package list prices in EUR |
| `MCP_RATE_LIMIT_WINDOW_MS`, `MCP_RATE_LIMIT_MAX` | In-memory rate limit |
| `MCP_OAUTH_ISSUER`, `MCP_OAUTH_AUTHORIZATION_ENDPOINT`, `MCP_OAUTH_TOKEN_ENDPOINT` | OAuth 2.1 resource-server metadata |

Auth today: `Authorization: Bearer <token>`. Clients can discover the future authorization server from the published OAuth metadata.

## Client examples

Replace `https://mcp.eravyo.example/mcp` and the bearer token after a deploy exists.

### Claude Desktop

`claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "eravyo": {
      "url": "https://mcp.eravyo.example/mcp",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

If the desktop build only accepts stdio, bridge with:

```bash
npx mcp-remote https://mcp.eravyo.example/mcp --header "Authorization: Bearer <token>"
```

### ChatGPT connector

1. Settings → Connectors → Add custom connector
2. URL: `https://mcp.eravyo.example/mcp`
3. Authentication: Bearer token
4. Confirm the eight `eravyo_*` tools appear

### Cursor

`.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "eravyo": {
      "url": "https://mcp.eravyo.example/mcp",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

## Example prompts

These prompts assume a connected MCP client and a reachable Partner API. While the Partner API and MCP server are in early access / preparation, manufacturer connect and paid checks may be unavailable.

- “List the PV manufacturers Eravyo can check, read-only.”
- “Start a read-only connection for my Sungrow plant. Give me the connect URL; I will sign in at the manufacturer.”
- “Is the plant connection authorized? If yes, show the available check packages and prices.”
- “Run a Quick Check (`schnell_check`) for connection `conn_demo_1`. Do not invent euro amounts.”
- “Fetch the result for check `<check_id>` and explain the traffic light and each kWh loss phase with its formula.”
- “Give me the signed PDF report link and the check ID.”
- “Report this Eravyo issue with `eravyo_report_issue`: category `wrong_result`, summary `Ampel yellow without finding text`. Do not include names, addresses, logins, or serial numbers.”

## Tests

```bash
npm run typecheck
npm test
npm run build
```

## Registry metadata

`server.json` and `smithery.yaml` describe this server for MCP registries. The repository URL points at `https://github.com/loderwuid/eravyo-mcp`. Publishing to a registry is a separate step and is not part of this repository setup. Keep placeholder hosts (`*.eravyo.example`) until a public HTTPS deploy exists.

## License

MIT. See [LICENSE](LICENSE). Copyright (c) 2026 Matthias Hlinka.
