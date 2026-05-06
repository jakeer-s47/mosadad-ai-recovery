// Match Excel claim manifest rows against PDF extraction results.
//
// Strategy (highest signal first):
//   1. Primary key: Claim # (Excel claimNo  ↔  PDF field key "claim_no")
//   2. Fallback:    Police-report # (Excel chargeNo  ↔  PDF "police_report_no")
//   3. Fallback:    Plate (Excel plate / tpPlate  ↔  PDF "plate")
//
// Once a PDF is matched, compare the rest of the fields and collect
// discrepancies. Status & AI recommendation derive from match key + diff count.

import type { ClassifiedDoc } from "./api";
import type { ClaimRow } from "./excel";

export type MatchStatus = "matched" | "discrepancy" | "partial-key" | "no-document";
export type AiRecommendation = "submit" | "review" | "reject" | "no-document";

// Why a particular Excel value disagrees with the PDF extraction.
// Drives both the colour and the suggestion in the match-results UI.
export type DiffReason =
  | "missing-in-pdf"      // Excel has a value, PDF didn't extract this field
  | "missing-in-excel"    // PDF has a value, Excel cell is empty
  | "near-match"          // Strings differ by ≤2 chars — likely OCR or transcription error
  | "format-difference"   // Same logical value but normalisation collapsed differently
  | "value-mismatch";     // Genuinely different values — manual review required

export interface FieldDiff {
  field: string; // human-readable label
  excelValue: string;
  pdfValue: string;
  reason: DiffReason;
  suggestion: string;
}

export interface MatchedDocument {
  filename: string;
  // How the match was made
  matchedBy: "claim-no" | "police-report-no" | "plate" | "chassis-vin" | "none";
  // 0..1 — how strong the field-level match is
  fieldMatchScore: number;
  fieldsCompared: number;
  fieldsMatched: number;
  diffs: FieldDiff[];
}

export interface MatchResult {
  rowId: string;
  claimRow: ClaimRow;
  status: MatchStatus;
  aiRecommendation: AiRecommendation;
  // 0..1 — overall confidence (mean of best-doc field score, downgraded for fallbacks)
  confidence: number;
  // Joined human-readable summary of all diffs
  discrepancies: string[];
  // Matched docs sorted by score desc; first one is the "best match"
  documents: MatchedDocument[];
}

// ── Normalisers ───────────────────────────────────────────────────────────

function normStr(v: unknown): string {
  return v === null || v === undefined ? "" : String(v).trim();
}

function normPlate(v: unknown): string {
  // Strip "Dubai", emirate prefixes, spaces, dashes, slashes — keep digits + letters.
  return normStr(v)
    .toUpperCase()
    .replace(/\b(DUBAI|ABU\s?DHABI|SHARJAH|AJMAN|RAK|FUJAIRAH|UAE)\b/g, "")
    .replace(/[\s/\\\-]+/g, "");
}

function normClaimNo(v: unknown): string {
  return normStr(v).toUpperCase().replace(/\s+/g, "");
}

function normVin(v: unknown): string {
  return normStr(v).toUpperCase().replace(/[\s\-]+/g, "");
}

function normName(v: unknown): string {
  // Lowercase, collapse whitespace, strip honorifics — for fuzzy human-name comparison.
  return normStr(v)
    .toLowerCase()
    .replace(/^(mr|mrs|ms|dr|eng)\.?\s+/i, "")
    .replace(/\s+/g, " ");
}

function normDate(v: unknown): string {
  // Accept dd/mm/yyyy, yyyy-mm-dd, dd-mm-yyyy → yyyy-mm-dd
  const s = normStr(v);
  if (!s) return "";
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return s;
}

function normAmount(v: unknown): string {
  const n = Number(String(v).replace(/[^\d.\-]/g, ""));
  return Number.isFinite(n) ? n.toFixed(2) : "";
}

function normMakeModel(v: unknown): string {
  return normStr(v).toUpperCase().replace(/\s+/g, " ");
}

// Tiny Levenshtein implementation — used to flag OCR-style near-matches.
function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array(n + 1).fill(0);
  const curr = new Array(n + 1).fill(0);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

