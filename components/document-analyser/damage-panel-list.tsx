"use client";

import { Check, AlertTriangle, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { DamagePanel, PanelMatch } from "@/lib/types";

const STYLES: Record<PanelMatch, { wrap: string; pill: string; icon: typeof Check }> = {
  match: {
    wrap: "border-success/40 bg-success/5",
    pill: "bg-success/15 text-success",
    icon: Check,
  },
  unverified: {
    wrap: "border-warning/40 bg-warning/5",
    pill: "bg-warning/20 text-warning-foreground",
    icon: AlertTriangle,
  },
  mismatch: {
    wrap: "border-critical/40 bg-critical/5",
    pill: "bg-critical/15 text-critical",
    icon: X,
  },
};

const LABEL_KEY: Record<PanelMatch, "match" | "unverified" | "mismatch"> = {
  match: "match",
  unverified: "unverified",
  mismatch: "mismatch",
};

export function DamagePanelList({ panels }: { panels: DamagePanel[] }) {
  const { t, lang } = useI18n();
  return (
    <ul className="space-y-2">
      {panels.map((p) => {
        const s = STYLES[p.match];
        const Icon = s.icon;
        return (
          <li
            key={p.id}
            className={cn("flex items-center justify-between rounded-lg border px-3 py-2", s.wrap)}
          >
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{p.label[lang]}</div>
              <div className="font-mono text-xs text-muted-foreground">
                {Math.round(p.confidence * 100)}% {t.documentAnalyser.file.confidence.toLowerCase()}
              </div>
            </div>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-sm font-bold uppercase tracking-wider",
                s.pill,
              )}
            >
              <Icon className="h-3 w-3" />
              {t.documentAnalyser.damage[LABEL_KEY[p.match]]}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
