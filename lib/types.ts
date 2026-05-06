import type { Lang } from "./i18n";

export type DocumentKind = "police-report" | "mulkiya" | "invoice" | "policy" | "claim-form";
export type DocumentIssuer =
  | "dubai-police"
  | "saeed"
  | "rafid"
  | "moi"
  | "rta"
  | "insurer"
  | "garage"
  | "unknown";

export interface SourceDoc {
  id: string;
  kind: DocumentKind;
  issuer: DocumentIssuer;
  filename: string;
  pageCount: number;
  uploadedAt: Date;
}

export interface FieldSource {
  docId: string;
  page: number;
  bbox?: { x: number; y: number; w: number; h: number };
}

export interface ExtractedField {
  id: string;
  group: DocumentKind;
  key: string;
  label: { en: string; ar: string };
  value: string;
  confidence: number;
  critical: boolean;
  source: FieldSource;
}

export type DamageVerdict = "supports" | "partially-supports" | "does-not-support";
export type PanelMatch = "match" | "unverified" | "mismatch";

export interface DamagePanel {
  id: string;
  label: { en: string; ar: string };
  match: PanelMatch;
  confidence: number;
  bbox: { x: number; y: number; w: number; h: number };
}

export interface DamageImage {
  id: string;
  src: string;
  caption: { en: string; ar: string };
  panels: DamagePanel[];
  imageQuality: number;
  angleScore: number;
}

export interface DamageAssessment {
  vehicle: { make: string; model: string; trim: string };
  verdict: DamageVerdict;
  rationale: { en: string; ar: string };
  images: DamageImage[];
}

export type ReadinessBand = "crimson" | "amber" | "yellow" | "sage";
export type IssueLevel = "blocker" | "warning";

export interface ReadinessIssue {
  id: string;
  level: IssueLevel;
  message: { en: string; ar: string };
}

export interface ReadinessScore {
  value: number;
  band: ReadinessBand;
  issues: ReadinessIssue[];
}

export interface PriorityBreakdown {
  recoveryAmount: number;
  recoveryAge: number;
  evidenceReadiness: number;
  slaBreachRisk: number;
  counterpartyDelay: number;
  disputeAndVisualConfidence: number;
}

export type SlaStatus = "support" | "critical";
export type ClaimStage = "intake" | "review" | "submitted" | "disputed" | "settled";

export interface AuditEntry {
  id: string;
  fieldId: string;
  fieldLabel: { en: string; ar: string };
  originalValue: string;
  finalValue: string;
  source: FieldSource;
  editedBy: string;
  editedAt: Date;
}

export interface Claim {
  id: string;
  reference: string;
  claimant: { name: string; insurer: string };
  atFault: { name: string; insurer: string };
  plate: string;
  chassis: string;
  accidentDate: Date;
  reportedDate: Date;
  agingDays: number;
  recoveryAmount: number;
  invoiceAmount: number;
  currency: "AED";
  owner: string;
  stage: ClaimStage;
  slaStatus: SlaStatus;
  priorityScore: number;
  priorityBreakdown: PriorityBreakdown;
  documents: SourceDoc[];
  fields: ExtractedField[];
  damage: DamageAssessment;
  readiness: ReadinessScore;
  auditTrail: AuditEntry[];
}

export function bilingual(field: { en: string; ar: string }, lang: Lang): string {
  return field[lang];
}