function classifyDiff(field: string, excel: string, pdf: string): { reason: DiffReason; suggestion: string } {
  const e = excel.trim();
  const p = pdf.trim();
  if (!p && e) {
    return {
      reason: "missing-in-pdf",
      suggestion: `The PDF didn't carry "${field}". Either the source document doesn't include this field, or the AI missed it — verify against the original.`,
    };
  }
  if (!e && p) {
    return {
      reason: "missing-in-excel",
      suggestion: `The Excel manifest doesn't list "${field}". Update the spreadsheet or accept the PDF value as authoritative.`,
    };
  }
  // Near-match heuristic: distance ≤ 2 on strings ≥ 5 chars long
  const dist = editDistance(e.toLowerCase(), p.toLowerCase());
  const longer = Math.max(e.length, p.length);
  if (longer >= 5 && dist <= 2) {
    return {
      reason: "near-match",
      suggestion: `Values are very close (${dist} character${dist === 1 ? "" : "s"} apart) — likely an OCR misread or a transcription typo. Verify the digit/letter that differs.`,
    };
  }
  // If one fully contains the other, it's a partial / abbreviation issue
  if (longer >= 6 && (e.toLowerCase().includes(p.toLowerCase()) || p.toLowerCase().includes(e.toLowerCase()))) {
    return {
      reason: "format-difference",
      suggestion: `One value is a substring of the other — likely an abbreviation, suffix, or trailing-data difference. Pick whichever spelling is canonical.`,
    };
  }
  return {
    reason: "value-mismatch",
    suggestion: `Excel and PDF report different values for "${field}". This is a hard disagreement — a human must reconcile before submission.`,
  };
}

// ── Field lookups against PDF extraction ──────────────────────────────────
//
// gpt-4o-mini sometimes returns MULTIPLE entries with the same `key` when a
// bundle contains multiple claims — e.g. 5 separate `claim_no` entries (one
// per page). We can't just take the first one or the matcher silently
// ignores 4 out of 5 claims.
//
// Strategy:
//   - `pdfFieldValues(doc, key)` returns every non-empty value for a key.
//   - `pdfBestField(doc, key, target, normalize)` picks the entry that
//     matches the Excel value (so a 5-row manifest pairs each row with the
//     right page), falling back to the first non-empty value.

function pdfFieldValues(doc: ClassifiedDoc, key: string): string[] {
  return doc.fields
    .filter((x) => x.key === key)
    .map((f) => normStr(f.valueNormalized || f.value))
    .filter((v) => v !== "");
}

function pdfBestField(
  doc: ClassifiedDoc,
  key: string,
  target: string,
  normalize: (v: unknown) => string,
): string {
  const candidates = pdfFieldValues(doc, key);
  if (candidates.length === 0) return "";
  if (!target) return candidates[0];
  const t = normalize(target);
  const exact = candidates.find((c) => normalize(c) === t);
  return exact ?? candidates[0];
}

// Back-compat single-value lookup — only used where the target isn't known
// (e.g. `tryMatch` without a primary key context).
function pdfField(doc: ClassifiedDoc, key: string): string {
  return pdfFieldValues(doc, key)[0] ?? "";
}

function pdfFieldConf(doc: ClassifiedDoc, key: string): number {
  const f = doc.fields.find((x) => x.key === key);
  return f?.confidence ?? 0;
}

// ── Per-row matcher ────────────────────────────────────────────────────────

interface FieldComparison {
  label: string;
  excel: string;
  pdf: string;
  matched: boolean;
}

function compareFields(row: ClaimRow, doc: ClassifiedDoc): FieldComparison[] {
  const cmps: FieldComparison[] = [];

  const push = (label: string, excelRaw: string, pdfRaw: string, normFn: (v: unknown) => string) => {
    const e = normFn(excelRaw);
    const p = normFn(pdfRaw);
    if (!e && !p) return; // both blank → not a comparison
    cmps.push({ label, excel: excelRaw, pdf: pdfRaw, matched: !!e && !!p && e === p });
  };

  const policeRef = row.policeReportNo ?? row.chargeNo ?? "";
  push("Claim #",         row.claimNo ?? "",                  pdfBestField(doc, "claim_no",         row.claimNo ?? "",                  normClaimNo), normClaimNo);
  push("Police report #", policeRef,                          pdfBestField(doc, "police_report_no", policeRef,                          normClaimNo), normClaimNo);
  push("Policy #",        row.policyNo ?? "",                 pdfBestField(doc, "policy_no",        row.policyNo ?? "",                 normClaimNo), normClaimNo);
  push("Plate",           row.plate ?? row.tpPlate ?? "",     pdfBestField(doc, "plate",            row.plate ?? row.tpPlate ?? "",     normPlate),   normPlate);
  push("Chassis / VIN",   row.chassisVin ?? "",               pdfBestField(doc, "chassis_vin",      row.chassisVin ?? "",               normVin),     normVin);
  push("Engine #",        row.engineNumber ?? "",             pdfBestField(doc, "engine_number",    row.engineNumber ?? "",             normVin),     normVin);
  push("Accident date",   row.eventDate ?? "",                pdfBestField(doc, "accident_date",    row.eventDate ?? "",                normDate),    normDate);
  push(
    "Vehicle",
    row.vehicleMakeModel ?? "",
    [
      pdfBestField(doc, "vehicle_make",  row.vehicleMakeModel ?? "", normMakeModel),
      pdfBestField(doc, "vehicle_model", row.vehicleMakeModel ?? "", normMakeModel),
    ].filter(Boolean).join(" "),
    normMakeModel,
  );
  push("Insurer",      row.insuranceCompany ?? "", pdfBestField(doc, "claimant_insurer", row.insuranceCompany ?? "", normMakeModel), normMakeModel);
  push("Insured name", row.beneficiaryName ?? "",  pdfBestField(doc, "insured_name",     row.beneficiaryName ?? "",  normName),      normName);
  const excelAmt =
    row.recoveryAmount !== undefined
      ? String(row.recoveryAmount)
      : row.recoveryOs !== undefined || row.recoveryPaid !== undefined
        ? String(row.recoveryOs ?? row.recoveryPaid ?? "")
        : "";
  if (excelAmt) {
    push("Invoice amount", excelAmt, pdfField(doc, "invoice_amount"), normAmount);
  }

  return cmps;
}

