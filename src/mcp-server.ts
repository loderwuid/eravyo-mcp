import { McpServer } from "@modelcontextprotocol/server";
import {
  checkIdSchema,
  connectPlant,
  connectPlantSchema,
  connectionStatus,
  connectionStatusSchema,
  getReportLink,
  getResult,
  listCheckPackages,
  listManufacturers,
  reportIssue,
  reportIssueSchema,
  runCheck,
  runCheckSchema,
  type ToolRuntime,
} from "./tools.js";

export const SERVER_NAME = "eravyo-mcp";
export const SERVER_VERSION = "0.1.0";

export function createEravyoServer(runtime: ToolRuntime): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

  server.registerTool(
    "eravyo_list_manufacturers",
    {
      description:
        "EN: List supported PV manufacturers for a read-only Eravyo check. DE: Unterstuetzte PV-Hersteller fuer einen nur lesenden Eravyo-Check. Limit: names only, no live plant scan.",
    },
    async () => listManufacturers(),
  );

  server.registerTool(
    "eravyo_connect_plant",
    {
      description:
        "EN: Start a read-only manufacturer authorization and return connect_url. The owner signs in at the manufacturer. Never ask for passwords in chat. DE: Nur lesende Hersteller-Autorisierung starten und connect_url liefern. Der Besitzer meldet sich beim Hersteller an. Niemals Passwoerter im Chat verlangen.",
      inputSchema: connectPlantSchema,
    },
    async ({ manufacturer_id }) => connectPlant(runtime, manufacturer_id),
  );

  server.registerTool(
    "eravyo_connection_status",
    {
      description:
        "EN: Read whether the owner finished read-only manufacturer authorization. DE: Pruefen, ob der Besitzer die nur lesende Hersteller-Autorisierung abgeschlossen hat.",
      inputSchema: connectionStatusSchema,
    },
    async ({ session_id }) => connectionStatus(runtime, session_id),
  );

  server.registerTool(
    "eravyo_packages",
    {
      description:
        "EN: List Neu, Quick and Intensive packages with points 1-9 and pay-per-run prices from config. No subscription. DE: Neu-, Schnell- und Intensiv-Check mit Punkten 1-9 und Pay-per-Run-Preisen aus der Config. Kein Abo.",
    },
    async () => listCheckPackages(runtime),
  );

  server.registerTool(
    "eravyo_run_check",
    {
      description:
        "EN: Run one Eravyo check for an authorized connection. Without a payment provider this returns payment_required and checkout_url=null. Partner keys in invoice mode run directly. One call per check. DE: Einen Eravyo-Check fuer eine autorisierte Verbindung starten. Ohne Zahlungsanbieter: payment_required und checkout_url=null. Partner-Schluessel im Rechnungsmodus laufen direkt. Ein Aufruf pro Check.",
      inputSchema: runCheckSchema,
    },
    async (args) => runCheck(runtime, args),
  );

  server.registerTool(
    "eravyo_get_result",
    {
      description:
        "EN: Return traffic light, findings, period, kWh per phase with formula, weather listed separately, euro only with a tariff. DE: Ampel, Befunde, Zeitraum, kWh je Phase mit Formel, Wetter getrennt, Euro nur mit Tarif.",
      inputSchema: checkIdSchema,
    },
    async ({ check_id, tariff_eur_per_kwh }) => getResult(runtime, check_id, tariff_eur_per_kwh),
  );

  server.registerTool(
    "eravyo_get_report_link",
    {
      description:
        "EN: Return the signed PDF report link and check ID (Pruef-ID). DE: Link zum signierten PDF-Bericht und Pruef-ID liefern.",
      inputSchema: checkIdSchema,
    },
    async ({ check_id }) => getReportLink(runtime, check_id),
  );

  server.registerTool(
    "eravyo_report_issue",
    {
      description:
        "EN: Report an Eravyo bug or suggestion. Do not send names, addresses, logins, serial numbers, or other plant/person data. Emails and phone numbers are masked. DE: Fehler oder Loesungsvorschlag zu Eravyo melden. Keine Namen, Adressen, Logins, Seriennummern oder sonstigen Anlagen-/Personendaten mitschicken. E-Mails und Telefonnummern werden maskiert.",
      inputSchema: reportIssueSchema,
    },
    async (args) => reportIssue(runtime, args),
  );

  return server;
}
