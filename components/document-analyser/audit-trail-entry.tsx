"use client";

import { ArrowRight, User, Clock } from "lucide-react";
import { useI18n, fmtDate, fmtTime } from "@/lib/i18n";
import type { AuditEntry, SourceDoc } from "@/lib/types";
import { SourceLink } from "./source-link";

export function AuditTrailEntryRow({ entry, docs }: { entry: AuditEntry; docs: SourceDoc[] }) {
  const { t, lang } = useI18n();
  return (
    <div className="grid gap-3 rounded-lg border border-border bg-card p-3 md:grid-cols-[1.4fr_2fr_1fr]">
      <div>
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {t.documentAnalyser.audit.columns.field}
        </div>
        <div className="mt-1 text-sm font-semibold">{entry.fieldLabel[lang]}</div>
        <div className="mt-1">
          <SourceLink source={entry.source} docs={docs} />
        </div>
      </div>
      <div className="flex items-center gap-3 text-sm">
        <div className="flex-1 min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {t.documentAnalyser.audit.columns.original}
          </div>
          <div className="mt-1 break-words font-mono text-xs text-muted-foreground line-through">
            {entry.originalValue}
          </div>
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground rtl:rotate-180" />
        <div className="flex-1 min-w-0">
          <div className="text-[10px] uppercase tracking-wider text-warning-foreground">
            {t.documentAnalyser.audit.columns.final}
          </div>
          <div className="mt-1 break-words font-mono text-xs font-semibold">{entry.finalValue}</div>
        </div>
      </div>
      <div className="space-y-1 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <User className="h-3 w-3" />
          <span className="truncate">{entry.editedBy}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Clock className="h-3 w-3" />
          <span>
            {fmtDate(entry.editedAt, lang)} · {fmtTime(entry.editedAt, lang)}
          </span>
        </div>
      </div>
    </div>
  );
}
