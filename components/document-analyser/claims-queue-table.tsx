"use client";

import Link from "next/link";
import { ChevronRight, AlertCircle, CircleCheck } from "lucide-react";
import { useI18n, fmtNum } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { Claim } from "@/lib/types";

function scoreColor(score: number): string {
  if (score >= 80) return "bg-critical text-critical-foreground";
  if (score >= 60) return "bg-warning text-warning-foreground";
  if (score >= 40) return "bg-orange-500 text-white";
  return "bg-success text-success-foreground";
}

export function ClaimsQueueTable({ claims }: { claims: Claim[] }) {
  const { t, lang } = useI18n();

  if (!claims.length) {
    return (
      <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        {t.documentAnalyser.queue.empty}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <table className="w-full text-sm">
        <thead className="bg-secondary/40 text-[11px] uppercase tracking-wider text-muted-foreground">
          <tr>
            <th className="px-4 py-2 text-start font-semibold">
              {t.documentAnalyser.queue.columns.claim}
            </th>
            <th className="px-4 py-2 text-start font-semibold">
              {t.documentAnalyser.queue.columns.score}
            </th>
            <th className="px-4 py-2 text-start font-semibold">
              {t.documentAnalyser.queue.columns.aging}
            </th>
            <th className="px-4 py-2 text-start font-semibold">
              {t.documentAnalyser.queue.columns.sla}
            </th>
            <th className="px-4 py-2 text-start font-semibold">
              {t.documentAnalyser.queue.columns.owner}
            </th>
            <th className="px-4 py-2 text-end font-semibold">
              {t.documentAnalyser.queue.columns.action}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {claims.map((c) => (
            <tr key={c.id} className="bg-card transition-colors hover:bg-secondary/30">
              <td className="px-4 py-3">
                <div className="font-mono text-xs font-semibold">{c.reference}</div>
                <div className="text-[11px] text-muted-foreground">
                  {c.claimant.insurer} ↔ {c.atFault.insurer}
                </div>
              </td>
              <td className="px-4 py-3">
                <span
                  className={cn(
                    "grid h-7 w-7 place-items-center rounded-full font-mono text-xs font-bold tabular-nums",
                    scoreColor(c.priorityScore),
                  )}
                >
                  {c.priorityScore}
                </span>
              </td>
              <td className="px-4 py-3 font-mono tabular-nums">{fmtNum(c.agingDays, lang)}</td>
              <td className="px-4 py-3">
                {c.slaStatus === "critical" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-critical/15 px-2 py-0.5 text-[11px] font-semibold text-critical">
                    <AlertCircle className="h-3 w-3" />
                    {t.documentAnalyser.queue.slaCritical}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[11px] font-semibold text-success">
                    <CircleCheck className="h-3 w-3" />
                    {t.documentAnalyser.queue.slaSupport}
                  </span>
                )}
              </td>
              <td className="px-4 py-3 text-xs">{c.owner}</td>
              <td className="px-4 py-3 text-end">
                <Link
                  href={`/claims/${c.id}`}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-secondary"
                >
                  {t.documentAnalyser.queue.actionOpen}
                  <ChevronRight className="h-3 w-3 rtl:rotate-180" />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
