# Eravyo MCP

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![MCP](https://img.shields.io/badge/MCP-Streamable%20HTTP-blue.svg)](https://modelcontextprotocol.io)
[![Node](https://img.shields.io/badge/Node.js-22%2B-green.svg)](https://nodejs.org)

Remote-MCP-Server, damit Assistenten (ChatGPT, Claude, Grok, Cursor u. a.) für einen Anlagenbesitzer einen Eravyo-PV-Check ausführen.

**Eravyo** ist der unabhängige PV-Check für deine Solaranlage. Dieses Repository ist der öffentliche, dünne Client der Partner-API v2. Die Diagnose bleibt auf dem Eravyo-Backend.

**Early access / in Vorbereitung.** Partner-API und MCP-Server sind noch in Vorbereitung und nicht öffentlich live. Die Zahlung ist ebenfalls noch nicht öffentlich live. Solange keine öffentliche API-Basis-URL und kein Partner-Key ausgegeben sind, schlagen Backend-Aufrufe fehl oder `eravyo_run_check` liefert `payment_required` mit `checkout_url=null`. Die OAuth-2.1-Token-Ausgabe ist in den Metadaten vorbereitet und noch nicht live. Das Paket liegt noch nicht in der npm-Registry.

English version: [README.md](README.md)

## Was der Server leistet

- Listet unterstützte Hersteller für nur lesenden Zugriff
- Startet die Hersteller-Autorisierung (`connect_url`); Passwörter bleiben beim Hersteller
- Führt pro `eravyo_run_check` ein Check-Paket aus
- Liefert Ampel, Befunde, Zeitraum und kWh je Verlustphase mit der Formel der Partner-API
- Liefert den Link zum signierten PDF und die Prüf-ID, sobald das Backend sie bereitstellt
- Nimmt Agent-Feedback über `eravyo_report_issue` entgegen

Grenzen laut Code: kein Schreibzugriff auf die Anlage, keine lokale Neuberechnung der Diagnose, Euro-Beträge nur mit Tarif.

## Endpunkt

- MCP: `POST /mcp` (Streamable HTTP)
- Health: `GET /healthz`
- OAuth-Discovery: `GET /.well-known/oauth-protected-resource/mcp`

Standard-Port: `8787`. Platzhalter-Host: `mcp.eravyo.example`.

## Tools

| Tool | Zweck |
| --- | --- |
| `eravyo_list_manufacturers` | Unterstützte Hersteller, nur lesend |
| `eravyo_connect_plant` | Liefert `connect_url`; der Besitzer autorisiert beim Hersteller |
| `eravyo_connection_status` | Sitzungsstatus und `connection_id` |
| `eravyo_packages` | Neu / Schnell / Intensiv, Punkte 1–9, Preise aus der Config |
| `eravyo_run_check` | Ein Check. Ohne Zahlungsanbieter: `payment_required`, `checkout_url=null`. Partner-Keys im Rechnungsmodus direkt |
| `eravyo_get_result` | Ampel, Befunde, Zeitraum, kWh je Phase mit Formel, Wetter getrennt, Euro nur mit Tarif |
| `eravyo_get_report_link` | Link zum signierten PDF und Prüf-ID |
| `eravyo_report_issue` | Fehler oder Vorschlag melden. Keine Namen, Adressen, Logins oder Seriennummern |

## Agent-Feedback

Assistenten rufen `eravyo_report_issue` mit `category`, `summary` und `details` auf. Optional: `suggested_fix`, `check_id` (UUID), `tool_name`, `client`.

Die Tool-Beschreibung verlangt, keine Namen, Adressen, Logins oder Seriennummern mitzuschicken. Der Client kürzt Überlängen, maskiert offensichtliche E-Mails und Telefonnummern und sendet `POST {ERAVYO_API_BASE_URL}/api/v1/agent-feedback` mit Partner-API-Key und `Idempotency-Key`. Erfolg: `{ "id", "status": "received" }`. Fehlt der Endpunkt noch (`404`/`501`), lautet die Antwort `Meldung derzeit nicht annehmbar`.

Der Backend-Vertrag inklusive RFC-9457-Fehler steht in [`docs/agent-feedback.md`](docs/agent-feedback.md).

## Installation

Node.js 22 oder neuer.

### npx (aus diesem Git-Repository)

Das Paket liegt noch nicht in der npm-Registry. Lokalen Checkout bauen, dann das Binary mit npx starten:

```bash
git clone https://github.com/loderwuid/eravyo-mcp.git
cd eravyo-mcp
npm ci
npm run build
npx .
```

`npx .` startet den Streamable-HTTP-Server (`node dist/index.js`). Die Umgebungsvariablen unten vorher setzen.

### Docker

```bash
docker build -t eravyo-mcp .
docker run --rm -p 8787:8787 --env-file .env eravyo-mcp
```

`.env.example` lokal nach `.env` kopieren und Werte setzen. `.env` nicht committen.

### Lokales Node

```bash
cp .env.example .env
npm ci
npm run build
npm start
```

## Konfiguration

Werte kommen aus der Umgebung.

| Variable | Rolle |
| --- | --- |
| `ERAVYO_API_BASE_URL` | Basis-URL der Partner-API. Platzhalter, bis ein öffentlicher Host existiert: `https://api.eravyo.example` |
| `ERAVYO_PARTNER_API_KEY` | Partner-API-Key. Nur in der Umgebung halten, nie im Chat oder in Git |
| `PORT` | HTTP-Port, Standard `8787` |
| `MCP_PUBLIC_URL` | Öffentliche Origin dieses MCP-Servers |
| `MCP_ALLOWED_HOSTS` | Akzeptierte `Host`-Header |
| `MCP_BEARER_TOKENS` | Bearer-Tokens für `/mcp`, bis die OAuth-Token-Ausgabe live ist |
| `MCP_BILLING_MODE` | `consumer` oder `invoice` |
| `MCP_PAYMENT_PROVIDER` | `none`, bis ein Zahlungsanbieter angebunden ist |
| `MCP_PRICE_NEU_EUR`, `MCP_PRICE_SCHNELL_EUR`, `MCP_PRICE_INTENSIV_EUR`, `MCP_PRICE_UPGRADE_EUR` | Paketpreise in EUR |
| `MCP_RATE_LIMIT_WINDOW_MS`, `MCP_RATE_LIMIT_MAX` | Rate-Limit im Speicher |
| `MCP_OAUTH_ISSUER`, `MCP_OAUTH_AUTHORIZATION_ENDPOINT`, `MCP_OAUTH_TOKEN_ENDPOINT` | OAuth-2.1-Resource-Server-Metadaten |

Auth derzeit: `Authorization: Bearer <token>`. Clients können den späteren Authorization-Server über die veröffentlichten OAuth-Metadaten finden.

## Clients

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

Wenn die Desktop-Version nur stdio akzeptiert:

```bash
npx mcp-remote https://mcp.eravyo.example/mcp --header "Authorization: Bearer <token>"
```

### ChatGPT-Connector

1. Einstellungen → Connectors → eigenen Connector hinzufügen
2. URL: `https://mcp.eravyo.example/mcp`
3. Authentifizierung: Bearer-Token
4. Prüfen, dass die acht `eravyo_*`-Tools erscheinen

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

URL und Token nach einem Deploy ersetzen. Platzhalter: `https://mcp.eravyo.example/mcp`.

## Beispiel-Prompts

Diese Prompts setzen einen verbundenen MCP-Client und eine erreichbare Partner-API voraus. Solange Partner-API und MCP-Server Early access / in Vorbereitung sind, können Hersteller-Connect und bezahlte Checks noch fehlen.

- „Liste die PV-Hersteller, die Eravyo nur lesend prüfen kann.“
- „Starte eine nur lesende Verbindung für meine Sungrow-Anlage. Gib mir die Connect-URL; ich melde mich beim Hersteller an.“
- „Ist die Anlagenverbindung autorisiert? Wenn ja, zeige die Check-Pakete und Preise.“
- „Führe einen Schnell-Check (`schnell_check`) für Verbindung `conn_demo_1` aus. Erfinde keine Euro-Beträge.“
- „Hole das Ergebnis für Check `<check_id>` und erkläre die Ampel sowie jede kWh-Verlustphase mit ihrer Formel.“
- „Gib mir den Link zum signierten PDF-Bericht und die Prüf-ID.“
- „Melde dieses Eravyo-Problem mit `eravyo_report_issue`: Kategorie `wrong_result`, Kurztext `Ampel gelb ohne Befundtext`. Keine Namen, Adressen, Logins oder Seriennummern.“

## Tests

```bash
npm run typecheck
npm test
npm run build
```

## Registry-Metadaten

`server.json` und `smithery.yaml` beschreiben diesen Server für MCP-Registries. Die Repository-URL zeigt auf `https://github.com/loderwuid/eravyo-mcp`. Eine Registry-Veröffentlichung ist ein eigener Schritt und gehört nicht zu diesem Repo-Setup. Platzhalter-Hosts (`*.eravyo.example`) bleiben, bis ein öffentliches HTTPS-Deploy existiert.

## Lizenz

MIT. Siehe [LICENSE](LICENSE). Copyright (c) 2026 Matthias Hlinka.
