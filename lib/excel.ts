// Excel manifest parser for Step 1.
//
// The "Insurance Companies Template.xlsx" contains TWO independent claim
// tables in a single sheet — each with its own header row:
//
//   Row 1:  "Fast Track"  (section title)
//   Row 2:  Fast Track headers (short codes)
//           BENEFICIARYNAME · TPLCUSTCODE · CLMNO · POLNO · CHRGNO ·
//           COMMAKEMODEL · POLICYEXPIRYDT · TPPOLNO · TPLATE · MULTI
//   Row 14: Standard headers (friendly names)
//           Claim No · Event Date · Insurance Company · Liability Policy No ·
//           Recovery Paid · Recovery OS · REMARKS
//
// Either table may be empty. The parser auto-detects header rows by signature
// match (case-insensitive), then reads data rows until it hits a blank row or
// the next header. All rows are normalised into the same `ClaimRow` shape so
// downstream match logic doesn't care which table they came from.

import * as XLSX from "xlsx";

export interface ClaimRow {
  // Stable key — uses first non-empty of: claimNo, policyNo, plate, row index
  rowId: string;
  // Which sheet section the row came from
  source: "fast-track" | "standard" | "portfolio";
  // Sheet row number (1-based, for click-to-source)
  sheetRow: number;

  claimNo?: string;
  policyNo?: string;
  policyExpiry?: string;
  plate?: string; // own (insured) plate / vehicle number
  chassisVin?: string; // chassis or VIN number
  engineNumber?: string; // engine block stamp number
  vehicleMakeModel?: string;
  vehicleYear?: string;
  vehicleColor?: string;
  policeReportNo?: string; // police report number (= chargeNo on Fast Track)
  beneficiaryName?: string; // insured / customer name
  idNumber?: string; // Emirates ID / passport / personal ID
  tplCustCode?: string;
  chargeNo?: string; // CHRGNO — typically police-report ref
  tpPolicyNo?: string; // at-fault party policy
  tpPlate?: string; // at-fault party plate (Fast Track TPLATE)
  multi?: string;

  eventDate?: string;
  insuranceCompany?: string;
  liabilityPolicyNo?: string;
  recoveryPaid?: number;
  recoveryOs?: number;
  recoveryAmount?: number; // single combined amount column
  remarks?: string;

  // Bag of every original column→value, keyed by header text. Useful for
  // showing the row exactly as the user wrote it.
  raw: Record<string, string>;
}

export interface ParsedManifest {
  sheetName: string;
  rows: ClaimRow[];
  totalRows: number;
  fastTrackCount: number;
  standardCount: number;
  portfolioCount: number;
  customerName?: string;
  warnings: string[];
}

const FAST_TRACK_KEYS = [
  "BENEFICIARYNAME",
  "TPLCUSTCODE",
  "CLMNO",
  "POLNO",
  "CHRGNO",
  "COMMAKEMODEL",
  "POLICYEXPIRYDT",
  "TPPOLNO",
  "TPLATE",
  "MULTI",
];
const STANDARD_KEYS = [
  "Claim No",
  "Event Date",
  "Insurance Company",
  "Liability Policy No",
  "Recovery Paid",
  "Recovery OS",
  "REMARKS",
];
// Customer-portfolio layout — one customer, many claims, one row per claim.
// Each row carries every identifying number for the vehicle: plate, chassis,
// engine, policy, police report, claim — so the matcher can cross-check on
// the strongest signal available in the PDF.
const PORTFOLIO_KEYS = [
  "Name",
  "ID Number",
  "Claim No",
  "Police Report No",
  "Policy Number",
  "Vehicle Number",
  "Chassis Number",
  "Engine Number",
  "Make/Model",
  "Year",
  "Color",
  "Event Date",
  "Insurance Company",
  "Recovery Amount",
];

function norm(s: unknown): string {
  if (s === null || s === undefined) return "";
  return String(s).trim();
}
function normKey(s: unknown): string {
  return norm(s).toLowerCase().replace(/\s+/g, "");
}

