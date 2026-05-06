// Client for the Mosadad AI Recovery FastAPI backend.
// Endpoint lives in document_analyser_api.py at the project root.
// Defaults to http://localhost:8001; override via NEXT_PUBLIC_DA_API_URL
// for split deploys.

import type { DocumentKind, DocumentIssuer } from "./types";

const BASE_URL =
  process.env.NEXT_PUBLIC_DA_API_URL?.replace(/\/$/, "") ?? "http://localhost:8001";

export const DA_API_BASE_URL = BASE_URL;

// API kinds and issuers are a superset of the frontend's union types — the
// model may also classify Emirates IDs / "other" docs.
export type ApiDocKind = DocumentKind | "claim-form" | "emirates-id" | "other";
export type ApiDocIssuer = DocumentIssuer | "ica";

export type FieldParty = "claimant" | "at-fault" | "neutral" | "unknown";
export type RoutingStatus = "auto" | "review";

interface ApiField {
  key: string;
  label_en: string;
  label_ar: string;
  value: string | null;
  value_normalized: string | null;
  confidence: number;
  page: number;
  bbox: [number, number, number, number] | null;
  is_critical: boolean;
  party: FieldParty;
  reasoning: string | null;
  routing_status?: RoutingStatus; // computed server-side, post-OpenAI
}

interface ApiResponse {
  kind: ApiDocKind;
  issuer: ApiDocIssuer;
  language: "en" | "ar" | "mixed";
  classification_confidence: number;
  classification_reasoning: string;
  fields: ApiField[];
  validation_warnings: string[];
  invoice_line_items?: string[];
  requires_review?: boolean; // server-side
  summary?: {
    fields_total: number;
    critical_total: number;
    critical_passing: number;
    fields_review: number;
  };
  thresholds?: { critical: number; high: number };
  extracted_at?: string;
  filename: string;
  model: string;
  page_count: number;
  elapsed_seconds: number;
}

export interface ClassifiedDoc {
  filename: string;
  kind: ApiDocKind;
  issuer: ApiDocIssuer;
  language: "en" | "ar" | "mixed";
  classificationConfidence: number;
  classificationReasoning: string;
  fields: {
    key: string;
    label: { en: string; ar: string };
    value: string;
    valueNormalized: string | null;
    confidence: number;
    page: number;
    bbox: [number, number, number, number] | null;
    isCritical: boolean;
    party: FieldParty;
    reasoning: string | null;
    routingStatus: RoutingStatus;
  }[];
  validationWarnings: string[];
  invoiceLineItems: string[];
  requiresReview: boolean;
  summary: {
    fieldsTotal: number;
    criticalTotal: number;
    criticalPassing: number;
    fieldsReview: number;
  };
  thresholds: { critical: number; high: number };
  extractedAt: string;
  pageCount: number;
  elapsedSeconds: number;
  model: string;
}

function adaptClassifiedDoc(api: ApiResponse): ClassifiedDoc {
  return {
    filename: api.filename,
    kind: api.kind,
    issuer: api.issuer,
    language: api.language,
    classificationConfidence: api.classification_confidence,
    classificationReasoning: api.classification_reasoning,
    fields: api.fields.map((f) => ({
      key: f.key,
      label: { en: f.label_en, ar: f.label_ar },
      value: f.value ?? "",
      valueNormalized: f.value_normalized,
      confidence: f.confidence,
      page: f.page,
      bbox: f.bbox,
      isCritical: f.is_critical,
      party: f.party,
      reasoning: f.reasoning,
      routingStatus: f.routing_status ?? (f.confidence >= 0.85 ? "auto" : "review"),
    })),
    validationWarnings: api.validation_warnings ?? [],
    invoiceLineItems: api.invoice_line_items ?? [],
    requiresReview: api.requires_review ?? false,
    summary: {
      fieldsTotal: api.summary?.fields_total ?? api.fields.length,
      criticalTotal: api.summary?.critical_total ?? 0,
      criticalPassing: api.summary?.critical_passing ?? 0,
      fieldsReview: api.summary?.fields_review ?? 0,
    },
    thresholds: api.thresholds ?? { critical: 0.95, high: 0.85 },
    extractedAt: api.extracted_at ?? new Date().toISOString(),
    pageCount: api.page_count,
    elapsedSeconds: api.elapsed_seconds,
    model: api.model,
  };
}

