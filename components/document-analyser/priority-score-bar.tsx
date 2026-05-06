"use client";

import { useI18n } from "@/lib/i18n";
import { PRIORITY_LEGEND } from "@/lib/mock-data";

const COLORS = [
  "bg-primary",
  "bg-info",
  "bg-success",
  "bg-warning",
  "bg-orange-500",
  "bg-critical",
];

export function PriorityScoreBar() {
  const { t, lang } = useI18n();
  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold text-muted-foreground">
        {t.documentAnalyser.queue.weightsTitle}
      </div>
      <div className="flex h-3 w-full overflow-hidden rounded-md border border-border">
        {PRIORITY_LEGEND.map((seg, i) => (
          <div
            key={seg.key}
            className={COLORS[i]}
            style={{ width: `${seg.weight}%` }}
            title={`${seg.label[lang]} (${seg.weight}%)`}
          />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] md:grid-cols-3 lg:grid-cols-6">
        {PRIORITY_LEGEND.map((seg, i) => (
          <li key={seg.key} className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-sm ${COLORS[i]}`} />
            <span className="text-muted-foreground">
              {seg.label[lang]} <span className="font-mono text-foreground">{seg.weight}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