function isHeaderMatch(row: unknown[], expected: string[]): boolean {
  const got = new Set(row.map(normKey).filter(Boolean));
  let matched = 0;
  for (const k of expected) if (got.has(normKey(k))) matched++;
  // Header rows tend to be wide; require >= 50% of expected keys present
  return matched >= Math.ceil(expected.length / 2);
}

function isBlank(row: unknown[]): boolean {
  return row.every((c) => norm(c) === "");
}

function fmtDate(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (v instanceof Date) {
    const dd = String(v.getDate()).padStart(2, "0");
    const mm = String(v.getMonth() + 1).padStart(2, "0");
    const yyyy = v.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }
  return norm(v);
}

function toNum(v: unknown): number | undefined {
  if (v === null || v === undefined || v === "") return undefined;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n : undefined;
}

export async function parseManifest(file: File): Promise<ParsedManifest> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  if (!ws) throw new Error("Workbook has no sheets");

  // Read every cell as a 2D array; preserves blank rows for header detection.
  const grid: unknown[][] = XLSX.utils.sheet_to_json(ws, {
    header: 1,
    defval: "",
    raw: false,
    blankrows: true,
  }) as unknown[][];

  const rows: ClaimRow[] = [];
  const warnings: string[] = [];
  let fastTrackCount = 0;
  let standardCount = 0;
  let portfolioCount = 0;
  let customerName: string | undefined;

  const isAnyHeader = (r: unknown[]) =>
    isHeaderMatch(r, FAST_TRACK_KEYS) ||
    isHeaderMatch(r, STANDARD_KEYS) ||
    isHeaderMatch(r, PORTFOLIO_KEYS);

  // Walk the grid and look for header rows.
  let i = 0;
  while (i < grid.length) {
    const row = grid[i] ?? [];
    if (isBlank(row)) {
      i++;
      continue;
    }
    // Customer-portfolio sheets put a "Customer:" / "Insured:" line above
    // the header. Capture it once so the UI can show whose portfolio this is.
    if (!customerName) {
      const c0 = norm(row[0]);
      const m = c0.match(/^(?:customer|insured|customer\s*name|insured\s*name|beneficiary)\s*[:\-]\s*(.+)$/i);
      if (m) customerName = m[1].trim();
    }
    if (isHeaderMatch(row, PORTFOLIO_KEYS)) {
      const headers = row.map(norm);
      i++;
      while (i < grid.length) {
        const dataRow = grid[i] ?? [];
        if (isBlank(dataRow)) break;
        if (isAnyHeader(dataRow)) break;
        const claim = buildPortfolioRow(headers, dataRow, i + 1);
        rows.push(claim);
        portfolioCount++;
        i++;
      }
      continue;
    }
    if (isHeaderMatch(row, FAST_TRACK_KEYS)) {
      const headers = row.map(norm);
      i++;
      while (i < grid.length) {
        const dataRow = grid[i] ?? [];
        if (isBlank(dataRow)) break;
        if (isAnyHeader(dataRow)) break;
        const claim = buildFastTrackRow(headers, dataRow, i + 1);
        rows.push(claim);
        fastTrackCount++;
        i++;
      }
      continue;
    }
    if (isHeaderMatch(row, STANDARD_KEYS)) {
      const headers = row.map(norm);
      i++;
      while (i < grid.length) {
        const dataRow = grid[i] ?? [];
        if (isBlank(dataRow)) break;
        if (isAnyHeader(dataRow)) break;
        const claim = buildStandardRow(headers, dataRow, i + 1);
        rows.push(claim);
        standardCount++;
        i++;
      }
      continue;
    }
    i++;
  }

  if (rows.length === 0) {
    warnings.push(
      "No claim rows found — sheet contains only headers. Add at least one row under a Fast Track, Standard, or Customer Portfolio header.",
    );
  }

  return {
    sheetName,
    rows,
    totalRows: rows.length,
    fastTrackCount,
    standardCount,
    portfolioCount,
    customerName,
    warnings,
  };
}

function rowIdFor(parts: (string | undefined)[], sheetRow: number): string {
  for (const p of parts) {
    const v = norm(p);
    if (v) return v;
  }
  return `row-${sheetRow}`;
}

