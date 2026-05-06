"use client";

import { useMemo, useState } from "react";
import { ChevronRight, FileText, Check, AlertTriangle } from "lucide-react";
import { useI18n, fmtNum } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { ConfidenceBadge } from "./confidence-badge";
import { DocumentPill } from "./document-pill";
import type { ClassifiedDoc, RoutingStatus } from "@/lib/api";
import type { DocumentKind, DocumentIssuer } from "@/lib/types";

// Status badge — driven by actual pass/fail, not just the field type.
//   - critical-type field that ALSO needs review → red "REVIEW" alarm
//   - critical-type field that's auto-passing      → muted "REQUIRED" tag
//   - non-critical field that needs review         → yellow "REVIEW" tag
//   - non-critical, auto                            → no badge (clean row)
function FieldStatusBadge({
  isCritical,
  routingStatus,
}: {
  isCritical: boolean;
  routingStatus: RoutingStatus;
}) {
  const needsReview = routingStatus === "review";
  if (needsReview && isCritical) {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm bg-critical/15 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wider text-critical">
        <AlertTriangle className="h-3 w-3" />
        Review
      </span>
    );
  }
  if (needsReview) {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm bg-warning/20 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wider text-warning-foreground">
        <AlertTriangle className="h-3 w-3" />
        Review
      </span>
    );
  }
  if (isCritical) {
    return (
      <span className="inline-flex items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        <Check className="h-3 w-3" />
        Required
      </span>
    );
  }
  return null;
}

const VALID_KINDS = new Set<DocumentKind>([
  "police-report",
  "mulkiya",
  "invoice",
  "policy",
  "claim-form",
]);
const VALID_ISSUERS = new Set<DocumentIssuer>([
  "dubai-police",
  "saeed",
  "rafid",
  "moi",
  "rta",
  "insurer",
  "garage",
  "unknown",
]);

function safeKind(k: string): DocumentKind {
  return VALID_KINDS.has(k as DocumentKind) ? (k as DocumentKind) : "claim-form";
}
function safeIssuer(i: string): DocumentIssuer {
  return VALID_ISSUERS.has(i as DocumentIssuer) ? (i as DocumentIssuer) : "unknown";
}

export function ExtractionTable({ docs }: { docs: ClassifiedDoc[] }) {
  const { t, lang } = useI18n();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const allRows = useMemo(() => {
    const out: { docIdx: number; doc: ClassifiedDoc; field: ClassifiedDoc["fields"][number] }[] = [];
    docs.forEach((doc, docIdx) => {
      doc.fields.forEach((f) => out.push({ docIdx, doc, field: f }));
    });
    return out;
  }, [docs]);

  if (docs.length === 0 || allRows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        {t.documentAnalyser.wizard.s1.table.empty}
      </div>
    );
  }

  const toggle = (id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-3">
      {docs.map((doc, docIdx) => {
        const docId = `doc-${docIdx}`;
        const isOpen = expanded.has(docId) || docs.length === 1;
        const kind = safeKind(doc.kind);
        const issuer = safeIssuer(doc.issuer);
        const criticalCount = doc.fields.filter((f) => f.isCritical).length;

        return (
          <div key={docId} className="overflow-hidden rounded-xl border border-border bg-card">
            <button
              type="button"
              onClick={() => toggle(docId)}
              className="flex w-full flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 text-start transition-colors hover:bg-secondary/40 sm:px-4"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <DocumentPill kind={kind} issuer={issuer} />
                <span className="truncate font-mono text-sm text-muted-foreground sm:text-xs">
                  {doc.filename}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground sm:gap-3 sm:text-xs">
                <span className="whitespace-nowrap">
                  {fmtNum(doc.fields.length, lang)} {t.documentAnalyser.wizard.s1.table.fields}
                </span>
                <span className="whitespace-nowrap text-critical">
                  · {fmtNum(criticalCount, lang)} {t.documentAnalyser.wizard.s1.table.critical}
                </span>
                <ConfidenceBadge confidence={doc.classificationConfidence} />
                <ChevronRight
                  className={cn(
                    "h-4 w-4 text-muted-foreground transition-transform",
                    isOpen && "rotate-90",
                  )}
                />
              </div>
            </button>

            {isOpen && (
              <div className="overflow-x-auto border-t border-border">
                <table className="w-full text-base">
                  <thead className="bg-secondary/40 text-sm uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="hidden px-3 py-2 text-start font-semibold md:table-cell">{t.documentAnalyser.wizard.s1.table.colKey}</th>
                      <th className="px-3 py-2 text-start font-semibold">{t.documentAnalyser.wizard.s1.table.colLabel}</th>
                      <th className="px-3 py-2 text-start font-semibold">{t.documentAnalyser.wizard.s1.table.colValue}</th>
                      <th className="px-3 py-2 text-start font-semibold">{t.documentAnalyser.wizard.s1.table.colConfidence}</th>
                      <th className="hidden px-3 py-2 text-start font-semibold sm:table-cell">{t.documentAnalyser.wizard.s1.table.colPage}</th>
                      <th className="hidden px-3 py-2 text-start font-semibold sm:table-cell">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {doc.fields.map((f, i) => (
                      <tr key={`${docId}-${i}`} className="bg-card transition-colors hover:bg-secondary/30">
                        <td className="hidden px-3 py-2 font-mono text-sm text-muted-foreground md:table-cell">{f.key}</td>
                        <td className="px-3 py-2">
                          <div className="break-words">{f.label[lang]}</div>
                          <div className="mt-0.5 text-xs text-muted-foreground sm:hidden">
                            p.{f.page}
                            {f.routingStatus === "review" && <span className="ms-1 font-bold text-critical">· review</span>}
                            {f.isCritical && f.routingStatus !== "review" && <span className="ms-1 text-muted-foreground">· required</span>}
                          </div>
                        </td>
                        <td className="px-3 py-2 font-mono">
                          <div className="break-all">{f.value || <span className="text-muted-foreground">—</span>}</div>
                          {f.valueNormalized && f.valueNormalized !== f.value && (
                            <div className="mt-0.5 break-all text-xs text-muted-foreground">
                              → {f.valueNormalized}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <ConfidenceBadge confidence={f.confidence} />
                        </td>
                        <td className="hidden px-3 py-2 font-mono text-muted-foreground sm:table-cell">p.{f.page}</td>
                        <td className="hidden px-3 py-2 sm:table-cell">
                          <FieldStatusBadge isCritical={f.isCritical} routingStatus={f.routingStatus} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
