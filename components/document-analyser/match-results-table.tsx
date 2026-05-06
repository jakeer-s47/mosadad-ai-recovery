"use client";

import {
  Check,
  AlertTriangle,
  X,
  FileQuestion,
  ChevronRight,
  Eye,
  HelpCircle,
  Info,
  ScanEye,
} from "lucide-react";
import { Fragment, useState } from "react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import type { MatchResult, MatchStatus, AiRecommendation, DiffReason } from "@/lib/match";

const STATUS_STYLE: Record<MatchStatus, { wrap: string; icon: typeof Check; label: keyof typeof STATUS_KEYS }> = {
  matched: { wrap: "bg-success/15 text-success border-success/30", icon: Check, label: "matched" },
  discrepancy: { wrap: "bg-warning/20 text-warning-foreground border-warning/40", icon: AlertTriangle, label: "discrepancy" },
  "partial-key": { wrap: "bg-orange-500/15 text-orange-500 border-orange-500/40", icon: AlertTriangle, label: "partialKey" },
  "no-document": { wrap: "bg-critical/15 text-critical border-critical/30", icon: FileQuestion, label: "noDocument" },
};

const STATUS_KEYS = {
  matched: "matched",
  discrepancy: "discrepancy",
  partialKey: "partialKey",
  noDocument: "noDocument",
} as const;

const REC_STYLE: Record<AiRecommendation, { wrap: string; key: keyof typeof REC_KEYS }> = {
  submit: { wrap: "bg-success text-success-foreground", key: "submit" },
  review: { wrap: "bg-warning text-warning-foreground", key: "review" },
  reject: { wrap: "bg-critical text-critical-foreground", key: "reject" },
  "no-document": { wrap: "bg-muted text-muted-foreground", key: "noDocument" },
};

const REC_KEYS = {
  submit: "submit",
  review: "review",
  reject: "reject",
  noDocument: "noDocument",
} as const;