function tryMatch(
  row: ClaimRow,
  doc: ClassifiedDoc,
): { matchedBy: MatchedDocument["matchedBy"]; primary: boolean } | null {
  // For each candidate key, check ALL PDF entries — bundles often contain
  // many claim numbers / plates, one per page.
  const anyEqual = (excelVal: string, key: string, normalize: (v: unknown) => string) => {
    const ex = normalize(excelVal);
    if (!ex) return false;
    return pdfFieldValues(doc, key).some((v) => normalize(v) === ex);
  };
  if (anyEqual(row.claimNo ?? "", "claim_no", normClaimNo)) {
    return { matchedBy: "claim-no", primary: true };
  }
  if (anyEqual(row.policeReportNo ?? row.chargeNo ?? "", "police_report_no", normClaimNo)) {
    return { matchedBy: "police-report-no", primary: false };
  }
  if (anyEqual(row.plate ?? row.tpPlate ?? "", "plate", normPlate)) {
    return { matchedBy: "plate", primary: false };
  }
  if (anyEqual(row.chassisVin ?? "", "chassis_vin", normVin)) {
    return { matchedBy: "chassis-vin", primary: false };
  }
  return null;
}

export function matchManifest(rows: ClaimRow[], docs: ClassifiedDoc[]): MatchResult[] {
  return rows.map((row) => matchOne(row, docs));
}

function matchOne(row: ClaimRow, docs: ClassifiedDoc[]): MatchResult {
  const matched: MatchedDocument[] = [];
  let usedPrimary = false;

  for (const doc of docs) {
    const m = tryMatch(row, doc);
    if (!m) continue;
    if (m.primary) usedPrimary = true;

    const cmps = compareFields(row, doc);
    const fieldsCompared = cmps.length;
    const fieldsMatchedN = cmps.filter((c) => c.matched).length;
    const score = fieldsCompared > 0 ? fieldsMatchedN / fieldsCompared : 0;
    const diffs: FieldDiff[] = cmps
      .filter((c) => !c.matched)
      .map((c) => {
        const cls = classifyDiff(c.label, c.excel, c.pdf);
        return {
          field: c.label,
          excelValue: c.excel || "—",
          pdfValue: c.pdf || "—",
          reason: cls.reason,
          suggestion: cls.suggestion,
        };
      });

    matched.push({
      filename: doc.filename,
      matchedBy: m.matchedBy,
      fieldMatchScore: score,
      fieldsCompared,
      fieldsMatched: fieldsMatchedN,
      diffs,
    });
  }

  matched.sort((a, b) => b.fieldMatchScore - a.fieldMatchScore);

  if (matched.length === 0) {
    return {
      rowId: row.rowId,
      claimRow: row,
      status: "no-document",
      aiRecommendation: "no-document",
      confidence: 0,
      discrepancies: [],
      documents: [],
    };
  }

  const best = matched[0];
  const totalDiffs = matched.reduce((s, m) => s + m.diffs.length, 0);
  let status: MatchStatus;
  let rec: AiRecommendation;
  if (totalDiffs === 0 && usedPrimary && best.fieldsCompared >= 2) {
    status = "matched";
    rec = "submit";
  } else if (!usedPrimary) {
    status = "partial-key";
    rec = "review";
  } else {
    status = "discrepancy";
    // Hard reject only if many fields differ on the best doc
    rec = best.fieldsCompared > 0 && best.fieldMatchScore < 0.4 ? "reject" : "review";
  }

  // Confidence: best doc's field-match score, capped down for fallback-key matches
  let confidence = best.fieldMatchScore;
  if (!usedPrimary) confidence = Math.min(confidence, 0.6);

  const discrepancies = best.diffs.map((d) => `${d.field}: Excel "${d.excelValue}" vs PDF "${d.pdfValue}"`);

  return {
    rowId: row.rowId,
    claimRow: row,
    status,
    aiRecommendation: rec,
    confidence,
    discrepancies,
    documents: matched,
  };
}