// The backend now does per-page extraction — one OpenAI call per PDF page,
// returned as an array. A single image returns an array of one. Callers
// flatten the per-file arrays into one combined `ClassifiedDoc[]`.
export async function classifyAndExtract(file: File): Promise<ClassifiedDoc[]> {
  const fd = new FormData();
  fd.append("file", file);
  const resp = await fetch(`${BASE_URL}/api/document-analyser/process`, {
    method: "POST",
    body: fd,
  });
  if (!resp.ok) {
    let detail = `${resp.status} ${resp.statusText}`;
    try {
      const j = (await resp.json()) as { detail?: string };
      if (j?.detail) detail = j.detail;
    } catch {
      /* keep status text */
    }
    throw new Error(detail);
  }
  const body = await resp.json();
  // Backend returns ApiResponse[] (per-page). Be tolerant of a single object
  // for forward/backward compatibility.
  const list: ApiResponse[] = Array.isArray(body) ? body : [body];
  return list.map(adaptClassifiedDoc);
}

export async function checkBackendHealth(): Promise<{
  ok: boolean;
  openaiConfigured: boolean;
  model: string;
}> {
  try {
    const resp = await fetch(`${BASE_URL}/health`, { method: "GET" });
    if (!resp.ok) return { ok: false, openaiConfigured: false, model: "" };
    const j = (await resp.json()) as {
      ok?: boolean;
      openai_configured?: boolean;
      model?: string;
    };
    return {
      ok: !!j.ok,
      openaiConfigured: !!j.openai_configured,
      model: j.model ?? "",
    };
  } catch {
    return { ok: false, openaiConfigured: false, model: "" };
  }
}

// ═════════════════════════════════════════════════════════════════════════
// STEP 2 — Visual Damage Intelligence
// ═════════════════════════════════════════════════════════════════════════

export type DamageVerdict = "supports" | "partially-supports" | "does-not-support";
export type DamageType =
  | "dent" | "scratch" | "crack" | "break" | "shatter"
  | "missing" | "deformation" | "burn" | "other";
export type DamageSeverity = "minor" | "major" | "total-loss";
export type PanelMatch = "match" | "unverified" | "mismatch" | "not-on-invoice";

interface ApiDamagePanel {
  label_en: string;
  label_ar: string;
  panel_key: string;
  bbox: [number, number, number, number] | null;
  damage_type: DamageType;
  severity: DamageSeverity;
  match: PanelMatch;
  confidence: number;
  reasoning: string | null;
}

interface ApiDamageImage {
  image_index: number;
  image_quality: number;
  angle_score: number;
  context: string;
  panels: ApiDamagePanel[];
}

interface ApiDamageResponse {
  vehicle: {
    make: string | null;
    model: string | null;
    trim: string | null;
    make_model_confidence: number;
  };
  images: ApiDamageImage[];
  verdict: DamageVerdict;
  rationale: string;
  validation_warnings: string[];
  summary?: {
    images: number;
    panels_total: number;
    panels_match: number;
    panels_unverified: number;
    panels_mismatch: number;
    panels_not_on_invoice: number;
  };
  requires_review?: boolean;
  filenames: string[];
  model: string;
  page_count: number;
  elapsed_seconds: number;
  extracted_at: string;
  invoice_items_used: string[];
}

export interface DamagePanelResult {
  labelEn: string;
  labelAr: string;
  panelKey: string;
  bbox: [number, number, number, number] | null;
  damageType: DamageType;
  severity: DamageSeverity;
  match: PanelMatch;
  confidence: number;
  reasoning: string | null;
}

