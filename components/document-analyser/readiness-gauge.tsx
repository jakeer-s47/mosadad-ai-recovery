"use client";

import { useI18n } from "@/lib/i18n";
import type { ReadinessBand } from "@/lib/types";
import { cn } from "@/lib/utils";

const BAND_COLOR: Record<ReadinessBand, string> = {
  crimson: "stroke-critical",
  amber: "stroke-orange-500",
  yellow: "stroke-warning",
  sage: "stroke-success",
};

const BAND_TEXT: Record<ReadinessBand, string> = {
  crimson: "text-critical",
  amber: "text-orange-500",
  yellow: "text-warning-foreground",
  sage: "text-success",
};

export function ReadinessGauge({ value, band }: { value: number; band: ReadinessBand }) {
  const { t } = useI18n();
  const r = 80;
  const arcLen = Math.PI * r;
  const offset = arcLen * (1 - value / 100);

  const bandLabel: Record<ReadinessBand, string> = {
    sage: t.documentAnalyser.readiness.bands.sage,
    yellow: t.documentAnalyser.readiness.bands.yellow,
    amber: t.documentAnalyser.readiness.bands.amber,
    crimson: t.documentAnalyser.readiness.bands.crimson,
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <svg viewBox="0 0 200 110" className="w-full max-w-[280px]">
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="currentColor"
          strokeWidth="14"
          strokeLinecap="round"
          className="text-muted opacity-30"
        />
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={arcLen}
          strokeDashoffset={offset}
          className={cn("transition-all duration-500", BAND_COLOR[band])}
        />
        <text
          x="100"
          y="92"
          textAnchor="middle"
          className={cn(
            "font-display fill-current text-[32px] font-bold tabular-nums",
            BAND_TEXT[band],
          )}
        >
          {value}
        </text>
      </svg>
      <div className="text-center">
        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {t.documentAnalyser.readiness.bandLabel}
        </div>
        <div className={cn("text-sm font-bold", BAND_TEXT[band])}>{bandLabel[band]}</div>
      </div>
    </div>
  );
}
