import { cn } from "@/lib/utils";
import type { ReadinessBand } from "@/lib/types";

const BAND_STYLES: Record<ReadinessBand, string> = {
  sage: "bg-success/15 text-success border-success/30",
  yellow: "bg-warning/20 text-warning-foreground border-warning/40",
  amber: "bg-orange-500/15 text-orange-500 border-orange-500/40",
  crimson: "bg-critical/15 text-critical border-critical/30",
};

export function bandFromConfidence(c: number): ReadinessBand {
  if (c >= 0.95) return "sage";
  if (c >= 0.85) return "yellow";
  if (c >= 0.7) return "amber";
  return "crimson";
}

export function bandFromScore(score: number): ReadinessBand {
  if (score >= 90) return "sage";
  if (score >= 70) return "yellow";
  if (score >= 40) return "amber";
  return "crimson";
}

export function ConfidenceBadge({
  confidence,
  className,
}: {
  confidence: number;
  className?: string;
}) {
  const band = bandFromConfidence(confidence);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-xs font-bold tabular-nums",
        BAND_STYLES[band],
        className,
      )}
    >
      {Math.round(confidence * 100)}%
    </span>
  );
}

export function BandPill({ band, label }: { band: ReadinessBand; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 text-sm font-semibold uppercase tracking-wider",
        BAND_STYLES[band],
      )}
    >
      {label}
    </span>
  );
}
