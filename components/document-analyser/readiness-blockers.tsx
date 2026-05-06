"use client";

import { Octagon, AlertTriangle, CircleCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { ReadinessIssue } from "@/lib/types";

export function ReadinessBlockers({ issues }: { issues: ReadinessIssue[] }) {
  const { t, lang } = useI18n();
  const blockers = issues.filter((i) => i.level === "blocker");
  const warnings = issues.filter((i) => i.level === "warning");

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section>
        <div className="mb-2 flex items-center gap-2 text-sm font-bold text-critical">
          <Octagon className="h-4 w-4 fill-critical text-critical-foreground" />
          {t.documentAnalyser.readiness.blockers}
        </div>
        {blockers.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success">
            <CircleCheck className="h-4 w-4" />
            {t.documentAnalyser.readiness.noBlockers}
          </div>
        ) : (
          <ul className="space-y-2">
            {blockers.map((b) => (
              <li
                key={b.id}
                className="flex items-start gap-2 rounded-lg border border-critical/30 bg-critical/5 p-3 text-sm"
              >
                <Octagon className="mt-0.5 h-4 w-4 shrink-0 fill-critical text-critical-foreground" />
                <span>{b.message[lang]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center gap-2 text-sm font-bold text-warning-foreground">
          <AlertTriangle className="h-4 w-4" />
          {t.documentAnalyser.readiness.warnings}
        </div>
        {warnings.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/5 p-3 text-sm text-success">
            <CircleCheck className="h-4 w-4" />
            {t.documentAnalyser.readiness.noWarnings}
          </div>
        ) : (
          <ul className="space-y-2">
            {warnings.map((w) => (
              <li
                key={w.id}
                className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 p-3 text-sm"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-foreground" />
                <span>{w.message[lang]}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
