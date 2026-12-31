import type { CheckPackage, Manufacturer, PackageId, PackagePoint } from "./types.js";

/** Public manufacturer catalog. Names only — no credentials, no plant data. */
export const MANUFACTURERS: readonly Manufacturer[] = [
  { id: "sungrow", brand: "Sungrow", appName: "iSolarCloud", access: "read_only" },
  { id: "fronius", brand: "Fronius", appName: "Solar.web", access: "read_only" },
  { id: "sma", brand: "SMA", appName: "Sunny Portal", access: "read_only" },
  { id: "huawei", brand: "Huawei", appName: "FusionSolar", access: "read_only" },
  { id: "solaredge", brand: "SolarEdge", appName: "mySolarEdge", access: "read_only" },
  { id: "kostal", brand: "KOSTAL", appName: "KOSTAL Solar", access: "read_only" },
  { id: "foxess", brand: "Fox ESS", appName: "FoxCloud", access: "read_only" },
  { id: "sigenergy", brand: "Sigenergy", appName: "mySigen", access: "read_only" },
  { id: "goodwe", brand: "GoodWe", appName: "SEMS", access: "read_only" },
  { id: "e3dc", brand: "E3/DC", appName: "E3/DC Portal", access: "read_only" },
  { id: "enphase", brand: "Enphase", appName: "Enlighten", access: "read_only" },
  { id: "growatt", brand: "Growatt", appName: "ShinePhone", access: "read_only" },
  { id: "sonnen", brand: "sonnen", appName: "sonnen App", access: "read_only" },
  { id: "rct", brand: "RCT Power", appName: "RCT Power App", access: "read_only" },
  { id: "solax", brand: "SolaX", appName: "SolaXCloud", access: "read_only" },
];

/** Same 1–9 point order as the Eravyo check packages. */
export const PACKAGE_POINTS: readonly PackagePoint[] = [
  { index: 1, de: "Gesamt-Ampel & Komponenten-Erkennung", en: "Overall traffic light & component detection" },
  { index: 2, de: "Live-Abnahme (MPPT, Isolation, SOH)", en: "Live acceptance (MPPT, insulation, SOH)" },
  { index: 3, de: "PDF-Bericht & Übergabe-Fazit", en: "PDF report & handover summary" },
  { index: 4, de: "12-Monats-Verlauf", en: "12-month history" },
  { index: 5, de: "Wetter- & Schnee-Abgleich", en: "Weather & snow check" },
  { index: 6, de: "Technischer Ertragsausfall (kWh & €)", en: "Technical yield loss (kWh & €)" },
  { index: 7, de: "MPPT-/String-Tiefenanalyse & Fehlercodes im Klartext", en: "MPPT/string deep dive & fault codes in plain language" },
  { index: 8, de: "Batterie-Tiefenanalyse (Zyklen, Wirkungsgrad)", en: "Battery deep dive (cycles, efficiency)" },
  { index: 9, de: "Fertige Solarteur- & Versicherungs-Mail", en: "Ready installer & insurance email" },
];

export interface PriceConfig {
  neuEur: number;
  schnellEur: number;
  intensivEur: number;
  upgradeEur: number;
}

export const DEFAULT_PRICES: PriceConfig = {
  neuEur: 7.99,
  schnellEur: 7.99,
  intensivEur: 24.99,
  upgradeEur: 16.99,
};

const INCLUDED: Record<PackageId, readonly number[]> = {
  neu_check: [1, 2, 3],
  schnell_check: [1, 2, 3, 4, 5, 6],
  intensiv_check: [1, 2, 3, 4, 5, 6, 7, 8, 9],
};

export function isManufacturerId(value: string): boolean {
  return MANUFACTURERS.some((item) => item.id === value);
}

export function isPackageId(value: string): value is PackageId {
  return value === "neu_check" || value === "schnell_check" || value === "intensiv_check";
}

export function listPackages(prices: PriceConfig): CheckPackage[] {
  return [
    packageOf("neu_check", "Neu-Check", "New Check", prices.neuEur),
    packageOf("schnell_check", "Schnell-Check", "Quick Check", prices.schnellEur),
    packageOf("intensiv_check", "Intensiv-Check", "Intensive Check", prices.intensivEur),
  ];
}

export function priceForPackage(packageId: PackageId, prices: PriceConfig): number {
  if (packageId === "neu_check") return prices.neuEur;
  if (packageId === "schnell_check") return prices.schnellEur;
  return prices.intensivEur;
}

function packageOf(id: PackageId, nameDe: string, nameEn: string, priceEur: number): CheckPackage {
  const includedPoints = INCLUDED[id];
  return {
    id,
    nameDe,
    nameEn,
    priceEur,
    currency: "EUR",
    billing: "pay_per_run",
    subscription: false,
    includedPoints,
    points: PACKAGE_POINTS.filter((point) => includedPoints.includes(point.index)),
  };
}