export function MatchResultsTable({ results }: { results: MatchResult[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState<Set<string>>(new Set());

  if (results.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        {t.documentAnalyser.wizard.s1.match.empty}
      </div>
    );
  }

  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const summary = {
    matched: results.filter((r) => r.status === "matched").length,
    discrepancy: results.filter((r) => r.status === "discrepancy").length,
    partial: results.filter((r) => r.status === "partial-key").length,
    missing: results.filter((r) => r.status === "no-document").length,
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        <SummaryChip label={t.documentAnalyser.wizard.s1.match.summaryMatched} value={summary.matched} tone="success" />
        <SummaryChip label={t.documentAnalyser.wizard.s1.match.summaryDiscrepancy} value={summary.discrepancy} tone="warning" />
        <SummaryChip label={t.documentAnalyser.wizard.s1.match.summaryPartial} value={summary.partial} tone="orange" />
        <SummaryChip label={t.documentAnalyser.wizard.s1.match.summaryMissing} value={summary.missing} tone="critical" />
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-base">
          <thead className="bg-secondary/40 text-sm uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="w-8 px-2 py-2"></th>
              <th className="px-3 py-2 text-start font-semibold">{t.documentAnalyser.wizard.s1.match.colClaim}</th>
              <th className="px-3 py-2 text-start font-semibold">{t.documentAnalyser.wizard.s1.match.colStatus}</th>
              <th className="hidden px-3 py-2 text-start font-semibold sm:table-cell">{t.documentAnalyser.wizard.s1.match.colRecommendation}</th>
              <th className="hidden px-3 py-2 text-start font-semibold sm:table-cell">{t.documentAnalyser.wizard.s1.match.colConfidence}</th>
              <th className="hidden px-3 py-2 text-start font-semibold md:table-cell">{t.documentAnalyser.wizard.s1.match.colDiscrepancies}</th>
              <th className="hidden px-3 py-2 text-start font-semibold lg:table-cell">{t.documentAnalyser.wizard.s1.match.colDocument}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {results.map((r) => {
              const isOpen = open.has(r.rowId);
              const StatusIcon = STATUS_STYLE[r.status].icon;
              const statusLabel = t.documentAnalyser.wizard.s1.match.status[STATUS_STYLE[r.status].label];
              const recLabel = t.documentAnalyser.wizard.s1.match.recommendation[REC_STYLE[r.aiRecommendation].key];
              const best = r.documents[0];
              return (
                <Fragment key={r.rowId}>
                  <tr
                    onClick={() => toggle(r.rowId)}
                    className="cursor-pointer bg-card transition-colors hover:bg-secondary/30"
                  >
                    <td className="px-2 py-2">
                      <ChevronRight
                        className={cn(
                          "h-3.5 w-3.5 text-muted-foreground transition-transform",
                          isOpen && "rotate-90",
                        )}
                      />
                    </td>
                    <td className="px-3 py-2 font-mono font-semibold">
                      {r.claimRow.claimNo ?? r.claimRow.policyNo ?? r.claimRow.plate ?? `Row ${r.claimRow.sheetRow}`}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-sm font-bold uppercase tracking-wider",
                          STATUS_STYLE[r.status].wrap,
                        )}
                      >
                        <StatusIcon className="h-3 w-3" />
                        {statusLabel}
                      </span>
                    </td>
                    <td className="hidden px-3 py-2 sm:table-cell">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-md px-2 py-0.5 text-sm font-bold uppercase tracking-wider",
                          REC_STYLE[r.aiRecommendation].wrap,
                        )}
                      >
                        {recLabel}
                      </span>
                    </td>
                    <td className="hidden px-3 py-2 font-mono tabular-nums sm:table-cell">
                      {r.documents.length > 0 ? `${Math.round(r.confidence * 100)}%` : "—"}
                    </td>
                    <td className="hidden px-3 py-2 md:table-cell">
                      {r.discrepancies.length === 0 ? (
                        r.status === "matched" ? (
                          <span className="text-success">{t.documentAnalyser.wizard.s1.match.noDiff}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )
                      ) : (
                        <span className="rounded-md bg-warning/20 px-1.5 py-0.5 font-mono text-xs font-bold text-warning-foreground">
                          {r.discrepancies.length}
                        </span>
                      )}
                    </td>
                    <td className="hidden px-3 py-2 font-mono text-xs text-muted-foreground lg:table-cell">
                      {best ? best.filename : <span>—</span>}
                      {r.documents.length > 1 && (
                        <span className="ms-1 text-muted-foreground">
                          (+{r.documents.length - 1})
                        </span>
                      )}
                    </td>
                  </tr>
                  {isOpen && (
                    <tr className="bg-secondary/20">
                      <td></td>
                      <td colSpan={6} className="px-3 py-3">
                        {/* On mobile the hidden columns surface here in the expand panel */}
                        <div className="mb-3 grid grid-cols-2 gap-2 text-sm sm:hidden">
                          <MobileFact label={t.documentAnalyser.wizard.s1.match.colRecommendation} value={recLabel} />
                          <MobileFact label={t.documentAnalyser.wizard.s1.match.colConfidence} value={r.documents.length > 0 ? `${Math.round(r.confidence * 100)}%` : "—"} />
                          <MobileFact label={t.documentAnalyser.wizard.s1.match.colDiscrepancies} value={r.discrepancies.length === 0 ? "0" : String(r.discrepancies.length)} />
                          <MobileFact label={t.documentAnalyser.wizard.s1.match.colDocument} value={best?.filename ?? "—"} mono />
                        </div>
                        <DetailRow result={r} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// Visual styling per diff reason — colour, icon, and short label.
const REASON_STYLE: Record<
  DiffReason,
  { tone: "warning" | "critical" | "info" | "muted"; icon: typeof Eye; label: string }
> = {
  "missing-in-pdf":   { tone: "muted",    icon: HelpCircle, label: "Missing in PDF" },
  "missing-in-excel": { tone: "muted",    icon: HelpCircle, label: "Missing in Excel" },
  "near-match":       { tone: "warning",  icon: ScanEye,    label: "Near match (likely OCR)" },
  "format-difference":{ tone: "info",     icon: Info,       label: "Format difference" },
  "value-mismatch":   { tone: "critical", icon: AlertTriangle, label: "Hard mismatch" },
};

const TONE_CLASSES: Record<
  "warning" | "critical" | "info" | "muted",
  { wrap: string; pill: string; icon: string }
> = {
  warning:  { wrap: "border-warning/40 bg-warning/5",      pill: "bg-warning/20 text-warning-foreground",   icon: "text-warning-foreground" },
  critical: { wrap: "border-critical/40 bg-critical/5",    pill: "bg-critical/15 text-critical",            icon: "text-critical" },
  info:     { wrap: "border-info/40 bg-info/5",            pill: "bg-info/15 text-info",                    icon: "text-info" },
  muted:    { wrap: "border-border bg-muted/30",           pill: "bg-muted text-muted-foreground",          icon: "text-muted-foreground" },
};

function DetailRow({ result }: { result: MatchResult }) {
  const { t } = useI18n();
  if (result.documents.length === 0) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-critical/30 bg-critical/5 p-3 text-sm text-critical">
        <X className="mt-0.5 h-4 w-4 shrink-0" />
        <span>{t.documentAnalyser.wizard.s1.match.noDocFound}</span>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {result.documents.map((d, i) => (
        <div key={i} className="rounded-lg border border-border bg-card p-3 sm:p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="font-mono text-xs font-semibold sm:text-sm">{d.filename}</div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground sm:text-xs">
              <span className="rounded bg-info/15 px-1.5 py-0.5 font-bold uppercase tracking-wider text-info">
                {t.documentAnalyser.wizard.s1.match.matchedBy}: {d.matchedBy}
              </span>
              <span className="font-mono tabular-nums">
                {d.fieldsMatched}/{d.fieldsCompared} {t.documentAnalyser.wizard.s1.match.fieldsMatched}
              </span>
            </div>
          </div>
          {d.diffs.length > 0 ? (
            <ul className="space-y-2">
              {d.diffs.map((diff, j) => {
                const style = REASON_STYLE[diff.reason];
                const tone = TONE_CLASSES[style.tone];
                const Icon = style.icon;
                return (
                  <li key={j} className={cn("rounded-lg border p-3", tone.wrap)}>
                    {/* Field name + reason badge */}
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Icon className={cn("h-4 w-4 shrink-0", tone.icon)} />
                        <span className="text-sm font-bold">{diff.field}</span>
                      </div>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold uppercase tracking-wider",
                          tone.pill,
                        )}
                      >
                        {style.label}
                      </span>
                    </div>
                    {/* Side-by-side values */}
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="rounded-md border border-border bg-background px-2.5 py-1.5">
                        <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Excel</div>
                        <div className="mt-0.5 break-all font-mono text-sm">{diff.excelValue}</div>
                      </div>
                      <div className="rounded-md border border-border bg-background px-2.5 py-1.5">
                        <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">PDF</div>
                        <div className="mt-0.5 break-all font-mono text-sm">{diff.pdfValue}</div>
                      </div>
                    </div>
                    {/* Why + what-to-do */}
                    <div className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                      <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>{diff.suggestion}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex items-center gap-2 text-sm text-success">
              <Check className="h-4 w-4" />
              {t.documentAnalyser.wizard.s1.match.allFieldsMatched}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function MobileFact({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="rounded-md border border-border bg-card px-2 py-1.5">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn("mt-0.5 truncate", mono && "font-mono")}>{value}</div>
    </div>
  );
}

function SummaryChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "success" | "warning" | "critical" | "orange";
}) {
  const styles = {
    success: "bg-success/10 text-success border-success/30",
    warning: "bg-warning/15 text-warning-foreground border-warning/40",
    critical: "bg-critical/10 text-critical border-critical/30",
    orange: "bg-orange-500/10 text-orange-500 border-orange-500/40",
  } as const;
  return (
    <div className={cn("flex items-center justify-between rounded-lg border px-3 py-2", styles[tone])}>
      <span className="text-xs font-bold uppercase tracking-wider">{label}</span>
      <span className="font-mono text-base font-bold tabular-nums">{value}</span>
    </div>
  );
}