export interface DamageImageResult {
  imageIndex: number;
  imageQuality: number;
  angleScore: number;
  context: string;
  panels: DamagePanelResult[];
}

export interface DamageAnalysis {
  vehicle: {
    make: string | null;
    model: string | null;
    trim: string | null;
    makeModelConfidence: number;
  };
  images: DamageImageResult[];
  verdict: DamageVerdict;
  rationale: string;
  validationWarnings: string[];
  summary: {
    images: number;
    panelsTotal: number;
    panelsMatch: number;
    panelsUnverified: number;
    panelsMismatch: number;
    panelsNotOnInvoice: number;
  };
  requiresReview: boolean;
  filenames: string[];
  model: string;
  pageCount: number;
  elapsedSeconds: number;
  extractedAt: string;
  invoiceItemsUsed: string[];
}

// ═════════════════════════════════════════════════════════════════════════
// STEP 3 — Evidence Readiness Checker
// ═════════════════════════════════════════════════════════════════════════

export type ReadinessBand = "sage" | "yellow" | "amber" | "crimson";
export type ReadinessStatus = "ready" | "ready-with-warnings" | "blocked";
export type ReadinessSeverity = "blocker" | "warning";

export interface ReadinessIssue {
  key: string;
  severity: ReadinessSeverity;
  message: string;
  weight: number;
  field: string | null;
  suggestion: string | null;
}

export interface RuleTraceEntry {
  rule: string;
  passed: boolean | null; // null = skipped (insufficient input)
  values?: Record<string, unknown>;
  note?: string;
}

export interface ReadinessReport {
  score: number;
  band: ReadinessBand;
  status: ReadinessStatus;
  blockers: ReadinessIssue[];
  warnings: ReadinessIssue[];
  ruleTrace: RuleTraceEntry[];
  submissionAllowed: boolean;
  rulesVersion: string;
  extractedAt: string;
  summary: {
    blockersCount: number;
    warningsCount: number;
    rulesEvaluated: number;
    rulesPassed: number;
    rulesFailed: number;
    rulesSkipped: number;
  };
}

interface ApiReadinessIssue {
  key: string;
  severity: ReadinessSeverity;
  message: string;
  weight: number;
  field: string | null;
  suggestion: string | null;
}

interface ApiReadinessResponse {
  score: number;
  band: ReadinessBand;
  status: ReadinessStatus;
  blockers: ApiReadinessIssue[];
  warnings: ApiReadinessIssue[];
  rule_trace: RuleTraceEntry[];
  submission_allowed: boolean;
  rules_version: string;
  extracted_at: string;
  summary: {
    blockers_count: number;
    warnings_count: number;
    rules_evaluated: number;
    rules_passed: number;
    rules_failed: number;
    rules_skipped: number;
  };
}

/** Convert front-end ClassifiedDoc + DamageAnalysis back into the
 *  snake-case shape the rule engine expects. */
function classifiedDocToApi(d: ClassifiedDoc): Record<string, unknown> {
  return {
    filename: d.filename,
    kind: d.kind,
    requires_review: d.requiresReview,
    invoice_line_items: d.invoiceLineItems,
    validation_warnings: d.validationWarnings,
    fields: d.fields.map((f) => ({
      key: f.key,
      value: f.value,
      value_normalized: f.valueNormalized,
    })),
  };
}

function damageToApi(d: DamageAnalysis): Record<string, unknown> {
  return {
    verdict: d.verdict,
    rationale: d.rationale,
    summary: {
      panels_match: d.summary.panelsMatch,
      panels_unverified: d.summary.panelsUnverified,
      panels_mismatch: d.summary.panelsMismatch,
      panels_not_on_invoice: d.summary.panelsNotOnInvoice,
    },
  };
}

