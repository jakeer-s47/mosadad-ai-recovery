import { type LucideIcon, TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

export function KpiCard({
  label,
  value,
  unit,
  icon: Icon,
  trend,
  delta,
  accent = "primary",
}: {
  label: string;
  value: string;
  unit?: string;
  icon: LucideIcon;
  trend?: "up" | "down" | "flat";
  delta?: string;
  accent?: "primary" | "critical" | "success" | "warning" | "info";
}) {
  const TrendIcon = trend === "up" ? TrendingUp : trend === "down" ? TrendingDown : Minus;
  const trendColor =
    trend === "up" ? "text-success" : trend === "down" ? "text-critical" : "text-muted-foreground";

  const accentBg: Record<string, string> = {
    primary: "bg-primary/10 text-primary",
    critical: "bg-critical/12 text-critical",
    success: "bg-success/12 text-success",
    warning: "bg-warning/15 text-warning-foreground",
    info: "bg-info/12 text-info",
  };

  return (
    <div className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 transition-all hover:shadow-elevated">
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-primary/40 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-display text-3xl font-bold tabular-nums">{value}</span>
            {unit && <span className="text-xs text-muted-foreground">{unit}</span>}
          </div>
        </div>
        <div className={cn("grid h-9 w-9 place-items-center rounded-lg", accentBg[accent])}>
          <Icon className="h-4.5 w-4.5" />
        </div>
      </div>
      {(trend || delta) && (
        <div className={cn("mt-3 flex items-center gap-1.5 text-xs font-medium", trendColor)}>
          <TrendIcon className="h-3.5 w-3.5" />
          {delta}
          <span className="text-muted-foreground">vs yesterday</span>
        </div>
      )}
    </div>
  );
}