function buildRaw(headers: string[], row: unknown[]): Record<string, string> {
  const raw: Record<string, string> = {};
  headers.forEach((h, idx) => {
    if (h) raw[h] = norm(row[idx]);
  });
  return raw;
}

function buildFastTrackRow(headers: string[], row: unknown[], sheetRow: number): ClaimRow {
  const get = (key: string): string => {
    const idx = headers.findIndex((h) => normKey(h) === normKey(key));
    return idx === -1 ? "" : norm(row[idx]);
  };
  const claimNo = get("CLMNO");
  const policyNo = get("POLNO");
  const plate = get("TPLATE"); // Fast Track only carries TP plate; treat as own-plate proxy if missing
  return {
    rowId: rowIdFor([claimNo, policyNo, plate], sheetRow),
    source: "fast-track",
    sheetRow,
    claimNo: claimNo || undefined,
    policyNo: policyNo || undefined,
    policyExpiry: fmtDate(getRaw(headers, row, "POLICYEXPIRYDT")) || undefined,
    plate: plate || undefined,
    vehicleMakeModel: get("COMMAKEMODEL") || undefined,
    beneficiaryName: get("BENEFICIARYNAME") || undefined,
    tplCustCode: get("TPLCUSTCODE") || undefined,
    chargeNo: get("CHRGNO") || undefined,
    tpPolicyNo: get("TPPOLNO") || undefined,
    tpPlate: plate || undefined,
    multi: get("MULTI") || undefined,
    raw: buildRaw(headers, row),
  };
}

function buildStandardRow(headers: string[], row: unknown[], sheetRow: number): ClaimRow {
  const get = (key: string): string => {
    const idx = headers.findIndex((h) => normKey(h) === normKey(key));
    return idx === -1 ? "" : norm(row[idx]);
  };
  const claimNo = get("Claim No");
  const policyNo = get("Liability Policy No");
  return {
    rowId: rowIdFor([claimNo, policyNo], sheetRow),
    source: "standard",
    sheetRow,
    claimNo: claimNo || undefined,
    eventDate: fmtDate(getRaw(headers, row, "Event Date")) || undefined,
    insuranceCompany: get("Insurance Company") || undefined,
    liabilityPolicyNo: policyNo || undefined,
    policyNo: policyNo || undefined,
    recoveryPaid: toNum(getRaw(headers, row, "Recovery Paid")),
    recoveryOs: toNum(getRaw(headers, row, "Recovery OS")),
    remarks: get("REMARKS") || undefined,
    raw: buildRaw(headers, row),
  };
}

function getRaw(headers: string[], row: unknown[], key: string): unknown {
  const idx = headers.findIndex((h) => normKey(h) === normKey(key));
  return idx === -1 ? "" : row[idx];
}

function buildPortfolioRow(headers: string[], row: unknown[], sheetRow: number): ClaimRow {
  const get = (key: string): string => {
    const idx = headers.findIndex((h) => normKey(h) === normKey(key));
    return idx === -1 ? "" : norm(row[idx]);
  };
  const claimNo = get("Claim No");
  const policyNo = get("Policy Number");
  const plate = get("Vehicle Number");
  const chassis = get("Chassis Number");
  const name = get("Name");
  return {
    rowId: rowIdFor([claimNo, policyNo, plate, chassis], sheetRow),
    source: "portfolio",
    sheetRow,
    claimNo: claimNo || undefined,
    policyNo: policyNo || undefined,
    plate: plate || undefined,
    chassisVin: chassis || undefined,
    engineNumber: get("Engine Number") || undefined,
    policeReportNo: get("Police Report No") || undefined,
    vehicleMakeModel: get("Make/Model") || undefined,
    vehicleYear: get("Year") || undefined,
    vehicleColor: get("Color") || undefined,
    eventDate: fmtDate(getRaw(headers, row, "Event Date")) || undefined,
    insuranceCompany: get("Insurance Company") || undefined,
    recoveryAmount: toNum(getRaw(headers, row, "Recovery Amount")),
    beneficiaryName: name || undefined,
    idNumber: get("ID Number") || undefined,
    raw: buildRaw(headers, row),
  };
}