export async function checkReadiness(
  documents: ClassifiedDoc[],
  damage: DamageAnalysis | null,
  recoveryAmount?: string,
): Promise<ReadinessReport> {
  const body = {
    documents: documents.map(classifiedDocToApi),
    damage: damage ? damageToApi(damage) : null,
    recovery_amount: recoveryAmount ?? null,
  };
  const resp = await fetch(`${BASE_URL}/api/document-analyser/check-readiness`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    let detail = `${resp.status} ${resp.statusText}`;
    try {
      const j = (await resp.json()) as { detail?: string };
      if (j?.detail) detail = j.detail;
    } catch {
      /* keep status text */
    }
    throw new Error(detail);
  }
  const api = (await resp.json()) as ApiReadinessResponse;
  return {
    score: api.score,
    band: api.band,
    status: api.status,
    blockers: api.blockers,
    warnings: api.warnings,
    ruleTrace: api.rule_trace,
    submissionAllowed: api.submission_allowed,
    rulesVersion: api.rules_version,
    extractedAt: api.extracted_at,
    summary: {
      blockersCount: api.summary.blockers_count,
      warningsCount: api.summary.warnings_count,
      rulesEvaluated: api.summary.rules_evaluated,
      rulesPassed: api.summary.rules_passed,
      rulesFailed: api.summary.rules_failed,
      rulesSkipped: api.summary.rules_skipped,
    },
  };
}

export async function analyzeDamage(
  files: File[],
  options: { invoiceItems?: string[]; vehicleHint?: string } = {},
): Promise<DamageAnalysis> {
  if (!files.length) throw new Error("no photos supplied");
  const fd = new FormData();
  for (const f of files) fd.append("files", f);
  fd.append("invoice_items", JSON.stringify(options.invoiceItems ?? []));
  if (options.vehicleHint) fd.append("vehicle_hint", options.vehicleHint);

  const resp = await fetch(`${BASE_URL}/api/document-analyser/analyze-damage`, {
    method: "POST",
    body: fd,
  });
  if (!resp.ok) {
    let detail = `${resp.status} ${resp.statusText}`;
    try {
      const j = (await resp.json()) as { detail?: string };
      if (j?.detail) detail = j.detail;
    } catch {
      /* keep status text */
    }
    throw new Error(detail);
  }
  const api = (await resp.json()) as ApiDamageResponse;
  return {
    vehicle: {
      make: api.vehicle.make,
      model: api.vehicle.model,
      trim: api.vehicle.trim,
      makeModelConfidence: api.vehicle.make_model_confidence,
    },
    images: api.images.map((img) => ({
      imageIndex: img.image_index,
      imageQuality: img.image_quality,
      angleScore: img.angle_score,
      context: img.context,
      panels: img.panels.map((p) => ({
        labelEn: p.label_en,
        labelAr: p.label_ar,
        panelKey: p.panel_key,
        bbox: p.bbox,
        damageType: p.damage_type,
        severity: p.severity,
        match: p.match,
        confidence: p.confidence,
        reasoning: p.reasoning,
      })),
    })),
    verdict: api.verdict,
    rationale: api.rationale,
    validationWarnings: api.validation_warnings ?? [],
    summary: {
      images: api.summary?.images ?? api.images.length,
      panelsTotal: api.summary?.panels_total ?? 0,
      panelsMatch: api.summary?.panels_match ?? 0,
      panelsUnverified: api.summary?.panels_unverified ?? 0,
      panelsMismatch: api.summary?.panels_mismatch ?? 0,
      panelsNotOnInvoice: api.summary?.panels_not_on_invoice ?? 0,
    },
    requiresReview: api.requires_review ?? false,
    filenames: api.filenames,
    model: api.model,
    pageCount: api.page_count,
    elapsedSeconds: api.elapsed_seconds,
    extractedAt: api.extracted_at,
    invoiceItemsUsed: api.invoice_items_used ?? [],
  };
}
