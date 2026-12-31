# Agent-Feedback Vertrag

Dieser Vertrag gilt fuer `POST /api/v1/agent-feedback`. Das MCP-Tool `eravyo_report_issue` ist der Client. Das Backend baut den Endpunkt exakt nach diesem Dokument.

Basis-URL: `{ERAVYO_API_BASE_URL}`  
Auth: `Authorization: Bearer {ERAVYO_PARTNER_API_KEY}`  
Idempotenz: Header `Idempotency-Key` (Pflicht, 8–128 Zeichen)

## Request

`POST /api/v1/agent-feedback`

Headers:

| Header | Pflicht | Wert |
| --- | --- | --- |
| `Authorization` | ja | `Bearer <partner-api-key>` |
| `Content-Type` | ja | `application/json` |
| `Accept` | ja | `application/json, application/problem+json` |
| `Idempotency-Key` | ja | stabiler Schluessel fuer denselben Meldeversuch |

Body (`application/json`):

```json
{
  "category": "wrong_result",
  "summary": "Schnell-Check Ampel bleibt gelb ohne Befundtext",
  "details": "Nach eravyo_get_result fehlt der Befundtext, die Ampel ist yellow.",
  "suggested_fix": "Befundtext immer mitliefern, auch bei yellow.",
  "check_id": "550e8400-e29b-41d4-a716-446655440000",
  "tool_name": "eravyo_get_result",
  "client": "claude-desktop"
}
```

| Feld | Pflicht | Regel |
| --- | --- | --- |
| `category` | ja | enum: `wrong_result`, `connection_problem`, `tool_error`, `docs_unclear`, `feature_request`, `other` |
| `summary` | ja | string, 1–200 Zeichen nach Trim |
| `details` | ja | string, 1–4000 Zeichen nach Trim |
| `suggested_fix` | nein | string, max. 4000 Zeichen |
| `check_id` | nein | UUID |
| `tool_name` | nein | string, max. 80 Zeichen |
| `client` | nein | string, max. 80 Zeichen, z. B. `claude-desktop` |

Keine Felder fuer Name, Adresse, Login, Passwort, Seriennummer, PLZ oder Anlagenstammdaten. Das Backend darf solche Felder nicht verlangen.

Der MCP-Client kuerzt Ueberlaengen und maskiert offensichtliche E-Mail-Adressen und Telefonnummern, bevor er sendet. Das Backend soll dieselben Maskierungen erneut anwenden und unbekannte Felder ignorieren oder mit `400` ablehnen.

## Erfolg

Status `200` bei Idempotenz-Wiederholung, sonst `201`.

`Content-Type: application/json`

```json
{
  "id": "fb_01hxyz",
  "status": "received"
}
```

| Feld | Regel |
| --- | --- |
| `id` | stabile ID der gespeicherten Meldung |
| `status` | genau `received` |

Gleicher `Idempotency-Key` plus gleicher Partner-Key liefert dieselbe `id` und `status: received`. Abweichender Body bei gleichem Key: `409`.

## Fehler (RFC 9457)

Fehlerantworten nutzen `Content-Type: application/problem+json` nach [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457.html).

Pflichtmitglieder: `type`, `title`, `status`. `detail` und `instance` sind optional. Keine personenbezogenen Daten in `detail`.

Beispiel:

```json
{
  "type": "https://eravyo.example/problems/agent-feedback-invalid",
  "title": "Invalid agent feedback",
  "status": 400,
  "detail": "summary must be 1-200 characters",
  "instance": "/api/v1/agent-feedback"
}
```

| HTTP | `type` (Vorschlag) | Wann |
| --- | --- | --- |
| 400 | `https://eravyo.example/problems/agent-feedback-invalid` | Schema, Enum, Laenge, UUID |
| 401 | `https://eravyo.example/problems/unauthorized` | fehlender oder falscher API-Key |
| 404 | `https://eravyo.example/problems/not-found` | Endpunkt noch nicht gebaut **oder** unbekannte `check_id` |
| 409 | `https://eravyo.example/problems/idempotency-conflict` | gleicher Key, anderer Body |
| 429 | `https://eravyo.example/problems/rate-limited` | Rate-Limit |
| 501 | `https://eravyo.example/problems/not-implemented` | Endpunkt bewusst noch nicht aktiv |
| 500 | `https://eravyo.example/problems/internal` | unerwarteter Serverfehler |

Solange der Endpunkt fehlt, darf das Backend `404` oder `501` liefern. Das MCP-Tool antwortet dann mit der Meldung `Meldung derzeit nicht annehmbar` und stuerzt nicht ab.

## MCP-Abbildung

Tool: `eravyo_report_issue`  
Eingaben entsprechen dem Request-Body, plus optionales `idempotency_key`. Fehlt der Key, erzeugt der MCP-Server eine UUID und sendet sie als `Idempotency-Key`.

Erfolg an den Assistenten: `{ "id", "status": "received" }`.
